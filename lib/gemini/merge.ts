import { DEFAULT_CATEGORIES } from "../categories.ts";
import {
  buildMergeRepairInstruction,
  buildMergeSystemInstruction,
} from "../prompts/merge.ts";
import {
  createMergeModelOutputSchema,
  type MergeApiResponse,
} from "../schemas/api.ts";
import type { MergeNoteInput } from "../types.ts";
import { MODEL_TIMEOUT_MS } from "../utils/retry.ts";
import {
  buildStructuredNoteJsonSchema,
  runStructuredJsonWithRepair,
} from "./structured.ts";

function formatMergePrompt(options: {
  notes: MergeNoteInput[];
  instruction?: string;
  includeRawTranscript: boolean;
}): string {
  const sections = options.notes.map((note, index) => {
    const tags = note.tags.length > 0 ? note.tags.join(", ") : "none";
    const body = note.markdown.trim() || "(empty)";
    const rawBlock =
      options.includeRawTranscript &&
      typeof note.rawTranscript === "string" &&
      note.rawTranscript.trim().length > 0
        ? `\nRaw transcript:\n${note.rawTranscript.trim()}`
        : "";

    return `--- Note ${index + 1} ---
Title: ${note.title || "Untitled note"}
Date: ${note.createdAt}
Category: ${note.category || "Personal"}
Tags: ${tags}
Markdown:
${body}${rawBlock}`;
  });

  const userInstruction = options.instruction?.trim()
    ? `Additional merge focus from the user:\n${options.instruction.trim()}\n\n`
    : "";

  return `${userInstruction}Merge these ${options.notes.length} notes:\n\n${sections.join("\n\n")}`;
}

export async function mergeNotesWithGemini(input: {
  notes: MergeNoteInput[];
  instruction?: string;
  includeRawTranscript?: boolean;
  categories?: string[];
  isIntermediateBatch?: boolean;
}): Promise<MergeApiResponse> {
  const sourceNoteIds = input.notes.map((note) => note.id);
  const configuredCategories =
    input.categories && input.categories.length > 0
      ? input.categories
      : [...DEFAULT_CATEGORIES];
  const noteCategories = input.notes
    .map((n) => n.category.trim())
    .filter(Boolean);
  const allowedCategories = Array.from(
    new Set([...configuredCategories, ...noteCategories])
  );

  const result = await runStructuredJsonWithRepair({
    prompt: formatMergePrompt({
      notes: input.notes,
      instruction: input.instruction,
      includeRawTranscript: input.includeRawTranscript === true,
    }),
    systemInstruction: buildMergeSystemInstruction({
      categories: allowedCategories,
      isIntermediateBatch: input.isIntermediateBatch,
    }),
    repairInstruction: buildMergeRepairInstruction(allowedCategories),
    jsonSchema: buildStructuredNoteJsonSchema(allowedCategories, {
      title: "New title reflecting the combined topic.",
      summary: "One-sentence summary of the merged note.",
      markdown:
        "Merged Markdown body with introduction, logical sections, optional Conflicts or open questions, Actions checkboxes, and Sources list.",
    }),
    resultSchema: createMergeModelOutputSchema(allowedCategories),
    timeoutMs: MODEL_TIMEOUT_MS,
    errorCode: "MERGE_FAILED",
    failureMessage: "Merge failed. Your notes are unchanged.",
  });

  return {
    ...result,
    sourceNoteIds,
  };
}
