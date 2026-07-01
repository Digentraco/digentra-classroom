import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { legacyIdToUuid } from "../db/legacyIds";
import { getPostgresPool, withPostgresTransaction } from "../db/pool";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { enterpriseJsonStringForPostgres } from "./enterprisePersistenceJson";

type IdempotencyRecordStatus = "processing" | "completed" | "failed";

interface IdempotencyRecordRow {
  id: string;
  request_hash: string;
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
      recordId: string;
      status: "started";
    }
  | {
      responseBody: Record<string, unknown>;
      responseStatus: number;
      status: "replayed";
    };

export interface EnterpriseIdempotencyCompletionInput {
  recordId: string;
  responseBody: Record<string, unknown>;
  responseStatus: number;
  tenantExternalKey: string;
}

export interface EnterpriseIdempotencyFailureInput {
  error: unknown;
  recordId: string;
  tenantExternalKey: string;
}

export interface EnterpriseIdempotencyHeaderRequest {
  header(name: string): string | undefined;
}

const idempotencyKeyPattern = /^[A-Za-z0-9._:-]+$/;
const defaultLockTtlSeconds = 15 * 60;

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
  return isRecord(value) ? value : {};
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function lockedUntilExpired(value: Date | string): boolean {
  const timestamp = value instanceof Date ? value.getTime() : Date.parse(value);

  return !Number.isFinite(timestamp) || timestamp <= Date.now();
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
    `
      SELECT id
      FROM enterprise_users
      WHERE tenant_id = $1 AND external_key = $2 AND deleted_at IS NULL
      LIMIT 1
    `,
    [tenantId, actorExternalKey]
  );

  return result.rows[0];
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
        RETURNING id, request_hash, response_body, response_status, status, locked_until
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
        recordId: inserted.rows[0].id,
        status: "started"
      };
    }

    const existingResult = await client.query<IdempotencyRecordRow>(
      `
        SELECT id, request_hash, response_body, response_status, status, locked_until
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

    if (existing.status === "completed") {
      if (existing.response_status === null || !existing.response_body) {
        throw new EnterpriseRepositoryError(409, "Idempotency key completed without a replayable response.");
      }

      return {
        responseBody: responseBodyFrom(existing.response_body),
        responseStatus: existing.response_status,
        status: "replayed"
      };
    }

    if (existing.status === "processing" && !lockedUntilExpired(existing.locked_until)) {
      throw new EnterpriseRepositoryError(423, "Idempotency key is already processing.");
    }

    const reclaimed = await client.query<{ id: string }>(
      `
        UPDATE enterprise_api_idempotency_keys
        SET actor_user_id = $4,
          request_method = $5,
          request_path = $6,
          status = 'processing',
          response_status = NULL,
          response_body = NULL,
          error_message = NULL,
          locked_until = now() + make_interval(secs => $7::int),
          completed_at = NULL,
          failed_at = NULL,
          updated_at = now()
        WHERE tenant_id = $1
          AND operation_key = $2
          AND idempotency_key = $3
        RETURNING id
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

    return {
      recordId: reclaimed.rows[0].id,
      status: "started"
    };
  }, getPostgresPool());
}

export async function completeEnterpriseIdempotencyKey(
  input: EnterpriseIdempotencyCompletionInput
): Promise<void> {
  await withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    await client.query(
      `
        UPDATE enterprise_api_idempotency_keys
        SET status = 'completed',
          response_status = $2,
          response_body = $3::jsonb,
          locked_until = now(),
          completed_at = now(),
          failed_at = NULL,
          error_message = NULL,
          updated_at = now()
        WHERE id = $1
          AND tenant_id = $4
      `,
      [
        input.recordId,
        input.responseStatus,
        enterpriseJsonStringForPostgres(input.responseBody),
        tenant.id
      ]
    );
  }, getPostgresPool());
}

export async function failEnterpriseIdempotencyKey(
  input: EnterpriseIdempotencyFailureInput
): Promise<void> {
  await withPostgresTransaction(async (client) => {
    const tenant = await resolveTenant(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenant.id]);
    await client.query(
      `
        UPDATE enterprise_api_idempotency_keys
        SET status = 'failed',
          locked_until = now(),
          failed_at = now(),
          error_message = $2,
          updated_at = now()
        WHERE id = $1
          AND tenant_id = $3
      `,
      [input.recordId, errorMessage(input.error).slice(0, 1_000), tenant.id]
    );
  }, getPostgresPool());
}
