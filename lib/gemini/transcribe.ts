import { DEFAULT_CUSTOM_VOCABULARY } from "../categories.ts";
import { AppError } from "../errors/app-error.ts";
import { TRANSCRIBE_INSTRUCTION } from "../prompts/transcribe.ts";
import type { LabProfile } from "../types.ts";
import {
  isAbortOrTimeoutError,
  MODEL_RETRY_DELAYS_MS,
  MODEL_TIMEOUT_MS,
  withRetry,
} from "../utils/retry.ts";
import { getAudioAiClient } from "./client.ts";

function parseLanguageCodes(): string[] | undefined {
  const raw = process.env.GEMINI_LANGUAGE_CODES?.trim();
  if (!raw) {
    return ["en-AU"];
  }
  if (raw.toLowerCase() === "auto") {
    return undefined;
  }
  if (raw.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const cleaned = parsed
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.trim())
          .filter(Boolean);
        if (cleaned.length === 1 && cleaned[0].toLowerCase() === "auto") {
          return undefined;
        }
        if (cleaned.length > 0) {
          return cleaned;
        }
      }
    } catch {
      // Fall through to comma-separated parsing.
    }
  }
  const split = raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (split.length === 1 && split[0].toLowerCase() === "auto") {
    return undefined;
  }
  return split.length > 0 ? split : ["en-AU"];
}

export function getConfiguredLanguageProfile(): string {
  const codes = parseLanguageCodes();
  if (!codes || codes.length === 0) {
    return "auto";
  }
  return codes.join(",");
}

function parseCustomVocabulary(): string[] {
  const raw = process.env.GEMINI_CUSTOM_VOCABULARY?.trim();
  if (!raw) {
    return [...DEFAULT_CUSTOM_VOCABULARY];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const terms = parsed
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 1000);
      if (terms.length > 0) {
        return terms;
      }
    }
  } catch {
    // Fall back to default NZ vocabulary if env JSON is malformed.
  }
  return [...DEFAULT_CUSTOM_VOCABULARY];
}

function extractInteractionText(interaction: {
  output_text?: string;
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
}): string {
  if (interaction.output_text && interaction.output_text.trim().length > 0) {
    return interaction.output_text.trim();
  }
  if (!Array.isArray(interaction.steps)) {
    return "";
  }
  const parts: string[] = [];
  for (const step of interaction.steps) {
    if (step.type === "model_output" && Array.isArray(step.content)) {
      for (const block of step.content) {
        if (block.type === "text" && typeof block.text === "string") {
          parts.push(block.text);
        }
      }
    }
  }
  return parts.join("").trim();
}

export interface TranscribeInput {
  bytes: Buffer;
  mimeType: string;
  customVocabulary?: string[];
  languageProfile?: LabProfile;
}

export interface TranscribeResult {
  transcript: string;
  detectedLanguage?: string;
}

export async function transcribeAudio(
  input: TranscribeInput
): Promise<TranscribeResult> {
  const audioAi = getAudioAiClient();

  let languageCodes: string[] | undefined;
  if (input.languageProfile === "auto") {
    languageCodes = undefined;
  } else if (
    input.languageProfile === "en-AU" ||
    input.languageProfile === "en-GB"
  ) {
    languageCodes = [input.languageProfile];
  } else {
    languageCodes = parseLanguageCodes();
  }

  const baseVocabulary = parseCustomVocabulary();
  const customVocabulary =
    input.customVocabulary && input.customVocabulary.length > 0
      ? Array.from(new Set([...input.customVocabulary, ...baseVocabulary])).slice(
          0,
          1000
        )
      : baseVocabulary;

  const transcriptionConfig: {
    language_codes?: string[];
    custom_vocabulary: string[];
    mode: "verbatim";
  } = {
    custom_vocabulary: customVocabulary,
    mode: "verbatim",
  };

  if (languageCodes && languageCodes.length > 0) {
    transcriptionConfig.language_codes = languageCodes;
  }

  const interaction = await withRetry(
    async () => {
      const controller = new AbortController();
      const timeoutId = setTimeout(
        () => controller.abort(),
        MODEL_TIMEOUT_MS
      );

      try {
        return await audioAi.interactions.create(
          {
            model: "gemini-3.5-transcribe",
            input: [
              {
                type: "audio",
                data: input.bytes.toString("base64"),
                mime_type: input.mimeType,
              },
              {
                type: "text",
                text: TRANSCRIBE_INSTRUCTION,
              },
            ],
            generation_config: {
              transcription_config: transcriptionConfig,
            },
            store: false,
          },
          {
            signal: controller.signal,
            timeout_ms: MODEL_TIMEOUT_MS,
            retries: { strategy: "none" },
          }
        );
      } catch (error) {
        if (error instanceof AppError) {
          throw error;
        }
        if (controller.signal.aborted || isAbortOrTimeoutError(error)) {
          throw new AppError(
            "TRANSCRIPTION_FAILED",
            "Transcription timed out. Your audio draft is saved — please retry.",
            504,
            error
          );
        }
        const status =
          error && typeof error === "object" && "status" in error
            ? Number((error as { status?: unknown }).status)
            : NaN;
        if (status === 413) {
          throw new AppError(
            "FILE_TOO_LARGE",
            "Audio upload exceeds the 25 MB size limit.",
            413,
            error
          );
        }
        if (status === 415) {
          throw new AppError(
            "UNSUPPORTED_AUDIO",
            "Unsupported audio format.",
            415,
            error
          );
        }
        if (status === 400 || status === 422) {
          throw new AppError(
            "INVALID_INPUT",
            "Could not process this audio upload.",
            400,
            error
          );
        }
        if (status === 429) {
          throw new AppError(
            "RATE_LIMITED",
            "Transcription service is busy. Please retry shortly.",
            429,
            error
          );
        }
        throw new AppError(
          "TRANSCRIPTION_FAILED",
          "Could not transcribe audio right now. Please retry.",
          502,
          error
        );
      } finally {
        clearTimeout(timeoutId);
      }
    },
    {
      attempts: 4,
      baseDelayMs: 500,
      delaysMs: MODEL_RETRY_DELAYS_MS,
    }
  );

  const transcript = extractInteractionText(interaction);
  if (!transcript) {
    throw new AppError(
      "TRANSCRIPTION_FAILED",
      "Could not transcribe audio right now. Please retry.",
      502
    );
  }

  return {
    transcript,
    detectedLanguage: languageCodes?.[0] ?? "auto",
  };
}
