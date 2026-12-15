import { liveQuery } from "dexie";
import type {
  LabProfile,
  StoredBenchmarkCase,
  StoredBenchmarkResult,
} from "../types";
import { db } from "./database";

export async function listBenchmarkCases(): Promise<StoredBenchmarkCase[]> {
  const rows = await db.benchmarks.toArray();
  return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function subscribeToBenchmarkCases(
  onNext: (cases: StoredBenchmarkCase[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const subscription = liveQuery(() => listBenchmarkCases()).subscribe({
    next: onNext,
    error: onError,
  });

  return () => subscription.unsubscribe();
}

export async function addBenchmarkCases(
  files: Array<{
    blob: Blob;
    filename: string;
    mimeType: string;
  }>
): Promise<StoredBenchmarkCase[]> {
  if (files.length === 0) {
    return [];
  }

  const baseMs = Date.now();
  const records: StoredBenchmarkCase[] = files.map((file, index) => {
    const timestamp = new Date(baseMs + index).toISOString();
    return {
      id: crypto.randomUUID(),
      audioBlob: file.blob,
      referenceTranscript: "",
      notes: "",
      filename: file.filename,
      mimeType: file.mimeType,
      sizeBytes: file.blob.size,
      createdAt: timestamp,
      updatedAt: timestamp,
      results: {},
    };
  });

  await db.benchmarks.bulkAdd(records);
  return records;
}

export async function updateBenchmarkCase(
  id: string,
  patch: {
    referenceTranscript?: string;
    notes?: string;
  }
): Promise<StoredBenchmarkCase | undefined> {
  return db.transaction("rw", db.benchmarks, async () => {
    const existing = await db.benchmarks.get(id);
    if (!existing) {
      return undefined;
    }

    const updated: StoredBenchmarkCase = {
      ...existing,
      ...(typeof patch.referenceTranscript === "string"
        ? { referenceTranscript: patch.referenceTranscript }
        : {}),
      ...(typeof patch.notes === "string" ? { notes: patch.notes } : {}),
      updatedAt: new Date().toISOString(),
    };

    await db.benchmarks.put(updated);
    return updated;
  });
}

export async function saveBenchmarkResult(
  id: string,
  profile: LabProfile,
  result: StoredBenchmarkResult
): Promise<StoredBenchmarkCase | undefined> {
  return db.transaction("rw", db.benchmarks, async () => {
    const existing = await db.benchmarks.get(id);
    if (!existing) {
      return undefined;
    }

    const updated: StoredBenchmarkCase = {
      ...existing,
      updatedAt: new Date().toISOString(),
      results: {
        ...existing.results,
        [profile]: result,
      },
    };

    await db.benchmarks.put(updated);
    return updated;
  });
}

export async function deleteBenchmarkCase(id: string): Promise<void> {
  await db.benchmarks.delete(id);
}

export async function clearAllBenchmarkData(): Promise<void> {
  await db.benchmarks.clear();
}
