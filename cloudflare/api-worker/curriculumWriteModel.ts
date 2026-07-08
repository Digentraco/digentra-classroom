import type { QueryResultRow } from "pg";
import { sha256Hex } from "./cryptoPrimitives";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";

/**
 * Slice S21 (`curriculumWriteModel.ts`), the final slice of Wave 4,
 * extracts `createCurriculumStandardInPostgres` (create a curriculum
 * standard) and `updateCurriculumStandardInPostgres` (edit an existing
 * one) -- the last two functions of the Templates/assignments/approvals
 * wave.
 *
 * Unlike Slices S17/S19/S20, this slice has no interleaving hazard: the
 * four private helper functions immediately preceding the two target
 * functions in the monolith
 * (`applyWorkerCurriculumStandardUpdate`, `createWorkerCurriculumStandard`,
 * `workerCurriculumStandardRecordWrite`, `curriculumStandardAuditMetadata`)
 * and the two SQL constants (`curriculumStandardForUpdateSql`,
 * `curriculumStandardDuplicateCodeForUpdateSql`) were all confirmed
 * exclusive by `scripts/dev/verify-extraction-range.py` with a single
 * contiguous deletion range each, and a full-file usage count showing
 * zero other call sites for any of the six.
 *
 * Three dependencies stay in the monolith and are injected because they
 * are genuinely shared:
 * - `normalizeCurriculumStandardCode` is also used by the still-inline
 *   route-parser function `curriculumStandardInputFromRequest` (request
 *   body validation), confirmed by its definition site sitting in the
 *   route-parser section, not this cluster.
 * - `curriculumStandardFromRow` and the `WorkerCurriculumStandard`/
 *   `CurriculumStandardRow` type shapes are also used by the still-inline
 *   `readCurriculumCoverageFromPostgres` read-only reporting flow
 *   (`buildWorkerCurriculumCoverageReport` and friends), confirmed by
 *   reading that flow's body, not just counting call sites.
 * `sha256Hex` is imported directly from the already-extracted
 * `cryptoPrimitives.ts`, matching the monolith's own import and the
 * Slice S17/S20 precedent for importing already-extracted primitives
 * directly instead of re-injecting them.
 */
export type WorkerCurriculumStandard = {
  code: string;
  description: string;
  gradeBand: string;
  id: string;
  strand?: string;
  subject: string;
  tenantId?: string;
};

export type WorkerCurriculumStandardInput = {
  code: string;
  description: string;
  gradeBand: string;
  strand?: string;
  subject: string;
};

export type OperationalRecordDigestRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  payload_integrity_version: string | null;
  payload_sha256: string | null;
  record_type: string | null;
};

export type CurriculumStandardRow = OperationalRecordDigestRow & {
  external_key: string | null;
  payload: unknown;
};

export type WorkerSessionAuthority = {
  expiresAt: string;
  externalKey: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  roles: string[];
  userExternalKey: string;
  userName: string;
  userUuid: string;
};

export type WorkerOperationalRecordWrite = {
  completedAt?: string | null;
  dueAt?: string | null;
  externalKey: string;
  occurredAt?: string | null;
  orderIndex: number;
  payload: Record<string, unknown>;
  recordType: string;
  relatedEntityId?: string | null;
  relatedEntityType?: string | null;
  severity?: string | null;
  startedAt?: string | null;
  status?: string | null;
  title?: string | null;
};

const curriculumStandardForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version,
  records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'curriculum_standard'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;

const curriculumStandardDuplicateCodeForUpdateSql = `
SELECT records.external_key, records.record_type, records.payload,
  records.payload_sha256, records.payload_integrity_version
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'curriculum_standard'
  AND upper(records.payload->>'code') = $2
  AND records.external_key <> $3
  AND records.deleted_at IS NULL
FOR UPDATE
`;

export type CurriculumWriteModelDependencies<Config> = {
  appendAuditLogEntry(input: {
    action: string;
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    createdAt: Date;
    entityId: string;
    entityType: string;
    metadata: Record<string, string | number | boolean | null>;
    request: Request;
    requestId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<unknown>;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: "curriculum.manage";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerSessionAuthority>;
  createAuthorizationError(status: 400 | 401 | 403 | 404 | 409 | 503, code: string): Error;
  curriculumStandardFromRow(row: QueryResultRow, tenantExternalKey: string): Promise<WorkerCurriculumStandard>;
  normalizeCurriculumStandardCode(code: string): string;
  requiredSessionProof(request: Request): string;
  serviceName: string;
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
  upsertOperationalRecord(input: {
    client: PostgresClientLike;
    record: WorkerOperationalRecordWrite;
    tenantUuid: string;
  }): Promise<unknown>;
};

export function createCurriculumWriteModel<Config>(
  dependencies: CurriculumWriteModelDependencies<Config>
): {
  createCurriculumStandardInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerCurriculumStandardInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerCurriculumStandard>;
  updateCurriculumStandardInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerCurriculumStandardInput;
    requestId: string;
    standardId: string;
    tenantExternalKey: string;
  }): Promise<WorkerCurriculumStandard>;
} {
  function applyWorkerCurriculumStandardUpdate(input: {
    existing: WorkerCurriculumStandard;
    request: WorkerCurriculumStandardInput;
    tenantExternalKey: string;
  }): WorkerCurriculumStandard {
    return {
      ...input.existing,
      code: dependencies.normalizeCurriculumStandardCode(input.request.code),
      description: input.request.description.trim(),
      gradeBand: input.request.gradeBand.trim(),
      ...(input.request.strand ? { strand: input.request.strand.trim() } : {}),
      subject: input.request.subject,
      tenantId: input.existing.tenantId ?? input.tenantExternalKey
    };
  }

  async function createWorkerCurriculumStandard(input: {
    now: Date;
    requestBody: WorkerCurriculumStandardInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerCurriculumStandard> {
    const standardHash = await sha256Hex([
      input.tenantExternalKey,
      input.requestBody.code,
      input.requestId,
      input.now.toISOString()
    ].join(":"));

    return {
      code: dependencies.normalizeCurriculumStandardCode(input.requestBody.code),
      description: input.requestBody.description.trim(),
      gradeBand: input.requestBody.gradeBand.trim(),
      id: `std_${standardHash.slice(0, 32)}`,
      ...(input.requestBody.strand ? { strand: input.requestBody.strand.trim() } : {}),
      subject: input.requestBody.subject,
      tenantId: input.tenantExternalKey
    };
  }

  function workerCurriculumStandardRecordWrite(input: {
    standard: WorkerCurriculumStandard;
  }): WorkerOperationalRecordWrite {
    return {
      externalKey: input.standard.id,
      orderIndex: 0,
      payload: {
        code: input.standard.code,
        description: input.standard.description,
        gradeBand: input.standard.gradeBand,
        id: input.standard.id,
        ...(input.standard.strand ? { strand: input.standard.strand } : {}),
        subject: input.standard.subject,
        tenantId: input.standard.tenantId
      },
      recordType: "curriculum_standard",
      title: input.standard.code
    };
  }

  function curriculumStandardAuditMetadata(
    standard: WorkerCurriculumStandard
  ): Record<string, string | number | boolean | null> {
    return {
      code: standard.code,
      gradeBand: standard.gradeBand,
      subject: standard.subject
    };
  }

  async function createCurriculumStandardInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerCurriculumStandardInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerCurriculumStandard> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "curriculum_standard_create_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "curriculum_standard_create_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "curriculum.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const standard = await createWorkerCurriculumStandard({
          now: input.now,
          requestBody: input.requestBody,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey
        });
        const duplicateResult = await client.query(curriculumStandardDuplicateCodeForUpdateSql, [
          tenantUuid,
          standard.code,
          standard.id
        ]);

        for (const duplicateRow of duplicateResult.rows) {
          const duplicateStandard = await dependencies.curriculumStandardFromRow(
            duplicateRow,
            input.tenantExternalKey
          );

          if (
            duplicateStandard.id !== standard.id &&
            dependencies.normalizeCurriculumStandardCode(duplicateStandard.code) === standard.code
          ) {
            throw dependencies.createAuthorizationError(409, "curriculum_standard_code_exists");
          }
        }

        await dependencies.upsertOperationalRecord({
          client,
          record: workerCurriculumStandardRecordWrite({
            standard
          }),
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "curriculum.standard.created",
          authority,
          client,
          createdAt: input.now,
          entityId: standard.id,
          entityType: "curriculum_standard",
          metadata: curriculumStandardAuditMetadata(standard),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return standard;
      }
    });
  }

  async function updateCurriculumStandardInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerCurriculumStandardInput;
    requestId: string;
    standardId: string;
    tenantExternalKey: string;
  }): Promise<WorkerCurriculumStandard> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "curriculum_standard_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "curriculum_standard_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "curriculum.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const standardResult = await client.query(curriculumStandardForUpdateSql, [
          tenantUuid,
          input.standardId
        ]);
        const existingRow = standardResult.rows[0] as CurriculumStandardRow | undefined;
        const existingStandard = existingRow
          ? await dependencies.curriculumStandardFromRow(existingRow, input.tenantExternalKey)
          : undefined;

        if (!existingRow || !existingStandard) {
          throw dependencies.createAuthorizationError(404, "curriculum_standard_not_found");
        }

        if (
          existingRow.external_key !== input.standardId ||
          existingStandard.id !== input.standardId ||
          existingStandard.tenantId !== input.tenantExternalKey
        ) {
          throw new Error("invalid_curriculum_standard_authority");
        }

        const duplicateResult = await client.query(curriculumStandardDuplicateCodeForUpdateSql, [
          tenantUuid,
          input.requestBody.code,
          input.standardId
        ]);

        for (const duplicateRow of duplicateResult.rows) {
          const duplicateStandard = await dependencies.curriculumStandardFromRow(
            duplicateRow,
            input.tenantExternalKey
          );

          if (
            duplicateStandard.id !== input.standardId &&
            dependencies.normalizeCurriculumStandardCode(duplicateStandard.code) === input.requestBody.code
          ) {
            throw dependencies.createAuthorizationError(409, "curriculum_standard_code_exists");
          }
        }

        const standard = applyWorkerCurriculumStandardUpdate({
          existing: existingStandard,
          request: input.requestBody,
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: workerCurriculumStandardRecordWrite({
            standard
          }),
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "curriculum.standard.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: standard.id,
          entityType: "curriculum_standard",
          metadata: curriculumStandardAuditMetadata(standard),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return standard;
      }
    });
  }

  return {
    createCurriculumStandardInPostgres,
    updateCurriculumStandardInPostgres
  };
}
