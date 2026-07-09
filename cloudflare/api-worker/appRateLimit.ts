import { sha256Hex } from "./cryptoPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

type WorkerAppRateLimitConfig = {
  workerAppRateLimitMax: number;
  workerAppRateLimitStore: "disabled" | "postgres";
  workerAppRateLimitWindowMs: number;
};

type WorkerAppRateLimitClient = {
  query(
    text: string,
    values?: readonly unknown[]
  ): Promise<{ rows: Array<Record<string, unknown>> }>;
};

const workerRateLimitRequestIdPattern = /^[A-Za-z0-9._:-]{1,120}$/;
const workerRateLimitIdentityRefPattern = /^[A-Za-z0-9_.:-]{1,160}$/;

export const workerAppRateLimitCounterSql = `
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
  $1, $2, 'enterprise-api', 'signed-session', $3, $4, $5, $6, $7, $8,
  1,
  CASE WHEN 1 > $7 THEN 1 ELSE 0 END,
  $9,
  to_timestamp($10 / 1000.0),
  to_timestamp($10 / 1000.0),
  CASE WHEN 1 > $7 THEN to_timestamp($10 / 1000.0) ELSE NULL END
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
`;

function safeWorkerRateLimitRef(value: string | undefined): string {
  const trimmed = value?.trim();

  return trimmed && workerRateLimitIdentityRefPattern.test(trimmed) ? trimmed : "unscoped";
}

function safeWorkerRateLimitRequestId(value: string | undefined): string | null {
  const trimmed = value?.trim();

  return trimmed && workerRateLimitRequestIdPattern.test(trimmed) ? trimmed : null;
}

export async function enforceWorkerAppRateLimit(input: {
  authority: { userExternalKey: string };
  client: WorkerAppRateLimitClient;
  config: WorkerAppRateLimitConfig;
  now: Date;
  request: Request;
  tenantExternalKey: string;
}): Promise<void> {
  if (input.config.workerAppRateLimitStore === "disabled") {
    return;
  }

  const nowMs = input.now.getTime();
  const windowStartMs =
    Math.floor(nowMs / input.config.workerAppRateLimitWindowMs) *
    input.config.workerAppRateLimitWindowMs;
  const resetAt = new Date(windowStartMs + input.config.workerAppRateLimitWindowMs);
  const tenantRef = safeWorkerRateLimitRef(input.tenantExternalKey);
  const actorRef = safeWorkerRateLimitRef(input.authority.userExternalKey);
  const scopeKeyPreview = `tenant:${tenantRef}:actor:${actorRef}:route:enterprise-api`;
  const scopeKeyHash = `sha256:${await sha256Hex(scopeKeyPreview)}`;
  const result = await input.client.query(workerAppRateLimitCounterSql, [
    scopeKeyHash,
    scopeKeyPreview,
    tenantRef,
    actorRef,
    new Date(windowStartMs),
    resetAt,
    input.config.workerAppRateLimitMax,
    input.config.workerAppRateLimitWindowMs,
    safeWorkerRateLimitRequestId(
      input.request.headers.get("X-Digentra-Request-Id") ?? undefined
    ),
    nowMs
  ]);
  const requestCount = Number(result.rows[0]?.requestCount ?? 0);

  if (!Number.isFinite(requestCount)) {
    throw new WorkerAuthorizationError(503, "worker_rate_limit_unavailable");
  }

  if (requestCount > input.config.workerAppRateLimitMax) {
    throw new WorkerAuthorizationError(429, "worker_rate_limit_exceeded");
  }
}
