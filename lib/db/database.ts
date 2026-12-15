import Dexie, { type Table, type Transaction } from "dexie";
import {
  DEFAULT_CATEGORIES,
  DEFAULT_CATEGORY,
  DEFAULT_CUSTOM_VOCABULARY,
} from "../categories";
import type {
  AppSettings,
  Note,
  SettingRecord,
  StorageMetaRecord,
  StoredBenchmarkCase,
} from "../types";

export const CURRENT_DB_VERSION = 4;

export function normalizeLegacyV1Note(raw: Record<string, unknown>): Note {
  const now = new Date().toISOString();
  const createdAt =
    typeof raw.createdAt === "string" && raw.createdAt.trim()
      ? raw.createdAt
      : now;
  const updatedAt =
    typeof raw.updatedAt === "string" && raw.updatedAt.trim()
      ? raw.updatedAt
      : createdAt;

  const rawTags = Array.isArray(raw.tags) ? raw.tags : [];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const item of rawTags) {
    if (typeof item !== "string") continue;
    const cleaned = item.trim().toLowerCase().replace(/^#+/, "");
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    tags.push(cleaned);
  }

  const rawStatus = raw.status;
  const status: Note["status"] =
    rawStatus === "draft" ||
    rawStatus === "transcribed" ||
    rawStatus === "polished" ||
    rawStatus === "failed"
      ? rawStatus
      : "draft";

  const category =
    typeof raw.category === "string" && raw.category.trim()
      ? raw.category.trim()
      : DEFAULT_CATEGORY;

  return {
    id:
      typeof raw.id === "string" && raw.id.trim()
        ? raw.id
        : crypto.randomUUID(),
    createdAt,
    updatedAt,
    title: typeof raw.title === "string" ? raw.title : "Untitled note",
    category,
    tags,
    rawTranscript:
      typeof raw.rawTranscript === "string" ? raw.rawTranscript : "",
    summary: typeof raw.summary === "string" ? raw.summary : undefined,
    markdown: typeof raw.markdown === "string" ? raw.markdown : "",
    status,
    audioBlob: raw.audioBlob instanceof Blob ? raw.audioBlob : undefined,
    errorMessage:
      typeof raw.errorMessage === "string" ? raw.errorMessage : undefined,
    archivedAt: typeof raw.archivedAt === "string" ? raw.archivedAt : undefined,
    deletedAt: typeof raw.deletedAt === "string" ? raw.deletedAt : undefined,
    sourceNoteIds: Array.isArray(raw.sourceNoteIds)
      ? raw.sourceNoteIds.filter((s): s is string => typeof s === "string")
      : undefined,
    retryCount:
      typeof raw.retryCount === "number" && raw.retryCount >= 0
        ? raw.retryCount
        : undefined,
    retryAt: typeof raw.retryAt === "string" ? raw.retryAt : undefined,
  };
}

function buildMigrationDefaultSettings(): AppSettings {
  return {
    categories: [...DEFAULT_CATEGORIES],
    customVocabulary: [...DEFAULT_CUSTOM_VOCABULARY],
    nzSpelling: true,
    retainAudio: false,
  };
}

export async function runSchemaV4Migration(
  tx: Transaction,
  defaultSettings: AppSettings = buildMigrationDefaultSettings()
): Promise<void> {
  await tx
    .table("notes")
    .toCollection()
    .modify((record: Record<string, unknown>) => {
      const normalized = normalizeLegacyV1Note(record);
      Object.assign(record, normalized);
    });

  const settingsTable = tx.table("settings");
  const existingSettings = await settingsTable.get("app");
  if (!existingSettings) {
    await settingsTable.put({ key: "app", value: defaultSettings });
  }
}

class KoreroDB extends Dexie {
  notes!: Table<Note, string>;
  settings!: Table<SettingRecord, string>;
  benchmarks!: Table<StoredBenchmarkCase, string>;
  storageMeta!: Table<StorageMetaRecord, string>;

  constructor() {
    super("korero-notes");
    this.version(1).stores({
      notes: "id, createdAt, category, status, *tags",
    });
    this.version(2).stores({
      notes: "id, createdAt, category, status, *tags",
      settings: "key",
    });
    this.version(3).stores({
      notes: "id, createdAt, category, status, *tags",
      settings: "key",
      benchmarks: "id, createdAt",
    });
    this.version(4)
      .stores({
        notes: "id, createdAt, updatedAt, category, status, *tags",
        settings: "key",
        benchmarks: "id, createdAt",
        storageMeta: "key",
      })
      .upgrade((tx) => runSchemaV4Migration(tx));
  }
}

export const db = new KoreroDB();
