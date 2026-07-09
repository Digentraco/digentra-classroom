import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import { canonicalOperationalRecordPayload, sha256Hex } from "./cryptoPrimitives";
import type { PostgresClientLike } from "./postgresTransaction";
import { isRecord, nonEmptyString } from "./requestPrimitives";

export const apiIdempotencyInsertSql = `
INSERT INTO enterprise_api_idempotency_keys (
  tenant_id, actor_user_id, operation_key, idempotency_key,
  request_hash, request_method, request_path, status, locked_until
)
VALUES ($1, $2, $3, $4, $5, 'POST', $6, 'processing', now() + make_interval(secs => $7::int))
ON CONFLICT (tenant_id, operation_key, idempotency_key) DO NOTHING
RETURNING id::text AS id
`;

export const apiIdempotencySelectForUpdateSql = `
SELECT id::text AS id, request_hash, response_body, response_status,
  status, locked_until
FROM enterprise_api_idempotency_keys
WHERE tenant_id = $1
  AND operation_key = $2
  AND idempotency_key = $3
FOR UPDATE
`;

export const apiIdempotencyRestartSql = `
UPDATE enterprise_api_idempotency_keys
SET actor_user_id = $2,
  request_hash = $3,
  request_method = 'POST',
  request_path = $4,
  status = 'processing',
  response_body = NULL,
  response_status = NULL,
  locked_until = now() + make_interval(secs => $5::int),
  updated_at = now()
WHERE id = $1
  AND tenant_id = $6
RETURNING id::text AS id
`;

export const apiIdempotencyCompleteSql = `
UPDATE enterprise_api_idempotency_keys
SET status = 'completed',
  response_body = $2::jsonb,
  response_status = $3,
  locked_until = now(),
  updated_at = now()
WHERE id = $1
  AND tenant_id = $4
RETURNING id::text AS id
`;

export type WorkerIdempotencyClaim =
  | {
      recordId: string;
      status: "started";
    }
  | {
      responseBody: Record<string, unknown>;
      responseStatus: number;
      status: "replayed";
    };

type IdempotencyErrorStatus = 400 | 409 | 423;

export type IdempotencyDependencies = {
  createAuthorizationError(status: IdempotencyErrorStatus, code: string): Error;
  nowMs(): number;
  timestampMs(value: unknown): number | undefined;
};

export type WorkerIdempotencyClaimInput = {
  actorUserUuid: string;
  client: PostgresClientLike;
  idempotencyKey: string;
  operationKey?: string;
  requestHash: string;
  requestPath?: string;
  tenantUuid: string;
};

const workerIdempotencyKeyPattern = /^[A-Za-z0-9._:-]+$/;
const workerIdempotencyLockTtlSeconds = 15 * 60;
const defaultOperationKey = "enterprise.ai.jobs.submit";
const defaultRequestPath = "/api/enterprise/ai/jobs";

export function createIdempotency(dependencies: IdempotencyDependencies) {
  function workerIdempotencyKeyFromRequest(request: Request): string {
    const key = request.headers.get("Idempotency-Key")?.trim();

    if (!key) {
      throw dependencies.createAuthorizationError(400, "idempotency_key_required");
    }

    if (key.length < 8 || key.length > 160 || !workerIdempotencyKeyPattern.test(key)) {
      throw dependencies.createAuthorizationError(400, "invalid_idempotency_key");
    }

    return key;
  }

  async function workerEnterpriseRequestHash(input: {
    body: unknown;
    operationKey: string;
    requestMethod: string;
    requestPath: string;
  }): Promise<string> {
    return sha256Hex(
      canonicalOperationalRecordPayload({
        body: input.body,
        operationKey: input.operationKey,
        requestMethod: input.requestMethod.toUpperCase(),
        requestPath: input.requestPath
      })
    );
  }

  function idempotencyLockedUntilExpired(value: unknown): boolean {
    const timestamp = dependencies.timestampMs(value);

    return timestamp === undefined || timestamp <= dependencies.nowMs();
  }

  function idempotencyResponseBody(value: unknown): Record<string, unknown> {
    if (!isRecord(value)) {
      throw dependencies.createAuthorizationError(409, "idempotency_replay_invalid");
    }

    assertNoOutboxSecretFields(value, () =>
      dependencies.createAuthorizationError(409, "idempotency_replay_invalid")
    );
    return value;
  }

  async function claimWorkerIdempotencyKey(
    input: WorkerIdempotencyClaimInput
  ): Promise<WorkerIdempotencyClaim> {
    const operationKey = input.operationKey ?? defaultOperationKey;
    const requestPath = input.requestPath ?? defaultRequestPath;
    const inserted = await input.client.query(apiIdempotencyInsertSql, [
      input.tenantUuid,
      input.actorUserUuid,
      operationKey,
      input.idempotencyKey,
      input.requestHash,
      requestPath,
      workerIdempotencyLockTtlSeconds
    ]);
    const insertedId = nonEmptyString(inserted.rows[0]?.id);

    if (insertedId) {
      return {
        recordId: insertedId,
        status: "started"
      };
    }

    const existing = await input.client.query(apiIdempotencySelectForUpdateSql, [
      input.tenantUuid,
      operationKey,
      input.idempotencyKey
    ]);
    const row = existing.rows[0];

    if (!row) {
      throw dependencies.createAuthorizationError(409, "idempotency_key_unavailable");
    }

    if (row.request_hash !== input.requestHash) {
      throw dependencies.createAuthorizationError(409, "idempotency_key_conflict");
    }

    if (row.status === "completed") {
      const responseStatus = Number(row.response_status ?? 0);

      if (responseStatus < 200 || responseStatus > 599) {
        throw dependencies.createAuthorizationError(409, "idempotency_replay_invalid");
      }

      return {
        responseBody: idempotencyResponseBody(row.response_body),
        responseStatus,
        status: "replayed"
      };
    }

    if (row.status === "processing" && !idempotencyLockedUntilExpired(row.locked_until)) {
      throw dependencies.createAuthorizationError(423, "idempotency_key_processing");
    }

    const restarted = await input.client.query(apiIdempotencyRestartSql, [
      nonEmptyString(row.id) ?? "",
      input.actorUserUuid,
      input.requestHash,
      requestPath,
      workerIdempotencyLockTtlSeconds,
      input.tenantUuid
    ]);
    const restartedId = nonEmptyString(restarted.rows[0]?.id);

    if (!restartedId) {
      throw dependencies.createAuthorizationError(409, "idempotency_key_unavailable");
    }

    return {
      recordId: restartedId,
      status: "started"
    };
  }

  async function completeWorkerIdempotencyKey(input: {
    client: PostgresClientLike;
    recordId: string;
    responseBody: Record<string, unknown>;
    responseStatus: number;
    tenantUuid: string;
  }): Promise<void> {
    assertNoOutboxSecretFields(input.responseBody, () =>
      dependencies.createAuthorizationError(409, "idempotency_response_invalid")
    );
    const result = await input.client.query(apiIdempotencyCompleteSql, [
      input.recordId,
      input.responseBody,
      input.responseStatus,
      input.tenantUuid
    ]);

    if (!result.rows[0]) {
      throw dependencies.createAuthorizationError(409, "idempotency_key_unavailable");
    }
  }

  return {
    claimWorkerIdempotencyKey,
    completeWorkerIdempotencyKey,
    workerEnterpriseRequestHash,
    workerIdempotencyKeyFromRequest
  };
}
