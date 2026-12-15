import { Loader2, Mic, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DEFAULT_CATEGORY } from "@/lib/categories";
import {
  createDraftNote,
  deleteOldAudioBlobs,
  getOldAudioStats,
} from "@/lib/db/notes";
import type { Note } from "@/lib/types";
import {
  RecorderErrorCard,
  ShortRecordingConfirmDialog,
} from "@/src/components/RecorderFeedback";
import {
  type PrimaryRecorderState,
  RecorderStateStepper,
  RecorderWaveform,
} from "@/src/components/RecorderWaveform";
import { useToast } from "@/src/components/ToastProvider";
import { useAudioLevelMeter } from "@/src/hooks/useAudioLevelMeter";
import { useAppSettings } from "@/src/hooks/useNotes";
import { formatElapsedTime } from "@/src/utils/formatDate";
import { processVoiceNote, type ProcessingPhase } from "@/src/utils/processNote";
import {
  acquireScreenWakeLock,
  classifyMicrophoneError,
  isQuotaExceededError,
  isRecordingSupported,
  type RecorderErrorDetail,
  releaseScreenWakeLock,
  resolveRecorderMimeType,
  triggerHaptic,
} from "@/src/utils/recorderDevice";

type RecorderStep =
  | "idle"
  | "recording"
  | "saving"
  | "compressing"
  | "uploading"
  | "transcribing"
  | "polishing"
  | "failed";

const SHORT_RECORDING_GUARD_MS = 2000;

export function RecordPage() {
  const navigate = useNavigate();
  const { settings } = useAppSettings();
  const { showToast } = useToast();

  const [isSupported] = useState<boolean>(() => isRecordingSupported());
  const [step, setStep] = useState<RecorderStep>("idle");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [category, setCategory] = useState<string>(DEFAULT_CATEGORY);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [uploadPercent, setUploadPercent] = useState<number>(0);
  const [activeStream, setActiveStream] = useState<MediaStream | null>(null);
  const [errorDetail, setErrorDetail] = useState<RecorderErrorDetail | null>(
    () =>
      isRecordingSupported()
        ? null
        : {
            kind: "unsupported",
            title: "Browser not supported",
            message:
              "Voice recording is unavailable in this browser. Open Kōrero Notes in Chrome on Android or Safari on iOS.",
          }
  );
  const [oldAudioStats, setOldAudioStats] = useState<{
    count: number;
    totalBytes: number;
  } | null>(null);
  const [hasUnsavedBlob, setHasUnsavedBlob] = useState(false);
  const [isCleaningStorage, setIsCleaningStorage] = useState(false);
  const [confirmShortStop, setConfirmShortStop] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const [backgroundNotice, setBackgroundNotice] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>(
    "Ready to record."
  );

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const recordingStartMsRef = useRef<number>(0);
  const categoryRef = useRef(category);
  const mountedRef = useRef(true);
  const discardOnStopRef = useRef(false);
  const backgroundStoppedRef = useRef(false);
  const isStoppingRef = useRef(false);
  const completedRecordingRef = useRef(false);
  const pendingUnsavedRef = useRef<{ blob: Blob; duration: number } | null>(
    null
  );

  const isRecording = step === "recording";
  const isBusy =
    isStopping ||
    step === "saving" ||
    step === "compressing" ||
    step === "uploading" ||
    step === "transcribing" ||
    step === "polishing";

  const { levels } = useAudioLevelMeter(activeStream, isRecording);

  useEffect(() => {
    categoryRef.current = category;
  }, [category]);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const releaseMediaAndWakeLock = useCallback(() => {
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    if (mountedRef.current) {
      setActiveStream(null);
    }
    if (wakeLockRef.current) {
      void releaseScreenWakeLock(wakeLockRef.current);
      wakeLockRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopTimer();
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore stop errors during unmount.
        }
      }
      releaseMediaAndWakeLock();
    };
  }, [releaseMediaAndWakeLock, stopTimer]);

  const runProcessing = useCallback(
    async (noteId: string, durationSeconds: number) => {
      setUploadPercent(0);
      try {
        await processVoiceNote(noteId, {
          durationSeconds,
          onPhase: (phase: ProcessingPhase) => {
            if (!mountedRef.current) return;
            if (phase === "compressing") {
              setStep("compressing");
              setLiveAnnouncement("Processing audio.");
            }
            if (phase === "uploading") {
              setStep("uploading");
              setLiveAnnouncement("Uploading audio.");
            }
            if (phase === "transcribing") {
              setStep("transcribing");
              setLiveAnnouncement("Transcribing audio.");
            }
            if (phase === "polishing") {
              setStep("polishing");
              setLiveAnnouncement("Polishing note.");
            }
          },
          onUploadProgress: (percent) => {
            if (!mountedRef.current) return;
            setUploadPercent(percent);
          },
        });
        if (mountedRef.current) {
          setLiveAnnouncement("Note saved.");
          navigate(`/note/${noteId}`);
        }
      } catch (error) {
        if (!mountedRef.current) return;
        const message =
          error instanceof Error
            ? error.message
            : "Upload failed. Your audio draft is saved on this device.";
        setStep("failed");
        setErrorDetail({
          kind: "generic",
          title: "Saved as draft",
          message,
        });
        setLiveAnnouncement(`Processing failed. ${message}`);
      }
    },
    [navigate]
  );

  const handleRecordingComplete = useCallback(
    async (blob: Blob, durationSeconds: number, fromBackground: boolean) => {
      if (blob.size === 0) {
        if (mountedRef.current) {
          setStep("idle");
          setErrorDetail({
            kind: "generic",
            title: "No audio captured",
            message: "No audio was captured. Please try recording again.",
          });
          setLiveAnnouncement("No audio was captured. Ready to record.");
        }
        return;
      }

      const id = crypto.randomUUID();
      const idempotencyKey = crypto.randomUUID();
      const now = new Date().toISOString();

      const draftNote: Note = {
        id,
        createdAt: now,
        updatedAt: now,
        title: "Voice draft",
        category: categoryRef.current,
        tags: [],
        rawTranscript: "",
        markdown: "",
        status: "draft",
        audioBlob: blob,
        idempotencyKey,
      };

      try {
        await createDraftNote(draftNote);
        pendingUnsavedRef.current = null;
        if (mountedRef.current) {
          setHasUnsavedBlob(false);
          setActiveNoteId(id);
          setStep("transcribing");
          if (fromBackground) {
            setBackgroundNotice(
              "App moved to background — recording stopped safely and partial audio was saved."
            );
            setLiveAnnouncement(
              "App moved to background. Recording stopped and partial audio saved."
            );
          } else {
            setLiveAnnouncement("Recording stopped. Processing audio.");
          }
        }
        await runProcessing(id, durationSeconds);
      } catch (err) {
        pendingUnsavedRef.current = { blob, duration: durationSeconds };
        const quotaFull = isQuotaExceededError(err);
        const stats = await getOldAudioStats().catch(() => ({
          count: 0,
          totalBytes: 0,
        }));
        if (mountedRef.current) {
          setHasUnsavedBlob(true);
          setOldAudioStats(stats);
          setStep("failed");
          setErrorDetail(
            quotaFull
              ? {
                  kind: "storage-full",
                  title: "Device storage is full",
                  message:
                    "There is not enough browser storage to save this audio draft. Delete old retained audio to free space, then retry saving.",
                }
              : {
                  kind: "storage-full",
                  title: "Could not save draft locally",
                  message:
                    "Could not write the audio draft to local storage. Free up device storage or delete old audio, then retry.",
                }
          );
          setLiveAnnouncement(
            "Device storage full. Delete old audio to save this recording."
          );
        }
      }
    },
    [runProcessing]
  );

  const finalizeStopRecording = useCallback(
    (options?: { discard?: boolean; fromBackground?: boolean }) => {
      if (isStoppingRef.current || completedRecordingRef.current) {
        return;
      }
      isStoppingRef.current = true;
      if (mountedRef.current) {
        setIsStopping(true);
        setConfirmShortStop(false);
      }

      discardOnStopRef.current = options?.discard === true;
      backgroundStoppedRef.current = options?.fromBackground === true;

      if (!options?.fromBackground && !options?.discard) {
        triggerHaptic([20, 35, 30]);
      }

      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        if (options?.fromBackground) {
          try {
            recorder.requestData();
          } catch {
            // Some browsers ignore requestData right before stop.
          }
        }
        recorder.stop();
      } else {
        isStoppingRef.current = false;
        if (mountedRef.current) {
          setIsStopping(false);
        }
      }
    },
    []
  );

  // Stop safely and preserve partial audio when app is backgrounded or page hides.
  useEffect(() => {
    const handleBackground = () => {
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state === "recording"
      ) {
        finalizeStopRecording({ fromBackground: true });
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        handleBackground();
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", handleBackground);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", handleBackground);
    };
  }, [finalizeStopRecording]);

  const startRecording = async () => {
    if (!isSupported) {
      setLiveAnnouncement(
        "Browser unsupported. Open in Chrome on Android or Safari on iOS."
      );
      return;
    }

    setErrorDetail(null);
    setBackgroundNotice(null);
    setActiveNoteId(null);
    setHasUnsavedBlob(false);
    setIsStopping(false);
    pendingUnsavedRef.current = null;
    discardOnStopRef.current = false;
    backgroundStoppedRef.current = false;
    isStoppingRef.current = false;
    completedRecordingRef.current = false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }

      mediaStreamRef.current = stream;
      setActiveStream(stream);
      chunksRef.current = [];

      const preferredMime = resolveRecorderMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, {
            mimeType: preferredMime,
            audioBitsPerSecond: 32_000,
          })
        : new MediaRecorder(stream, { audioBitsPerSecond: 32_000 });

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        if (completedRecordingRef.current) {
          return;
        }
        completedRecordingRef.current = true;
        isStoppingRef.current = false;

        const finalDuration = Math.max(
          elapsedRef.current,
          Math.round((Date.now() - recordingStartMsRef.current) / 1000)
        );
        const wasDiscarded = discardOnStopRef.current;
        const wasBackgrounded = backgroundStoppedRef.current;
        discardOnStopRef.current = false;
        backgroundStoppedRef.current = false;

        stopTimer();
        const resolvedMime =
          recorder.mimeType || preferredMime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: resolvedMime });
        chunksRef.current = [];
        releaseMediaAndWakeLock();

        if (wasDiscarded) {
          if (mountedRef.current) {
            setIsStopping(false);
            setElapsedSeconds(0);
            setStep("idle");
            setLiveAnnouncement("Recording discarded. Ready to record.");
          }
          return;
        }

        if (mountedRef.current) {
          setIsStopping(false);
          setStep("saving");
        }
        void handleRecordingComplete(blob, finalDuration, wasBackgrounded);
      };

      recorder.start(1000);
      recordingStartMsRef.current = Date.now();
      elapsedRef.current = 0;
      setElapsedSeconds(0);
      setStep("recording");
      triggerHaptic(25);
      setLiveAnnouncement("Recording started. Speak now.");

      void acquireScreenWakeLock().then((sentinel) => {
        if (!mountedRef.current || mediaRecorderRef.current?.state !== "recording") {
          void releaseScreenWakeLock(sentinel);
          return;
        }
        wakeLockRef.current = sentinel;
      });

      timerRef.current = window.setInterval(() => {
        elapsedRef.current += 1;
        setElapsedSeconds(elapsedRef.current);
      }, 1000);
    } catch (error) {
      releaseMediaAndWakeLock();
      setStep("idle");
      const classified = classifyMicrophoneError(error);
      setErrorDetail(classified);
      setLiveAnnouncement(`${classified.title}. ${classified.message}`);
    }
  };

  const handleStopTap = () => {
    if (isStoppingRef.current || completedRecordingRef.current) {
      return;
    }
    const elapsedMs = Date.now() - recordingStartMsRef.current;
    if (elapsedMs < SHORT_RECORDING_GUARD_MS) {
      setConfirmShortStop(true);
      return;
    }
    finalizeStopRecording();
  };

  const handleRetryUpload = () => {
    if (!activeNoteId) return;
    setErrorDetail(null);
    setStep("transcribing");
    setLiveAnnouncement("Retrying audio processing.");
    void runProcessing(activeNoteId, elapsedRef.current);
  };

  const handleDeleteOldAudio = async () => {
    setIsCleaningStorage(true);
    try {
      const cleared = await deleteOldAudioBlobs();
      const updatedStats = await getOldAudioStats();
      setOldAudioStats(updatedStats);
      showToast({
        message:
          cleared === 1
            ? "Removed old audio from 1 note. Text notes kept."
            : `Removed old audio from ${cleared} notes. Text notes kept.`,
      });
    } finally {
      setIsCleaningStorage(false);
    }
  };

  const handleRetrySaveRecording = () => {
    const pending = pendingUnsavedRef.current;
    if (!pending) return;
    setErrorDetail(null);
    setStep("saving");
    void handleRecordingComplete(pending.blob, pending.duration, false);
  };

  const primaryState: PrimaryRecorderState = isRecording
    ? "recording"
    : isBusy
      ? "processing"
      : "ready";

  const showSpeakNowPrompt = isRecording && elapsedSeconds < 2;

  const statusText = (() => {
    switch (step) {
      case "recording":
        return showSpeakNowPrompt
          ? "Speak now"
          : "Recording live — tap Stop when finished";
      case "saving":
        return "Saving audio draft to device…";
      case "compressing":
        return "Optimising audio size…";
      case "uploading":
        return `Uploading audio… ${uploadPercent}%`;
      case "transcribing":
        return "Transcribing with New Zealand English profile…";
      case "polishing":
        return "Polishing into clean Markdown…";
      case "failed":
        return "Saved locally as a draft — retry when ready";
      default:
        return isSupported ? "Ready to record" : "Recording unavailable";
    }
  })();

  return (
    <section className="mx-auto flex max-w-2xl flex-col items-center gap-5 pt-2 pb-4">
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </p>

      <div className="w-full text-center">
        <h1 className="text-2xl font-bold tracking-tight text-[#111815]">
          Record voice note
        </h1>
        <p className="mt-0.5 text-xs text-[#525E58]">Saved on this device</p>
      </div>

      <div className="flex w-full flex-col items-center rounded-3xl border border-zinc-200/80 bg-white px-5 py-6 sm:px-8 sm:py-7 [@media(orientation:landscape)_and_(max-height:520px)]:grid [@media(orientation:landscape)_and_(max-height:520px)]:grid-cols-[1fr_auto] [@media(orientation:landscape)_and_(max-height:520px)]:items-center [@media(orientation:landscape)_and_(max-height:520px)]:gap-6 [@media(orientation:landscape)_and_(max-height:520px)]:py-4">
        <div className="flex w-full flex-col items-center">
          <RecorderStateStepper primaryState={primaryState} />

          <div className="mt-5 flex items-center gap-2.5">
            {isRecording && (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[#B91C1C]/30 bg-red-50 px-2 py-0.5 text-[11px] font-bold tracking-wide text-[#B91C1C]">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-[#B91C1C] motion-safe:animate-pulse"
                />
                REC
              </span>
            )}
            <div
              aria-label={`Elapsed time ${formatElapsedTime(elapsedSeconds)}`}
              className="font-mono text-4xl font-semibold tracking-tight tabular-nums text-[#111815]"
            >
              {formatElapsedTime(elapsedSeconds)}
            </div>
          </div>

          <p
            role="status"
            className={`mt-2 min-h-[24px] text-center text-sm font-semibold ${
              showSpeakNowPrompt
                ? "text-[#0F523E]"
                : isRecording || step === "failed"
                  ? "text-[#B91C1C]"
                  : "text-[#525E58]"
            }`}
          >
            {statusText}
          </p>

          <RecorderWaveform
            levels={levels}
            isRecording={isRecording}
            isProcessing={isBusy}
          />
        </div>

        <div className="mt-5 flex flex-col items-center [@media(orientation:landscape)_and_(max-height:520px)]:mt-0">
          <button
            type="button"
            disabled={isBusy || !isSupported}
            onClick={isRecording ? handleStopTap : () => void startRecording()}
            aria-label={
              isBusy
                ? "Processing voice recording"
                : isRecording
                  ? "Stop recording"
                  : "Start recording"
            }
            className={`flex h-24 w-24 items-center justify-center rounded-full text-white shadow-md transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0F523E] disabled:opacity-65 ${
              isRecording
                ? "bg-[#B91C1C] ring-4 ring-[#B91C1C]/25 hover:bg-[#991B1B]"
                : "bg-[#0F523E] hover:bg-[#0B3F30]"
            }`}
          >
            {isBusy ? (
              <Loader2
                className="h-9 w-9 motion-safe:animate-spin"
                aria-hidden="true"
              />
            ) : isRecording ? (
              <Square className="h-8 w-8 fill-current" aria-hidden="true" />
            ) : (
              <Mic className="h-9 w-9" aria-hidden="true" />
            )}
          </button>

          <span className="mt-2.5 text-xs font-semibold text-[#111815]">
            {isBusy ? "Processing…" : isRecording ? "Stop" : "Record"}
          </span>
        </div>

        {step === "uploading" && (
          <div className="mt-4 w-full max-w-xs [@media(orientation:landscape)_and_(max-height:520px)]:col-span-2 [@media(orientation:landscape)_and_(max-height:520px)]:mx-auto">
            <div
              role="progressbar"
              aria-valuenow={uploadPercent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Audio upload progress"
              className="h-2 w-full overflow-hidden rounded-full bg-zinc-200"
            >
              <div
                className="h-full bg-[#0F523E] transition-all duration-150 motion-reduce:transition-none"
                style={{ width: `${uploadPercent}%` }}
              />
            </div>
          </div>
        )}

        {backgroundNotice && (
          <div
            role="status"
            className="mt-4 w-full rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-950 [@media(orientation:landscape)_and_(max-height:520px)]:col-span-2"
          >
            {backgroundNotice}
          </div>
        )}

        {isBusy && activeNoteId && (
          <p className="mt-4 text-center text-xs text-[#525E58] [@media(orientation:landscape)_and_(max-height:520px)]:col-span-2">
            You can continue browsing — your draft is saved in{" "}
            <Link
              to={`/note/${activeNoteId}`}
              className="font-semibold text-[#0F523E] underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F523E]"
            >
              Notes
            </Link>
            .
          </p>
        )}

        {errorDetail && (
          <div className="w-full [@media(orientation:landscape)_and_(max-height:520px)]:col-span-2">
            <RecorderErrorCard
              error={errorDetail}
              activeNoteId={activeNoteId}
              canRetryUpload={step === "failed" && !hasUnsavedBlob}
              oldAudioStats={oldAudioStats}
              hasUnsavedRecording={hasUnsavedBlob}
              isCleaningStorage={isCleaningStorage}
              onRetryUpload={handleRetryUpload}
              onDeleteOldAudio={() => void handleDeleteOldAudio()}
              onRetrySaveRecording={handleRetrySaveRecording}
            />
          </div>
        )}
      </div>

      <div className="w-full space-y-2">
        <span className="block text-xs font-semibold text-[#525E58]">
          Category hint
        </span>
        <div className="flex flex-wrap gap-1.5">
          {settings.categories.map((item) => {
            const active = category === item;
            return (
              <button
                key={item}
                type="button"
                disabled={isRecording || isBusy}
                aria-pressed={active}
                onClick={() => setCategory(item)}
                className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F523E] disabled:opacity-60 ${
                  active
                    ? "bg-[#0F523E] text-white"
                    : "border border-zinc-200/80 bg-white text-[#525E58] hover:text-[#111815]"
                }`}
              >
                {item}
              </button>
            );
          })}
        </div>
      </div>

      <ShortRecordingConfirmDialog
        open={confirmShortStop}
        onKeepRecording={() => setConfirmShortStop(false)}
        onStopAndSave={() => finalizeStopRecording()}
        onDiscard={() => finalizeStopRecording({ discard: true })}
      />
    </section>
  );
}
