import { Play, ShieldCheck, Square, Trash2, Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ClientApiError,
  getLabConfigRequest,
  promoteLabProfileRequest,
  transcribeLabAudioRequest,
} from "@/lib/api/client";
import {
  addBenchmarkCases,
  clearAllBenchmarkData,
  deleteBenchmarkCase,
  saveBenchmarkResult,
  updateBenchmarkCase,
} from "@/lib/db/lab";
import { updateAppSettings } from "@/lib/db/settings";
import type { LabProfile, StoredBenchmarkCase } from "@/lib/types";
import {
  analyzeBenchmarkSuite,
  computeWordMetrics,
  countTranscriptWords,
  LAB_PROFILES,
  LAB_PROFILE_LABELS,
} from "@/lib/utils/benchmarkMetrics";
import { LabCaseEditorList } from "@/src/components/lab/LabCaseEditorList";
import { LabInsightsPanel } from "@/src/components/lab/LabInsightsPanel";
import { LabResultsTable } from "@/src/components/lab/LabResultsTable";
import { useToast } from "@/src/components/ToastProvider";
import { useLabBenchmarks } from "@/src/hooks/useLabBenchmarks";
import { useAppSettings } from "@/src/hooks/useNotes";
import { compressAudioIfNeeded } from "@/src/utils/compressAudio";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const ALLOWED_MIME_PREFIXES = [
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/wav",
  "audio/ogg",
  "audio/x-m4a",
];

function inferAudioMimeType(file: File): string | null {
  const raw = file.type.split(";")[0].trim().toLowerCase();
  if (raw === "audio/x-m4a" || raw === "audio/m4a") {
    return "audio/mp4";
  }
  if (raw && ALLOWED_MIME_PREFIXES.includes(raw)) {
    return raw;
  }
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith(".m4a") || lowerName.endsWith(".mp4")) {
    return "audio/mp4";
  }
  if (lowerName.endsWith(".mp3")) return "audio/mpeg";
  if (lowerName.endsWith(".wav")) return "audio/wav";
  if (lowerName.endsWith(".ogg")) return "audio/ogg";
  if (lowerName.endsWith(".webm")) return "audio/webm";
  return null;
}

export function LabPage() {
  const { cases, isLoading } = useLabBenchmarks();
  const { settings } = useAppSettings();
  const { showToast } = useToast();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cancelRunRef = useRef(false);

  const [activeDefaultProfile, setActiveDefaultProfile] = useState<
    string | null
  >(null);
  const [runProgress, setRunProgress] = useState<{
    completed: number;
    total: number;
    label: string;
  } | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [promoteCandidate, setPromoteCandidate] = useState<LabProfile | null>(
    null
  );
  const [isPromoting, setIsPromoting] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getLabConfigRequest()
      .then((cfg) => {
        if (active) {
          setActiveDefaultProfile(cfg.defaultProfile);
        }
      })
      .catch(() => {
        if (active) {
          setActiveDefaultProfile(null);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const analysis = useMemo(
    () => analyzeBenchmarkSuite(cases, settings.customVocabulary),
    [cases, settings.customVocabulary]
  );

  const isRunning = runProgress !== null;

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setErrorBanner(null);

    const prepared: Array<{ blob: Blob; filename: string; mimeType: string }> =
      [];

    for (const file of Array.from(fileList)) {
      const mimeType = inferAudioMimeType(file);
      if (!mimeType) {
        setErrorBanner(
          `"${file.name}" is not an accepted audio format (WebM, MP4/M4A, MP3, WAV, OGG).`
        );
        continue;
      }
      const typedBlob =
        file.type === mimeType
          ? file
          : new Blob([await file.arrayBuffer()], { type: mimeType });

      const compressed = await compressAudioIfNeeded(typedBlob);
      if (compressed.blob.size > MAX_UPLOAD_BYTES) {
        setErrorBanner(
          `"${file.name}" exceeds the 25 MB upload limit even after compression.`
        );
        continue;
      }

      prepared.push({
        blob: compressed.blob,
        filename: file.name,
        mimeType: compressed.blob.type || mimeType,
      });
    }

    if (prepared.length > 0) {
      await addBenchmarkCases(prepared);
      showToast({
        message:
          prepared.length === 1
            ? "Added 1 test recording locally."
            : `Added ${prepared.length} test recordings locally.`,
      });
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const runProfilesForCases = async (targetCases: StoredBenchmarkCase[]) => {
    if (targetCases.length === 0 || isRunning) return;
    setErrorBanner(null);
    cancelRunRef.current = false;

    const total = targetCases.length * LAB_PROFILES.length;
    let completed = 0;

    setRunProgress({
      completed: 0,
      total,
      label: "Starting benchmark run…",
    });

    for (const item of targetCases) {
      for (const profile of LAB_PROFILES) {
        if (cancelRunRef.current) {
          setRunProgress(null);
          showToast({ message: "Benchmark run stopped." });
          return;
        }

        setRunProgress({
          completed,
          total,
          label: `${item.filename} (${profile})`,
        });

        try {
          const startedAt = performance.now();
          const response = await transcribeLabAudioRequest({
            audioBlob: item.audioBlob,
            filename: item.filename,
            profile,
            customVocabulary: settings.customVocabulary,
          });
          const elapsedMs =
            response.durationMs > 0
              ? response.durationMs
              : Math.round(performance.now() - startedAt);

          const metrics = computeWordMetrics(
            item.referenceTranscript,
            response.transcript
          );

          await saveBenchmarkResult(item.id, profile, {
            profile,
            transcript: response.transcript,
            wordErrorRate: metrics.wordErrorRate,
            durationMs: elapsedMs,
            wordCount: countTranscriptWords(response.transcript),
            editDistance: metrics.editDistance,
            runAt: new Date().toISOString(),
            detectedLanguage: response.detectedLanguage,
          });
        } catch (err) {
          const message =
            err instanceof ClientApiError
              ? err.message
              : "Transcription failed.";
          await saveBenchmarkResult(item.id, profile, {
            profile,
            transcript: "",
            wordErrorRate: 1,
            durationMs: 0,
            wordCount: 0,
            editDistance: 0,
            runAt: new Date().toISOString(),
            errorMessage: message,
          });
        }

        completed += 1;
      }
    }

    setRunProgress(null);
    showToast({
      message: `Completed ${total} benchmark transcriptions.`,
    });
  };

  const handleUpdateCase = (
    id: string,
    patch: { referenceTranscript?: string; notes?: string }
  ) => {
    void updateBenchmarkCase(id, patch);
  };

  const handleDeleteCase = (id: string) => {
    void deleteBenchmarkCase(id);
  };

  const handleClearAll = async () => {
    await clearAllBenchmarkData();
    setConfirmClearOpen(false);
    showToast({ message: "All local benchmark data deleted." });
  };

  const handleAddVocabTerms = async (terms: string[]) => {
    const existingLower = new Set(
      settings.customVocabulary.map((t) => t.normalize("NFC").toLowerCase())
    );
    const additions = terms.filter(
      (term) => !existingLower.has(term.normalize("NFC").toLowerCase())
    );
    if (additions.length === 0) return;

    const merged = [...settings.customVocabulary, ...additions].slice(0, 1000);
    await updateAppSettings({ customVocabulary: merged });
    showToast({
      message:
        additions.length === 1
          ? `Added "${additions[0]}" to custom vocabulary.`
          : `Added ${additions.length} terms to custom vocabulary.`,
    });
  };

  const handleConfirmPromote = async () => {
    if (!promoteCandidate || isPromoting) return;
    setIsPromoting(true);
    setErrorBanner(null);

    try {
      const updated = await promoteLabProfileRequest(promoteCandidate);
      setActiveDefaultProfile(updated.defaultProfile);
      setPromoteCandidate(null);
      showToast({
        message: updated.persistedToEnvFile
          ? `GEMINI_LANGUAGE_CODES updated to "${updated.envValue}".`
          : `Active server default updated to "${updated.envValue}" for this session.`,
      });
    } catch (err) {
      setErrorBanner(
        err instanceof ClientApiError
          ? err.message
          : "Could not promote profile."
      );
    } finally {
      setIsPromoting(false);
    }
  };

  return (
    <section className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-[#111815]">
              Accuracy Lab
            </h1>
            <span className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-[11px] font-medium text-[#525E58]">
              <ShieldCheck
                className="h-3.5 w-3.5 text-[#0F523E]"
                aria-hidden="true"
              />
              Local only · No analytics
            </span>
          </div>
          <p className="mt-1 text-xs text-[#525E58]">
            Compare en-AU, en-GB, and auto-detect against reference transcripts
            using your device custom vocabulary.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="audio/*,.webm,.m4a,.mp4,.mp3,.wav,.ogg"
            className="hidden"
            onChange={(e) => void handleUploadFiles(e.target.files)}
          />
          <button
            type="button"
            disabled={isRunning}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#111815] hover:bg-zinc-50 disabled:opacity-50"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            Upload test recordings
          </button>

          {isRunning ? (
            <button
              type="button"
              onClick={() => {
                cancelRunRef.current = true;
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700"
            >
              <Square className="h-3.5 w-3.5" aria-hidden="true" />
              Stop ({runProgress.completed}/{runProgress.total})
            </button>
          ) : (
            <button
              type="button"
              disabled={cases.length === 0}
              onClick={() => void runProfilesForCases(cases)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#0F523E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B3F30] disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Run all ({cases.length})
            </button>
          )}

          {cases.length > 0 && (
            <button
              type="button"
              disabled={isRunning}
              onClick={() => setConfirmClearOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete all
            </button>
          )}
        </div>
      </div>

      {runProgress && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-[#0F523E]/30 bg-[#ECF5F1] px-4 py-3 text-xs text-[#0F523E]"
        >
          Running {runProgress.completed + 1} of {runProgress.total}:{" "}
          <span className="font-mono font-semibold">{runProgress.label}</span>
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
        >
          {errorBanner}
        </div>
      )}

      {confirmClearOpen && (
        <div className="rounded-2xl border border-red-200 bg-red-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-medium text-red-900">
            Delete all benchmark recordings, transcripts, and WER results from
            this device?
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmClearOpen(false)}
              className="min-h-[44px] rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#111815]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleClearAll()}
              className="min-h-[44px] rounded-xl bg-red-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-800"
            >
              Delete all benchmark data
            </button>
          </div>
        </div>
      )}

      {promoteCandidate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="promote-title"
          className="rounded-2xl border border-[#0F523E] bg-white p-4 shadow-sm space-y-3"
        >
          <h2 id="promote-title" className="text-sm font-semibold text-[#111815]">
            Promote {LAB_PROFILE_LABELS[promoteCandidate]} to default?
          </h2>
          <p className="text-xs text-[#525E58]">
            This updates <code className="font-mono">GEMINI_LANGUAGE_CODES</code>{" "}
            to <code className="font-mono">{promoteCandidate}</code> for all
            new voice note transcriptions.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isPromoting}
              onClick={() => setPromoteCandidate(null)}
              className="min-h-[44px] rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-[#111815]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isPromoting}
              onClick={() => void handleConfirmPromote()}
              className="min-h-[44px] rounded-xl bg-[#0F523E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B3F30] disabled:opacity-50"
            >
              {isPromoting ? "Updating…" : "Confirm promote"}
            </button>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="rounded-2xl border border-zinc-200/80 bg-white p-6 text-sm text-[#525E58]">
          Loading local benchmark recordings…
        </div>
      ) : (
        <>
          <LabInsightsPanel
            analysis={analysis}
            activeDefaultProfile={activeDefaultProfile}
            onRequestPromote={(profile) => setPromoteCandidate(profile)}
            onAddVocabTerm={(term) => void handleAddVocabTerms([term])}
            onAddAllVocabTerms={(terms) => void handleAddVocabTerms(terms)}
            isPromoting={isPromoting}
          />

          <LabResultsTable cases={cases} />

          <div className="space-y-3">
            <h2 className="text-base font-semibold text-[#111815]">
              Test recordings ({cases.length})
            </h2>
            <LabCaseEditorList
              cases={cases}
              isBusy={isRunning}
              onUpdate={handleUpdateCase}
              onRunCase={(item) => void runProfilesForCases([item])}
              onDeleteCase={handleDeleteCase}
            />
          </div>
        </>
      )}
    </section>
  );
}
