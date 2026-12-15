import { ArrowDown, ArrowUp, Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import {
  addCategory,
  deleteCategoryIfEmpty,
  moveNotesAndDeleteCategory,
  renameCategory,
  reorderCategories,
} from "@/lib/db/settings";
import { useCategoryCounts } from "@/src/hooks/useNotes";

interface CategoryManagerProps {
  categories: string[];
}

export function CategoryManager({ categories }: CategoryManagerProps) {
  const counts = useCategoryCounts();
  const [newCategoryName, setNewCategoryName] = useState("");
  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [movingCategory, setMovingCategory] = useState<string | null>(null);
  const [targetCategory, setTargetCategory] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleAdd = async () => {
    setErrorMessage(null);
    try {
      await addCategory(newCategoryName);
      setNewCategoryName("");
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Could not add category."
      );
    }
  };

  const startRename = (cat: string) => {
    setErrorMessage(null);
    setMovingCategory(null);
    setEditingCategory(cat);
    setRenameDraft(cat);
  };

  const handleRenameSubmit = async (oldName: string) => {
    setErrorMessage(null);
    if (renameDraft.trim() === oldName) {
      setEditingCategory(null);
      return;
    }
    try {
      await renameCategory(oldName, renameDraft);
      setEditingCategory(null);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Could not rename category."
      );
    }
  };

  const handleMoveOrder = async (index: number, delta: -1 | 1) => {
    setErrorMessage(null);
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= categories.length) return;
    const copy = [...categories];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIndex, 0, moved);
    await reorderCategories(copy);
  };

  const handleDeleteClick = async (cat: string) => {
    setErrorMessage(null);
    const noteCount = counts[cat] ?? 0;

    if (categories.length <= 1) {
      setErrorMessage("At least one category must remain.");
      return;
    }

    if (noteCount > 0) {
      const otherCategories = categories.filter((c) => c !== cat);
      setMovingCategory(cat);
      setTargetCategory(otherCategories[0] ?? "");
      return;
    }

    try {
      await deleteCategoryIfEmpty(cat);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Could not delete category."
      );
    }
  };

  const handleConfirmMoveAndDelete = async () => {
    if (!movingCategory || !targetCategory) return;
    setErrorMessage(null);
    try {
      await moveNotesAndDeleteCategory(movingCategory, targetCategory);
      setMovingCategory(null);
      setTargetCategory("");
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Could not move notes to another category."
      );
    }
  };

  return (
    <div className="space-y-4 p-5">
      <div>
        <h2 className="text-base font-semibold text-[#111815]">Categories</h2>
        <p className="mt-1 text-sm text-[#525E58]">
          Add, rename, or reorder categories. Categories with notes cannot be
          deleted directly.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleAdd();
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          value={newCategoryName}
          onChange={(e) => setNewCategoryName(e.target.value)}
          placeholder="New category name…"
          aria-label="New category name"
          maxLength={32}
          className="min-h-[44px] flex-1 rounded-xl border border-zinc-200 bg-white px-3.5 text-sm text-[#111815] placeholder:text-[#525E58]/70 focus:border-[#0F523E] focus:outline-none"
        />
        <button
          type="submit"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#0F523E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0B3F30] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add</span>
        </button>
      </form>

      {errorMessage && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#B91C1C]"
        >
          {errorMessage}
        </p>
      )}

      <ul className="divide-y divide-zinc-100 rounded-2xl border border-zinc-200/80">
        {categories.map((cat, index) => {
          const noteCount = counts[cat] ?? 0;
          const isEditing = editingCategory === cat;
          const isMoving = movingCategory === cat;

          return (
            <li key={cat} className="p-3">
              <div className="flex items-center justify-between gap-2">
                {isEditing ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleRenameSubmit(cat);
                    }}
                    className="flex flex-1 items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      aria-label={`Rename ${cat}`}
                      maxLength={32}
                      className="min-h-[40px] flex-1 rounded-xl border border-[#0F523E] bg-white px-3 text-sm text-[#111815] focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Save category name"
                      className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-[#0F523E] text-white"
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingCategory(null)}
                      aria-label="Cancel rename"
                      className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-zinc-200 text-[#525E58]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </form>
                ) : (
                  <>
                    <div className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-[#111815]">
                        {cat}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[#525E58]">
                        {noteCount} {noteCount === 1 ? "note" : "notes"}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => {
                          void handleMoveOrder(index, -1);
                        }}
                        aria-label={`Move ${cat} up`}
                        className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#525E58] transition-colors hover:bg-zinc-100 disabled:opacity-35"
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={index === categories.length - 1}
                        onClick={() => {
                          void handleMoveOrder(index, 1);
                        }}
                        aria-label={`Move ${cat} down`}
                        className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#525E58] transition-colors hover:bg-zinc-100 disabled:opacity-35"
                      >
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => startRename(cat)}
                        aria-label={`Rename ${cat}`}
                        className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#525E58] transition-colors hover:bg-zinc-100 hover:text-[#111815]"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={categories.length <= 1}
                        onClick={() => {
                          void handleDeleteClick(cat);
                        }}
                        aria-label={`Delete ${cat}`}
                        className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#525E58] transition-colors hover:bg-red-50 hover:text-[#B91C1C] disabled:opacity-35"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </>
                )}
              </div>

              {isMoving && (
                <div className="mt-3 space-y-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <p className="text-xs leading-relaxed text-amber-950">
                    <strong>{cat}</strong> has {noteCount}{" "}
                    {noteCount === 1 ? "note" : "notes"}. Move notes to another
                    category before removing it:
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Move notes from ${cat} to`}
                      value={targetCategory}
                      onChange={(e) => setTargetCategory(e.target.value)}
                      className="min-h-[40px] flex-1 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-medium text-[#111815]"
                    >
                      {categories
                        .filter((option) => option !== cat)
                        .map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        void handleConfirmMoveAndDelete();
                      }}
                      className="min-h-[40px] rounded-xl bg-[#0F523E] px-3 py-2 text-xs font-semibold text-white whitespace-nowrap"
                    >
                      Move notes to another category
                    </button>
                    <button
                      type="button"
                      onClick={() => setMovingCategory(null)}
                      className="min-h-[40px] rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-[#525E58]"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
