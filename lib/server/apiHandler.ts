import crypto from "node:crypto";
import type { Request, Response } from "express";
import { AppError } from "../errors/app-error.ts";

export function withApiHandler(
  route: string,
  handler: (req: Request, res: Response) => Promise<void>
) {
  return async (req: Request, res: Response): Promise<void> => {
    const requestId = crypto.randomUUID();
    const startedAt = Date.now();

    try {
      await handler(req, res);
      console.info(
        JSON.stringify({
          requestId,
          route,
          durationMs: Date.now() - startedAt,
          errorCode: null,
        })
      );
    } catch (error) {
      const appError =
        error instanceof AppError
          ? error
          : new AppError("INTERNAL", "Unexpected server error.", 500, error);

      console.info(
        JSON.stringify({
          requestId,
          route,
          durationMs: Date.now() - startedAt,
          errorCode: appError.code,
        })
      );

      res.status(appError.status).json({
        error: appError.message,
        code: appError.code,
      });
    }
  };
}
