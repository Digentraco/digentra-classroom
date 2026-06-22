import type { NextFunction, Request, Response } from "express";
import type { RuntimeConfig } from "../config/runtimeConfig";

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateLimitBucket>();
const rateLimitRequestIdPattern = /^[a-zA-Z0-9._:-]{1,120}$/;

function normalizeNetworkAddress(value: string | undefined): string {
  const trimmed = value?.trim().toLowerCase();

  if (!trimmed) {
    return "unknown";
  }

  return trimmed.startsWith("::ffff:") ? trimmed.slice("::ffff:".length) : trimmed;
}

function resolveClientKey(request: Request): string {
  const networkPeer = normalizeNetworkAddress(request.socket?.remoteAddress || request.ip);
  const apiScope = request.path.startsWith("/api/generate-resource")
    ? "resource-generation"
    : "enterprise";

  return `network:${networkPeer}:${apiScope}`;
}

function sanitizedRateLimitRequestId(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();

  return rateLimitRequestIdPattern.test(trimmed) ? trimmed : undefined;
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
        sanitizedRateLimitRequestId(response.locals.requestId) ??
        sanitizedRateLimitRequestId(request.header("x-digentra-request-id")) ??
        `api_${Date.now()}`;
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

export function resetRateLimitBucketsForTests(): void {
  buckets.clear();
}
