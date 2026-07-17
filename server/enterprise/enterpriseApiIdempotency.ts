import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { legacyIdToUuid } from "../db/legacyIds";
import { getPostgresPool, withPostgresTransaction } from "../db/pool";
import { enterpriseInvitationCredentialRecoveryWindowSeconds } from "../../src/features/enterprise/enterpriseInvitationCredentialRecoveryContract";
import { enterpriseInvitationSessionCredentialRecoveryPurpose } from "../../src/features/enterprise/enterpriseInvitationAcceptanceIdempotencyContract";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { enterpriseJsonStringForPostgres } from "./enterprisePersistenceJson";

type IdempotencyRecordStatus = "processing" | "completed" | "failed";

interface IdempotencyRecordRow {
  actor_user_id: string | null;
  id: string;
  lease_generation: string;
  lock_is_valid: boolean | null;
  recovery_ciphertext: string | null;
  recovery_expires_at: Date | string | null;
  recovery_is_valid: boolean | null;
  recovery_purpose: string | null;
  request_hash: string;
  request_method: string;
  request_path: string;
  response_body: unknown;
  response_status: number | null;
  status: IdempotencyRecordStatus;
  locked_until: Date | string;
}

interface TenantIdentity {
  id: string;
}

interface UserIdentity {
  id: string;
}

export interface EnterpriseIdempotencyClaimInput {
  actorExternalKey?: string;
  idempotencyKey: string;
  lockTtlSeconds?: number;
  operationKey: string;
  requestHash: string;
  requestMethod: string;
  requestPath: string;
  tenantExternalKey: string;
}

export type EnterpriseIdempotencyClaim =
  | {
      leaseGeneration: string;
      recordId: string;
      status: "started";
    }
  | {
      recordId: string;
      recovery?: EnterpriseIdempotencyRecovery;
      responseBody: Record<string, unknown>;
      responseStatus: number;
      status: "replayed";
    };

export interface EnterpriseIdempotencyCompletionInput {
  leaseGeneration: string;
  recordId: string;
  recovery?: EnterpriseIdempotencyRecoveryWrite;
  responseBody: Record<string, unknown>;
  responseStatus: number;
  tenantExternalKey: string;
}

export interface EnterpriseIdempotencyRecovery {
  ciphertext: string;
  expiresAt: string;
  purpose: "invitation_acceptance_code" | "invitation_session_token";
}

export interface EnterpriseIdempotencyRecoveryWrite {
  ciphertext: string;
  expiresInSeconds: typeof enterpriseInvitationCredentialRecoveryWindowSeconds;
  purpose: "invitation_acceptance_code" | "invitation_session_token";
}

export interface EnterpriseIdempotencyFailureInput {
  error: unknown;
  leaseGeneration: string;
  recordId: string;
  tenantExternalKey: string;
}

export interface EnterpriseIdempotencyHeaderRequest {
  header(name: string): string | undefined;
}

const idempotencyKeyPattern = /^[A-Za-z0-9._:-]+$/;
const defaultLockTtlSeconds = 15 * 60;
const encryptedRecoveryEnvelopePattern = /^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22,}$/u;
const invitationAcceptanceCodeRecoveryPurpose = "invitation_acceptance_code";
const enterpriseIdempotencyRecoveryPurposes = new Set([
  invitationAcceptanceCodeRecoveryPurpose,
  enterpriseInvitationSessionCredentialRecoveryPurpose
]);

export const enterpriseIdempotencyActorAuthoritySql = `
SELECT id
FROM enterprise_users
WHERE tenant_id = $1
  AND external_key = $2
  AND status = 'active'
  AND deprovisioned_at IS NULL
  AND deleted_at IS NULL
LIMIT 1
`;

function normalizeLockTtlSeconds(value: number | undefined): number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 86_400
    ? value
    : defaultLockTtlSeconds;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stableValue);
  }

  if (!isRecord(value)) {
    return value;
  }

  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, stableValue(value[key])])
  );
}

function responseBodyFrom(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new EnterpriseRepositoryError(409, "Idempotency key completed without a replayable response.");
  }

  return value;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function leaseGenerationFrom(value: unknown): string {
  const generation = typeof value === "bigint" ? value.toString() : String(value ?? "");

  if (!/^[1-9][0-9]*$/u.test(generation)) {
    throw new EnterpriseRepositoryError(409, "Idempotency lease generation is invalid.");
  }

  return generation;
}

export function assertEnterpriseIdempotencyRecordAuthority(
  row: Pick<IdempotencyRecordRow, "actor_user_id" | "request_method" | "request_path">,
  expected: {
    actorUserId: string | null;
    requestMethod: string;
    requestPath: string;
  }
): void {
  if (
    row.actor_user_id !== expected.actorUserId ||
    row.request_method.toUpperCase() !== expected.requestMethod.toUpperCase() ||
    row.request_path !== expected.requestPath
  ) {
    throw new EnterpriseRepositoryError(
      409,
      "Idempotency key conflicts with a different actor or request authority."
    );
  }
}

export function enterpriseIdempotencyRecoveryFromRow(
  row: Partial<Pick<
    IdempotencyRecordRow,
    "recovery_ciphertext" | "recovery_expires_at" | "recovery_is_valid" | "recovery_purpose"
  >>
): EnterpriseIdempotencyRecovery | undefined {
  const ciphertext = typeof row.recovery_ciphertext === "string"
    ? row.recovery_ciphertext.trim()
    : "";
  const purpose = typeof row.recovery_purpose === "string"
    ? row.recovery_purpose.trim()
    : "";
  const expiresAtValue = row.recovery_expires_at;
  const expiresAt = expiresAtValue instanceof Date
    ? expiresAtValue.toISOString()
    : typeof expiresAtValue === "string"
      ? expiresAtValue.trim()
      : "";
  const presentCount = [ciphertext, purpose, expiresAt].filter(Boolean).length;

  if (presentCount === 0) {
    return undefined;
  }

  if (
    presentCount !== 3 ||
    !encryptedRecoveryEnvelopePattern.test(ciphertext) ||
    !enterpriseIdempotencyRecoveryPurposes.has(purpose) ||
    !Number.isFinite(Date.parse(expiresAt)) ||
    row.recovery_is_valid !== true
  ) {
    throw new EnterpriseRepositoryError(
      409,
      "Idempotency recovery record is invalid or expired."
    );
  }

  return {
    ciphertext,
    expiresAt,
    purpose: purpose as EnterpriseIdempotencyRecovery["purpose"]
  };
}

async function resolveTenant(
  client: PoolClient,
  tenantExternalKey: string
): Promise<TenantIdentity> {
  const expectedTenantId = legacyIdToUuid("enterprise_tenant", tenantExternalKey);

  await client.query("SELECT set_config('app.tenant_id', $1, true)", [expectedTenantId]);

  const result = await client.query<TenantIdentity>(
    `
      SELECT id
      FROM enterprise_tenants
      WHERE id = $1
        AND external_key = $2
        AND deleted_at IS NULL
      LIMIT 1
    `,
    [expectedTenantId, tenantExternalKey]
  );
  const tenant = result.rows[0];

  if (!tenant) {
    throw new EnterpriseRepositoryError(404, "Enterprise tenant is not provisioned in PostgreSQL.");
  }

  return tenant;
}

async function resolveActor(
  client: PoolClient,
  tenantId: string,
  actorExternalKey: string | undefined
): Promise<UserIdentity | undefined> {
  if (!actorExternalKey) {
    return undefined;
  }

  const result = await client.query<UserIdentity>(
    enterpriseIdempotencyActorAuthoritySql,
    [tenantId, actorExternalKey]
  );
  const actor = result.rows[0];

  if (!actor) {
    throw new EnterpriseRepositoryError(403, "Enterprise idempotency actor is not provisioned.");
  }

  return actor;
}

export function idempotencyKeyFromRequest(request: EnterpriseIdempotencyHeaderRequest): string {
  const key = request.header("Idempotency-Key")?.trim();

  if (!key) {
    throw new EnterpriseRepositoryError(400, "Idempotency-Key header is required for this mutation.");
  }

  if (key.length < 8 || key.length > 160 || !idempotencyKeyPattern.test(key)) {
    throw new EnterpriseRepositoryError(
      400,
      "Idempotency-Key must be 8-160 characters and contain only letters, numbers, '.', '_', ':', or '-'."
    );
  }

  return key;
}

export function enterpriseIdempotencyRequestHash(input: {
  body: unknown;
  operationKey: string;
  requestMethod: string;
  requestPath: string;
}): string {
  return createHash("sha256")
    .update(
      JSON.stringify(
        stableValue({
          body: input.body,
          operationKey: input.operationKey,
          requestMethod: input.requestMethod.toUpperCase(),
          requestPath: input.requestPath
        })
      )
    )
    .digest("hex");
}

export async function claimEnterpriseIdempotencyKey(
  input: EnterpriseIdempotencyClaimInput
): Promise<EnterpriseIdempotencyClaim> {
  const lockTtlSeconds = normalizeLockTtlSeconds(input.lockTtlSeconds);

  return withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const actor = await resolveActor(client, tenant.id, input.actorExternalKey);
    const inserted = await client.query<IdempotencyRecordRow>(
      `
        INSERT INTO enterprise_api_idempotency_keys (
          tenant_id, actor_user_id, operation_key, idempotency_key,
          request_hash, request_method, request_path, status, locked_until
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, 'processing', now() + make_interval(secs => $8::int))
        ON CONFLICT (tenant_id, operation_key, idempotency_key) DO NOTHING
        RETURNING id, lease_generation::text AS lease_generation,
          actor_user_id::text AS actor_user_id, request_hash,
          request_method, request_path, response_body, response_status,
          recovery_ciphertext, recovery_purpose, recovery_expires_at,
          status, locked_until
      `,
      [
        tenant.id,
        actor?.id ?? null,
        input.operationKey,
        input.idempotencyKey,
        input.requestHash,
        input.requestMethod.toUpperCase(),
        input.requestPath,
        lockTtlSeconds
      ]
    );

    if (inserted.rows[0]) {
      return {
        leaseGeneration: leaseGenerationFrom(inserted.rows[0].lease_generation),
        recordId: inserted.rows[0].id,
        status: "started"
      };
    }

    const existingResult = await client.query<IdempotencyRecordRow>(
      `
        SELECT id, lease_generation::text AS lease_generation,
          actor_user_id::text AS actor_user_id, request_hash,
          request_method, request_path, response_body, response_status,
          recovery_ciphertext, recovery_purpose, recovery_expires_at,
          recovery_expires_at > statement_timestamp() AS recovery_is_valid,
          locked_until > statement_timestamp() AS lock_is_valid,
          status, locked_until
        FROM enterprise_api_idempotency_keys
        WHERE tenant_id = $1
          AND operation_key = $2
          AND idempotency_key = $3
        FOR UPDATE
      `,
      [tenant.id, input.operationKey, input.idempotencyKey]
    );
    const existing = existingResult.rows[0];

    if (!existing) {
      throw new EnterpriseRepositoryError(409, "Idempotency key could not be claimed.");
    }

    if (existing.request_hash !== input.requestHash) {
      throw new EnterpriseRepositoryError(409, "Idempotency key conflicts with a different request payload.");
    }

    assertEnterpriseIdempotencyRecordAuthority(existing, {
      actorUserId: actor?.id ?? null,
      requestMethod: input.requestMethod,
      requestPath: input.requestPath
    });

    if (existing.status === "completed") {
      if (existing.response_status === null || !existing.response_body) {
        throw new EnterpriseRepositoryError(409, "Idempotency key completed without a replayable response.");
      }

      return {
        recordId: existing.id,
        recovery: enterpriseIdempotencyRecoveryFromRow(existing),
        responseBody: responseBodyFrom(existing.response_body),
        responseStatus: existing.response_status,
        status: "replayed"
      };
    }

    if (existing.status === "processing" && existing.lock_is_valid !== false) {
      throw new EnterpriseRepositoryError(423, "Idempotency key is already processing.");
    }

    const reclaimed = await client.query<{ id: string; lease_generation: string }>(
      `
        UPDATE enterprise_api_idempotency_keys
        SET actor_user_id = $4,
          request_method = $5,
          request_path = $6,
          status = 'processing',
          response_status = NULL,
          response_body = NULL,
          recovery_ciphertext = NULL,
          recovery_purpose = NULL,
          recovery_expires_at = NULL,
          error_message = NULL,
          lease_generation = lease_generation + 1,
          locked_until = now() + make_interval(secs => $7::int),
          completed_at = NULL,
          failed_at = NULL,
          updated_at = now()
        WHERE tenant_id = $1
          AND operation_key = $2
          AND idempotency_key = $3
          AND (
            status = 'failed'
            OR (status = 'processing' AND locked_until <= statement_timestamp())
          )
        RETURNING id, lease_generation::text AS lease_generation
      `,
      [
        tenant.id,
        input.operationKey,
        input.idempotencyKey,
        actor?.id ?? null,
        input.requestMethod.toUpperCase(),
        input.requestPath,
        lockTtlSeconds
      ]
    );

    const reclaimedRow = reclaimed.rows[0];

    if (!reclaimedRow) {
      throw new EnterpriseRepositoryError(409, "Idempotency key could not be reclaimed.");
    }

    return {
      leaseGeneration: leaseGenerationFrom(reclaimedRow.lease_generation),
      recordId: reclaimedRow.id,
      status: "started"
    };
  }, getPostgresPool());
}

export async function completeEnterpriseIdempotencyKeyInTransaction(
  client: PoolClient,
  input: Omit<EnterpriseIdempotencyCompletionInput, "tenantExternalKey"> & {
    tenantId: string;
  }
): Promise<void> {
  if (
    input.recovery &&
    input.recovery.expiresInSeconds !== enterpriseInvitationCredentialRecoveryWindowSeconds
  ) {
    throw new EnterpriseRepositoryError(409, "Idempotency recovery window is invalid.");
  }

  const result = await client.query<{ id: string }>(
    `
      UPDATE enterprise_api_idempotency_keys
      SET status = 'completed',
        response_status = $2,
        response_body = $3::jsonb,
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
    `,
    [
      input.recordId,
      input.responseStatus,
      enterpriseJsonStringForPostgres(input.responseBody),
      input.recovery?.ciphertext ?? null,
      input.recovery?.purpose ?? null,
      input.recovery?.expiresInSeconds ?? null,
      input.tenantId,
      input.leaseGeneration
    ]
  );

  if (result.rows.length !== 1) {
    throw new EnterpriseRepositoryError(409, "Idempotency key could not be completed.");
  }
}

export async function completeEnterpriseIdempotencyKey(
  input: EnterpriseIdempotencyCompletionInput
): Promise<void> {
  await withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    await completeEnterpriseIdempotencyKeyInTransaction(client, {
      leaseGeneration: input.leaseGeneration,
      recordId: input.recordId,
      recovery: input.recovery,
      responseBody: input.responseBody,
      responseStatus: input.responseStatus,
      tenantId: tenant.id
    });
  }, getPostgresPool());
}

export async function failEnterpriseIdempotencyKey(
  input: EnterpriseIdempotencyFailureInput
): Promise<void> {
  await withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    const result = await client.query<{ id: string }>(
      `
        UPDATE enterprise_api_idempotency_keys
        SET status = 'failed',
          recovery_ciphertext = NULL,
          recovery_purpose = NULL,
          recovery_expires_at = NULL,
          locked_until = now(),
          failed_at = now(),
          error_message = $2,
          updated_at = now()
        WHERE id = $1
          AND tenant_id = $3
          AND status = 'processing'
          AND lease_generation = $4::bigint
        RETURNING id::text AS id
      `,
      [
        input.recordId,
        errorMessage(input.error).slice(0, 1_000),
        tenant.id,
        input.leaseGeneration
      ]
    );

    if (result.rows.length !== 1) {
      throw new EnterpriseRepositoryError(409, "Idempotency key failure owner is stale.");
    }
  }, getPostgresPool());
}
