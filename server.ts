import "dotenv/config";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { AppError } from "./lib/errors/app-error.ts";
import { mergeNotesWithGemini } from "./lib/gemini/merge.ts";
import { polishTranscript } from "./lib/gemini/polish.ts";
import {
  getConfiguredLanguageProfile,
  transcribeAudio,
} from "./lib/gemini/transcribe.ts";
import {
  calcMergePayloadCharacters,
  MAX_MERGE_CHARACTERS,
} from "./lib/mergeLimits.ts";
import {
  LabConfigResponseSchema,
  LabPromoteRequestSchema,
  LabPromoteResponseSchema,
  LabTranscribeMetadataSchema,
  LabTranscribeResponseSchema,
  MergeRequestSchema,
  MergeResponseSchema,
  PolishRequestSchema,
  PolishResponseSchema,
  TranscribeMetadataSchema,
  TranscribeResponseSchema,
} from "./lib/schemas/api.ts";
import { withApiHandler } from "./lib/server/apiHandler.ts";
import {
  normalizeIdempotencyKey,
  runWithIdempotency,
} from "./lib/server/idempotency.ts";
import {
  isLabEnabledOnServer,
  updateDefaultLanguageProfile,
} from "./lib/server/labEnv.ts";
import { createRateLimiter } from "./lib/server/rateLimit.ts";

const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const ALLOWED_AUDIO_MIME_TYPES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/wav",
  "audio/ogg",
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AUDIO_BYTES,
    files: 1,
  },
});

function runSingleAudioUpload(req: Request, res: Response): Promise<void> {
  return new Promise((resolve, reject) => {
    upload.single("audio")(req, res, (err: unknown) => {
      if (!err) {
        resolve();
        return;
      }
      if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
        reject(
          new AppError(
            "FILE_TOO_LARGE",
            "Audio upload exceeds the 25 MB size limit.",
            413,
            err
          )
        );
        return;
      }
      reject(
        new AppError(
          "INVALID_INPUT",
          "Invalid multipart audio upload.",
          400,
          err
        )
      );
    });
  });
}

function normalizeMimeType(rawMime: string | undefined): string {
  if (!rawMime) return "";
  return rawMime.split(";")[0].trim().toLowerCase();
}

async function createServer() {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  const isDev = process.env.NODE_ENV !== "production";
  const cspHeader = [
    "default-src 'self'",
    isDev
      ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
      : "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    isDev ? "connect-src 'self' ws: wss:" : "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Content-Security-Policy", cspHeader);
    next();
  });

  const apiRateLimit = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 20,
  });

  const labRateLimit = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 60,
  });

  function assertLabEnabled(): void {
    if (!isLabEnabledOnServer()) {
      throw new AppError("INVALID_INPUT", "Accuracy lab is disabled.", 404);
    }
  }

  app.post(
    "/api/transcribe",
    apiRateLimit,
    withApiHandler("/api/transcribe", async (req: Request, res: Response) => {
      const idempotencyKey = normalizeIdempotencyKey(
        req.header("Idempotency-Key")
      );

      await runSingleAudioUpload(req, res);

      const file = req.file;
      if (!file || file.buffer.length === 0) {
        throw new AppError("INVALID_INPUT", "Audio file is required.", 400);
      }

      if (file.buffer.length > MAX_AUDIO_BYTES) {
        throw new AppError(
          "FILE_TOO_LARGE",
          "Audio upload exceeds the 25 MB size limit.",
          413
        );
      }

      const mimeType = normalizeMimeType(file.mimetype);
      if (!ALLOWED_AUDIO_MIME_TYPES.has(mimeType)) {
        throw new AppError(
          "UNSUPPORTED_AUDIO",
          "Unsupported audio format. Accepted formats: WebM, MP4, MP3, WAV, OGG.",
          415
        );
      }

      const metadataParsed = TranscribeMetadataSchema.safeParse(req.body ?? {});
      if (!metadataParsed.success) {
        throw new AppError(
          "INVALID_INPUT",
          "Invalid transcription metadata.",
          400
        );
      }

      const execution = await runWithIdempotency({
        route: "/api/transcribe",
        idempotencyKey,
        execute: async () => {
          const result = await transcribeAudio({
            bytes: file.buffer,
            mimeType,
            customVocabulary: metadataParsed.data.customVocabulary,
          });

          const responseBody = TranscribeResponseSchema.parse({
            transcript: result.transcript,
            detectedLanguage: result.detectedLanguage ?? "en-AU",
            durationSeconds: metadataParsed.data.durationSeconds,
          });

          return { status: 200, body: responseBody };
        },
      });

      res.setHeader("X-Idempotency-Cache", execution.cacheStatus);
      res.status(execution.status).json(execution.body);
    })
  );

  app.all(
    "/api/transcribe",
    withApiHandler("/api/transcribe", async (_req: Request, res: Response) => {
      res.setHeader("Allow", "POST");
      throw new AppError("INVALID_INPUT", "Method not allowed.", 405);
    })
  );

  app.post(
    "/api/polish",
    apiRateLimit,
    express.json({ limit: "1mb" }),
    withApiHandler("/api/polish", async (req: Request, res: Response) => {
      const idempotencyKey = normalizeIdempotencyKey(
        req.header("Idempotency-Key")
      );

      const parsed = PolishRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          "INVALID_INPUT",
          "A non-empty transcript string is required.",
          400
        );
      }

      const execution = await runWithIdempotency({
        route: "/api/polish",
        idempotencyKey,
        execute: async () => {
          const result = await polishTranscript(parsed.data);
          const responseBody = PolishResponseSchema.parse(result);
          return { status: 200, body: responseBody };
        },
      });

      res.setHeader("X-Idempotency-Cache", execution.cacheStatus);
      res.status(execution.status).json(execution.body);
    })
  );

  app.all(
    "/api/polish",
    withApiHandler("/api/polish", async (_req: Request, res: Response) => {
      res.setHeader("Allow", "POST");
      throw new AppError("INVALID_INPUT", "Method not allowed.", 405);
    })
  );

  app.post(
    "/api/merge",
    apiRateLimit,
    express.json({ limit: "2mb" }),
    withApiHandler("/api/merge", async (req: Request, res: Response) => {
      const idempotencyKey = normalizeIdempotencyKey(
        req.header("Idempotency-Key")
      );

      const parsed = MergeRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          "INVALID_INPUT",
          "Invalid merge request payload.",
          400
        );
      }

      const {
        notes,
        instruction,
        includeRawTranscript,
        categories,
        isIntermediateBatch,
      } = parsed.data;

      if (notes.length < 2) {
        throw new AppError(
          "INVALID_INPUT",
          "Select at least two notes to merge.",
          400
        );
      }

      const includeRaw = includeRawTranscript === true;
      const sanitizedNotes = notes.map((note) => ({
        id: note.id,
        title: note.title,
        createdAt: note.createdAt,
        category: note.category,
        tags: note.tags,
        markdown: note.markdown,
        ...(includeRaw && note.rawTranscript
          ? { rawTranscript: note.rawTranscript }
          : {}),
      }));

      const totalChars = calcMergePayloadCharacters(
        sanitizedNotes,
        instruction,
        includeRaw
      );

      if (totalChars > MAX_MERGE_CHARACTERS) {
        throw new AppError(
          "INVALID_INPUT",
          "Selected notes exceed the 40,000-character merge limit. Split into smaller batches first.",
          400
        );
      }

      const execution = await runWithIdempotency({
        route: "/api/merge",
        idempotencyKey,
        execute: async () => {
          const result = await mergeNotesWithGemini({
            notes: sanitizedNotes,
            instruction,
            includeRawTranscript: includeRaw,
            categories,
            isIntermediateBatch,
          });

          const responseBody = MergeResponseSchema.parse(result);
          return { status: 200, body: responseBody };
        },
      });

      res.setHeader("X-Idempotency-Cache", execution.cacheStatus);
      res.status(execution.status).json(execution.body);
    })
  );

  app.all(
    "/api/merge",
    withApiHandler("/api/merge", async (_req: Request, res: Response) => {
      res.setHeader("Allow", "POST");
      throw new AppError("INVALID_INPUT", "Method not allowed.", 405);
    })
  );

  app.get(
    "/api/lab/config",
    withApiHandler("/api/lab/config", async (_req: Request, res: Response) => {
      assertLabEnabled();
      const configured = getConfiguredLanguageProfile();
      const responseBody = LabConfigResponseSchema.parse({
        defaultProfile: configured,
        envValue: configured,
      });
      res.status(200).json(responseBody);
    })
  );

  app.all(
    "/api/lab/config",
    withApiHandler("/api/lab/config", async (_req: Request, res: Response) => {
      assertLabEnabled();
      res.setHeader("Allow", "GET");
      throw new AppError("INVALID_INPUT", "Method not allowed.", 405);
    })
  );

  app.post(
    "/api/lab/transcribe",
    labRateLimit,
    withApiHandler(
      "/api/lab/transcribe",
      async (req: Request, res: Response) => {
        assertLabEnabled();
        await runSingleAudioUpload(req, res);

        const file = req.file;
        if (!file || file.buffer.length === 0) {
          throw new AppError("INVALID_INPUT", "Audio file is required.", 400);
        }

        if (file.buffer.length > MAX_AUDIO_BYTES) {
          throw new AppError(
            "FILE_TOO_LARGE",
            "Audio upload exceeds the 25 MB size limit.",
            413
          );
        }

        const mimeType = normalizeMimeType(file.mimetype);
        if (!ALLOWED_AUDIO_MIME_TYPES.has(mimeType)) {
          throw new AppError(
            "UNSUPPORTED_AUDIO",
            "Unsupported audio format. Accepted formats: WebM, MP4, MP3, WAV, OGG.",
            415
          );
        }

        const metadataParsed = LabTranscribeMetadataSchema.safeParse(
          req.body ?? {}
        );
        if (!metadataParsed.success) {
          throw new AppError(
            "INVALID_INPUT",
            "Invalid lab transcription profile.",
            400
          );
        }

        const startedAt = Date.now();
        const result = await transcribeAudio({
          bytes: file.buffer,
          mimeType,
          customVocabulary: metadataParsed.data.customVocabulary,
          languageProfile: metadataParsed.data.profile,
        });
        const durationMs = Math.max(0, Date.now() - startedAt);

        const responseBody = LabTranscribeResponseSchema.parse({
          profile: metadataParsed.data.profile,
          transcript: result.transcript,
          detectedLanguage: result.detectedLanguage,
          durationMs,
        });

        res.status(200).json(responseBody);
      }
    )
  );

  app.all(
    "/api/lab/transcribe",
    withApiHandler(
      "/api/lab/transcribe",
      async (_req: Request, res: Response) => {
        assertLabEnabled();
        res.setHeader("Allow", "POST");
        throw new AppError("INVALID_INPUT", "Method not allowed.", 405);
      }
    )
  );

  app.post(
    "/api/lab/promote",
    apiRateLimit,
    express.json({ limit: "16kb" }),
    withApiHandler(
      "/api/lab/promote",
      async (req: Request, res: Response) => {
        assertLabEnabled();
        const parsed = LabPromoteRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new AppError(
            "INVALID_INPUT",
            "Profile and explicit confirmation are required.",
            400
          );
        }

        const updated = await updateDefaultLanguageProfile(parsed.data.profile);
        const responseBody = LabPromoteResponseSchema.parse({
          defaultProfile: parsed.data.profile,
          envValue: updated.envValue,
          persistedToEnvFile: updated.persistedToEnvFile,
        });

        res.status(200).json(responseBody);
      }
    )
  );

  app.all(
    "/api/lab/promote",
    withApiHandler("/api/lab/promote", async (_req: Request, res: Response) => {
      assertLabEnabled();
      res.setHeader("Allow", "POST");
      throw new AppError("INVALID_INPUT", "Method not allowed.", 405);
    })
  );

  app.all(
    "/api/*",
    withApiHandler("/api/*", async () => {
      throw new AppError("INVALID_INPUT", "API route not found.", 404);
    })
  );

  // Catch malformed JSON bodies or unexpected middleware errors without exposing stack traces.
  app.use(
    (
      err: unknown,
      req: Request,
      res: Response,
      _next: NextFunction
    ) => {
      if (req.path.startsWith("/api/")) {
        if (err instanceof AppError) {
          res.status(err.status).json({ error: err.message, code: err.code });
          return;
        }
        if (
          typeof err === "object" &&
          err !== null &&
          "type" in err &&
          (err as { type?: string }).type === "entity.parse.failed"
        ) {
          res.status(400).json({
            error: "Invalid JSON request body.",
            code: "INVALID_INPUT",
          });
          return;
        }
        res.status(500).json({
          error: "Unexpected server error.",
          code: "INTERNAL",
        });
        return;
      }
      res.status(500).send("Internal server error");
    }
  );

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, "0.0.0.0", () => {
    console.info(`Kōrero Notes server listening on port ${port}`);
  });
}

void createServer();
