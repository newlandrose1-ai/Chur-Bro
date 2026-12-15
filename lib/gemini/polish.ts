import { DEFAULT_CATEGORIES } from "../categories.ts";
import {
  buildPolishRepairInstruction,
  buildPolishSystemInstruction,
} from "../prompts/polish.ts";
import {
  createPolishModelOutputSchema,
  type PolishApiResponse,
} from "../schemas/api.ts";
import { MODEL_TIMEOUT_MS } from "../utils/retry.ts";
import {
  buildStructuredNoteJsonSchema,
  runStructuredJsonWithRepair,
} from "./structured.ts";

export async function polishTranscript(input: {
  transcript: string;
  categoryHint?: string;
  nzSpelling?: boolean;
  categories?: string[];
}): Promise<PolishApiResponse> {
  const categories =
    input.categories && input.categories.length > 0
      ? input.categories
      : [...DEFAULT_CATEGORIES];
  const nzSpelling = input.nzSpelling ?? true;

  const basePrompt = input.categoryHint
    ? `Preferred category hint (use if appropriate): ${input.categoryHint}\n\nTranscript:\n${input.transcript}`
    : `Transcript:\n${input.transcript}`;

  return runStructuredJsonWithRepair({
    prompt: basePrompt,
    systemInstruction: buildPolishSystemInstruction({ nzSpelling, categories }),
    repairInstruction: buildPolishRepairInstruction(categories),
    jsonSchema: buildStructuredNoteJsonSchema(categories, {
      title: "Short note title.",
      summary: "One-sentence summary of the note.",
      markdown:
        "Concise Markdown body with a short overview and clear paragraphs.",
    }),
    resultSchema: createPolishModelOutputSchema(categories),
    timeoutMs: MODEL_TIMEOUT_MS,
    errorCode: "POLISH_FAILED",
    failureMessage:
      "Unable to format transcript into a structured note. Please retry.",
  });
}
