import { Archive, FolderArchive, Loader2 } from "lucide-react";
import { useState } from "react";
import { getAllNotesForExport } from "@/lib/db/notes";
import {
  buildAgentPackZip,
  buildAllNotesZip,
  type ExportProgress,
} from "@/lib/export/bundle";
import { triggerBlobDownload } from "@/lib/utils/markdown";
import { ExportPrivacyModal } from "@/src/components/ExportPrivacyModal";
import { useToast } from "@/src/components/ToastProvider";

type PendingExportKind = "all" | "agent-pack" | null;

export function ExportSection() {
  const { showToast } = useToast();
  const [includeArchived, setIncludeArchived] = useState(false);
  const [includeRawTranscript, setIncludeRawTranscript] = useState(false);
  const [pendingKind, setPendingKind] = useState<PendingExportKind>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const runExport = async (kind: Exclude<PendingExportKind, null>) => {
    setPendingKind(null);
    setErrorMessage(null);
    setIsExporting(true);
    setProgress(null);

    try {
      const allNotes = await getAllNotesForExport();
      const options = {
        includeArchived,
        includeRawTranscript,
        onProgress: (p: ExportProgress) => setProgress(p),
      };

      const result =
        kind === "agent-pack"
          ? await buildAgentPackZip(allNotes, options)
          : await buildAllNotesZip(allNotes, options);

      if (result.noteCount === 0) {
        setErrorMessage(
          includeArchived
            ? "There are no notes to export yet."
            : "There are no active notes to export. Enable “Include archived” if you want archived notes."
        );
        return;
      }

      triggerBlobDownload(result.blob, result.filename);
      showToast({
        message: `Exported ${result.noteCount} ${
          result.noteCount === 1 ? "note" : "notes"
        } to ${result.filename}`,
      });
    } catch {
      setErrorMessage("Could not build the export ZIP. Please try again.");
    } finally {
      setIsExporting(false);
      setProgress(null);
    }
  };

  return (
    <div className="space-y-4 p-5">
      <div>
        <h2 className="text-base font-semibold text-[#111815]">
          Export Markdown &amp; Agent Pack
        </h2>
        <p className="mt-1 text-sm text-[#525E58]">
          Generated entirely on your device. No audio files or keys are
          included.
        </p>
      </div>

      <div className="flex flex-wrap gap-4">
        <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-[#111815]">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
            className="h-4 w-4 rounded border-zinc-300 accent-[#0F523E]"
          />
          <span>Include archived</span>
        </label>

        <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm text-[#111815]">
          <input
            type="checkbox"
            checked={includeRawTranscript}
            onChange={(e) => setIncludeRawTranscript(e.target.checked)}
            className="h-4 w-4 rounded border-zinc-300 accent-[#0F523E]"
          />
          <span>Include raw transcript</span>
        </label>
      </div>

      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          disabled={isExporting}
          onClick={() => setPendingKind("all")}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-zinc-200/80 bg-white px-4 py-2 text-xs font-semibold text-[#111815] transition-colors hover:bg-zinc-50 disabled:opacity-60 whitespace-nowrap"
        >
          {isExporting ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Archive className="h-4 w-4" aria-hidden="true" />
          )}
          <span>Export all notes</span>
        </button>

        <button
          type="button"
          disabled={isExporting}
          onClick={() => setPendingKind("agent-pack")}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0F523E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0B3F30] disabled:opacity-60 whitespace-nowrap"
        >
          {isExporting ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <FolderArchive className="h-4 w-4" aria-hidden="true" />
          )}
          <span>Export agent pack</span>
        </button>
      </div>

      {isExporting && progress && progress.total > 50 && (
        <div
          role="status"
          aria-live="polite"
          className="space-y-1.5 rounded-xl border border-zinc-200/80 bg-zinc-50 p-3"
        >
          <div className="flex items-center justify-between text-xs text-[#111815]">
            <span>
              {progress.phase === "compressing"
                ? "Compressing ZIP archive…"
                : "Preparing Markdown files…"}
            </span>
            <span className="font-mono tabular-nums">
              {progress.processed} / {progress.total}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200">
            <div
              className="h-full bg-[#0F523E] transition-all"
              style={{
                width: `${Math.round(
                  (progress.processed / Math.max(1, progress.total)) * 100
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      {errorMessage && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#B91C1C]"
        >
          {errorMessage}
        </p>
      )}

      <ExportPrivacyModal
        open={pendingKind !== null}
        title={
          pendingKind === "agent-pack"
            ? "Export agent pack"
            : "Export all notes"
        }
        description={
          pendingKind === "agent-pack"
            ? "Creates a korero-agent-pack ZIP with README.md, manifest.json, notes/, and index/ files. Audio is never included."
            : "Creates a ZIP containing one Markdown file per note, manifest.json, and README.md. Audio is never included."
        }
        confirmLabel="Continue & download"
        onCancel={() => setPendingKind(null)}
        onConfirm={() => {
          if (pendingKind) {
            void runExport(pendingKind);
          }
        }}
      />
    </div>
  );
}
