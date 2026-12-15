export const MERGE_PROMPT_VERSION = "1.0.0";

export const MERGE_SYSTEM_INSTRUCTION = `You are merging several personal voice notes into one coherent document for a New Zealand English speaker.

Goals:
1. Create a new title that reflects the combined topic.
2. Write a short introduction explaining what the merged note covers.
3. Reorganise the content into logical sections with clear headings.
4. Remove duplication and repeated points.
5. Preserve every unique fact, name, date, and decision.
6. If notes contradict each other, note the contradiction in a 'Conflicts or open questions' section rather than guessing.
7. Put any next steps or tasks in an 'Actions' section using unchecked checkboxes (- [ ]).
8. Add a 'Sources' section at the end listing the original note titles and dates.
9. Use New Zealand English spelling and keep Māori words and macrons accurate.
10. Do not invent facts that were not in the source notes.

Return JSON only matching the requested schema.`;

export function buildMergeSystemInstruction(options: {
  categories: string[];
  isIntermediateBatch?: boolean;
}): string {
  const categoryList = options.categories.join(", ");
  const batchNote = options.isIntermediateBatch
    ? " This is an intermediate batch merge that will be combined with other batches next, so keep all unique facts, dates, contradictions, actions, and source titles/dates intact without dropping details."
    : "";

  return `${MERGE_SYSTEM_INSTRUCTION}

Metadata rules:
- Choose one category from: ${categoryList}.
- Generate 2–5 lowercase tags.
- Write a concise one-sentence summary.${batchNote}`;
}

export function buildMergeRepairInstruction(categories: string[]): string {
  return `Your previous response did not match the required JSON schema. Return ONLY valid JSON with keys: title (string), category (one of ${categories.join(", ")}), tags (array of 2 to 5 unique lowercase strings), summary (string), markdown (string).`;
}
