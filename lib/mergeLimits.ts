import type { MergeNoteInput } from "./types.ts";

export const MAX_MERGE_CHARACTERS = 40_000;
export const MAX_BATCH_CHARACTERS = 30_000;
export const MAX_MERGE_LEVELS = 3;

export function calcNoteMergeCharacters(
  note: Pick<
    MergeNoteInput,
    "title" | "createdAt" | "category" | "tags" | "markdown" | "rawTranscript"
  >,
  includeRawTranscript = false
): number {
  const tagsLength = note.tags.join(",").length;
  const rawLength =
    includeRawTranscript && typeof note.rawTranscript === "string"
      ? note.rawTranscript.length
      : 0;

  return (
    note.title.length +
    note.createdAt.length +
    note.category.length +
    tagsLength +
    note.markdown.length +
    rawLength
  );
}

export function calcMergePayloadCharacters(
  notes: ReadonlyArray<
    Pick<
      MergeNoteInput,
      "title" | "createdAt" | "category" | "tags" | "markdown" | "rawTranscript"
    >
  >,
  instruction?: string,
  includeRawTranscript = false
): number {
  let total = instruction ? instruction.trim().length : 0;
  for (const note of notes) {
    total += calcNoteMergeCharacters(note, includeRawTranscript);
  }
  return total;
}
