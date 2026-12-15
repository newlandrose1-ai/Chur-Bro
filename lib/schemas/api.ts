import { z } from "zod";
import { MAX_MERGE_CHARACTERS } from "../mergeLimits.ts";
import { NormalizedTagsSchema } from "./note.ts";

export const CustomVocabularySchema = z
  .array(z.string().trim().min(1).max(80))
  .max(1000);

export const TranscribeMetadataSchema = z.object({
  durationSeconds: z
    .union([z.string(), z.number()])
    .optional()
    .transform((rawValue) => {
      if (typeof rawValue !== "string" && typeof rawValue !== "number") {
        return 0;
      }
      const parsed = Number(rawValue);
      if (!Number.isFinite(parsed) || parsed < 0) {
        return 0;
      }
      return Math.round(parsed * 10) / 10;
    }),
  customVocabulary: z
    .unknown()
    .optional()
    .transform((rawValue): string[] | undefined => {
      if (typeof rawValue !== "string" || !rawValue.trim()) {
        return undefined;
      }
      try {
        const parsed: unknown = JSON.parse(rawValue);
        const validated = CustomVocabularySchema.safeParse(parsed);
        return validated.success ? validated.data : undefined;
      } catch {
        return undefined;
      }
    }),
});

export const TranscribeResponseSchema = z.object({
  transcript: z.string(),
  detectedLanguage: z.string().optional(),
  durationSeconds: z.number().optional(),
});

export type TranscribeApiResponse = z.infer<typeof TranscribeResponseSchema>;

export const PolishRequestSchema = z.object({
  transcript: z.string().trim().min(1).max(100_000),
  categoryHint: z.string().trim().max(40).optional(),
  nzSpelling: z.boolean().optional(),
  categories: z
    .array(z.string().trim().min(1).max(32))
    .min(1)
    .max(30)
    .optional(),
});

export type PolishRequestBody = z.infer<typeof PolishRequestSchema>;

export const PolishResponseSchema = z.object({
  title: z.string().trim().min(1).max(140),
  category: z.string().trim().min(1),
  tags: NormalizedTagsSchema,
  summary: z.string().trim().min(1).max(600),
  markdown: z.string().trim().min(1),
});

export type PolishApiResponse = z.infer<typeof PolishResponseSchema>;

export function createPolishModelOutputSchema(allowedCategories: string[]) {
  const categorySet = new Set(allowedCategories);
  return PolishResponseSchema.extend({
    category: z
      .string()
      .trim()
      .refine((value) => categorySet.has(value), {
        message: "Category must match one of the configured categories.",
      }),
  });
}

export const MergeNoteInputSchema = z.object({
  id: z.string().trim().min(1).max(120),
  title: z.string().trim().max(200),
  createdAt: z.string().trim().min(1).max(64),
  category: z.string().trim().min(1).max(60),
  tags: z.array(z.string().trim().max(40)).max(30),
  markdown: z.string().max(MAX_MERGE_CHARACTERS),
  rawTranscript: z.string().max(MAX_MERGE_CHARACTERS).optional(),
});

export const MergeRequestSchema = z.object({
  notes: z.array(MergeNoteInputSchema),
  instruction: z.string().trim().max(2_000).optional(),
  includeRawTranscript: z.boolean().optional(),
  categories: z
    .array(z.string().trim().min(1).max(32))
    .min(1)
    .max(30)
    .optional(),
  isIntermediateBatch: z.boolean().optional(),
});

export type MergeRequestBody = z.infer<typeof MergeRequestSchema>;

export const MergeModelOutputSchema = z.object({
  title: z.string().trim().min(1).max(160),
  category: z.string().trim().min(1),
  tags: NormalizedTagsSchema,
  summary: z.string().trim().min(1).max(600),
  markdown: z.string().trim().min(1),
});

export function createMergeModelOutputSchema(allowedCategories: string[]) {
  const categorySet = new Set(allowedCategories);
  return MergeModelOutputSchema.extend({
    category: z
      .string()
      .trim()
      .refine((value) => categorySet.has(value), {
        message: "Category must match one of the configured categories.",
      }),
  });
}

export const MergeResponseSchema = MergeModelOutputSchema.extend({
  sourceNoteIds: z.array(z.string().min(1)),
});

export type MergeApiResponse = z.infer<typeof MergeResponseSchema>;

export const ApiErrorPayloadSchema = z.object({
  error: z.string().trim().min(1),
  code: z.string().trim().min(1).optional(),
});

export const LabProfileSchema = z.enum(["en-AU", "en-GB", "auto"]);

export const LabTranscribeMetadataSchema = z.object({
  profile: LabProfileSchema,
  customVocabulary: z
    .unknown()
    .optional()
    .transform((rawValue): string[] | undefined => {
      if (typeof rawValue !== "string" || !rawValue.trim()) {
        return undefined;
      }
      try {
        const parsed: unknown = JSON.parse(rawValue);
        const validated = CustomVocabularySchema.safeParse(parsed);
        return validated.success ? validated.data : undefined;
      } catch {
        return undefined;
      }
    }),
});

export const LabTranscribeResponseSchema = z.object({
  profile: LabProfileSchema,
  transcript: z.string(),
  detectedLanguage: z.string().optional(),
  durationMs: z.number().nonnegative(),
});

export type LabTranscribeApiResponse = z.infer<
  typeof LabTranscribeResponseSchema
>;

export const LabConfigResponseSchema = z.object({
  defaultProfile: z.string().trim().min(1),
  envValue: z.string().trim().min(1),
});

export type LabConfigApiResponse = z.infer<typeof LabConfigResponseSchema>;

export const LabPromoteRequestSchema = z.object({
  profile: LabProfileSchema,
  confirm: z.literal(true),
});

export type LabPromoteRequestBody = z.infer<typeof LabPromoteRequestSchema>;

export const LabPromoteResponseSchema = z.object({
  defaultProfile: LabProfileSchema,
  envValue: z.string().trim().min(1),
  persistedToEnvFile: z.boolean(),
});

export type LabPromoteApiResponse = z.infer<typeof LabPromoteResponseSchema>;
