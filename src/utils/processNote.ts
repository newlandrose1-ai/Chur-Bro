import {
  ClientApiError,
  polishTranscriptRequest,
  transcribeAudioRequest,
} from "@/lib/api/client";
import { getNoteById, updateNoteFields } from "@/lib/db/notes";
import { getAppSettings } from "@/lib/db/settings";
import type { Note } from "@/lib/types";
import { compressAudioIfNeeded } from "./compressAudio";

export type ProcessingPhase =
  | "compressing"
  | "uploading"
  | "transcribing"
  | "polishing"
  | "done"
  | "failed";

export const MAX_AUTO_RETRIES = 3;
const RETRY_DELAYS_MS = [15_000, 45_000, 120_000] as const;
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export async function processVoiceNote(
  noteId: string,
  options?: {
    durationSeconds?: number;
    isAutoRetry?: boolean;
    onPhase?: (phase: ProcessingPhase) => void;
    onUploadProgress?: (percent: number) => void;
  }
): Promise<Note> {
  const note = await getNoteById(noteId);
  if (!note) {
    throw new Error("Draft note not found on this device.");
  }

  const isAutoRetry = options?.isAutoRetry === true;
  const startingRetryCount = note.retryCount ?? 0;

  if (isAutoRetry) {
    await updateNoteFields(noteId, {
      retryCount: startingRetryCount + 1,
      retryAt: undefined,
    });
  } else {
    await updateNoteFields(noteId, {
      retryAt: undefined,
      ...(note.status === "failed" ? { retryCount: 0 } : {}),
    });
  }

  let idempotencyKey = note.idempotencyKey;
  if (!idempotencyKey) {
    idempotencyKey = crypto.randomUUID();
    await updateNoteFields(noteId, { idempotencyKey });
  }

  const settings = await getAppSettings();
  let transcript = note.rawTranscript.trim();

  try {
    if (!transcript) {
      if (!note.audioBlob) {
        throw new Error("No audio recording was found for this draft.");
      }

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        throw new ClientApiError(
          "Offline — saved to queue and will retry automatically when online.",
          0,
          "TRANSCRIPTION_FAILED",
          true
        );
      }

      let uploadBlob = note.audioBlob;
      if (uploadBlob.size > 10 * 1024 * 1024) {
        options?.onPhase?.("compressing");
        const compressed = await compressAudioIfNeeded(uploadBlob);
        uploadBlob = compressed.blob;
        if (compressed.wasCompressed) {
          await updateNoteFields(noteId, {
            audioBlob: uploadBlob,
            updatedAt: new Date().toISOString(),
          });
        }
      }

      if (uploadBlob.size > MAX_UPLOAD_BYTES) {
        throw new Error(
          "Recording exceeds the 25 MB upload limit even after compression."
        );
      }

      options?.onPhase?.("uploading");
      options?.onUploadProgress?.(0);

      const transcribeData = await transcribeAudioRequest({
        audioBlob: uploadBlob,
        durationSeconds: options?.durationSeconds,
        customVocabulary: settings.customVocabulary,
        idempotencyKey: `${idempotencyKey}:transcribe`,
        timeoutMs: 105_000,
        onProgress: (percent) => {
          options?.onUploadProgress?.(percent);
          if (percent >= 100) {
            options?.onPhase?.("transcribing");
          }
        },
      });

      options?.onPhase?.("transcribing");
      transcript = transcribeData.transcript.trim();

      if (!transcript) {
        throw new Error("Transcription returned empty text.");
      }

      await updateNoteFields(noteId, {
        rawTranscript: transcript,
        status: "transcribed",
        updatedAt: new Date().toISOString(),
        errorMessage: undefined,
        retryAt: undefined,
      });
    }

    options?.onPhase?.("polishing");

    const polished = await polishTranscriptRequest(
      {
        transcript,
        categoryHint: note.category,
        nzSpelling: settings.nzSpelling,
        categories: settings.categories,
      },
      { idempotencyKey: `${idempotencyKey}:polish` }
    );

    const updatedAt = new Date().toISOString();

    await updateNoteFields(noteId, {
      title: polished.title,
      category: polished.category,
      tags: polished.tags,
      summary: polished.summary,
      rawTranscript: transcript,
      markdown: polished.markdown,
      status: "polished",
      updatedAt,
      errorMessage: undefined,
      retryCount: 0,
      retryAt: undefined,
      audioBlob: settings.retainAudio ? note.audioBlob : undefined,
    });

    const finalNote = await getNoteById(noteId);
    if (!finalNote) {
      throw new Error("Updated note could not be read back.");
    }

    options?.onPhase?.("done");
    return finalNote;
  } catch (error) {
    const latest = await getNoteById(noteId);
    const currentRetries = latest?.retryCount ?? 0;
    const isRetryable =
      error instanceof ClientApiError
        ? error.retryable
        : typeof navigator !== "undefined" && !navigator.onLine;

    const canScheduleAutoRetry =
      isRetryable && currentRetries < MAX_AUTO_RETRIES;

    const delayMs =
      RETRY_DELAYS_MS[Math.min(currentRetries, RETRY_DELAYS_MS.length - 1)];
    const retryAt = canScheduleAutoRetry
      ? new Date(Date.now() + delayMs).toISOString()
      : undefined;

    const safeMessage =
      isRetryable && !canScheduleAutoRetry
        ? "Automatic retry limit reached (3 attempts). Tap Retry when ready."
        : error instanceof Error && error.message
          ? error.message
          : "Network unavailable. Your audio draft is saved on this device.";

    await updateNoteFields(noteId, {
      status: "failed",
      updatedAt: new Date().toISOString(),
      errorMessage: safeMessage,
      retryAt,
    });

    options?.onPhase?.("failed");
    throw new Error(safeMessage);
  }
}
