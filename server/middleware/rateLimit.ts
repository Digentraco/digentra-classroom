import type { NextFunction, Request, Response } from "express";
import type { RuntimeConfig } from "../config/runtimeConfig";

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateLimitBucket>();

function resolveClientKey(request: Request): string {
  const tenantId = request.header("x-digentra-tenant-id")?.trim() || "public";
  const actorId =
    request.header("x-digentra-user-id")?.trim() ||
    request.header("x-digentra-session-id")?.trim() ||
    request.ip ||
    "anonymous";
  const apiScope = request.path.startsWith("/api/generate-resource")
    ? "resource-generation"
    : "enterprise";

  return `${tenantId}:${actorId}:${apiScope}`;
}

function pruneExpiredBuckets(now: number): void {
  if (buckets.size < 1_000) {
    return;
  }

  for (const [key, bucket] of buckets.entries()) {
    if (bucket.resetAt <= now) {
      buckets.delete(key);
    }
  }
}

export function createRateLimitMiddleware(config: RuntimeConfig) {
  return function rateLimitMiddleware(
    request: Request,
    response: Response,
    next: NextFunction
  ) {
    if (request.method === "OPTIONS") {
      next();
      return;
    }

    const now = Date.now();
    pruneExpiredBuckets(now);

    const key = resolveClientKey(request);
    const current = buckets.get(key);
    const bucket =
      current && current.resetAt > now
        ? current
        : {
            count: 0,
            resetAt: now + config.rateLimitWindowMs
          };

    bucket.count += 1;
    buckets.set(key, bucket);

    const remaining = Math.max(config.rateLimitMax - bucket.count, 0);
    const resetSeconds = Math.max(Math.ceil((bucket.resetAt - now) / 1000), 1);

    response.setHeader("X-RateLimit-Limit", String(config.rateLimitMax));
    response.setHeader("X-RateLimit-Remaining", String(remaining));
    response.setHeader("X-RateLimit-Reset", String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > config.rateLimitMax) {
      const requestId =
        typeof response.locals.requestId === "string"
          ? response.locals.requestId
          : request.header("x-digentra-request-id")?.trim() || `api_${Date.now()}`;
      const message = "Rate limit exceeded. Please wait before retrying.";

      response.setHeader("x-digentra-request-id", requestId);
      response.setHeader("Retry-After", String(resetSeconds));
      response.status(429).json({
        success: false,
        error: message,
        requestId,
        errorInfo: {
          code: "rate_limit_exceeded",
          message,
          requestId,
          status: 429,
          details: [
            {
              code: "retry_after",
              field: "request",
              message: `Retry after ${resetSeconds} second(s).`
            }
          ]
        },
        retryAfterSeconds: resetSeconds
      });
      return;
    }

    next();
  };
}
