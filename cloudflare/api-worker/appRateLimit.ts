import { sha256Hex } from "./cryptoPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerAppRateLimitConfig = {
  workerAppRateLimitMax: number;
  workerAppRateLimitStore: "disabled" | "postgres";
  workerAppRateLimitWindowMs: number;
};

export type WorkerEnterpriseNetworkRateLimitOperation =
  | "invitation-accept"
  | "sso-bootstrap"
  | "clerk-webhook"
  | "fal-webhook"
  | "idp-directory-webhook";

type WorkerAppRateLimitClient = {
  query(
    text: string,
    values?: readonly unknown[]
  ): Promise<{ rows: Record<string, unknown>[] }>;
};

const workerRateLimitRequestIdPattern = /^[A-Za-z0-9._:-]{1,120}$/;
const workerRateLimitIdentityRefPattern = /^[A-Za-z0-9_.:-]{1,160}$/;
const workerTrustedNetworkPeerPattern = /^[0-9A-Fa-f:.]{1,64}$/;
const workerIdpDirectoryWebhookPathPattern =
  /^\/api\/enterprise\/security\/idp-directory-sync\/webhook\/[^/]+$/;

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

export const workerEnterpriseNetworkRateLimitCounterSql = `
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
  $1, $2, 'enterprise-api', 'network', NULL, NULL, $3, $4, $5, $6,
  1,
  CASE WHEN 1 > $5 THEN 1 ELSE 0 END,
  $7,
  to_timestamp($8 / 1000.0),
  to_timestamp($8 / 1000.0),
  CASE WHEN 1 > $5 THEN to_timestamp($8 / 1000.0) ELSE NULL END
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

function workerRateLimitWindow(config: WorkerAppRateLimitConfig, now: Date): {
  nowMs: number;
  resetAt: Date;
  windowStart: Date;
} {
  const nowMs = now.getTime();
  const windowStartMs =
    Math.floor(nowMs / config.workerAppRateLimitWindowMs) *
    config.workerAppRateLimitWindowMs;

  return {
    nowMs,
    resetAt: new Date(windowStartMs + config.workerAppRateLimitWindowMs),
    windowStart: new Date(windowStartMs)
  };
}

function assertWorkerRateLimitCount(requestCountValue: unknown, max: number): void {
  if (
    typeof requestCountValue !== "number" ||
    !Number.isSafeInteger(requestCountValue) ||
    requestCountValue < 1
  ) {
    throw new WorkerAuthorizationError(503, "worker_rate_limit_unavailable");
  }

  if (requestCountValue > max) {
    throw new WorkerAuthorizationError(429, "worker_rate_limit_exceeded");
  }
}

export function workerTrustedNetworkPeer(request: Request): string | null {
  const candidate = request.headers.get("CF-Connecting-IP")?.trim();

  return candidate && workerTrustedNetworkPeerPattern.test(candidate) ? candidate : null;
}

function workerEnterpriseNetworkRateLimitRequestMatchesOperation(
  request: Request,
  operation: WorkerEnterpriseNetworkRateLimitOperation
): boolean {
  if (request.method !== "POST") {
    return false;
  }

  const path = new URL(request.url).pathname;

  switch (operation) {
    case "invitation-accept":
      return path === "/api/enterprise/auth/accept-invitation";
    case "sso-bootstrap":
      return path === "/api/enterprise/auth/sso-session";
    case "clerk-webhook":
      return path === "/api/enterprise/clerk/webhook";
    case "fal-webhook":
      return path === "/api/enterprise/ai/webhooks/fal";
    case "idp-directory-webhook":
      return workerIdpDirectoryWebhookPathPattern.test(path);
  }
}

export async function enforceWorkerInvitationFailureRateLimit(input: {
  client: WorkerAppRateLimitClient;
  config: WorkerAppRateLimitConfig;
  invitationId: string;
  now: Date;
  request: Request;
  tenantExternalKey: string;
}): Promise<void> {
  if (input.config.workerAppRateLimitStore === "disabled") {
    return;
  }

  const trustedPeer = workerTrustedNetworkPeer(input.request);
  const tenantExternalKey = input.tenantExternalKey.trim();
  const invitationId = input.invitationId.trim();

  if (
    !trustedPeer ||
    !workerRateLimitIdentityRefPattern.test(tenantExternalKey) ||
    !workerRateLimitIdentityRefPattern.test(invitationId) ||
    !workerEnterpriseNetworkRateLimitRequestMatchesOperation(
      input.request,
      "invitation-accept"
    )
  ) {
    throw new WorkerAuthorizationError(503, "worker_rate_limit_unavailable");
  }

  const { nowMs, resetAt, windowStart } = workerRateLimitWindow(
    input.config,
    input.now
  );
  const [networkPeerHash, tenantHash, invitationHash] = await Promise.all([
    sha256Hex(trustedPeer),
    sha256Hex(tenantExternalKey),
    sha256Hex(invitationId)
  ]);
  const scopeKeyPreview =
    `network:sha256:${networkPeerHash}:route:enterprise-api:operation:invitation-accept-failure:` +
    `tenant:sha256:${tenantHash}:invitation:sha256:${invitationHash}`;
  const scopeKeyHash = `sha256:${await sha256Hex(scopeKeyPreview)}`;
  const failureLimit = Math.max(1, Math.min(5, input.config.workerAppRateLimitMax));
  const result = await input.client.query(
    workerEnterpriseNetworkRateLimitCounterSql,
    [
      scopeKeyHash,
      scopeKeyPreview,
      windowStart,
      resetAt,
      failureLimit,
      input.config.workerAppRateLimitWindowMs,
      safeWorkerRateLimitRequestId(
        input.request.headers.get("X-Digentra-Request-Id") ?? undefined
      ),
      nowMs
    ]
  );

  assertWorkerRateLimitCount(result.rows[0]?.requestCount, failureLimit);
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

  const { nowMs, resetAt, windowStart } = workerRateLimitWindow(
    input.config,
    input.now
  );
  const tenantRef = safeWorkerRateLimitRef(input.tenantExternalKey);
  const actorRef = safeWorkerRateLimitRef(input.authority.userExternalKey);
  const scopeKeyPreview = `tenant:${tenantRef}:actor:${actorRef}:route:enterprise-api`;
  const scopeKeyHash = `sha256:${await sha256Hex(scopeKeyPreview)}`;
  const result = await input.client.query(workerAppRateLimitCounterSql, [
    scopeKeyHash,
    scopeKeyPreview,
    tenantRef,
    actorRef,
    windowStart,
    resetAt,
    input.config.workerAppRateLimitMax,
    input.config.workerAppRateLimitWindowMs,
    safeWorkerRateLimitRequestId(
      input.request.headers.get("X-Digentra-Request-Id") ?? undefined
    ),
    nowMs
  ]);
  assertWorkerRateLimitCount(
    result.rows[0]?.requestCount,
    input.config.workerAppRateLimitMax
  );
}

export async function enforceWorkerEnterpriseNetworkRateLimit(input: {
  client: WorkerAppRateLimitClient;
  config: WorkerAppRateLimitConfig;
  now: Date;
  operation: WorkerEnterpriseNetworkRateLimitOperation;
  request: Request;
  tenantExternalKey: string;
}): Promise<void> {
  if (input.config.workerAppRateLimitStore === "disabled") {
    return;
  }

  const { nowMs, resetAt, windowStart } = workerRateLimitWindow(
    input.config,
    input.now
  );
  const trustedPeer = workerTrustedNetworkPeer(input.request);
  const tenantExternalKey = input.tenantExternalKey.trim();

  if (
    !trustedPeer ||
    !workerRateLimitIdentityRefPattern.test(tenantExternalKey) ||
    !workerEnterpriseNetworkRateLimitRequestMatchesOperation(
      input.request,
      input.operation
    )
  ) {
    throw new WorkerAuthorizationError(503, "worker_rate_limit_unavailable");
  }

  const networkPeerHash = await sha256Hex(trustedPeer);
  const tenantHash = await sha256Hex(tenantExternalKey);
  const scopeKeyPreview =
    `network:sha256:${networkPeerHash}:route:enterprise-api:operation:${input.operation}:tenant:sha256:${tenantHash}`;
  const scopeKeyHash = `sha256:${await sha256Hex(scopeKeyPreview)}`;
  const result = await input.client.query(workerEnterpriseNetworkRateLimitCounterSql, [
    scopeKeyHash,
    scopeKeyPreview,
    windowStart,
    resetAt,
    input.config.workerAppRateLimitMax,
    input.config.workerAppRateLimitWindowMs,
    safeWorkerRateLimitRequestId(
      input.request.headers.get("X-Digentra-Request-Id") ?? undefined
    ),
    nowMs
  ]);

  assertWorkerRateLimitCount(
    result.rows[0]?.requestCount,
    input.config.workerAppRateLimitMax
  );
}
