import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { AppError } from "../errors/app-error.ts";

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
}) {
  const store = new Map<string, RateLimitEntry>();

  return function rateLimitMiddleware(
    req: Request,
    res: Response,
    next: NextFunction
  ): void {
    const now = Date.now();

    if (store.size > 2000) {
      for (const [key, entry] of store.entries()) {
        if (entry.resetAt <= now) {
          store.delete(key);
        }
      }
    }

    const clientIp = req.ip || req.socket.remoteAddress || "unknown";
    const existing = store.get(clientIp);

    if (!existing || existing.resetAt <= now) {
      store.set(clientIp, {
        count: 1,
        resetAt: now + options.windowMs,
      });
      next();
      return;
    }

    if (existing.count >= options.maxRequests) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((existing.resetAt - now) / 1000)
      );
      const err = new AppError(
        "RATE_LIMITED",
        "Too many requests. Please wait a moment and try again.",
        429
      );
      console.info(
        JSON.stringify({
          requestId: crypto.randomUUID(),
          route: req.path,
          durationMs: 0,
          errorCode: err.code,
        })
      );
      res.setHeader("Retry-After", String(retryAfterSeconds));
      res.status(err.status).json({
        error: err.message,
        code: err.code,
      });
      return;
    }

    existing.count += 1;
    next();
  };
}
