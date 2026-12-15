export type ErrorCode =
  | "INVALID_INPUT"
  | "FILE_TOO_LARGE"
  | "UNSUPPORTED_AUDIO"
  | "TRANSCRIPTION_FAILED"
  | "POLISH_FAILED"
  | "MERGE_FAILED"
  | "RATE_LIMITED"
  | "INTERNAL";

export class AppError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public status = 500,
    public cause?: unknown
  ) {
    super(message);
    this.name = "AppError";
  }
}
