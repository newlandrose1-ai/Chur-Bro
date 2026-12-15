import { Loader2, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { restoreDeletedNote, softDeleteNote } from "@/lib/db/notes";
import { useToast } from "@/src/components/ToastProvider";
import { usePendingQueueNotes } from "@/src/hooks/useNotes";
import { MAX_AUTO_RETRIES, processVoiceNote } from "@/src/utils/processNote";

export function PendingQueueBanner() {
  const { showToast } = useToast();
  const queuedNotes = usePendingQueueNotes();
  const [retrying, setRetrying] = useState(false);

  if (queuedNotes.length === 0) {
    return null;
  }

  const count = queuedNotes.length;
  const label =
    count === 1
      ? "1 note waiting to transcribe."
      : `${count} notes waiting to transcribe.`;

  const exhaustedCount = queuedNotes.filter(
    (note) => (note.retryCount ?? 0) >= MAX_AUTO_RETRIES && !note.retryAt
  ).length;

  const handleManualRetry = async () => {
    if (retrying) return;
    setRetrying(true);
    let succeeded = 0;
    try {
      for (const note of queuedNotes) {
        try {
          await processVoiceNote(note.id);
          succeeded += 1;
        } catch {
          // Individual errors stay recorded on the note in IndexedDB.
        }
      }
      if (succeeded > 0) {
        showToast({
          message:
            succeeded === 1
              ? "Draft transcribed and saved."
              : `${succeeded} drafts transcribed and saved.`,
        });
      }
    } finally {
      setRetrying(false);
    }
  };

  const handleDeleteNext = async () => {
    const target = queuedNotes[0];
    if (!target) return;
    await softDeleteNote(target.id);
    showToast({
      message: "Draft deleted (kept for 30 days)",
      actionLabel: "Undo",
      onAction: () => restoreDeletedNote(target.id),
    });
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-amber-200 bg-amber-50/95 px-4 py-2.5 text-amber-950"
    >
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold">{label}</p>
          {exhaustedCount > 0 && (
            <p className="text-[11px] text-amber-900">
              Auto-retry paused after {MAX_AUTO_RETRIES} attempts. Tap Retry
              when online.
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={retrying}
            onClick={() => {
              void handleManualRetry();
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#0F523E] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#0B3F30] disabled:opacity-60"
          >
            {retrying ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{retrying ? "Retrying…" : "Retry"}</span>
          </button>

          <button
            type="button"
            disabled={retrying}
            onClick={() => {
              void handleDeleteNext();
            }}
            aria-label={
              count === 1 ? "Delete waiting draft" : "Delete oldest waiting draft"
            }
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 transition-colors hover:bg-amber-100/60 disabled:opacity-60"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Delete</span>
          </button>
        </div>
      </div>
    </div>
  );
}
