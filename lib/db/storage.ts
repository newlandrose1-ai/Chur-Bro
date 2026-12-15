import { liveQuery } from "dexie";
import type { BackupNote, BackupPayload } from "../schemas/backup";
import type { AppSettings, IntegrityReport, Note } from "../types";
import { db } from "./database";
import { getAppSettings, normalizeAppSettings } from "./settings";

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export function isNoteAudioOrphaned(note: Note, retainAudio: boolean): boolean {
  if (!note.audioBlob) {
    return false;
  }
  if (!(note.audioBlob instanceof Blob) || note.audioBlob.size === 0) {
    return true;
  }
  if (note.deletedAt) {
    return true;
  }
  if (note.status === "polished" && !retainAudio) {
    return true;
  }
  return false;
}

export function isNoteAudioClearable(note: Note): boolean {
  if (!note.audioBlob) {
    return false;
  }
  if (note.deletedAt) {
    return true;
  }
  if (note.status === "polished" || note.status === "transcribed") {
    return true;
  }
  return note.rawTranscript.trim().length > 0 || note.markdown.trim().length > 0;
}

export async function runIntegrityCheck(): Promise<IntegrityReport> {
  const [notes, settings] = await Promise.all([
    db.notes.toArray(),
    getAppSettings(),
  ]);

  let activeNotes = 0;
  let archivedNotes = 0;
  let deletedNotes = 0;
  let failedDrafts = 0;
  let notesWithAudio = 0;
  let totalAudioBytes = 0;
  let orphanedAudioCount = 0;
  let orphanedAudioBytes = 0;

  for (const note of notes) {
    if (note.deletedAt) {
      deletedNotes += 1;
    } else if (note.archivedAt) {
      archivedNotes += 1;
    } else {
      activeNotes += 1;
    }

    if (note.status === "failed" && !note.deletedAt) {
      failedDrafts += 1;
    }

    if (note.audioBlob) {
      const size = note.audioBlob instanceof Blob ? note.audioBlob.size : 0;
      notesWithAudio += 1;
      totalAudioBytes += size;

      if (isNoteAudioOrphaned(note, settings.retainAudio)) {
        orphanedAudioCount += 1;
        orphanedAudioBytes += size;
      }
    }
  }

  const report: IntegrityReport = {
    checkedAt: new Date().toISOString(),
    totalNotes: notes.length,
    activeNotes,
    archivedNotes,
    deletedNotes,
    failedDrafts,
    notesWithAudio,
    totalAudioBytes,
    orphanedAudioCount,
    orphanedAudioBytes,
  };

  await db.storageMeta.put({ key: "integrity", value: report });
  return report;
}

export async function runDailyIntegrityCheckIfDue(): Promise<{
  ran: boolean;
  report: IntegrityReport;
}> {
  const existing = await db.storageMeta.get("integrity");
  if (existing?.value?.checkedAt) {
    const lastMs = Date.parse(existing.value.checkedAt);
    if (!Number.isNaN(lastMs) && Date.now() - lastMs < ONE_DAY_MS) {
      return { ran: false, report: existing.value };
    }
  }

  const report = await runIntegrityCheck();
  return { ran: true, report };
}

export function subscribeToIntegrityReport(
  onNext: (report: IntegrityReport | undefined) => void,
  onError?: (error: unknown) => void
): () => void {
  const subscription = liveQuery(() => db.storageMeta.get("integrity")).subscribe(
    {
      next: (record) => onNext(record?.value),
      error: onError,
    }
  );
  return () => subscription.unsubscribe();
}

export interface AudioCacheStats {
  totalAudioNotes: number;
  totalAudioBytes: number;
  clearableCount: number;
  clearableBytes: number;
  preservedDraftCount: number;
}

export async function getAudioCacheStats(): Promise<AudioCacheStats> {
  const notes = await db.notes.toArray();
  let totalAudioNotes = 0;
  let totalAudioBytes = 0;
  let clearableCount = 0;
  let clearableBytes = 0;
  let preservedDraftCount = 0;

  for (const note of notes) {
    if (!note.audioBlob) continue;
    const size = note.audioBlob instanceof Blob ? note.audioBlob.size : 0;
    totalAudioNotes += 1;
    totalAudioBytes += size;

    if (isNoteAudioClearable(note)) {
      clearableCount += 1;
      clearableBytes += size;
    } else {
      preservedDraftCount += 1;
    }
  }

  return {
    totalAudioNotes,
    totalAudioBytes,
    clearableCount,
    clearableBytes,
    preservedDraftCount,
  };
}

export async function clearAudioCache(): Promise<{
  clearedCount: number;
  freedBytes: number;
  preservedDraftCount: number;
}> {
  const result = await db.transaction("rw", db.notes, async () => {
    const notes = await db.notes.toArray();
    const toUpdate: Note[] = [];
    let freedBytes = 0;
    let preservedDraftCount = 0;

    const now = new Date().toISOString();
    for (const note of notes) {
      if (!note.audioBlob) continue;
      if (isNoteAudioClearable(note)) {
        freedBytes += note.audioBlob instanceof Blob ? note.audioBlob.size : 0;
        toUpdate.push({
          ...note,
          audioBlob: undefined,
          updatedAt: now,
        });
      } else {
        preservedDraftCount += 1;
      }
    }

    if (toUpdate.length > 0) {
      await db.notes.bulkPut(toUpdate);
    }

    return {
      clearedCount: toUpdate.length,
      freedBytes,
      preservedDraftCount,
    };
  });

  await runIntegrityCheck();
  return result;
}

function compareTimestampDesc(a: string, b: string): number {
  const aMs = Date.parse(a);
  const bMs = Date.parse(b);
  if (!Number.isNaN(aMs) && !Number.isNaN(bMs)) {
    return aMs - bMs;
  }
  return a.localeCompare(b);
}

export interface BackupMergePreview {
  newCount: number;
  updateCount: number;
  skippedCount: number;
}

export async function previewBackupMerge(
  payload: BackupPayload
): Promise<BackupMergePreview> {
  const ids = payload.notes.map((n) => n.id);
  const existingRows = await db.notes.bulkGet(ids);

  let newCount = 0;
  let updateCount = 0;
  let skippedCount = 0;

  for (let i = 0; i < payload.notes.length; i += 1) {
    const incoming = payload.notes[i];
    const existing = existingRows[i];
    if (!existing) {
      newCount += 1;
      continue;
    }
    const cmp = compareTimestampDesc(
      incoming.updatedAt || incoming.createdAt,
      existing.updatedAt || existing.createdAt
    );
    if (cmp > 0) {
      updateCount += 1;
    } else {
      skippedCount += 1;
    }
  }

  return { newCount, updateCount, skippedCount };
}

function mergeSettingsForRestore(
  existing: AppSettings | undefined,
  incoming: BackupPayload["settings"]
): AppSettings {
  if (!existing) {
    return normalizeAppSettings(incoming);
  }

  const current = normalizeAppSettings(existing);
  const mergedCategories = [...current.categories];
  const seenCategories = new Set(
    mergedCategories.map((cat) => cat.toLowerCase())
  );

  for (const cat of incoming.categories ?? []) {
    const trimmed = cat.trim();
    if (!trimmed || seenCategories.has(trimmed.toLowerCase())) continue;
    seenCategories.add(trimmed.toLowerCase());
    mergedCategories.push(trimmed);
  }

  const mergedVocab = [...current.customVocabulary];
  const seenVocab = new Set(mergedVocab.map((term) => term.toLowerCase()));
  for (const term of incoming.customVocabulary ?? []) {
    const trimmed = term.trim();
    if (!trimmed || seenVocab.has(trimmed.toLowerCase())) continue;
    seenVocab.add(trimmed.toLowerCase());
    mergedVocab.push(trimmed);
  }

  return normalizeAppSettings({
    categories: mergedCategories,
    customVocabulary: mergedVocab.slice(0, 1000),
    nzSpelling: current.nzSpelling,
    retainAudio: current.retainAudio,
  });
}

function toStoredNote(
  incoming: BackupNote,
  existingAudio?: Blob
): Note {
  return {
    id: incoming.id,
    createdAt: incoming.createdAt,
    updatedAt: incoming.updatedAt || incoming.createdAt,
    title: incoming.title,
    category: incoming.category,
    tags: incoming.tags,
    rawTranscript: incoming.rawTranscript,
    summary: incoming.summary,
    markdown: incoming.markdown,
    status: incoming.status,
    errorMessage: incoming.errorMessage,
    archivedAt: incoming.archivedAt,
    deletedAt: incoming.deletedAt,
    sourceNoteIds: incoming.sourceNoteIds,
    retryCount: incoming.retryCount,
    retryAt: incoming.retryAt,
    ...(existingAudio ? { audioBlob: existingAudio } : {}),
  };
}

export interface RestoreBackupResult {
  addedCount: number;
  updatedCount: number;
  skippedCount: number;
}

export async function restoreValidatedBackup(
  payload: BackupPayload
): Promise<RestoreBackupResult> {
  const result = await db.transaction(
    "rw",
    db.notes,
    db.settings,
    async () => {
      const ids = payload.notes.map((n) => n.id);
      const existingRows = await db.notes.bulkGet(ids);

      const toWrite: Note[] = [];
      let addedCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;

      for (let i = 0; i < payload.notes.length; i += 1) {
        const incoming = payload.notes[i];
        const existing = existingRows[i];

        if (!existing) {
          toWrite.push(toStoredNote(incoming));
          addedCount += 1;
          continue;
        }

        const cmp = compareTimestampDesc(
          incoming.updatedAt || incoming.createdAt,
          existing.updatedAt || existing.createdAt
        );

        if (cmp > 0) {
          toWrite.push(toStoredNote(incoming, existing.audioBlob));
          updatedCount += 1;
        } else {
          skippedCount += 1;
        }
      }

      if (toWrite.length > 0) {
        await db.notes.bulkPut(toWrite);
      }

      const existingSettingsRecord = await db.settings.get("app");
      const mergedSettings = mergeSettingsForRestore(
        existingSettingsRecord?.value,
        payload.settings
      );
      await db.settings.put({ key: "app", value: mergedSettings });

      return { addedCount, updatedCount, skippedCount };
    }
  );

  await runIntegrityCheck();
  return result;
}
