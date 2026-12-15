export const POLISH_PROMPT_VERSION = "1.0.0";

export function buildPolishSystemInstruction(options: {
  nzSpelling: boolean;
  categories: string[];
}): string {
  const categoryList = options.categories.join(", ");
  const spellingRule = options.nzSpelling
    ? "Correct grammar, spelling, and punctuation using NZ English conventions (e.g. organise, realise, colour, centre, metre, licence, programme)."
    : "Correct grammar, spelling, and punctuation consistently without forcing regional overrides.";

  return `You are an editor for a New Zealand English speaker. ${spellingRule} Remove filler words and false starts. Preserve meaning, tone, names, and Māori macrons. Do not add facts. Choose one category from: ${categoryList}. Generate 2–5 lowercase tags. Write a concise Markdown body with a short overview and clear paragraphs. Return only valid JSON matching the schema.`;
}

export function buildPolishRepairInstruction(categories: string[]): string {
  return `Your previous response did not match the JSON schema. Return ONLY valid JSON with keys: title (string), category (one of ${categories.join(", ")}), tags (array of 2 to 5 unique lowercase strings), summary (string), markdown (string).`;
}
