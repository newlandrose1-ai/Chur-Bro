import { AppError } from "../errors/app-error.ts";

const IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 1000;

export interface CachedIdempotentResponse<T = unknown> {
  status: number;
  body: T;
  expiresAt: number;
}

const completedCache = new Map<string, CachedIdempotentResponse>();
const inFlightRequests = new Map<string, Promise<CachedIdempotentResponse>>();

function pruneExpiredEntries(now: number): void {
  for (const [key, entry] of completedCache.entries()) {
    if (entry.expiresAt <= now) {
      completedCache.delete(key);
    }
  }

  if (completedCache.size > MAX_CACHE_ENTRIES) {
    const excess = completedCache.size - MAX_CACHE_ENTRIES;
    let removed = 0;
    for (const key of completedCache.keys()) {
      completedCache.delete(key);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

export function normalizeIdempotencyKey(
  rawHeader: string | undefined
): string | undefined {
  if (rawHeader === undefined) {
    return undefined;
  }
  const trimmed = rawHeader.trim();
  if (!trimmed) {
    return undefined;
  }
  if (trimmed.length > 160 || /[\r\n]/.test(trimmed)) {
    throw new AppError(
      "INVALID_INPUT",
      "Invalid Idempotency-Key header.",
      400
    );
  }
  return trimmed;
}

export async function runWithIdempotency<T>(params: {
  route: string;
  idempotencyKey?: string;
  execute: () => Promise<{ status: number; body: T }>;
}): Promise<{ status: number; body: T; cacheStatus: "HIT" | "MISS" | "BYPASS" }> {
  if (!params.idempotencyKey) {
    const fresh = await params.execute();
    return { ...fresh, cacheStatus: "BYPASS" };
  }

  const cacheKey = `${params.route}:${params.idempotencyKey}`;
  const now = Date.now();
  pruneExpiredEntries(now);

  const cached = completedCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return {
      status: cached.status,
      body: cached.body as T,
      cacheStatus: "HIT",
    };
  }

  const existingInFlight = inFlightRequests.get(cacheKey);
  if (existingInFlight) {
    const shared = await existingInFlight;
    return {
      status: shared.status,
      body: shared.body as T,
      cacheStatus: "HIT",
    };
  }

  const executionPromise: Promise<CachedIdempotentResponse> = (async () => {
    const result = await params.execute();
    const record: CachedIdempotentResponse = {
      status: result.status,
      body: result.body,
      expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
    };
    if (result.status >= 200 && result.status < 300) {
      completedCache.set(cacheKey, record);
    }
    return record;
  })();

  inFlightRequests.set(cacheKey, executionPromise);

  try {
    const resolved = await executionPromise;
    return {
      status: resolved.status,
      body: resolved.body as T,
      cacheStatus: "MISS",
    };
  } finally {
    inFlightRequests.delete(cacheKey);
  }
}

export function clearIdempotencyCacheForTests(): void {
  completedCache.clear();
  inFlightRequests.clear();
}
