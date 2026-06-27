import { createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import type { Pool } from "pg";
import type { RuntimeConfig } from "../config/runtimeConfig";
import { getPostgresPool } from "../db/pool";
import { enterpriseSessionTokenFromCookie } from "../enterprise/enterpriseSessionCookies";
import { verifiedEnterpriseSessionTokenPayload } from "../enterprise/enterpriseSessionTokens";

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

type RateLimitIdentityKind = "network" | "signed-session";
type RateLimitRouteClass = "enterprise-api" | "resource-generation";

interface RateLimitIdentity {
  actorRef?: string;
  kind: RateLimitIdentityKind;
  networkPeer: string;
  routeClass: RateLimitRouteClass;
  scopeKey: string;
  scopeKeyPreview: string;
  tenantRef?: string;
}

export interface RateLimitIncrementInput extends RateLimitIdentity {
  keyHash: string;
  limit: number;
  nowMs: number;
  requestId?: string;
  windowMs: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  backend: RuntimeConfig["rateLimitStore"];
  count: number;
  keyHash: string;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
  routeClass: RateLimitRouteClass;
}

export interface RateLimitStore {
  increment(input: RateLimitIncrementInput): Promise<RateLimitDecision>;
  reset?(): void;
}

const buckets = new Map<string, RateLimitBucket>();
const rateLimitRequestIdPattern = /^[a-zA-Z0-9._:-]{1,120}$/;
const rateLimitIdentityRefPattern = /^[A-Za-z0-9_.:-]{1,160}$/;
const enterpriseSessionProofMaxLength = 1024;
const enterpriseSessionProofPattern = /^dst1\.[A-Za-z0-9_-]{16,768}\.[A-Za-z0-9_-]{32,128}$/;

function normalizeNetworkAddress(value: string | undefined): string {
  const trimmed = value?.trim().toLowerCase();

  if (!trimmed) {
    return "unknown";
  }

  return trimmed.startsWith("::ffff:") ? trimmed.slice("::ffff:".length) : trimmed;
}

function routeClassForPath(path: string): RateLimitRouteClass {
  return path.startsWith("/api/generate-resource") ? "resource-generation" : "enterprise-api";
}

function safeIdentityRef(value: string | undefined): string | undefined {
  const trimmed = value?.trim();

  return trimmed && rateLimitIdentityRefPattern.test(trimmed) ? trimmed : undefined;
}

function sanitizedEnterpriseSessionProof(value: string | undefined): string | undefined {
  const trimmed = value?.trim();

  if (
    !trimmed ||
    trimmed.length > enterpriseSessionProofMaxLength ||
    !enterpriseSessionProofPattern.test(trimmed)
  ) {
    return undefined;
  }

  return trimmed;
}

function requestSessionProof(request: Request): string | undefined {
  const explicitProof = sanitizedEnterpriseSessionProof(request.header("x-digentra-session-token"));

  if (explicitProof) {
    return explicitProof;
  }

  const cookieProof = sanitizedEnterpriseSessionProof(enterpriseSessionTokenFromCookie(request));

  if (cookieProof) {
    return cookieProof;
  }

  const authorization = request.header("authorization")?.trim();
  const bearerMatch = authorization?.match(/^Bearer\s+(.+)$/i);

  return sanitizedEnterpriseSessionProof(bearerMatch?.[1]);
}

function hashScopeKey(scopeKey: string): string {
  return `sha256:${createHash("sha256").update(scopeKey, "utf8").digest("hex")}`;
}

function hashedPreview(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex").slice(0, 16);
}

function resolveRateLimitIdentity(request: Request): RateLimitIdentity {
  const routeClass = routeClassForPath(request.path);
  const networkPeer = normalizeNetworkAddress(request.socket?.remoteAddress || request.ip);
  const proof = requestSessionProof(request);
  const payload = proof ? verifiedEnterpriseSessionTokenPayload(proof) : undefined;
  const actorRef = safeIdentityRef(payload?.userId);
  const tenantRef = safeIdentityRef(payload?.tenantId);

  if (actorRef) {
    return {
      actorRef,
      kind: "signed-session",
      networkPeer,
      routeClass,
      scopeKey: `tenant:${tenantRef ?? "unscoped"}:actor:${actorRef}:route:${routeClass}`,
      scopeKeyPreview: `tenant:${tenantRef ?? "unscoped"}:actor:${actorRef}:route:${routeClass}`,
      tenantRef
    };
  }

  return {
    kind: "network",
    networkPeer,
    routeClass,
    scopeKey: `network:${networkPeer}:route:${routeClass}`,
    scopeKeyPreview: `network:sha256:${hashedPreview(networkPeer)}:route:${routeClass}`
  };
}

function sanitizedRateLimitRequestId(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();

  return rateLimitRequestIdPattern.test(trimmed) ? trimmed : undefined;
}

function generatedRateLimitRequestId(): string {
  return `api_${Date.now()}`;
}

function rateLimitRequestId(request: Request, response: Response): string {
  return (
    sanitizedRateLimitRequestId(response.locals.requestId) ??
    sanitizedRateLimitRequestId(request.header("x-digentra-request-id")) ??
    generatedRateLimitRequestId()
  );
}

function buildDecision(input: {
  backend: RuntimeConfig["rateLimitStore"];
  count: number;
  keyHash: string;
  limit: number;
  resetAtMs: number;
  routeClass: RateLimitRouteClass;
}): RateLimitDecision {
  const remaining = Math.max(input.limit - input.count, 0);
  const retryAfterSeconds = Math.max(Math.ceil((input.resetAtMs - Date.now()) / 1000), 1);

  return {
    allowed: input.count <= input.limit,
    backend: input.backend,
    count: input.count,
    keyHash: input.keyHash,
    limit: input.limit,
    remaining,
    resetAtMs: input.resetAtMs,
    retryAfterSeconds,
    routeClass: input.routeClass
  };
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

export function createMemoryRateLimitStore(): RateLimitStore {
  return {
    async increment(input) {
      pruneExpiredBuckets(input.nowMs);

      const current = buckets.get(input.keyHash);
      const bucket =
        current && current.resetAt > input.nowMs
          ? current
          : {
              count: 0,
              resetAt: input.nowMs + input.windowMs
            };

      bucket.count += 1;
      buckets.set(input.keyHash, bucket);

      return buildDecision({
        backend: "memory",
        count: bucket.count,
        keyHash: input.keyHash,
        limit: input.limit,
        resetAtMs: bucket.resetAt,
        routeClass: input.routeClass
      });
    },
    reset() {
      buckets.clear();
    }
  };
}

export function createPostgresRateLimitStore(pool: Pool = getPostgresPool()): RateLimitStore {
  return {
    async increment(input) {
      const windowStartMs = Math.floor(input.nowMs / input.windowMs) * input.windowMs;
      const windowStartAt = new Date(windowStartMs);
      const resetAt = new Date(windowStartMs + input.windowMs);
      const result = await pool.query<{
        requestCount: number | string;
        resetAt: Date | string;
      }>(
        `
          INSERT INTO enterprise_rate_limit_counters (
            scope_key_hash,
            scope_key_preview,
            route_class,
            identity_kind,
            tenant_ref,
            actor_ref,
            window_start_at,
            reset_at,
            limit_value,
            window_ms,
            request_count,
            blocked_count,
            last_request_id,
            first_seen_at,
            last_seen_at,
            last_blocked_at
          )
          VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
            1,
            CASE WHEN 1 > $9 THEN 1 ELSE 0 END,
            $11,
            to_timestamp($12 / 1000.0),
            to_timestamp($12 / 1000.0),
            CASE WHEN 1 > $9 THEN to_timestamp($12 / 1000.0) ELSE NULL END
          )
          ON CONFLICT (scope_key_hash, window_start_at)
          DO UPDATE SET
            request_count = enterprise_rate_limit_counters.request_count + 1,
            blocked_count = enterprise_rate_limit_counters.blocked_count +
              CASE
                WHEN enterprise_rate_limit_counters.request_count + 1 > EXCLUDED.limit_value
                THEN 1
                ELSE 0
              END,
            last_blocked_at =
              CASE
                WHEN enterprise_rate_limit_counters.request_count + 1 > EXCLUDED.limit_value
                THEN EXCLUDED.last_seen_at
                ELSE enterprise_rate_limit_counters.last_blocked_at
              END,
            last_request_id = EXCLUDED.last_request_id,
            last_seen_at = EXCLUDED.last_seen_at,
            limit_value = EXCLUDED.limit_value,
            reset_at = EXCLUDED.reset_at,
            updated_at = now(),
            window_ms = EXCLUDED.window_ms
          RETURNING request_count AS "requestCount", reset_at AS "resetAt"
        `,
        [
          input.keyHash,
          input.scopeKeyPreview,
          input.routeClass,
          input.kind,
          input.tenantRef ?? null,
          input.actorRef ?? null,
          windowStartAt,
          resetAt,
          input.limit,
          input.windowMs,
          input.requestId ?? null,
          input.nowMs
        ]
      );
      const row = result.rows[0];
      const count = Number(row?.requestCount ?? 0);
      const resetAtMs =
        row?.resetAt instanceof Date ? row.resetAt.getTime() : Date.parse(String(row?.resetAt));

      return buildDecision({
        backend: "postgres",
        count,
        keyHash: input.keyHash,
        limit: input.limit,
        resetAtMs: Number.isFinite(resetAtMs) ? resetAtMs : resetAt.getTime(),
        routeClass: input.routeClass
      });
    }
  };
}

function rateLimitStoreForConfig(config: RuntimeConfig): RateLimitStore {
  return config.rateLimitStore === "postgres"
    ? createPostgresRateLimitStore()
    : createMemoryRateLimitStore();
}

function writeRateLimitHeaders(response: Response, decision: RateLimitDecision): void {
  response.setHeader("X-RateLimit-Limit", String(decision.limit));
  response.setHeader("X-RateLimit-Remaining", String(decision.remaining));
  response.setHeader("X-RateLimit-Reset", String(Math.ceil(decision.resetAtMs / 1000)));
  response.setHeader("X-RateLimit-Store", decision.backend);
}

function sendRateLimitUnavailable(
  request: Request,
  response: Response
): void {
  const requestId = rateLimitRequestId(request, response);
  const message = "Rate limit service is unavailable. Please retry later.";

  response.setHeader("x-digentra-request-id", requestId);
  response.status(503).json({
    success: false,
    error: message,
    requestId,
    errorInfo: {
      code: "rate_limit_unavailable",
      message,
      requestId,
      status: 503
    }
  });
}

function sendRateLimitExceeded(
  request: Request,
  response: Response,
  decision: RateLimitDecision
): void {
  const requestId = rateLimitRequestId(request, response);
  const message = "Rate limit exceeded. Please wait before retrying.";

  response.setHeader("x-digentra-request-id", requestId);
  response.setHeader("Retry-After", String(decision.retryAfterSeconds));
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
          message: `Retry after ${decision.retryAfterSeconds} second(s).`
        }
      ]
    },
    retryAfterSeconds: decision.retryAfterSeconds
  });
}

export function createRateLimitMiddleware(
  config: RuntimeConfig,
  options: { store?: RateLimitStore } = {}
) {
  const store = options.store ?? rateLimitStoreForConfig(config);

  return async function rateLimitMiddleware(
    request: Request,
    response: Response,
    next: NextFunction
  ) {
    if (request.method === "OPTIONS") {
      next();
      return;
    }

    const nowMs = Date.now();
    const identity = resolveRateLimitIdentity(request);
    const requestId = rateLimitRequestId(request, response);
    const keyHash = hashScopeKey(identity.scopeKey);

    try {
      const decision = await store.increment({
        ...identity,
        keyHash,
        limit: config.rateLimitMax,
        nowMs,
        requestId,
        windowMs: config.rateLimitWindowMs
      });

      writeRateLimitHeaders(response, decision);

      if (!decision.allowed) {
        sendRateLimitExceeded(request, response, decision);
        return;
      }

      next();
    } catch (error) {
      const postgresError =
        typeof error === "object" && error !== null
          ? (error as { code?: unknown; constraint?: unknown; message?: unknown })
          : undefined;

      console.warn(
        JSON.stringify({
          code: typeof postgresError?.code === "string" ? postgresError.code : "rate_limit_store_error",
          constraint:
            typeof postgresError?.constraint === "string" ? postgresError.constraint : undefined,
          level: "warn",
          message: "Rate limit store increment failed.",
          reason: error instanceof Error ? error.message : "Rate limit store increment failed.",
          requestId
        })
      );
      sendRateLimitUnavailable(request, response);
    }
  };
}

export function resetRateLimitBucketsForTests(): void {
  buckets.clear();
}
