import { ArchiveRestore, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  archiveNote,
  deleteAllArchivedNotes,
  restoreDeletedNote,
  softDeleteNote,
  unarchiveNote,
} from "@/lib/db/notes";
import { useToast } from "@/src/components/ToastProvider";
import { useArchivedNotes } from "@/src/hooks/useNotes";
import { formatNoteDate } from "@/src/utils/formatDate";

export function ArchivedNotesSection() {
  const { notes: archivedNotes, isLoading } = useArchivedNotes();
  const { showToast } = useToast();
  const [confirmingPurge, setConfirmingPurge] = useState(false);
  const [typedConfirm, setTypedConfirm] = useState("");

  const handleUnarchive = async (id: string) => {
    await unarchiveNote(id);
    showToast({
      message: "Note restored to main list",
      actionLabel: "Undo",
      onAction: () => archiveNote(id),
    });
  };

  const handleSoftDelete = async (id: string) => {
    await softDeleteNote(id);
    showToast({
      message: "Note deleted (kept for 30 days)",
      actionLabel: "Undo",
      onAction: () => restoreDeletedNote(id),
    });
  };

  const handleDeleteAllArchived = async () => {
    if (typedConfirm.trim() !== "DELETE") {
      return;
    }
    const count = await deleteAllArchivedNotes();
    setConfirmingPurge(false);
    setTypedConfirm("");
    showToast({
      message: `Permanently deleted ${count} archived ${
        count === 1 ? "note" : "notes"
      }`,
    });
  };

  return (
    <div className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#111815]">
            Archived notes
          </h2>
          <p className="mt-1 text-sm text-[#525E58]">
            Archived notes are hidden from the main list.
          </p>
        </div>

        {archivedNotes.length > 0 && !confirmingPurge && (
          <button
            type="button"
            onClick={() => {
              setConfirmingPurge(true);
              setTypedConfirm("");
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-[#B91C1C] transition-colors hover:bg-red-100 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Delete all archived notes</span>
          </button>
        )}
      </div>

      {confirmingPurge && (
        <div className="space-y-3 rounded-2xl border border-red-200 bg-red-50 p-4">
          <p className="text-xs leading-relaxed text-[#B91C1C]">
            This will permanently delete all {archivedNotes.length} archived{" "}
            {archivedNotes.length === 1 ? "note" : "notes"} on this device.
            Type <strong>DELETE</strong> to confirm.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={typedConfirm}
              onChange={(e) => setTypedConfirm(e.target.value)}
              placeholder="Type DELETE"
              aria-label="Type DELETE to confirm permanent deletion"
              className="min-h-[40px] w-36 rounded-xl border border-red-300 bg-white px-3 font-mono text-xs text-[#111815] focus:outline-none"
            />
            <button
              type="button"
              disabled={typedConfirm.trim() !== "DELETE"}
              onClick={() => {
                void handleDeleteAllArchived();
              }}
              className="min-h-[40px] rounded-xl bg-[#B91C1C] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-40"
            >
              Confirm permanent delete
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmingPurge(false);
                setTypedConfirm("");
              }}
              className="min-h-[40px] rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#525E58]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {isLoading ? (
        <p className="text-sm text-[#525E58]">Loading archive…</p>
      ) : archivedNotes.length === 0 ? (
        <p className="rounded-xl border border-zinc-100 bg-zinc-50/70 px-4 py-3 text-sm text-[#525E58]">
          No archived notes.
        </p>
      ) : (
        <ul className="divide-y divide-zinc-100 rounded-2xl border border-zinc-200/80">
          {archivedNotes.map((note) => (
            <li
              key={note.id}
              className="flex flex-wrap items-center justify-between gap-3 p-3.5"
            >
              <Link
                to={`/note/${note.id}`}
                className="min-w-0 flex-1 hover:text-[#0F523E]"
              >
                <span className="block truncate text-sm font-semibold text-[#111815]">
                  {note.title || "Untitled note"}
                </span>
                <span className="mt-0.5 block text-xs text-[#525E58]">
                  {note.category} · {formatNoteDate(note.createdAt)}
                </span>
              </Link>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    void handleUnarchive(note.id);
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-zinc-200/80 bg-white px-3 py-1.5 text-xs font-semibold text-[#111815] hover:bg-zinc-50"
                >
                  <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Unarchive</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleSoftDelete(note.id);
                  }}
                  aria-label={`Delete ${note.title}`}
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-zinc-200/80 bg-white text-[#525E58] hover:text-[#B91C1C]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
