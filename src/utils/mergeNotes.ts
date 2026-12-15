import { mergeNotesRequest } from "@/lib/api/client";
import { normalizeTags, saveMergedNote } from "@/lib/db/notes";
import { getAppSettings } from "@/lib/db/settings";
import {
  calcMergePayloadCharacters,
  MAX_BATCH_CHARACTERS,
  MAX_MERGE_CHARACTERS,
  MAX_MERGE_LEVELS,
} from "@/lib/mergeLimits";
import type { MergeNoteInput, MergeResponse, Note } from "@/lib/types";

export interface MergeProgress {
  level: number;
  batchIndex: number;
  totalBatches: number;
  message: string;
}

export interface MergeNotesOptions {
  instruction?: string;
  includeRawTranscript?: boolean;
  onProgress?: (progress: MergeProgress) => void;
}

function noteToMergeInput(
  note: Note,
  includeRawTranscript: boolean
): MergeNoteInput {
  return {
    id: note.id,
    title: note.title.trim() || "Untitled note",
    createdAt: note.createdAt,
    category: note.category || "Personal",
    tags: normalizeTags(note.tags),
    markdown: note.markdown,
    ...(includeRawTranscript && note.rawTranscript.trim().length > 0
      ? { rawTranscript: note.rawTranscript }
      : {}),
  };
}

function buildCharacterBatches(
  items: MergeNoteInput[],
  instruction: string | undefined,
  includeRawTranscript: boolean
): MergeNoteInput[][] {
  const batches: MergeNoteInput[][] = [];
  let current: MergeNoteInput[] = [];

  for (const item of items) {
    const candidate = [...current, item];
    const candidateChars = calcMergePayloadCharacters(
      candidate,
      instruction,
      includeRawTranscript
    );

    if (current.length === 0) {
      current = candidate;
      continue;
    }

    if (candidateChars < MAX_BATCH_CHARACTERS) {
      current = candidate;
      continue;
    }

    if (current.length === 1 && candidateChars <= MAX_MERGE_CHARACTERS) {
      current = candidate;
      batches.push(current);
      current = [];
      continue;
    }

    batches.push(current);
    current = [item];
  }

  if (current.length > 0) {
    batches.push(current);
  }

  return batches;
}

export function calculateSelectedNotesCharacters(
  notes: ReadonlyArray<Note>,
  instruction?: string
): number {
  const inputs = notes.map((note) => noteToMergeInput(note, false));
  return calcMergePayloadCharacters(inputs, instruction, false);
}

export async function mergeSelectedNotes(
  selectedNotes: ReadonlyArray<Note>,
  options?: MergeNotesOptions
): Promise<Note> {
  if (selectedNotes.length < 2) {
    throw new Error("Select at least two notes to merge.");
  }

  const includeRawTranscript = options?.includeRawTranscript === true;
  const trimmedInstruction = options?.instruction?.trim() || undefined;
  const settings = await getAppSettings();
  const categories = settings.categories;

  const sortedNotes = [...selectedNotes].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt)
  );
  const originalSourceNoteIds = sortedNotes.map((note) => note.id);

  let currentInputs: MergeNoteInput[] = sortedNotes.map((note) =>
    noteToMergeInput(note, includeRawTranscript)
  );

  const initialChars = calcMergePayloadCharacters(
    currentInputs,
    trimmedInstruction,
    includeRawTranscript
  );

  const mergeIdempotencyKey = crypto.randomUUID();
  let finalResult: MergeResponse | null = null;

  if (initialChars <= MAX_MERGE_CHARACTERS) {
    options?.onProgress?.({
      level: 1,
      batchIndex: 1,
      totalBatches: 1,
      message: "Merging notes…",
    });

    finalResult = await mergeNotesRequest(
      {
        notes: currentInputs,
        instruction: trimmedInstruction,
        includeRawTranscript,
        categories,
        isIntermediateBatch: false,
      },
      { idempotencyKey: mergeIdempotencyKey }
    );
  } else {
    for (let level = 1; level <= MAX_MERGE_LEVELS; level += 1) {
      const levelChars = calcMergePayloadCharacters(
        currentInputs,
        trimmedInstruction,
        includeRawTranscript
      );

      if (levelChars <= MAX_MERGE_CHARACTERS && currentInputs.length >= 2) {
        options?.onProgress?.({
          level,
          batchIndex: 1,
          totalBatches: 1,
          message: "Merging final batch…",
        });
        finalResult = await mergeNotesRequest(
          {
            notes: currentInputs,
            instruction: trimmedInstruction,
            includeRawTranscript,
            categories,
            isIntermediateBatch: false,
          },
          { idempotencyKey: `${mergeIdempotencyKey}:L${level}:final` }
        );
        break;
      }

      if (level === MAX_MERGE_LEVELS) {
        throw new Error(
          "Selected notes remain over 40,000 characters after 3 batch levels. Select fewer notes and try again."
        );
      }

      const batches = buildCharacterBatches(
        currentInputs,
        trimmedInstruction,
        includeRawTranscript
      );

      const multiNoteBatches = batches.filter((batch) => batch.length >= 2);
      if (multiNoteBatches.length === 0) {
        throw new Error(
          "One or more selected notes are too large to batch under 40,000 characters. Your notes are unchanged."
        );
      }

      const nextLevelInputs: MergeNoteInput[] = [];
      let completedMultiBatches = 0;

      for (const batch of batches) {
        if (batch.length === 1) {
          nextLevelInputs.push(batch[0]);
          continue;
        }

        completedMultiBatches += 1;
        options?.onProgress?.({
          level,
          batchIndex: completedMultiBatches,
          totalBatches: multiNoteBatches.length,
          message: `Merging batch ${completedMultiBatches} of ${multiNoteBatches.length}`,
        });

        const mergedBatch = await mergeNotesRequest(
          {
            notes: batch,
            instruction: trimmedInstruction,
            includeRawTranscript,
            categories,
            isIntermediateBatch: true,
          },
          {
            idempotencyKey: `${mergeIdempotencyKey}:L${level}:B${completedMultiBatches}`,
          }
        );

        nextLevelInputs.push({
          id: `batch-${level}-${completedMultiBatches}`,
          title: mergedBatch.title,
          createdAt: batch[batch.length - 1].createdAt,
          category: mergedBatch.category,
          tags: normalizeTags(mergedBatch.tags),
          markdown: mergedBatch.markdown,
        });
      }

      if (nextLevelInputs.length === 1) {
        const lastBatchResult = nextLevelInputs[0];
        finalResult = {
          title: lastBatchResult.title,
          category: lastBatchResult.category,
          tags: lastBatchResult.tags,
          summary:
            lastBatchResult.markdown
              .split("\n")
              .map((line) => line.replace(/^#{1,6}\s+/, "").trim())
              .find(Boolean) ?? lastBatchResult.title,
          markdown: lastBatchResult.markdown,
          sourceNoteIds: originalSourceNoteIds,
        };
        break;
      }

      currentInputs = nextLevelInputs;
    }
  }

  if (!finalResult) {
    throw new Error("Merge failed. Your notes are unchanged.");
  }

  const now = new Date().toISOString();
  const mergedNote: Note = {
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
    title: finalResult.title.trim() || "Merged note",
    category: finalResult.category || "Personal",
    tags: normalizeTags(finalResult.tags),
    rawTranscript: "",
    summary: finalResult.summary.trim(),
    markdown: finalResult.markdown.trim(),
    status: "polished",
    sourceNoteIds: originalSourceNoteIds,
  };

  await saveMergedNote(mergedNote);
  return mergedNote;
}
