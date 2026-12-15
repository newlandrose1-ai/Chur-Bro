import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Check,
  Copy,
  Download,
  GitMerge,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  archiveNote,
  normalizeTags,
  restoreDeletedNote,
  softDeleteNote,
  unarchiveNote,
  updateNoteFields,
} from "@/lib/db/notes";
import {
  formatNoteFilename,
  noteToMarkdown,
  triggerBlobDownload,
} from "@/lib/utils/markdown";
import { ExportPrivacyModal } from "@/src/components/ExportPrivacyModal";
import { SafeMarkdown } from "@/src/components/SafeMarkdown";
import { useToast } from "@/src/components/ToastProvider";
import { useDebouncedValue } from "@/src/hooks/useDebouncedValue";
import {
  useAppSettings,
  useNote,
  useSourceNotes,
} from "@/src/hooks/useNotes";
import { formatNoteDate } from "@/src/utils/formatDate";
import { processVoiceNote, type ProcessingPhase } from "@/src/utils/processNote";

type ViewMode = "polished" | "edit" | "raw";

interface EditableFields {
  title: string;
  category: string;
  tags: string[];
  markdown: string;
}

function fieldsEqual(a: EditableFields, b: EditableFields): boolean {
  return (
    a.title === b.title &&
    a.category === b.category &&
    a.markdown === b.markdown &&
    a.tags.length === b.tags.length &&
    a.tags.every((tag, i) => tag === b.tags[i])
  );
}

export function NoteDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { note, isLoading } = useNote(id);
  const sourceNotes = useSourceNotes(note?.sourceNoteIds);
  const { settings } = useAppSettings();

  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("polished");
  const [copied, setCopied] = useState(false);
  const [includeRawExport, setIncludeRawExport] = useState(false);
  const [showExportNotice, setShowExportNotice] = useState(false);
  const [newTagInput, setNewTagInput] = useState("");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">(
    "idle"
  );
  const [retryingPhase, setRetryingPhase] = useState<ProcessingPhase | null>(
    null
  );
  const [retryError, setRetryError] = useState<string | null>(null);

  const [draftFields, setDraftFields] = useState<EditableFields>({
    title: "",
    category: "Personal",
    tags: [],
    markdown: "",
  });

  const hydratedSignatureRef = useRef<string>("");
  const isDirtyRef = useRef(false);

  useEffect(() => {
    if (!note) return;
    const incoming: EditableFields = {
      title: note.title,
      category: note.category,
      tags: normalizeTags(note.tags),
      markdown: note.markdown,
    };
    const signature = `${note.id}:${note.updatedAt}:${note.status}`;
    if (
      hydratedSignatureRef.current !== signature &&
      (!isDirtyRef.current || note.id !== hydratedSignatureRef.current.split(":")[0])
    ) {
      hydratedSignatureRef.current = signature;
      isDirtyRef.current = false;
      setDraftFields(incoming);
      setSaveState("idle");
    }
  }, [note]);

  const debouncedFields = useDebouncedValue(draftFields, 600);

  useEffect(() => {
    if (!note || !isDirtyRef.current) return;

    const currentSaved: EditableFields = {
      title: note.title,
      category: note.category,
      tags: normalizeTags(note.tags),
      markdown: note.markdown,
    };

    const normalizedNext: EditableFields = {
      title: debouncedFields.title.trim() || "Untitled note",
      category: debouncedFields.category || "Personal",
      tags: normalizeTags(debouncedFields.tags),
      markdown: debouncedFields.markdown,
    };

    if (fieldsEqual(normalizedNext, currentSaved)) {
      isDirtyRef.current = false;
      setSaveState("saved");
      return;
    }

    let cancelled = false;
    setSaveState("saving");
    const updatedAt = new Date().toISOString();

    void updateNoteFields(note.id, {
        title: normalizedNext.title,
        category: normalizedNext.category,
        tags: normalizedNext.tags,
        markdown: normalizedNext.markdown,
        updatedAt,
      })
      .then(() => {
        if (cancelled) return;
        isDirtyRef.current = false;
        hydratedSignatureRef.current = `${note.id}:${updatedAt}:${note.status}`;
        setSaveState("saved");
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedFields, note]);

  useEffect(() => {
    if (!note?.audioBlob) {
      setAudioUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(note.audioBlob);
    setAudioUrl(objectUrl);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [note?.audioBlob]);

  const availableCategories = useMemo(() => {
    if (
      draftFields.category &&
      !settings.categories.includes(draftFields.category)
    ) {
      return [...settings.categories, draftFields.category];
    }
    return settings.categories;
  }, [settings.categories, draftFields.category]);

  const updateDraft = (patch: Partial<EditableFields>) => {
    isDirtyRef.current = true;
    setSaveState("saving");
    setDraftFields((prev) => ({ ...prev, ...patch }));
  };

  const handleAddTag = () => {
    const cleaned = normalizeTags([newTagInput]);
    if (cleaned.length === 0) {
      setNewTagInput("");
      return;
    }
    updateDraft({ tags: normalizeTags([...draftFields.tags, ...cleaned]) });
    setNewTagInput("");
  };

  const handleRemoveTag = (tagToRemove: string) => {
    updateDraft({
      tags: draftFields.tags.filter((tag) => tag !== tagToRemove),
    });
  };

  const buildExportNoteSnapshot = () => {
    if (!note) return null;
    return {
      ...note,
      title: draftFields.title.trim() || note.title || "Untitled note",
      category: draftFields.category || note.category,
      tags: normalizeTags(draftFields.tags),
      markdown: draftFields.markdown,
    };
  };

  const handleCopyMarkdown = async () => {
    const snapshot = buildExportNoteSnapshot();
    if (!snapshot) return;
    const content = noteToMarkdown(snapshot, includeRawExport);
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard write unavailable in this context.
    }
  };

  const handleConfirmDownloadMarkdown = () => {
    setShowExportNotice(false);
    const snapshot = buildExportNoteSnapshot();
    if (!snapshot) return;
    const content = noteToMarkdown(snapshot, includeRawExport);
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    triggerBlobDownload(blob, formatNoteFilename(snapshot));
  };

  const handleRetry = async () => {
    if (!note) return;
    setRetryError(null);
    setRetryingPhase("transcribing");
    try {
      isDirtyRef.current = false;
      await processVoiceNote(note.id, {
        onPhase: (phase) => setRetryingPhase(phase),
      });
      setRetryingPhase(null);
    } catch (error) {
      setRetryingPhase(null);
      setRetryError(
        error instanceof Error
          ? error.message
          : "Retry failed. Your audio draft remains saved on this device."
      );
    }
  };

  const handleArchiveToggle = async () => {
    if (!note) return;
    const targetId = note.id;
    if (note.archivedAt) {
      await unarchiveNote(targetId);
      showToast({
        message: "Note restored from archive",
        actionLabel: "Undo",
        onAction: () => archiveNote(targetId),
      });
    } else {
      await archiveNote(targetId);
      navigate("/");
      showToast({
        message: "Note archived",
        actionLabel: "Undo",
        onAction: () => unarchiveNote(targetId),
      });
    }
  };

  const handleSoftDelete = async () => {
    if (!note) return;
    const targetId = note.id;
    await softDeleteNote(targetId);
    navigate("/");
    showToast({
      message: "Note deleted (kept for 30 days)",
      actionLabel: "Undo",
      onAction: () => restoreDeletedNote(targetId),
    });
  };

  if (isLoading) {
    return (
      <section className="mx-auto max-w-2xl">
        <div className="rounded-2xl border border-zinc-200/80 bg-white p-6 text-sm text-[#525E58]">
          Loading note…
        </div>
      </section>
    );
  }

  if (!note) {
    return (
      <section className="mx-auto max-w-2xl space-y-4">
        <Link
          to="/"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-[#0F523E] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to notes</span>
        </Link>
        <div className="rounded-2xl border border-zinc-200/80 bg-white p-6">
          <h1 className="text-lg font-semibold text-[#111815]">
            Note not found
          </h1>
          <p className="mt-1.5 text-sm text-[#525E58]">
            This note does not exist on this device or may have been deleted.
          </p>
        </div>
      </section>
    );
  }

  const canRetry =
    note.status !== "polished" &&
    (Boolean(note.audioBlob) || Boolean(note.rawTranscript));
  const hasExportableContent = Boolean(
    draftFields.markdown || note.rawTranscript
  );
  const isRetrying =
    retryingPhase === "compressing" ||
    retryingPhase === "uploading" ||
    retryingPhase === "transcribing" ||
    retryingPhase === "polishing";

  return (
    <article className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-[#0F523E] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Notes</span>
        </Link>

        <div className="flex items-center gap-2">
          {saveState !== "idle" && (
            <span
              role="status"
              aria-live="polite"
              className="text-xs font-medium text-[#525E58]"
            >
              {saveState === "saving" ? "Saving…" : "Saved"}
            </span>
          )}

          <button
            type="button"
            onClick={() => {
              void handleArchiveToggle();
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-zinc-200/80 bg-white px-3 py-2 text-xs font-semibold text-[#525E58] transition-colors hover:text-[#111815]"
          >
            {note.archivedAt ? (
              <>
                <ArchiveRestore className="h-4 w-4" aria-hidden="true" />
                <span>Unarchive</span>
              </>
            ) : (
              <>
                <Archive className="h-4 w-4" aria-hidden="true" />
                <span>Archive</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              void handleSoftDelete();
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-zinc-200/80 bg-white px-3 py-2 text-xs font-semibold text-[#525E58] transition-colors hover:text-[#B91C1C]"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Delete</span>
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-zinc-200/80 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#525E58]">
          <time dateTime={note.createdAt} className="tabular-nums">
            {formatNoteDate(note.createdAt)}
          </time>
          <span aria-hidden="true">·</span>
          <span>Saved on this device</span>
          {note.archivedAt && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-amber-800">Archived</span>
            </>
          )}
        </div>

        {/* Editable title */}
        <div className="mt-3">
          <label htmlFor="note-title-input" className="sr-only">
            Note title
          </label>
          <input
            id="note-title-input"
            type="text"
            value={draftFields.title}
            onChange={(e) => updateDraft({ title: e.target.value })}
            placeholder="Untitled note"
            className="w-full rounded-xl border border-transparent bg-transparent px-1 py-1 font-display text-2xl font-bold tracking-tight text-[#111815] transition-colors hover:border-zinc-200 focus:border-[#0F523E] focus:bg-zinc-50/60 focus:outline-none"
          />
        </div>

        {/* Category chips */}
        <div className="mt-4 space-y-1.5">
          <span className="block text-xs font-medium text-[#525E58]">
            Category
          </span>
          <div
            role="group"
            aria-label="Note category"
            className="flex flex-wrap gap-1.5"
          >
            {availableCategories.map((cat) => {
              const active = draftFields.category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateDraft({ category: cat })}
                  className={`min-h-[40px] rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? "bg-[#0F523E] text-white"
                      : "border border-zinc-200/80 bg-white text-[#525E58] hover:text-[#111815]"
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Editable tags */}
        <div className="mt-4 space-y-2">
          <span className="block text-xs font-medium text-[#525E58]">Tags</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {draftFields.tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-zinc-200/80 bg-zinc-50 pr-1.5 pl-2.5 text-xs font-medium text-[#111815]"
              >
                <span>#{tag}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveTag(tag)}
                  aria-label={`Remove tag ${tag}`}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#525E58] transition-colors hover:text-[#B91C1C]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </span>
            ))}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAddTag();
              }}
              className="inline-flex items-center gap-1"
            >
              <input
                type="text"
                value={newTagInput}
                onChange={(e) => setNewTagInput(e.target.value)}
                placeholder="Add tag…"
                aria-label="Add tag"
                className="min-h-[38px] w-28 rounded-xl border border-zinc-200/80 bg-white px-2.5 text-xs text-[#111815] placeholder:text-[#525E58]/70 focus:border-[#0F523E] focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Add tag"
                className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-zinc-200/80 bg-white text-[#0F523E] transition-colors hover:bg-[#E8F2EE]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>

        {note.sourceNoteIds && note.sourceNoteIds.length > 0 && (
          <div className="mt-4 rounded-xl border border-[#0F523E]/20 bg-[#E8F2EE]/45 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0F523E]">
                <GitMerge className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Merged from {note.sourceNoteIds.length}{" "}
                  {note.sourceNoteIds.length === 1 ? "note" : "notes"}
                </span>
              </div>

              <button
                type="button"
                onClick={() =>
                  navigate("/", {
                    state: { preselectIds: note.sourceNoteIds },
                  })
                }
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#0F523E]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F523E] transition-colors hover:bg-[#E8F2EE]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Re-merge</span>
              </button>
            </div>

            <ul className="mt-2.5 space-y-1.5">
              {sourceNotes.map((entry) => (
                <li key={entry.id} className="text-xs">
                  {entry.note ? (
                    <Link
                      to={`/note/${entry.note.id}`}
                      className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-zinc-200/80 bg-white px-3 py-2 text-[#111815] transition-colors hover:border-[#0F523E]/40 hover:text-[#0F523E]"
                    >
                      <span className="truncate font-medium">
                        {entry.note.title || "Untitled note"}
                      </span>
                      <span className="shrink-0 text-[11px] tabular-nums text-[#525E58]">
                        {formatNoteDate(entry.note.createdAt)}
                      </span>
                    </Link>
                  ) : (
                    <div className="flex min-h-[40px] items-center rounded-xl border border-dashed border-zinc-200 bg-white/70 px-3 py-2 text-[#525E58]">
                      Original note deleted
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {(note.status === "failed" || canRetry) && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <p className="text-xs leading-relaxed text-amber-950">
              {isRetrying
                ? retryingPhase === "polishing"
                  ? "Polishing transcript into Markdown…"
                  : retryingPhase === "compressing"
                    ? "Compressing saved audio…"
                    : retryingPhase === "uploading"
                      ? "Uploading saved audio…"
                      : "Transcribing saved audio…"
                : retryError ||
                  note.errorMessage ||
                  "This draft has not been polished yet. Your audio is safely stored on this device."}
            </p>
            <button
              type="button"
              disabled={isRetrying}
              onClick={() => {
                void handleRetry();
              }}
              className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0F523E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0B3F30] disabled:opacity-60"
            >
              {isRetrying ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isRetrying ? "Processing…" : "Retry"}</span>
            </button>
          </div>
        )}

        {audioUrl && (
          <div className="mt-5">
            <p className="mb-1.5 text-xs font-medium text-[#525E58]">
              Recorded audio
            </p>
            <audio controls src={audioUrl} className="w-full" />
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-4">
          <div
            role="group"
            aria-label="Note view mode"
            className="inline-flex rounded-xl bg-zinc-100 p-1"
          >
            <button
              type="button"
              onClick={() => setViewMode("polished")}
              className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === "polished"
                  ? "bg-white text-[#111815] shadow-xs"
                  : "text-[#525E58] hover:text-[#111815]"
              }`}
            >
              Polished
            </button>
            <button
              type="button"
              onClick={() => setViewMode("edit")}
              className={`inline-flex min-h-[38px] items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === "edit"
                  ? "bg-white text-[#111815] shadow-xs"
                  : "text-[#525E58] hover:text-[#111815]"
              }`}
            >
              <Pencil className="h-3 w-3" aria-hidden="true" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("raw")}
              className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === "raw"
                  ? "bg-white text-[#111815] shadow-xs"
                  : "text-[#525E58] hover:text-[#111815]"
              }`}
            >
              Raw
            </button>
          </div>

          {hasExportableContent && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl px-2 text-xs text-[#525E58]">
                <input
                  type="checkbox"
                  checked={includeRawExport}
                  onChange={(e) => setIncludeRawExport(e.target.checked)}
                  className="h-4 w-4 rounded border-zinc-300 accent-[#0F523E]"
                />
                <span>Include raw transcript</span>
              </label>

              <button
                type="button"
                onClick={() => {
                  void handleCopyMarkdown();
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-zinc-200/80 bg-white px-3.5 py-2 text-xs font-semibold text-[#111815] transition-colors hover:bg-zinc-50 whitespace-nowrap"
              >
                {copied ? (
                  <Check
                    className="h-3.5 w-3.5 text-[#0F523E]"
                    aria-hidden="true"
                  />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{copied ? "Copied" : "Copy Markdown"}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowExportNotice(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-zinc-200/80 bg-white px-3.5 py-2 text-xs font-semibold text-[#111815] transition-colors hover:bg-zinc-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download .md</span>
              </button>
            </div>
          )}
        </div>

        <div className="mt-5 border-t border-zinc-100 pt-5">
          {viewMode === "polished" ? (
            draftFields.markdown ? (
              <SafeMarkdown content={draftFields.markdown} />
            ) : (
              <p className="text-sm leading-relaxed text-[#525E58]">
                No polished Markdown yet. Switch to Edit to write Markdown, or
                use Retry above.
              </p>
            )
          ) : viewMode === "edit" ? (
            <div className="space-y-2">
              <label
                htmlFor="note-markdown-editor"
                className="block text-xs font-medium text-[#525E58]"
              >
                Markdown body (autosaves after 600 ms)
              </label>
              <textarea
                id="note-markdown-editor"
                rows={12}
                value={draftFields.markdown}
                onChange={(e) => updateDraft({ markdown: e.target.value })}
                placeholder="Write or edit Markdown…"
                className="w-full rounded-2xl border border-zinc-200 bg-zinc-50/40 p-3.5 font-mono text-sm leading-relaxed text-[#111815] focus:border-[#0F523E] focus:bg-white focus:outline-none"
              />
            </div>
          ) : note.rawTranscript ? (
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#525E58]">
                Original transcript (read-only)
              </p>
              <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-[#525E58]">
                {note.rawTranscript}
              </p>
            </div>
          ) : (
            <p className="text-sm leading-relaxed text-[#525E58]">
              No raw transcript recorded yet.
            </p>
          )}
        </div>
      </div>

      <ExportPrivacyModal
        open={showExportNotice}
        title="Download Markdown note"
        description="Includes YAML frontmatter and note text only. Audio is never exported."
        confirmLabel="Download .md"
        onCancel={() => setShowExportNotice(false)}
        onConfirm={handleConfirmDownloadMarkdown}
      />
    </article>
  );
}
