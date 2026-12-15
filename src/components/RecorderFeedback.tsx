import { AlertCircle, HardDrive, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import type { RecorderErrorDetail } from "@/src/utils/recorderDevice";

interface RecorderErrorCardProps {
  error: RecorderErrorDetail;
  activeNoteId: string | null;
  canRetryUpload: boolean;
  oldAudioStats: { count: number; totalBytes: number } | null;
  hasUnsavedRecording: boolean;
  isCleaningStorage: boolean;
  onRetryUpload: () => void;
  onDeleteOldAudio: () => void;
  onRetrySaveRecording: () => void;
}

function formatBytesMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function RecorderErrorCard({
  error,
  activeNoteId,
  canRetryUpload,
  oldAudioStats,
  hasUnsavedRecording,
  isCleaningStorage,
  onRetryUpload,
  onDeleteOldAudio,
  onRetrySaveRecording,
}: RecorderErrorCardProps) {
  return (
    <div
      role="alert"
      className="mt-4 w-full rounded-2xl border border-red-200 bg-red-50 p-4 text-left"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle
          className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="text-xs font-bold text-[#991B1B]">{error.title}</h2>
          <p className="text-xs leading-relaxed text-[#7F1D1D]">
            {error.message}
          </p>
        </div>
      </div>

      {error.kind === "storage-full" && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {oldAudioStats && oldAudioStats.count > 0 ? (
            <button
              type="button"
              disabled={isCleaningStorage}
              onClick={onDeleteOldAudio}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#B91C1C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#991B1B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111815] disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isCleaningStorage
                  ? "Deleting old audio…"
                  : `Delete old audio (${oldAudioStats.count}, ${formatBytesMb(oldAudioStats.totalBytes)})`}
              </span>
            </button>
          ) : (
            <Link
              to="/settings"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-red-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#991B1B] hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#111815]"
            >
              <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Manage storage in Settings</span>
            </Link>
          )}

          {hasUnsavedRecording && (
            <button
              type="button"
              onClick={onRetrySaveRecording}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#0F523E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B3F30] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F523E]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry save</span>
            </button>
          )}
        </div>
      )}

      {canRetryUpload && activeNoteId && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRetryUpload}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#0F523E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0B3F30] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F523E]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
          <Link
            to={`/note/${activeNoteId}`}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-[#111815] hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F523E]"
          >
            View draft
          </Link>
        </div>
      )}
    </div>
  );
}

interface ShortRecordingConfirmDialogProps {
  open: boolean;
  onKeepRecording: () => void;
  onStopAndSave: () => void;
  onDiscard: () => void;
}

export function ShortRecordingConfirmDialog({
  open,
  onKeepRecording,
  onStopAndSave,
  onDiscard,
}: ShortRecordingConfirmDialogProps) {
  const keepBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    keepBtnRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onKeepRecording();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onKeepRecording]);

  if (!open) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="short-recording-title"
      aria-describedby="short-recording-desc"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
    >
      <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-5 shadow-xl space-y-4">
        <div className="space-y-1.5">
          <h2
            id="short-recording-title"
            className="text-base font-bold text-[#111815]"
          >
            Stop short recording?
          </h2>
          <p
            id="short-recording-desc"
            className="text-sm leading-relaxed text-[#525E58]"
          >
            You have been recording for under 2 seconds. Continue speaking or
            confirm you want to stop.
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <button
            ref={keepBtnRef}
            type="button"
            onClick={onKeepRecording}
            className="min-h-[44px] w-full rounded-xl bg-[#0F523E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0B3F30] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F523E]"
          >
            Keep recording
          </button>
          <button
            type="button"
            onClick={onStopAndSave}
            className="min-h-[44px] w-full rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm font-semibold text-[#111815] hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F523E]"
          >
            Stop &amp; process
          </button>
          <button
            type="button"
            onClick={onDiscard}
            className="min-h-[44px] w-full rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-semibold text-[#991B1B] hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B91C1C]"
          >
            Discard recording
          </button>
        </div>
      </div>
    </div>
  );
}
