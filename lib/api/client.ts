import type { ZodType } from "zod";
import {
  ApiErrorPayloadSchema,
  type LabConfigApiResponse,
  LabConfigResponseSchema,
  type LabPromoteApiResponse,
  LabPromoteResponseSchema,
  type LabTranscribeApiResponse,
  LabTranscribeResponseSchema,
  type MergeApiResponse,
  type MergeRequestBody,
  MergeResponseSchema,
  type PolishApiResponse,
  type PolishRequestBody,
  PolishResponseSchema,
  type TranscribeApiResponse,
  TranscribeResponseSchema,
} from "../schemas/api";
import type { LabProfile } from "../types";

export class ClientApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly retryable = false
  ) {
    super(message);
    this.name = "ClientApiError";
  }
}

const NON_RETRYABLE_CODES = new Set([
  "INVALID_INPUT",
  "FILE_TOO_LARGE",
  "UNSUPPORTED_AUDIO",
]);

function isRetryableResponse(status: number, code?: string): boolean {
  if (code && NON_RETRYABLE_CODES.has(code)) {
    return false;
  }
  return status >= 500 || status === 429 || status === 408 || status === 0;
}

function parseErrorPayload(
  rawBody: unknown,
  fallbackMessage: string
): { message: string; code?: string } {
  const parsed = ApiErrorPayloadSchema.safeParse(rawBody);
  if (parsed.success) {
    return { message: parsed.data.error, code: parsed.data.code };
  }
  return { message: fallbackMessage };
}

async function parseResponseError(
  response: Response,
  fallbackMessage: string
): Promise<ClientApiError> {
  let rawBody: unknown = null;
  try {
    rawBody = await response.json();
  } catch {
    rawBody = null;
  }

  const parsed = parseErrorPayload(
    rawBody,
    fallbackMessage || `Request failed (${response.status}).`
  );
  return new ClientApiError(
    parsed.message,
    response.status,
    parsed.code,
    isRetryableResponse(response.status, parsed.code)
  );
}

async function postJson<TResponse>(
  url: string,
  payload: unknown,
  responseSchema: ZodType<TResponse>,
  options: {
    timeoutMs: number;
    fallbackError: string;
    timeoutError: string;
    networkError: string;
    idempotencyKey?: string;
  }
): Promise<TResponse> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(
    () => controller.abort(),
    options.timeoutMs
  );

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (options.idempotencyKey) {
    headers["Idempotency-Key"] = options.idempotencyKey;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ClientApiError(options.timeoutError, 408, "INTERNAL", true);
    }
    throw new ClientApiError(options.networkError, 0, "INTERNAL", true);
  } finally {
    window.clearTimeout(timeoutId);
  }

  if (!response.ok) {
    throw await parseResponseError(response, options.fallbackError);
  }

  let rawJson: unknown;
  try {
    rawJson = await response.json();
  } catch {
    throw new ClientApiError(options.fallbackError, response.status, "INTERNAL", true);
  }

  const validated = responseSchema.safeParse(rawJson);
  if (!validated.success) {
    throw new ClientApiError(
      options.fallbackError,
      response.status,
      "INTERNAL",
      true
    );
  }

  return validated.data;
}

function extensionForMime(mimeType: string): string {
  const base = mimeType.split(";")[0].trim().toLowerCase();
  switch (base) {
    case "audio/mp4":
      return "m4a";
    case "audio/mpeg":
      return "mp3";
    case "audio/wav":
      return "wav";
    case "audio/ogg":
      return "ogg";
    default:
      return "webm";
  }
}

export function transcribeAudioRequest(params: {
  audioBlob: Blob;
  durationSeconds?: number;
  customVocabulary?: string[];
  idempotencyKey?: string;
  timeoutMs?: number;
  onProgress?: (percent: number) => void;
}): Promise<TranscribeApiResponse> {
  const formData = new FormData();
  const ext = extensionForMime(params.audioBlob.type || "audio/webm");
  formData.append("audio", params.audioBlob, `recording.${ext}`);

  if (typeof params.durationSeconds === "number") {
    formData.append("durationSeconds", String(params.durationSeconds));
  }
  if (params.customVocabulary && params.customVocabulary.length > 0) {
    formData.append("customVocabulary", JSON.stringify(params.customVocabulary));
  }

  const idempotencyKey = params.idempotencyKey || crypto.randomUUID();

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/transcribe", true);
    xhr.setRequestHeader("Idempotency-Key", idempotencyKey);
    xhr.timeout = params.timeoutMs ?? 105_000;
    xhr.responseType = "text";

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const percent = Math.min(
          100,
          Math.max(0, Math.round((event.loaded / event.total) * 100))
        );
        params.onProgress?.(percent);
      }
    };

    xhr.onload = () => {
      let parsedBody: unknown = null;
      try {
        parsedBody = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        parsedBody = null;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        const validated = TranscribeResponseSchema.safeParse(parsedBody);
        if (validated.success) {
          resolve(validated.data);
          return;
        }
        reject(
          new ClientApiError(
            "Transcription returned an invalid response.",
            xhr.status,
            "TRANSCRIPTION_FAILED",
            false
          )
        );
        return;
      }

      const parsedErr = parseErrorPayload(
        parsedBody,
        `Request failed (${xhr.status}).`
      );
      reject(
        new ClientApiError(
          parsedErr.message,
          xhr.status,
          parsedErr.code,
          isRetryableResponse(xhr.status, parsedErr.code)
        )
      );
    };

    xhr.onerror = () => {
      reject(
        new ClientApiError(
          "Network unavailable. Your audio draft is saved on this device.",
          0,
          "TRANSCRIPTION_FAILED",
          true
        )
      );
    };

    xhr.ontimeout = () => {
      reject(
        new ClientApiError(
          "The upload timed out. Your audio draft is saved safely.",
          408,
          "TRANSCRIPTION_FAILED",
          true
        )
      );
    };

    xhr.onabort = () => {
      reject(
        new ClientApiError(
          "Upload cancelled.",
          0,
          "TRANSCRIPTION_FAILED",
          true
        )
      );
    };

    xhr.send(formData);
  });
}

export function polishTranscriptRequest(
  payload: PolishRequestBody,
  options?: { idempotencyKey?: string }
): Promise<PolishApiResponse> {
  return postJson("/api/polish", payload, PolishResponseSchema, {
    timeoutMs: 105_000,
    fallbackError: "Could not polish transcript right now. Please retry.",
    timeoutError:
      "Polishing timed out. Your note is queued to retry automatically.",
    networkError:
      "Network unavailable. Your transcript is saved and will retry when online.",
    idempotencyKey: options?.idempotencyKey || crypto.randomUUID(),
  });
}

export function mergeNotesRequest(
  payload: MergeRequestBody,
  options?: { idempotencyKey?: string }
): Promise<MergeApiResponse> {
  return postJson("/api/merge", payload, MergeResponseSchema, {
    timeoutMs: 105_000,
    fallbackError: "Merge failed. Your notes are unchanged.",
    timeoutError: "Merge timed out. Your notes are unchanged.",
    networkError: "Merge failed. Your notes are unchanged.",
    idempotencyKey: options?.idempotencyKey || crypto.randomUUID(),
  });
}

export async function getLabConfigRequest(): Promise<LabConfigApiResponse> {
  let response: Response;
  try {
    response = await fetch("/api/lab/config", { method: "GET" });
  } catch {
    throw new ClientApiError(
      "Could not load lab configuration.",
      0,
      "INTERNAL",
      true
    );
  }

  if (!response.ok) {
    throw await parseResponseError(
      response,
      "Could not load lab configuration."
    );
  }

  let rawJson: unknown;
  try {
    rawJson = await response.json();
  } catch {
    throw new ClientApiError(
      "Invalid lab configuration response.",
      response.status,
      "INTERNAL",
      false
    );
  }

  const validated = LabConfigResponseSchema.safeParse(rawJson);
  if (!validated.success) {
    throw new ClientApiError(
      "Invalid lab configuration response.",
      response.status,
      "INTERNAL",
      false
    );
  }

  return validated.data;
}

export async function transcribeLabAudioRequest(params: {
  audioBlob: Blob;
  filename?: string;
  profile: LabProfile;
  customVocabulary?: string[];
  timeoutMs?: number;
}): Promise<LabTranscribeApiResponse> {
  const formData = new FormData();
  const ext = extensionForMime(params.audioBlob.type || "audio/webm");
  formData.append(
    "audio",
    params.audioBlob,
    params.filename || `benchmark.${ext}`
  );
  formData.append("profile", params.profile);
  if (params.customVocabulary && params.customVocabulary.length > 0) {
    formData.append(
      "customVocabulary",
      JSON.stringify(params.customVocabulary)
    );
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(
    () => controller.abort(),
    params.timeoutMs ?? 55_000
  );

  let response: Response;
  try {
    response = await fetch("/api/lab/transcribe", {
      method: "POST",
      body: formData,
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ClientApiError(
        "Lab transcription timed out.",
        408,
        "TRANSCRIPTION_FAILED",
        true
      );
    }
    throw new ClientApiError(
      "Network error during lab transcription.",
      0,
      "TRANSCRIPTION_FAILED",
      true
    );
  } finally {
    window.clearTimeout(timeoutId);
  }

  if (!response.ok) {
    throw await parseResponseError(
      response,
      "Lab transcription failed. Please retry."
    );
  }

  let rawJson: unknown;
  try {
    rawJson = await response.json();
  } catch {
    throw new ClientApiError(
      "Lab transcription returned an invalid response.",
      response.status,
      "TRANSCRIPTION_FAILED",
      false
    );
  }

  const validated = LabTranscribeResponseSchema.safeParse(rawJson);
  if (!validated.success) {
    throw new ClientApiError(
      "Lab transcription returned an invalid response.",
      response.status,
      "TRANSCRIPTION_FAILED",
      false
    );
  }

  return validated.data;
}

export function promoteLabProfileRequest(
  profile: LabProfile
): Promise<LabPromoteApiResponse> {
  return postJson(
    "/api/lab/promote",
    { profile, confirm: true },
    LabPromoteResponseSchema,
    {
      timeoutMs: 15_000,
      fallbackError: "Could not update GEMINI_LANGUAGE_CODES.",
      timeoutError: "Promotion request timed out.",
      networkError: "Network unavailable while promoting default profile.",
    }
  );
}
