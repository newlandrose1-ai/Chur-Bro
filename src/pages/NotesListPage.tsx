import {
  AlertTriangle,
  ArrowUpDown,
  Check,
  ChevronRight,
  GitMerge,
  Loader2,
  Mic,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { MAX_MERGE_CHARACTERS } from "@/lib/mergeLimits";
import { filterAndSortNotes } from "@/lib/search";
import type { Note, NoteSortOption, NoteStatus } from "@/lib/types";
import { HighlightText } from "@/src/components/HighlightText";
import { InstallAppCard } from "@/src/components/InstallAppCard";
import { useToast } from "@/src/components/ToastProvider";
import { useDebouncedValue } from "@/src/hooks/useDebouncedValue";
import { useAppSettings, useNotes } from "@/src/hooks/useNotes";
import { formatDateGroupKey, formatNoteTime } from "@/src/utils/formatDate";
import {
  calculateSelectedNotesCharacters,
  mergeSelectedNotes,
} from "@/src/utils/mergeNotes";

const STATUS_LABELS: Record<NoteStatus, string> = {
  draft: "Draft",
  transcribed: "Transcribed",
  polished: "Polished",
  failed: "Failed — tap to retry",
};

interface NoteGroup {
  label: string;
  items: Note[];
}

interface NotesLocationState {
  preselectIds?: string[];
}

export function NotesListPage() {
  const { notes, isLoading } = useNotes();
  const { settings } = useAppSettings();
  const { showToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [searchInput, setSearchInput] = useState("");
  const debouncedQuery = useDebouncedValue(searchInput, 200);
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<NoteSortOption>("newest");

  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [mergeInstruction, setMergeInstruction] = useState("");
  const [showInstructionInput, setShowInstructionInput] = useState(false);
  const [isMerging, setIsMerging] = useState(false);
  const [mergeProgressText, setMergeProgressText] = useState<string | null>(
    null
  );
  const [mergeError, setMergeError] = useState<string | null>(null);
  const handledPreselectRef = useRef(false);

  useEffect(() => {
    const state = location.state as NotesLocationState | null;
    if (!state?.preselectIds || state.preselectIds.length === 0) {
      handledPreselectRef.current = false;
      return;
    }
    if (isLoading || handledPreselectRef.current) return;

    handledPreselectRef.current = true;
    const existingIds = new Set(notes.map((note) => note.id));
    const availableIds = state.preselectIds.filter((id) => existingIds.has(id));

    setIsSelectMode(true);
    setSelectedIds(availableIds);
    setMergeError(null);

    if (availableIds.length < state.preselectIds.length) {
      showToast({
        message: "Some original source notes were deleted; remaining notes selected.",
      });
    }

    navigate(".", { replace: true, state: null });
  }, [isLoading, location.state, navigate, notes, showToast]);

  // Keep selectedIds synced with existing non-deleted notes.
  const activeSelectedIds = useMemo(() => {
    const existing = new Set(notes.map((n) => n.id));
    return selectedIds.filter((id) => existing.has(id));
  }, [notes, selectedIds]);

  const selectedNotes = useMemo(() => {
    const byId = new Map(notes.map((n) => [n.id, n]));
    return activeSelectedIds
      .map((id) => byId.get(id))
      .filter((note): note is Note => note !== undefined);
  }, [activeSelectedIds, notes]);

  const selectedCharCount = useMemo(
    () => calculateSelectedNotesCharacters(selectedNotes, mergeInstruction),
    [selectedNotes, mergeInstruction]
  );

  const exceedsMergeLimit = selectedCharCount > MAX_MERGE_CHARACTERS;

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const note of notes) {
      const seenInNote = new Set<string>();
      for (const rawTag of note.tags) {
        const tag = rawTag.trim().toLowerCase();
        if (!tag || seenInNote.has(tag)) continue;
        seenInNote.add(tag);
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0].localeCompare(b[0], "en-NZ");
    });
  }, [notes]);

  const activeCategory =
    selectedCategory === "All" ||
    settings.categories.includes(selectedCategory)
      ? selectedCategory
      : "All";

  const visibleNotes = useMemo(
    () =>
      filterAndSortNotes(notes, {
        query: debouncedQuery,
        category: activeCategory,
        selectedTags,
        sortBy,
      }),
    [notes, debouncedQuery, activeCategory, selectedTags, sortBy]
  );

  const groupedNotes = useMemo<NoteGroup[]>(() => {
    if (sortBy === "category") {
      const groups: NoteGroup[] = [];
      const indexByLabel = new Map<string, number>();
      for (const note of visibleNotes) {
        const label = note.category || "Uncategorised";
        const idx = indexByLabel.get(label);
        if (idx === undefined) {
          indexByLabel.set(label, groups.length);
          groups.push({ label, items: [note] });
        } else {
          groups[idx].items.push(note);
        }
      }
      return groups;
    }

    if (sortBy === "title") {
      return visibleNotes.length > 0
        ? [{ label: "A–Z", items: visibleNotes }]
        : [];
    }

    const groups: NoteGroup[] = [];
    const indexByLabel = new Map<string, number>();

    for (const note of visibleNotes) {
      const label = formatDateGroupKey(note.createdAt);
      const existingIndex = indexByLabel.get(label);
      if (existingIndex === undefined) {
        indexByLabel.set(label, groups.length);
        groups.push({ label, items: [note] });
      } else {
        groups[existingIndex].items.push(note);
      }
    }
    return groups;
  }, [visibleNotes, sortBy]);

  const toggleTag = (tag: string) => {
    const normalized = tag.trim().toLowerCase();
    setSelectedTags((prev) =>
      prev.includes(normalized)
        ? prev.filter((item) => item !== normalized)
        : [...prev, normalized]
    );
  };

  const toggleNoteSelection = (noteId: string) => {
    if (isMerging) return;
    setMergeError(null);
    setSelectedIds((prev) =>
      prev.includes(noteId)
        ? prev.filter((id) => id !== noteId)
        : [...prev, noteId]
    );
  };

  const enterSelectMode = () => {
    setIsSelectMode(true);
    setMergeError(null);
  };

  const exitSelectMode = () => {
    if (isMerging) return;
    setIsSelectMode(false);
    setSelectedIds([]);
    setMergeInstruction("");
    setShowInstructionInput(false);
    setMergeError(null);
    setMergeProgressText(null);
  };

  const handleSelectAllVisible = () => {
    if (isMerging) return;
    setMergeError(null);
    const visibleIds = visibleNotes.map((n) => n.id);
    const allVisibleSelected =
      visibleIds.length > 0 &&
      visibleIds.every((id) => activeSelectedIds.includes(id));

    if (allVisibleSelected) {
      const visibleSet = new Set(visibleIds);
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleMergeSelected = async () => {
    if (selectedNotes.length < 2 || isMerging) return;
    setIsMerging(true);
    setMergeError(null);
    setMergeProgressText("Merging notes…");

    try {
      const mergedNote = await mergeSelectedNotes(selectedNotes, {
        instruction: mergeInstruction,
        onProgress: (progress) => setMergeProgressText(progress.message),
      });
      setIsSelectMode(false);
      setSelectedIds([]);
      setMergeInstruction("");
      setShowInstructionInput(false);
      setMergeProgressText(null);
      setIsMerging(false);
      navigate(`/note/${mergedNote.id}`);
    } catch (error) {
      setIsMerging(false);
      setMergeProgressText(null);
      // Keep user's selection intact on failure so they can retry or adjust.
      setMergeError(
        error instanceof Error && error.message
          ? error.message
          : "Merge failed. Your notes are unchanged."
      );
    }
  };

  const hasActiveFilters =
    debouncedQuery.trim().length > 0 ||
    activeCategory !== "All" ||
    selectedTags.length > 0;

  const clearFilters = () => {
    setSearchInput("");
    setSelectedCategory("All");
    setSelectedTags([]);
  };

  const mergeButtonLabel =
    selectedNotes.length === 0
      ? "Merge notes"
      : selectedNotes.length === 1
        ? "Merge 1 note"
        : `Merge ${selectedNotes.length} notes`;

  return (
    <section className={`space-y-4 ${isSelectMode ? "pb-36" : ""}`}>
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#111815]">
            Notes
          </h1>
          <p className="mt-1 text-xs text-[#525E58]">
            {isSelectMode
              ? "Tap two or more notes to merge"
              : "Saved on this device"}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {notes.length >= 2 && (
            <button
              type="button"
              disabled={isMerging}
              onClick={isSelectMode ? exitSelectMode : enterSelectMode}
              className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60 ${
                isSelectMode
                  ? "bg-[#111815] text-white"
                  : "border border-zinc-200/80 bg-white text-[#111815] hover:border-zinc-300"
              }`}
            >
              {isSelectMode ? "Cancel" : "Select"}
            </button>
          )}

          <label htmlFor="notes-sort" className="sr-only">
            Sort notes
          </label>
          <div className="relative inline-flex items-center">
            <ArrowUpDown
              className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#525E58]"
              aria-hidden="true"
            />
            <select
              id="notes-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as NoteSortOption)}
              className="min-h-[44px] appearance-none rounded-xl border border-zinc-200/80 bg-white pr-4 pl-8 text-xs font-semibold text-[#111815] transition-colors hover:border-zinc-300 focus:border-[#0F523E] focus:outline-none"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="category">Category</option>
              <option value="title">Title A–Z</option>
            </select>
          </div>
        </div>
      </div>

      <InstallAppCard />

      {/* Search bar */}
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#525E58]"
          aria-hidden="true"
        />
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search titles, transcripts, tags, or places…"
          aria-label="Search notes"
          className="min-h-[44px] w-full rounded-2xl border border-zinc-200/80 bg-white py-2.5 pr-11 pl-10 text-sm text-[#111815] placeholder:text-[#525E58]/70 focus:border-[#0F523E] focus:outline-none"
        />
        {searchInput && (
          <button
            type="button"
            onClick={() => setSearchInput("")}
            aria-label="Clear search"
            className="absolute top-1/2 right-1 flex min-h-[40px] min-w-[40px] -translate-y-1/2 items-center justify-center rounded-xl text-[#525E58] transition-colors hover:text-[#111815]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Category chips */}
      <div
        role="group"
        aria-label="Filter notes by category"
        className="flex gap-1.5 overflow-x-auto pb-1"
      >
        {["All", ...settings.categories].map((category) => {
          const isActive = activeCategory === category;
          return (
            <button
              key={category}
              type="button"
              onClick={() => setSelectedCategory(category)}
              className={`min-h-[44px] rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? "bg-[#0F523E] text-white"
                  : "border border-zinc-200/80 bg-white text-[#525E58] hover:text-[#111815]"
              }`}
            >
              {category}
            </button>
          );
        })}
      </div>

      {/* Multi-select tag filter bar */}
      {tagCounts.length > 0 && (
        <div
          role="group"
          aria-label="Filter notes by tags"
          className="flex flex-wrap items-center gap-1.5"
        >
          {tagCounts.map(([tag, count]) => {
            const active = selectedTags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={active}
                onClick={() => toggleTag(tag)}
                className={`inline-flex min-h-[40px] items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? "bg-[#E8F2EE] text-[#0F523E] ring-1 ring-[#0F523E]/40"
                    : "border border-zinc-200/80 bg-white text-[#525E58] hover:text-[#111815]"
                }`}
              >
                <span>#{tag}</span>
                <span className="font-mono text-[11px] tabular-nums opacity-75">
                  {count}
                </span>
              </button>
            );
          })}
          {selectedTags.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedTags([])}
              className="min-h-[40px] px-2.5 text-xs font-medium text-[#0F523E] hover:underline"
            >
              Clear tags
            </button>
          )}
        </div>
      )}

      {isLoading ? (
        <div className="rounded-2xl border border-zinc-200/80 bg-white p-6 text-sm text-[#525E58]">
          Loading notes…
        </div>
      ) : notes.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200/80 bg-white px-6 py-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E8F2EE] text-[#0F523E]">
            <Mic className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="mx-auto mt-4 max-w-xs text-base font-medium text-[#111815]">
            No notes yet. Tap Record to capture your first thought.
          </p>
          <div className="mt-6 flex justify-center">
            <Link
              to="/record"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0F523E] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0B3F30] active:scale-[0.98]"
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
              <span>Record</span>
            </Link>
          </div>
        </div>
      ) : visibleNotes.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200/80 bg-white px-6 py-8 text-center">
          <p className="text-sm font-medium text-[#111815]">
            No notes match your current search or filters.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="mt-4 inline-flex min-h-[44px] items-center rounded-xl border border-zinc-200/80 bg-white px-4 py-2 text-xs font-semibold text-[#0F523E] hover:bg-zinc-50"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {groupedNotes.map((group) => (
            <div key={group.label} className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold text-[#525E58]">
                  {group.label}
                </h2>
                <span className="font-mono text-[11px] tabular-nums text-[#525E58]">
                  {group.items.length}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {group.items.map((note) => {
                  const isSelected = activeSelectedIds.includes(note.id);
                  const preview =
                    note.summary ||
                    note.markdown ||
                    note.rawTranscript ||
                    note.errorMessage ||
                    "Audio draft saved locally.";

                  const cardBody = (
                    <>
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="line-clamp-2 text-base font-semibold text-[#111815] group-hover:text-[#0F523E]">
                            <HighlightText
                              text={note.title || "Voice draft"}
                              query={debouncedQuery}
                            />
                          </h3>
                          {isSelectMode ? (
                            <span
                              aria-hidden="true"
                              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors ${
                                isSelected
                                  ? "border-[#0F523E] bg-[#0F523E] text-white"
                                  : "border-zinc-300 bg-white"
                              }`}
                            >
                              {isSelected && <Check className="h-3.5 w-3.5" />}
                            </span>
                          ) : (
                            <ChevronRight
                              className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400 transition-transform group-hover:translate-x-0.5"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-[#525E58]">
                          <HighlightText text={preview} query={debouncedQuery} />
                        </p>
                      </div>

                      <div className="mt-3 space-y-2">
                        {note.tags.length > 0 && (
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            {note.tags.map((tag) => {
                              const tagSelected = selectedTags.includes(
                                tag.toLowerCase()
                              );
                              if (isSelectMode) {
                                return (
                                  <span
                                    key={tag}
                                    className="text-xs text-[#525E58]"
                                  >
                                    #{tag}
                                  </span>
                                );
                              }
                              return (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={(event) => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    toggleTag(tag);
                                  }}
                                  className={`text-xs transition-colors ${
                                    tagSelected
                                      ? "font-semibold text-[#0F523E] underline"
                                      : "text-[#525E58] hover:text-[#0F523E]"
                                  }`}
                                >
                                  #{tag}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#525E58]">
                          <span className="rounded-md bg-[#E8F2EE] px-2 py-0.5 text-[11px] font-semibold text-[#0F523E]">
                            {note.category}
                          </span>
                          <span aria-hidden="true">·</span>
                          <time
                            dateTime={note.createdAt}
                            className="tabular-nums"
                          >
                            {formatNoteTime(note.createdAt)}
                          </time>
                          {note.sourceNoteIds && note.sourceNoteIds.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-[#0F523E]">
                                Merged ({note.sourceNoteIds.length})
                              </span>
                            </>
                          )}
                          {note.status !== "polished" && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  note.status === "failed"
                                    ? "font-medium text-[#B91C1C]"
                                    : ""
                                }
                              >
                                {STATUS_LABELS[note.status]}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </>
                  );

                  if (isSelectMode) {
                    return (
                      <button
                        key={note.id}
                        type="button"
                        role="checkbox"
                        aria-checked={isSelected}
                        onClick={() => toggleNoteSelection(note.id)}
                        className={`group flex min-h-[112px] w-full flex-col justify-between rounded-2xl border p-4 text-left transition-colors active:scale-[0.99] ${
                          isSelected
                            ? "border-[#0F523E] bg-[#E8F2EE]/45 ring-1 ring-[#0F523E]"
                            : "border-zinc-200/80 bg-white hover:border-zinc-300"
                        }`}
                      >
                        {cardBody}
                      </button>
                    );
                  }

                  return (
                    <Link
                      key={note.id}
                      to={`/note/${note.id}`}
                      className="group flex min-h-[112px] flex-col justify-between rounded-2xl border border-zinc-200/80 bg-white p-4 transition-colors hover:border-zinc-300 active:scale-[0.99]"
                    >
                      {cardBody}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Sticky merge bar */}
      {isSelectMode && (
        <div
          role="region"
          aria-label="Merge selected notes"
          className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] z-40 border-t border-zinc-200 bg-white/96 shadow-lg backdrop-blur-md"
        >
          <div className="mx-auto max-w-5xl space-y-2.5 px-4 py-3 sm:px-6">
            {exceedsMergeLimit && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                  aria-hidden="true"
                />
                <span>
                  Selected notes total{" "}
                  <strong className="font-mono tabular-nums">
                    {selectedCharCount.toLocaleString("en-NZ")}
                  </strong>{" "}
                  characters (over 40,000). They will be merged in batches.
                </span>
              </div>
            )}

            {mergeError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#B91C1C]"
              >
                {mergeError}
              </div>
            )}

            {showInstructionInput && (
              <div>
                <label htmlFor="merge-instruction-input" className="sr-only">
                  Optional merge focus instruction
                </label>
                <input
                  id="merge-instruction-input"
                  type="text"
                  value={mergeInstruction}
                  onChange={(e) => setMergeInstruction(e.target.value)}
                  disabled={isMerging}
                  maxLength={500}
                  placeholder="Optional focus (e.g. group by timeline and actions)…"
                  className="min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs text-[#111815] placeholder:text-[#525E58]/70 focus:border-[#0F523E] focus:bg-white focus:outline-none"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isMerging || visibleNotes.length === 0}
                  onClick={handleSelectAllVisible}
                  className="min-h-[44px] rounded-xl px-2.5 text-xs font-semibold text-[#0F523E] hover:bg-[#E8F2EE] disabled:opacity-50"
                >
                  {visibleNotes.length > 0 &&
                  visibleNotes.every((n) => activeSelectedIds.includes(n.id))
                    ? "Deselect visible"
                    : "Select visible"}
                </button>
                <button
                  type="button"
                  disabled={isMerging}
                  onClick={() => setShowInstructionInput((prev) => !prev)}
                  aria-expanded={showInstructionInput}
                  aria-label="Toggle optional merge focus"
                  className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
                    showInstructionInput || mergeInstruction.trim().length > 0
                      ? "border-[#0F523E] bg-[#E8F2EE] text-[#0F523E]"
                      : "border-zinc-200 bg-white text-[#525E58] hover:text-[#111815]"
                  }`}
                >
                  <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <button
                type="button"
                disabled={selectedNotes.length < 2 || isMerging}
                onClick={() => {
                  void handleMergeSelected();
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0F523E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0B3F30] disabled:cursor-not-allowed disabled:bg-zinc-200 disabled:text-zinc-500"
              >
                {isMerging ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    <span>{mergeProgressText || "Merging notes…"}</span>
                  </>
                ) : (
                  <>
                    <GitMerge className="h-4 w-4" aria-hidden="true" />
                    <span>{mergeButtonLabel}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
