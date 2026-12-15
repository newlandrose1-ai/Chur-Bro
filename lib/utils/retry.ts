import { AppError } from "../errors/app-error.ts";

export const MODEL_TIMEOUT_MS = 90_000;
export const MODEL_RETRY_DELAYS_MS = [500, 1500, 4000] as const;

const NON_RETRYABLE_STATUSES = new Set([400, 401, 403, 404, 405, 413, 415, 422]);
const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504]);
const NON_RETRYABLE_APP_CODES = new Set([
  "INVALID_INPUT",
  "FILE_TOO_LARGE",
  "UNSUPPORTED_AUDIO",
]);

function extractHttpStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object") {
    return undefined;
  }
  const err = error as {
    status?: unknown;
    statusCode?: unknown;
    response?: { status?: unknown };
    cause?: unknown;
  };
  if (typeof err.status === "number") return err.status;
  if (typeof err.statusCode === "number") return err.statusCode;
  if (typeof err.response?.status === "number") return err.response.status;
  if (err.cause) return extractHttpStatus(err.cause);
  return undefined;
}

export function isAbortOrTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const err = error as { name?: unknown; message?: unknown; cause?: unknown };
  const name = typeof err.name === "string" ? err.name : "";
  if (
    name === "AbortError" ||
    name === "TimeoutError" ||
    name === "RequestTimeoutError" ||
    name === "APIUserAbortError" ||
    name === "RequestAbortedError"
  ) {
    return true;
  }
  const msg = typeof err.message === "string" ? err.message : "";
  if (/\babort(ed)?\b|\btimed?\s*out\b/i.test(msg)) {
    return true;
  }
  if (err.cause && err.cause !== error) {
    return isAbortOrTimeoutError(err.cause);
  }
  return false;
}

export function isRetryable(error: unknown): boolean {
  if (error instanceof AppError) {
    if (NON_RETRYABLE_APP_CODES.has(error.code)) {
      return false;
    }
    if (NON_RETRYABLE_STATUSES.has(error.status)) {
      return false;
    }
    if (error.status === 504 || error.status === 408) {
      // Do not re-run a full 90s model call inside the same HTTP request on timeout.
      return false;
    }
    return RETRYABLE_STATUSES.has(error.status);
  }

  if (isAbortOrTimeoutError(error)) {
    return false;
  }

  const status = extractHttpStatus(error);
  if (typeof status === "number") {
    if (NON_RETRYABLE_STATUSES.has(status)) {
      return false;
    }
    if (RETRYABLE_STATUSES.has(status)) {
      return true;
    }
  }

  if (error instanceof Error) {
    const networkCode =
      "code" in error && typeof (error as { code?: unknown }).code === "string"
        ? (error as { code: string }).code
        : "";
    if (
      networkCode === "ECONNRESET" ||
      networkCode === "ECONNREFUSED" ||
      networkCode === "ENOTFOUND" ||
      networkCode === "ETIMEDOUT" ||
      networkCode === "EAI_AGAIN" ||
      /fetch failed|network|socket hang up|rate limit/i.test(error.message)
    ) {
      return true;
    }
  }

  return false;
}

export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
  delaysMs?: readonly number[];
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = { attempts: 3, baseDelayMs: 500 }
): Promise<T> {
  const attempts = options.attempts ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 500;
  let lastError: unknown;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isRetryable(error) || attempt === attempts - 1) {
        break;
      }
      const scheduledDelay =
        options.delaysMs && attempt < options.delaysMs.length
          ? options.delaysMs[attempt]
          : baseDelayMs * 2 ** attempt;
      await new Promise((resolve) =>
        setTimeout(resolve, scheduledDelay + Math.random() * 250)
      );
    }
  }

  throw lastError;
}
