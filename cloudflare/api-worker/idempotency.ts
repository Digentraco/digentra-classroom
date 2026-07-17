import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import { enterpriseInvitationCredentialRecoveryWindowSeconds } from "../../src/features/enterprise/enterpriseInvitationCredentialRecoveryContract";
import { enterpriseInvitationSessionCredentialRecoveryPurpose } from "../../src/features/enterprise/enterpriseInvitationAcceptanceIdempotencyContract";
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
RETURNING id::text AS id, lease_generation::text AS lease_generation
`;

export const apiIdempotencySelectForUpdateSql = `
SELECT id::text AS id, actor_user_id::text AS actor_user_id,
  lease_generation::text AS lease_generation,
  request_hash, request_method, request_path, response_body, response_status,
  recovery_ciphertext, recovery_purpose, recovery_expires_at,
  recovery_expires_at > statement_timestamp() AS recovery_is_valid,
  locked_until > statement_timestamp() AS lock_is_valid,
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
  recovery_ciphertext = NULL,
  recovery_purpose = NULL,
  recovery_expires_at = NULL,
  lease_generation = lease_generation + 1,
  locked_until = now() + make_interval(secs => $5::int),
  updated_at = now()
WHERE id = $1
  AND tenant_id = $6
  AND (
    status = 'failed'
    OR (status = 'processing' AND locked_until <= statement_timestamp())
  )
RETURNING id::text AS id, lease_generation::text AS lease_generation
`;

export const apiIdempotencyCompleteSql = `
UPDATE enterprise_api_idempotency_keys
SET status = 'completed',
  response_body = $2::jsonb,
  response_status = $3,
  recovery_ciphertext = $4,
  recovery_purpose = $5,
  recovery_expires_at = statement_timestamp() + make_interval(secs => $6::int),
  locked_until = statement_timestamp(),
  completed_at = statement_timestamp(),
  failed_at = NULL,
  error_message = NULL,
  updated_at = statement_timestamp()
WHERE id = $1
  AND tenant_id = $7
  AND status = 'processing'
  AND lease_generation = $8::bigint
  AND locked_until > statement_timestamp()
RETURNING id::text AS id
`;

export const apiIdempotencyFailSql = `
UPDATE enterprise_api_idempotency_keys
SET status = 'failed',
  recovery_ciphertext = NULL,
  recovery_purpose = NULL,
  recovery_expires_at = NULL,
  locked_until = statement_timestamp(),
  failed_at = statement_timestamp(),
  error_message = $2,
  updated_at = statement_timestamp()
WHERE id = $1
  AND tenant_id = $3
  AND status = 'processing'
  AND lease_generation = $4::bigint
RETURNING id::text AS id
`;

export type WorkerIdempotencyRecovery = {
  ciphertext: string;
  expiresAt: string;
  purpose:
    | "invitation_acceptance_code"
    | "invitation_session_token"
    | "sso_session_token";
};

export type WorkerIdempotencyRecoveryWrite = {
  ciphertext: string;
  expiresInSeconds: typeof enterpriseInvitationCredentialRecoveryWindowSeconds;
  purpose:
    | "invitation_acceptance_code"
    | "invitation_session_token"
    | "sso_session_token";
};

export type WorkerIdempotencyClaim =
  | {
      leaseGeneration: string;
      recordId: string;
      status: "started";
    }
  | {
      recordId: string;
      recovery?: WorkerIdempotencyRecovery;
      responseBody: Record<string, unknown>;
      responseStatus: number;
      status: "replayed";
    };

type IdempotencyErrorStatus = 400 | 409 | 423;

export type IdempotencyDependencies = {
  createAuthorizationError(status: IdempotencyErrorStatus, code: string): Error;
  timestampMs(value: unknown): number | undefined;
};

export type WorkerIdempotencyClaimInput = {
  actorUserUuid?: string;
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
const invitationAcceptanceCodeRecoveryPurpose = "invitation_acceptance_code";
const ssoSessionCredentialRecoveryPurpose = "sso_session_token";
const workerIdempotencyRecoveryPurposes = new Set([
  invitationAcceptanceCodeRecoveryPurpose,
  enterpriseInvitationSessionCredentialRecoveryPurpose,
  ssoSessionCredentialRecoveryPurpose
]);
const encryptedRecoveryEnvelopePattern = /^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22,}$/u;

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

  function idempotencyLeaseGeneration(value: unknown): string {
    const generation = typeof value === "bigint" ? value.toString() : String(value ?? "");

    if (!/^[1-9][0-9]*$/u.test(generation)) {
      throw dependencies.createAuthorizationError(409, "idempotency_lease_invalid");
    }

    return generation;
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

  function idempotencyRecovery(row: Record<string, unknown>): WorkerIdempotencyRecovery | undefined {
    const ciphertext = nonEmptyString(row.recovery_ciphertext);
    const purpose = nonEmptyString(row.recovery_purpose);
    const expiresAt = nonEmptyString(row.recovery_expires_at);
    const presentCount = [ciphertext, purpose, expiresAt].filter(Boolean).length;

    if (presentCount === 0) {
      return undefined;
    }

    if (
      presentCount !== 3 ||
      !ciphertext ||
      !encryptedRecoveryEnvelopePattern.test(ciphertext) ||
      !purpose ||
      !workerIdempotencyRecoveryPurposes.has(purpose) ||
      !expiresAt ||
      dependencies.timestampMs(expiresAt) === undefined ||
      row.recovery_is_valid !== true
    ) {
      throw dependencies.createAuthorizationError(409, "idempotency_recovery_invalid");
    }

    return {
      ciphertext,
      expiresAt,
      purpose: purpose as WorkerIdempotencyRecovery["purpose"]
    };
  }

  async function claimWorkerIdempotencyKey(
    input: WorkerIdempotencyClaimInput
  ): Promise<WorkerIdempotencyClaim> {
    const operationKey = input.operationKey ?? defaultOperationKey;
    const requestPath = input.requestPath ?? defaultRequestPath;
    const inserted = await input.client.query(apiIdempotencyInsertSql, [
      input.tenantUuid,
      input.actorUserUuid ?? null,
      operationKey,
      input.idempotencyKey,
      input.requestHash,
      requestPath,
      workerIdempotencyLockTtlSeconds
    ]);
    const insertedId = nonEmptyString(inserted.rows[0]?.id);

    if (insertedId) {
      return {
        leaseGeneration: idempotencyLeaseGeneration(
          inserted.rows[0]?.lease_generation
        ),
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

    if (
      nonEmptyString(row.actor_user_id) !== input.actorUserUuid ||
      nonEmptyString(row.request_method)?.toUpperCase() !== "POST" ||
      nonEmptyString(row.request_path) !== requestPath
    ) {
      throw dependencies.createAuthorizationError(409, "idempotency_key_conflict");
    }

    if (row.status === "completed") {
      const responseStatus = Number(row.response_status ?? 0);

      if (responseStatus < 200 || responseStatus > 599) {
        throw dependencies.createAuthorizationError(409, "idempotency_replay_invalid");
      }

      return {
        recordId: nonEmptyString(row.id) ?? "",
        recovery: idempotencyRecovery(row),
        responseBody: idempotencyResponseBody(row.response_body),
        responseStatus,
        status: "replayed"
      };
    }

    if (row.status === "processing" && row.lock_is_valid !== false) {
      throw dependencies.createAuthorizationError(423, "idempotency_key_processing");
    }

    const restarted = await input.client.query(apiIdempotencyRestartSql, [
      nonEmptyString(row.id) ?? "",
      input.actorUserUuid ?? null,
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
      leaseGeneration: idempotencyLeaseGeneration(
        restarted.rows[0]?.lease_generation
      ),
      recordId: restartedId,
      status: "started"
    };
  }

  async function completeWorkerIdempotencyKey(input: {
    client: PostgresClientLike;
    leaseGeneration: string;
    recordId: string;
    recovery?: WorkerIdempotencyRecoveryWrite;
    responseBody: Record<string, unknown>;
    responseStatus: number;
    tenantUuid: string;
  }): Promise<void> {
    if (
      input.recovery &&
      input.recovery.expiresInSeconds !== enterpriseInvitationCredentialRecoveryWindowSeconds
    ) {
      throw dependencies.createAuthorizationError(409, "idempotency_recovery_invalid");
    }

    assertNoOutboxSecretFields(input.responseBody, () =>
      dependencies.createAuthorizationError(409, "idempotency_response_invalid")
    );
    const result = await input.client.query(apiIdempotencyCompleteSql, [
      input.recordId,
      input.responseBody,
      input.responseStatus,
      input.recovery?.ciphertext ?? null,
      input.recovery?.purpose ?? null,
      input.recovery?.expiresInSeconds ?? null,
      input.tenantUuid,
      input.leaseGeneration
    ]);

    if (!result.rows[0]) {
      throw dependencies.createAuthorizationError(409, "idempotency_key_unavailable");
    }
  }

  async function failWorkerIdempotencyKey(input: {
    client: PostgresClientLike;
    error: unknown;
    leaseGeneration: string;
    recordId: string;
    tenantUuid: string;
  }): Promise<void> {
    const errorMessage = input.error instanceof Error
      ? input.error.message
      : String(input.error);
    const result = await input.client.query(apiIdempotencyFailSql, [
      input.recordId,
      errorMessage.slice(0, 1_000),
      input.tenantUuid,
      input.leaseGeneration
    ]);

    if (!result.rows[0]) {
      throw dependencies.createAuthorizationError(409, "idempotency_key_unavailable");
    }
  }

  return {
    claimWorkerIdempotencyKey,
    completeWorkerIdempotencyKey,
    failWorkerIdempotencyKey,
    workerEnterpriseRequestHash,
    workerIdempotencyKeyFromRequest
  };
}
