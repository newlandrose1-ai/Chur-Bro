import { Download, Loader2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { getAllNotesForExport } from "@/lib/db/notes";
import { getAppSettings } from "@/lib/db/settings";
import {
  type BackupMergePreview,
  previewBackupMerge,
  restoreValidatedBackup,
} from "@/lib/db/storage";
import {
  buildBackupZip,
  parseAndValidateBackupBlob,
  type ValidatedBackup,
} from "@/lib/export/backup";
import { triggerBlobDownload } from "@/lib/utils/markdown";
import { useToast } from "@/src/components/ToastProvider";

interface PendingRestoreState {
  filename: string;
  validated: ValidatedBackup;
  mergePreview: BackupMergePreview;
}

export function BackupRestoreSection() {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isBackingUp, setIsBackingUp] = useState(false);
  const [isParsingRestore, setIsParsingRestore] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [pendingRestore, setPendingRestore] =
    useState<PendingRestoreState | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleBackupAll = async () => {
    setErrorMessage(null);
    setIsBackingUp(true);
    try {
      const [notes, settings] = await Promise.all([
        getAllNotesForExport(),
        getAppSettings(),
      ]);
      const archive = await buildBackupZip({ notes, settings });
      triggerBlobDownload(archive.blob, archive.filename);
      showToast({
        message: `Backup saved (${archive.preview.summaryText}).`,
      });
    } catch {
      setErrorMessage("Could not create backup archive. Please try again.");
    } finally {
      setIsBackingUp(false);
    }
  };

  const handleSelectBackupFile = async (file: File | null) => {
    if (!file) return;
    setErrorMessage(null);
    setPendingRestore(null);
    setIsParsingRestore(true);

    try {
      const validated = await parseAndValidateBackupBlob(file, file.name);
      const mergePreview = await previewBackupMerge(validated.payload);
      setPendingRestore({
        filename: file.name,
        validated,
        mergePreview,
      });
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Backup validation failed. Existing data was not modified."
      );
    } finally {
      setIsParsingRestore(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore || isRestoring) return;
    setErrorMessage(null);
    setIsRestoring(true);

    try {
      const result = await restoreValidatedBackup(
        pendingRestore.validated.payload
      );
      setPendingRestore(null);
      showToast({
        message: `Restore complete: ${result.addedCount} added, ${result.updatedCount} updated, ${result.skippedCount} kept.`,
      });
    } catch {
      setErrorMessage(
        "Restore failed before committing. Your existing notes and settings are unchanged."
      );
    } finally {
      setIsRestoring(false);
    }
  };

  return (
    <div className="space-y-4 p-5">
      <div>
        <h2 className="text-base font-semibold text-[#111815]">
          Backup &amp; restore
        </h2>
        <p className="mt-1 text-sm text-[#525E58]">
          Export a full backup (notes.json, settings.json, manifest.json) or
          merge a backup without overwriting newer local notes.
        </p>
      </div>

      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          disabled={isBackingUp || isRestoring}
          onClick={() => void handleBackupAll()}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0F523E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0B3F30] disabled:opacity-60 whitespace-nowrap"
        >
          {isBackingUp ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="h-4 w-4" aria-hidden="true" />
          )}
          <span>Backup all data</span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".zip,.json,application/zip,application/json"
          className="hidden"
          onChange={(e) =>
            void handleSelectBackupFile(e.target.files?.[0] ?? null)
          }
        />

        <button
          type="button"
          disabled={isParsingRestore || isRestoring}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-zinc-200/80 bg-white px-4 py-2 text-xs font-semibold text-[#111815] transition-colors hover:bg-zinc-50 disabled:opacity-60 whitespace-nowrap"
        >
          {isParsingRestore ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Upload className="h-4 w-4" aria-hidden="true" />
          )}
          <span>Restore backup</span>
        </button>
      </div>

      {pendingRestore && (
        <div
          role="dialog"
          aria-modal="false"
          aria-labelledby="restore-preview-title"
          className="rounded-2xl border border-[#0F523E]/30 bg-[#ECF5F1]/60 p-4 space-y-3"
        >
          <div>
            <h3
              id="restore-preview-title"
              className="text-sm font-semibold text-[#111815]"
            >
              Ready to restore: {pendingRestore.validated.preview.summaryText}
            </h3>
            <p className="mt-1 text-xs text-[#525E58]">
              File: {pendingRestore.filename} · Merge plan:{" "}
              {pendingRestore.mergePreview.newCount} new,{" "}
              {pendingRestore.mergePreview.updateCount} newer updates,{" "}
              {pendingRestore.mergePreview.skippedCount} existing kept.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isRestoring}
              onClick={() => void handleConfirmRestore()}
              className="min-h-[44px] rounded-xl bg-[#0F523E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B3F30] disabled:opacity-60"
            >
              {isRestoring ? "Restoring…" : "Confirm restore"}
            </button>
            <button
              type="button"
              disabled={isRestoring}
              onClick={() => setPendingRestore(null)}
              className="min-h-[44px] rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-[#111815] hover:bg-zinc-50"
            >
              Cancel
            </button>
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
    </div>
  );
}
