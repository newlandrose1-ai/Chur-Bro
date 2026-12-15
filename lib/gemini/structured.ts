import type { ZodType } from "zod";
import { AppError, type ErrorCode } from "../errors/app-error.ts";
import {
  isAbortOrTimeoutError,
  MODEL_RETRY_DELAYS_MS,
  MODEL_TIMEOUT_MS,
  withRetry,
} from "../utils/retry.ts";
import { getAiClient } from "./client.ts";

export function buildStructuredNoteJsonSchema(
  categories: string[],
  descriptions: {
    title: string;
    markdown: string;
    summary: string;
  }
) {
  return {
    type: "object" as const,
    properties: {
      title: {
        type: "string" as const,
        description: descriptions.title,
      },
      category: {
        type: "string" as const,
        enum: categories,
      },
      tags: {
        type: "array" as const,
        items: { type: "string" as const },
        description: "Between 2 and 5 unique lowercase tags.",
      },
      summary: {
        type: "string" as const,
        description: descriptions.summary,
      },
      markdown: {
        type: "string" as const,
        description: descriptions.markdown,
      },
    },
    required: ["title", "category", "tags", "summary", "markdown"],
  };
}

function parseModelJson(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```json\s*([\s\S]*?)\s*```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(candidate);
}

function extractStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const err = error as { status?: unknown; statusCode?: unknown };
  if (typeof err.status === "number") return err.status;
  if (typeof err.statusCode === "number") return err.statusCode;
  return undefined;
}

async function runPrompt(options: {
  prompt: string;
  systemInstruction: string;
  jsonSchema: Record<string, unknown>;
  timeoutMs: number;
  errorCode: ErrorCode;
  failureMessage: string;
}): Promise<string> {
  const ai = getAiClient();
  const effectiveTimeoutMs = options.timeoutMs || MODEL_TIMEOUT_MS;

  const interaction = await withRetry(
    async () => {
      const controller = new AbortController();
      const timeoutId = setTimeout(
        () => controller.abort(),
        effectiveTimeoutMs
      );

      try {
        return await ai.interactions.create(
          {
            model: "gemini-4-hydrogen",
            input: options.prompt,
            system_instruction: options.systemInstruction,
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: options.jsonSchema,
            },
            generation_config: {
              thinking_level: "low",
            },
            store: false,
          },
          {
            signal: controller.signal,
            timeout_ms: effectiveTimeoutMs,
            retries: { strategy: "none" },
          }
        );
      } catch (error) {
        if (error instanceof AppError) {
          throw error;
        }
        if (controller.signal.aborted || isAbortOrTimeoutError(error)) {
          throw new AppError(
            options.errorCode,
            "The AI request timed out. Your draft is saved — please retry.",
            504,
            error
          );
        }
        const status = extractStatusCode(error);
        if (status === 400 || status === 422) {
          throw new AppError("INVALID_INPUT", options.failureMessage, 400, error);
        }
        if (status === 429) {
          throw new AppError(
            "RATE_LIMITED",
            "AI service is temporarily busy. Please retry shortly.",
            429,
            error
          );
        }
        throw new AppError(options.errorCode, options.failureMessage, 502, error);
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

  const text = interaction.output_text?.trim() ?? "";
  if (!text) {
    throw new AppError(options.errorCode, options.failureMessage, 502);
  }
  return text;
}

export async function runStructuredJsonWithRepair<T>(options: {
  prompt: string;
  systemInstruction: string;
  repairInstruction: string;
  jsonSchema: Record<string, unknown>;
  resultSchema: ZodType<T>;
  timeoutMs: number;
  errorCode: ErrorCode;
  failureMessage: string;
}): Promise<T> {
  const firstRaw = await runPrompt({
    prompt: options.prompt,
    systemInstruction: options.systemInstruction,
    jsonSchema: options.jsonSchema,
    timeoutMs: options.timeoutMs,
    errorCode: options.errorCode,
    failureMessage: options.failureMessage,
  });

  try {
    return options.resultSchema.parse(parseModelJson(firstRaw));
  } catch {
    const repairPrompt = `${options.prompt}\n\nPrevious invalid output:\n${firstRaw}`;
    const repairRaw = await runPrompt({
      prompt: repairPrompt,
      systemInstruction: `${options.systemInstruction}\n\n${options.repairInstruction}`,
      jsonSchema: options.jsonSchema,
      timeoutMs: options.timeoutMs,
      errorCode: options.errorCode,
      failureMessage: options.failureMessage,
    });

    try {
      return options.resultSchema.parse(parseModelJson(repairRaw));
    } catch (error) {
      throw new AppError(options.errorCode, options.failureMessage, 502, error);
    }
  }
}
