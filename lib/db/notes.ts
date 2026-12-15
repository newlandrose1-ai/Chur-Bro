import { liveQuery } from "dexie";
import type { Note } from "../types";
import { db } from "./database";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export function normalizeTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const raw of tags) {
    const tag = raw.trim().toLowerCase().replace(/^#+/, "");
    if (!tag || seen.has(tag)) {
      continue;
    }
    seen.add(tag);
    cleaned.push(tag);
  }

  return cleaned;
}

export function isQueuedOfflineNote(note: Note): boolean {
  return (
    note.status === "failed" &&
    !note.deletedAt &&
    (Boolean(note.audioBlob) || Boolean(note.rawTranscript))
  );
}

export async function createDraftNote(note: Note): Promise<void> {
  await db.notes.put(note);
}

export async function saveMergedNote(note: Note): Promise<void> {
  await db.notes.put(note);
}

export async function getNoteById(id: string): Promise<Note | undefined> {
  return db.notes.get(id);
}

export async function updateNoteFields(
  noteId: string,
  patch: Partial<Note>
): Promise<void> {
  await db.notes.update(noteId, patch);
}

export async function getAllNotesForExport(): Promise<Note[]> {
  return db.notes.toArray();
}

export async function listFailedQueuedNotes(): Promise<Note[]> {
  const failed = await db.notes.where("status").equals("failed").toArray();
  return failed
    .filter(isQueuedOfflineNote)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function purgeExpiredDeletedNotes(): Promise<number> {
  const nowMs = Date.now();
  const allNotes = await db.notes.toArray();
  const expiredIds: string[] = [];

  for (const note of allNotes) {
    if (!note.deletedAt) continue;
    const deletedMs = Date.parse(note.deletedAt);
    if (!Number.isNaN(deletedMs) && nowMs - deletedMs >= THIRTY_DAYS_MS) {
      expiredIds.push(note.id);
    }
  }

  if (expiredIds.length > 0) {
    await db.notes.bulkDelete(expiredIds);
  }

  return expiredIds.length;
}

export async function archiveNote(noteId: string): Promise<void> {
  const now = new Date().toISOString();
  await db.notes.update(noteId, {
    archivedAt: now,
    updatedAt: now,
  });
}

export async function unarchiveNote(noteId: string): Promise<void> {
  const now = new Date().toISOString();
  await db.notes.update(noteId, {
    archivedAt: undefined,
    updatedAt: now,
  });
}

export async function softDeleteNote(noteId: string): Promise<void> {
  const now = new Date().toISOString();
  await db.notes.update(noteId, {
    deletedAt: now,
    updatedAt: now,
  });
}

export async function restoreDeletedNote(noteId: string): Promise<void> {
  const now = new Date().toISOString();
  await db.notes.update(noteId, {
    deletedAt: undefined,
    updatedAt: now,
  });
}

export async function deleteAllArchivedNotes(): Promise<number> {
  const archived = await db.notes
    .filter((note) => Boolean(note.archivedAt) && !note.deletedAt)
    .toArray();

  if (archived.length === 0) {
    return 0;
  }

  await db.notes.bulkDelete(archived.map((note) => note.id));
  return archived.length;
}

export async function getOldAudioStats(): Promise<{
  count: number;
  totalBytes: number;
}> {
  const notesWithAudio = await db.notes
    .filter(
      (note) =>
        Boolean(note.audioBlob) &&
        (note.status === "polished" || Boolean(note.deletedAt))
    )
    .toArray();

  let totalBytes = 0;
  for (const note of notesWithAudio) {
    totalBytes += note.audioBlob?.size ?? 0;
  }

  return {
    count: notesWithAudio.length,
    totalBytes,
  };
}

export async function deleteOldAudioBlobs(): Promise<number> {
  const candidates = await db.notes
    .filter(
      (note) =>
        Boolean(note.audioBlob) &&
        (note.status === "polished" || Boolean(note.deletedAt))
    )
    .toArray();

  if (candidates.length === 0) {
    return 0;
  }

  const now = new Date().toISOString();
  await db.notes.bulkPut(
    candidates.map((note) => ({
      ...note,
      audioBlob: undefined,
      updatedAt: now,
    }))
  );

  return candidates.length;
}

export function subscribeToActiveNotes(
  onNext: (notes: Note[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const subscription = liveQuery(() =>
    db.notes
      .orderBy("createdAt")
      .reverse()
      .filter((note) => !note.archivedAt && !note.deletedAt)
      .toArray()
  ).subscribe({
    next: onNext,
    error: onError,
  });

  return () => subscription.unsubscribe();
}

export function subscribeToArchivedNotes(
  onNext: (notes: Note[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const subscription = liveQuery(() =>
    db.notes
      .orderBy("createdAt")
      .reverse()
      .filter((note) => Boolean(note.archivedAt) && !note.deletedAt)
      .toArray()
  ).subscribe({
    next: onNext,
    error: onError,
  });

  return () => subscription.unsubscribe();
}

export function subscribeToCategoryCounts(
  onNext: (counts: Record<string, number>) => void,
  onError?: (error: unknown) => void
): () => void {
  const subscription = liveQuery(async () => {
    const allNotes = await db.notes.filter((note) => !note.deletedAt).toArray();
    const map: Record<string, number> = {};
    for (const note of allNotes) {
      map[note.category] = (map[note.category] ?? 0) + 1;
    }
    return map;
  }).subscribe({
    next: onNext,
    error: onError,
  });

  return () => subscription.unsubscribe();
}

export function subscribeToNote(
  id: string,
  onNext: (note: Note | undefined) => void,
  onError?: (error: unknown) => void
): () => void {
  const subscription = liveQuery(() => db.notes.get(id)).subscribe({
    next: (row) => onNext(row && !row.deletedAt ? row : undefined),
    error: onError,
  });

  return () => subscription.unsubscribe();
}

export function subscribeToSourceNotes(
  ids: string[],
  onNext: (entries: Array<{ id: string; note: Note | undefined }>) => void,
  onError?: (error: unknown) => void
): () => void {
  const subscription = liveQuery(async () => {
    const rows = await db.notes.bulkGet(ids);
    return ids.map((id, idx) => {
      const row = rows[idx];
      return {
        id,
        note: row && !row.deletedAt ? row : undefined,
      };
    });
  }).subscribe({
    next: onNext,
    error: onError,
  });

  return () => subscription.unsubscribe();
}

export function subscribeToPendingQueueNotes(
  onNext: (notes: Note[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const subscription = liveQuery(listFailedQueuedNotes).subscribe({
    next: onNext,
    error: onError,
  });

  return () => subscription.unsubscribe();
}
