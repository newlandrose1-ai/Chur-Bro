import { z } from "zod";
import { NoteStatusSchema } from "./note";

export const CURRENT_BACKUP_VERSION = 1;

export const BackupNoteSchema = z.object({
  id: z.string().trim().min(1),
  createdAt: z.string().trim().min(1),
  updatedAt: z.string().trim().min(1),
  title: z.string(),
  category: z.string().trim().min(1),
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
  idempotencyKey: z.string().optional(),
});

export type BackupNote = z.infer<typeof BackupNoteSchema>;

export const BackupSettingsSchema = z.object({
  categories: z.array(z.string().trim().min(1).max(32)).min(1).optional(),
  customVocabulary: z
    .array(z.string().trim().min(1).max(80))
    .max(1000)
    .optional(),
  nzSpelling: z.boolean().optional(),
  retainAudio: z.boolean().optional(),
});

export type BackupSettings = z.infer<typeof BackupSettingsSchema>;

export const BackupManifestSchema = z.object({
  version: z.number().int(),
  exportedAt: z.string().trim().min(1),
  appName: z.string().optional(),
  appVersion: z.string().optional(),
  noteCount: z.number().int().nonnegative().optional(),
  categoryCount: z.number().int().nonnegative().optional(),
  estimatedBytes: z.number().nonnegative().optional(),
  files: z.array(z.string()).optional(),
});

export const BackupPayloadSchema = z.object({
  version: z.literal(CURRENT_BACKUP_VERSION),
  exportedAt: z
    .string()
    .trim()
    .min(1)
    .refine((value) => !Number.isNaN(Date.parse(value)), {
      message: "Backup exportedAt must be a valid ISO timestamp.",
    }),
  notes: z.array(BackupNoteSchema),
  settings: BackupSettingsSchema,
});

export type BackupPayload = z.infer<typeof BackupPayloadSchema>;
