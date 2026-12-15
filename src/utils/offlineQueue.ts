import { listFailedQueuedNotes } from "@/lib/db/notes";
import { MAX_AUTO_RETRIES, processVoiceNote } from "./processNote";

let queueProcessing = false;

export async function processOfflineRetryQueue(options?: {
  ignoreSchedule?: boolean;
}): Promise<number> {
  if (queueProcessing) return 0;
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return 0;
  }

  queueProcessing = true;
  let processedCount = 0;

  try {
    const failedNotes = await listFailedQueuedNotes();
    const nowMs = Date.now();

    const candidates = failedNotes.filter((note) => {
      const retries = note.retryCount ?? 0;
      if (retries >= MAX_AUTO_RETRIES) return false;
      if (!note.retryAt) return false;
      if (options?.ignoreSchedule) return true;
      const retryAtMs = Date.parse(note.retryAt);
      return Number.isNaN(retryAtMs) || retryAtMs <= nowMs;
    });

    for (const note of candidates) {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        break;
      }
      try {
        await processVoiceNote(note.id, { isAutoRetry: true });
        processedCount += 1;
      } catch {
        // processVoiceNote updates retryCount, retryAt, and errorMessage via repository.
      }
    }

    return processedCount;
  } finally {
    queueProcessing = false;
  }
}
