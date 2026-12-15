import type { Note, NoteSortOption } from "./types";

export function filterAndSortNotes(
  notes: Note[],
  options: {
    query: string;
    category: string;
    selectedTags: string[];
    sortBy: NoteSortOption;
  }
): Note[] {
  const term = options.query.trim().toLowerCase();

  const filtered = notes.filter((note) => {
    if (options.category !== "All" && note.category !== options.category) {
      return false;
    }

    if (options.selectedTags.length > 0) {
      const noteTagSet = new Set(note.tags.map((t) => t.toLowerCase()));
      const hasAllTags = options.selectedTags.every((tag) =>
        noteTagSet.has(tag.toLowerCase())
      );
      if (!hasAllTags) {
        return false;
      }
    }

    if (term) {
      const haystack = [
        note.title,
        note.markdown,
        note.rawTranscript,
        note.category,
        ...note.tags,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(term)) {
        return false;
      }
    }

    return true;
  });

  const sorted = [...filtered];
  switch (options.sortBy) {
    case "oldest":
      sorted.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      break;
    case "category":
      sorted.sort((a, b) => {
        const catDiff = a.category.localeCompare(b.category, "en-NZ");
        if (catDiff !== 0) return catDiff;
        return b.createdAt.localeCompare(a.createdAt);
      });
      break;
    case "title":
      sorted.sort((a, b) => {
        const titleA = (a.title || "Voice draft").trim();
        const titleB = (b.title || "Voice draft").trim();
        const titleDiff = titleA.localeCompare(titleB, "en-NZ", {
          sensitivity: "base",
        });
        if (titleDiff !== 0) return titleDiff;
        return b.createdAt.localeCompare(a.createdAt);
      });
      break;
    case "newest":
    default:
      sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      break;
  }

  return sorted;
}
