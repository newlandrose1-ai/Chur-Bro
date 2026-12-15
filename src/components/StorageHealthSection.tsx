import { AlertTriangle, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { useState } from "react";
import { clearAudioCache } from "@/lib/db/storage";
import { formatBackupSize } from "@/lib/export/backup";
import { useToast } from "@/src/components/ToastProvider";
import { useStorageHealth } from "@/src/hooks/useStorageHealth";

interface StorageHealthSectionProps {
  activeNoteCount: number;
}

function formatMegabytes(bytes: number | undefined): string {
  if (typeof bytes !== "number" || !Number.isFinite(bytes)) {
    return "Unavailable";
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function StorageHealthSection({
  activeNoteCount,
}: StorageHealthSectionProps) {
  const { showToast } = useToast();
  const {
    integrityReport,
    audioStats,
    quotaState,
    isCheckingIntegrity,
    triggerIntegrityCheck,
    refreshMetrics,
  } = useStorageHealth(activeNoteCount);

  const [confirmClearAudio, setConfirmClearAudio] = useState(false);
  const [isClearingAudio, setIsClearingAudio] = useState(false);

  const handleRunCheck = async () => {
    const report = await triggerIntegrityCheck();
    showToast({
      message:
        report.orphanedAudioCount > 0
          ? `Integrity check: ${report.totalNotes} notes, ${report.orphanedAudioCount} orphaned audio.`
          : `Integrity check passed (${report.totalNotes} notes).`,
    });
  };

  const handleClearAudioCache = async () => {
    setIsClearingAudio(true);
    try {
      const result = await clearAudioCache();
      setConfirmClearAudio(false);
      await refreshMetrics();
      showToast({
        message:
          result.clearedCount === 0
            ? "No cached audio blobs to clear."
            : `Cleared audio from ${result.clearedCount} ${
                result.clearedCount === 1 ? "note" : "notes"
              } (${formatBackupSize(result.freedBytes)} freed). Transcripts kept.`,
      });
    } finally {
      setIsClearingAudio(false);
    }
  };

  const percentUsed =
    quotaState.ratio !== null ? Math.round(quotaState.ratio * 100) : null;

  return (
    <div className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-[#111815]">
          On-device storage &amp; integrity
        </h2>
        <button
          type="button"
          disabled={isCheckingIntegrity}
          onClick={() => void handleRunCheck()}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-zinc-200/80 bg-white px-3 py-1.5 text-xs font-semibold text-[#111815] hover:bg-zinc-50 disabled:opacity-60"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${
              isCheckingIntegrity ? "motion-safe:animate-spin" : ""
            }`}
            aria-hidden="true"
          />
          <span>{isCheckingIntegrity ? "Checking…" : "Run check"}</span>
        </button>
      </div>

      {quotaState.isNearQuota && percentUsed !== null && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold">
              Storage is at {percentUsed}% of estimated quota
            </p>
            <p className="mt-0.5 leading-relaxed">
              Clear cached audio or download a backup to prevent failed
              recordings.
            </p>
          </div>
        </div>
      )}

      <dl className="space-y-2 text-sm">
        <div className="flex items-center justify-between gap-4">
          <dt className="text-[#525E58]">Active notes in IndexedDB</dt>
          <dd className="font-mono font-medium tabular-nums text-[#111815]">
            {activeNoteCount}
          </dd>
        </div>

        <div className="flex items-center justify-between gap-4">
          <dt className="text-[#525E58]">Estimated storage used</dt>
          <dd className="font-mono font-medium tabular-nums text-[#111815]">
            {quotaState.usage !== undefined
              ? `${formatMegabytes(quotaState.usage)} / ${formatMegabytes(quotaState.quota)}${
                  percentUsed !== null ? ` (${percentUsed}%)` : ""
                }`
              : "Checking…"}
          </dd>
        </div>

        <div className="flex items-center justify-between gap-4">
          <dt className="text-[#525E58]">Cached audio blobs</dt>
          <dd className="font-mono font-medium tabular-nums text-[#111815]">
            {audioStats
              ? `${audioStats.clearableCount} clearable (${formatBackupSize(audioStats.clearableBytes)})`
              : "Checking…"}
          </dd>
        </div>

        {integrityReport && (
          <>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-[#525E58]">Total database notes</dt>
              <dd className="font-mono font-medium tabular-nums text-[#111815]">
                {integrityReport.totalNotes} ({integrityReport.activeNotes}{" "}
                active, {integrityReport.archivedNotes} archived,{" "}
                {integrityReport.deletedNotes} bin)
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="flex items-center gap-1.5 text-[#525E58]">
                <ShieldCheck
                  className={`h-4 w-4 ${
                    integrityReport.orphanedAudioCount > 0
                      ? "text-amber-700"
                      : "text-[#0F523E]"
                  }`}
                  aria-hidden="true"
                />
                <span>Orphaned audio</span>
              </dt>
              <dd
                className={`font-mono font-medium tabular-nums ${
                  integrityReport.orphanedAudioCount > 0
                    ? "text-amber-800"
                    : "text-[#0F523E]"
                }`}
              >
                {integrityReport.orphanedAudioCount === 0
                  ? "None"
                  : `${integrityReport.orphanedAudioCount} (${formatBackupSize(integrityReport.orphanedAudioBytes)})`}
              </dd>
            </div>
          </>
        )}
      </dl>

      <div className="pt-1">
        {confirmClearAudio ? (
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 space-y-2.5">
            <p className="text-xs text-[#111815]">
              Delete cached audio blobs while keeping all transcripts and
              Markdown notes?
              {audioStats && audioStats.preservedDraftCount > 0
                ? ` (${audioStats.preservedDraftCount} untranscribed offline draft${
                    audioStats.preservedDraftCount === 1 ? "" : "s"
                  } will keep audio so they can still transcribe.)`
                : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={isClearingAudio}
                onClick={() => void handleClearAudioCache()}
                className="min-h-[44px] rounded-xl bg-[#B91C1C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#991B1B] disabled:opacity-60"
              >
                {isClearingAudio ? "Clearing…" : "Confirm clear audio cache"}
              </button>
              <button
                type="button"
                disabled={isClearingAudio}
                onClick={() => setConfirmClearAudio(false)}
                className="min-h-[44px] rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#111815]"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={!audioStats || audioStats.clearableCount === 0}
            onClick={() => setConfirmClearAudio(true)}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-zinc-200/80 bg-white px-4 py-2 text-xs font-semibold text-[#111815] transition-colors hover:bg-zinc-50 disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Clear audio cache</span>
          </button>
        )}
      </div>
    </div>
  );
}
