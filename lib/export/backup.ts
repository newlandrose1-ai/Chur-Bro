import { strFromU8, strToU8, unzip, zip, type Zippable } from "fflate";
import {
  type BackupNote,
  type BackupPayload,
  BackupManifestSchema,
  BackupPayloadSchema,
  CURRENT_BACKUP_VERSION,
} from "../schemas/backup";
import type { AppSettings, Note } from "../types";
import { formatLocalDatePrefix } from "../utils/markdown";

export interface BackupPreview {
  noteCount: number;
  categoryCount: number;
  sizeBytes: number;
  formattedSize: string;
  exportedAt: string;
  summaryText: string;
}

export interface ValidatedBackup {
  payload: BackupPayload;
  preview: BackupPreview;
}

function zipAsync(files: Zippable): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    zip(files, { level: 6 }, (err, data) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(data);
    });
  });
}

function unzipAsync(bytes: Uint8Array): Promise<Record<string, Uint8Array>> {
  return new Promise((resolve, reject) => {
    unzip(bytes, (err, data) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(data);
    });
  });
}

export function formatBackupSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 100 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function serializeNotesForBackup(notes: Note[]): BackupNote[] {
  return notes
    .map((note) => ({
      id: note.id,
      createdAt: note.createdAt,
      updatedAt: note.updatedAt || note.createdAt,
      title: note.title,
      category: note.category,
      tags: [...note.tags],
      rawTranscript: note.rawTranscript,
      ...(note.summary !== undefined ? { summary: note.summary } : {}),
      markdown: note.markdown,
      status: note.status,
      ...(note.errorMessage !== undefined
        ? { errorMessage: note.errorMessage }
        : {}),
      ...(note.archivedAt !== undefined ? { archivedAt: note.archivedAt } : {}),
      ...(note.deletedAt !== undefined ? { deletedAt: note.deletedAt } : {}),
      ...(note.sourceNoteIds !== undefined
        ? { sourceNoteIds: [...note.sourceNoteIds] }
        : {}),
      ...(note.retryCount !== undefined ? { retryCount: note.retryCount } : {}),
      ...(note.retryAt !== undefined ? { retryAt: note.retryAt } : {}),
    }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function buildBackupZip(params: {
  notes: Note[];
  settings: AppSettings;
  exportedAt?: string;
}): Promise<{ blob: Blob; filename: string; preview: BackupPreview }> {
  const exportedAt = params.exportedAt ?? new Date().toISOString();
  const serializedNotes = serializeNotesForBackup(params.notes);

  const noteCategories = new Set(
    serializedNotes.map((note) => note.category.trim()).filter(Boolean)
  );
  const categoryCount =
    noteCategories.size > 0
      ? noteCategories.size
      : params.settings.categories.length;

  const notesJson = JSON.stringify(serializedNotes, null, 2);
  const settingsJson = JSON.stringify(params.settings, null, 2);
  const estimatedBytes = notesJson.length + settingsJson.length;

  const manifest = {
    version: CURRENT_BACKUP_VERSION,
    exportedAt,
    appName: "Kōrero Notes",
    appVersion: "1.0.0",
    noteCount: serializedNotes.length,
    categoryCount,
    estimatedBytes,
    files: ["notes.json", "settings.json", "manifest.json"],
  };

  const files: Zippable = {
    "notes.json": strToU8(notesJson),
    "settings.json": strToU8(settingsJson),
    "manifest.json": strToU8(JSON.stringify(manifest, null, 2)),
  };

  const zipped = await zipAsync(files);
  const blob = new Blob([zipped.buffer as ArrayBuffer], {
    type: "application/zip",
  });
  const datePrefix = formatLocalDatePrefix(exportedAt);
  const formattedSize = formatBackupSize(blob.size);

  return {
    blob,
    filename: `korero-backup-${datePrefix}.zip`,
    preview: {
      noteCount: serializedNotes.length,
      categoryCount,
      sizeBytes: blob.size,
      formattedSize,
      exportedAt,
      summaryText: `${serializedNotes.length} ${
        serializedNotes.length === 1 ? "note" : "notes"
      }, ${categoryCount} ${
        categoryCount === 1 ? "category" : "categories"
      }, ${formattedSize}`,
    },
  };
}

function assertSupportedVersion(raw: unknown): void {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error("Backup file is invalid or corrupted.");
  }

  if (!("version" in raw)) {
    throw new Error("Backup is missing a schema version field.");
  }

  const version = (raw as { version?: unknown }).version;
  if (version !== CURRENT_BACKUP_VERSION) {
    throw new Error(
      `Unsupported backup version (${String(version)}). Only backup version ${CURRENT_BACKUP_VERSION} is supported.`
    );
  }
}

function isZipSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07)
  );
}

function findZipEntry(
  entries: Record<string, Uint8Array>,
  targetName: string
): Uint8Array | undefined {
  if (entries[targetName]) {
    return entries[targetName];
  }
  const suffix = `/${targetName}`;
  for (const [key, value] of Object.entries(entries)) {
    if (key.endsWith(suffix)) {
      return value;
    }
  }
  return undefined;
}

function parseJsonStrict(text: string, label: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${label} contains invalid JSON.`);
  }
}

export async function parseAndValidateBackupBlob(
  blob: Blob,
  filename = ""
): Promise<ValidatedBackup> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  let rawCandidate: unknown;

  if (filename.toLowerCase().endsWith(".zip") || isZipSignature(bytes)) {
    let entries: Record<string, Uint8Array>;
    try {
      entries = await unzipAsync(bytes);
    } catch {
      throw new Error("Backup ZIP archive is corrupt or unreadable.");
    }

    const manifestBytes = findZipEntry(entries, "manifest.json");
    const notesBytes = findZipEntry(entries, "notes.json");
    const settingsBytes = findZipEntry(entries, "settings.json");

    if (!manifestBytes || !notesBytes || !settingsBytes) {
      throw new Error(
        "Backup ZIP must contain notes.json, settings.json, and manifest.json."
      );
    }

    const rawManifest = parseJsonStrict(
      strFromU8(manifestBytes),
      "manifest.json"
    );
    assertSupportedVersion(rawManifest);

    const manifestParsed = BackupManifestSchema.safeParse(rawManifest);
    if (!manifestParsed.success) {
      throw new Error("Backup manifest.json failed validation.");
    }

    const rawNotes = parseJsonStrict(strFromU8(notesBytes), "notes.json");
    const rawSettings = parseJsonStrict(
      strFromU8(settingsBytes),
      "settings.json"
    );

    const notesArray = Array.isArray(rawNotes)
      ? rawNotes
      : typeof rawNotes === "object" &&
          rawNotes !== null &&
          "notes" in rawNotes &&
          Array.isArray((rawNotes as { notes?: unknown }).notes)
        ? (rawNotes as { notes: unknown[] }).notes
        : rawNotes;

    rawCandidate = {
      version: manifestParsed.data.version,
      exportedAt: manifestParsed.data.exportedAt,
      notes: notesArray,
      settings: rawSettings,
    };
  } else {
    const text = strFromU8(bytes);
    rawCandidate = parseJsonStrict(text, "Backup file");
    assertSupportedVersion(rawCandidate);
  }

  const validated = BackupPayloadSchema.safeParse(rawCandidate);
  if (!validated.success) {
    const firstIssue = validated.error.issues[0];
    const path = firstIssue?.path.length
      ? `${firstIssue.path.join(".")}: `
      : "";
    throw new Error(
      `Invalid backup format (${path}${firstIssue?.message ?? "validation failed"}).`
    );
  }

  const payload = validated.data;
  const noteCategories = new Set(
    payload.notes.map((note) => note.category.trim()).filter(Boolean)
  );
  const categoryCount =
    noteCategories.size > 0
      ? noteCategories.size
      : (payload.settings.categories?.length ?? 0);

  const formattedSize = formatBackupSize(bytes.byteLength);

  return {
    payload,
    preview: {
      noteCount: payload.notes.length,
      categoryCount,
      sizeBytes: bytes.byteLength,
      formattedSize,
      exportedAt: payload.exportedAt,
      summaryText: `${payload.notes.length} ${
        payload.notes.length === 1 ? "note" : "notes"
      }, ${categoryCount} ${
        categoryCount === 1 ? "category" : "categories"
      }, ${formattedSize}`,
    },
  };
}
