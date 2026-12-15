import { z } from "zod";

export const NoteStatusSchema = z.enum([
  "draft",
  "transcribed",
  "polished",
  "failed",
]);

export const NoteSchema = z.object({
  id: z.string().min(1),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  title: z.string(),
  category: z.string().min(1),
  tags: z.array(z.string()),
  rawTranscript: z.string(),
  summary: z.string().optional(),
  markdown: z.string(),
  status: NoteStatusSchema,
  errorMessage: z.string().optional(),
  archivedAt: z.string().optional(),
  deletedAt: z.string().optional(),
  sourceNoteIds: z.array(z.string()).optional(),
  retryCount: z.number().int().min(0).optional(),
  retryAt: z.string().optional(),
});

export const AppSettingsSchema = z.object({
  categories: z.array(z.string().trim().min(1).max(32)).min(1),
  customVocabulary: z.array(z.string().trim().min(1).max(80)).max(1000),
  nzSpelling: z.boolean(),
  retainAudio: z.boolean(),
});

export const NormalizedTagsSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1)
      .max(40)
      .transform((tag) => tag.toLowerCase().replace(/^#+/, ""))
  )
  .transform((tags) => Array.from(new Set(tags)))
  .refine((tags) => tags.length >= 2 && tags.length <= 5, {
    message: "Must include between 2 and 5 unique tags.",
  });
