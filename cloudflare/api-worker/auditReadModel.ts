import type { QueryResultRow } from "pg";
import { sha256Hex } from "./cryptoPrimitives";
import { isRecord, isoTimestamp, nonEmptyString, stringArray } from "./requestPrimitives";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";

/**
 * Slice S32 extracts the audit read boundary. Session authority stays injected
 * so the read model cannot bypass the existing enterprise auth contract.
 */

type EnterpriseRole =
  | "owner"
  | "school_admin"
  | "curriculum_lead"
  | "teacher"
  | "student"
  | "reviewer";

const enterpriseRoles = new Set<EnterpriseRole>([
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
]);

export type AuditIntegrityReport = {
  checkedAt: string;
  firstInvalidEntryId?: string;
  firstInvalidReason?: string;
  latestHash?: string;
  sealedEntries: number;
  totalEntries: number;
  valid: boolean;
};

export type AuditLogRow = QueryResultRow & {
  action: string | null;
  actor_name: string | null;
  actor_roles: unknown;
  actor_external_key: string | null;
  created_at: Date | string | null;
  entity_id: string | null;
  entity_type: string | null;
  external_key: string | null;
  hash: string | null;
  ip_address: string | null;
  metadata: unknown;
  previous_hash: string | null;
  request_id: string | null;
  tenant_external_key: string | null;
  user_agent: string | null;
};

export type AuditLogEntry = ReturnType<typeof auditEntryFromRow>;

export type AuditReadModelInput<Config> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type AuditReadModelDependencies<Config> = {
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: "audit.read";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<unknown>;
  requiredSessionProof(request: Request): string;
  serviceName: string;
  tenantExternalKeyToUuid(scope: "enterprise_tenant", tenantExternalKey: string): Promise<string>;
};

export const auditLogIntegrityReadModelSql = `
SELECT audit.external_key, tenants.external_key AS tenant_external_key,
  users.external_key AS actor_external_key, users.name AS actor_name,
  COALESCE(array_agg(roles.role ORDER BY roles.role) FILTER (WHERE roles.role IS NOT NULL), '{}') AS actor_roles,
  audit.request_id, audit.action, audit.entity_type, audit.entity_id,
  audit.ip_address::text AS ip_address, audit.user_agent, audit.metadata,
  audit.previous_hash, audit.hash, audit.created_at
FROM enterprise_audit_log audit
JOIN enterprise_tenants tenants
  ON tenants.id = audit.tenant_id
  AND tenants.deleted_at IS NULL
LEFT JOIN enterprise_users users
  ON users.id = audit.actor_user_id
  AND users.tenant_id = audit.tenant_id
  AND users.deleted_at IS NULL
LEFT JOIN enterprise_user_roles roles
  ON roles.user_id = users.id
  AND roles.tenant_id = audit.tenant_id
WHERE audit.tenant_id = $1
GROUP BY audit.id, tenants.external_key, users.external_key, users.name
ORDER BY (audit.metadata->>'legacyOrder')::integer ASC NULLS LAST,
  audit.created_at DESC,
  audit.id DESC
`;

export const auditLogReadModelSql = auditLogIntegrityReadModelSql;
export const procurementAuditLogReadModelSql = auditLogIntegrityReadModelSql;

export function sortAuditMetadata(
  metadata: unknown
): Record<string, string | number | boolean | null> | undefined {
  if (!isRecord(metadata)) {
    return undefined;
  }

  const entries = Object.entries(metadata)
    .filter((entry): entry is [string, string | number | boolean | null] => {
      const value = entry[1];

      return value === null || ["string", "number", "boolean"].includes(typeof value);
    })
    .sort(([left], [right]) => left.localeCompare(right));

  return entries.length ? Object.fromEntries(entries) : undefined;
}

export function auditEntryFromRow(row: AuditLogRow, tenantExternalKey: string) {
  return {
    action: nonEmptyString(row.action) ?? "enterprise.read",
    actorId: nonEmptyString(row.actor_external_key) ?? "system",
    actorName: nonEmptyString(row.actor_name) ?? "System",
    actorRoles: stringArray(row.actor_roles).filter((role) =>
      enterpriseRoles.has(role as EnterpriseRole)
    ),
    createdAt: isoTimestamp(row.created_at) ?? new Date(0).toISOString(),
    entityId: nonEmptyString(row.entity_id),
    entityType: nonEmptyString(row.entity_type) ?? "enterprise",
    hash: nonEmptyString(row.hash),
    id: nonEmptyString(row.external_key) ?? "unknown_audit_entry",
    ipAddress: nonEmptyString(row.ip_address),
    metadata: sortAuditMetadata(row.metadata),
    previousHash: nonEmptyString(row.previous_hash),
    requestId: nonEmptyString(row.request_id),
    tenantId: nonEmptyString(row.tenant_external_key) ?? tenantExternalKey,
    userAgent: nonEmptyString(row.user_agent)
  };
}

export function auditLogEntriesFromRows(
  rows: QueryResultRow[],
  tenantExternalKey: string
): AuditLogEntry[] {
  return rows.map((row) => {
    const entry = auditEntryFromRow(row as AuditLogRow, tenantExternalKey);

    if (entry.tenantId !== tenantExternalKey) {
      throw new Error("audit_log_read_model_tenant_mismatch");
    }

    if (entry.id === "unknown_audit_entry" || entry.createdAt === new Date(0).toISOString()) {
      throw new Error("audit_log_read_model_invalid_identity_or_timestamp");
    }

    if (!entry.hash || !entry.previousHash) {
      throw new Error("audit_log_read_model_unsealed_entry");
    }

    return entry;
  });
}

export function auditHashPayload(entry: AuditLogEntry, previousHash: string) {
  return {
    id: entry.id,
    tenantId: entry.tenantId,
    requestId: entry.requestId,
    actorId: entry.actorId,
    actorName: entry.actorName,
    actorRoles: entry.actorRoles,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    createdAt: entry.createdAt,
    ipAddress: entry.ipAddress,
    userAgent: entry.userAgent,
    metadata: entry.metadata,
    previousHash
  };
}

async function auditEntryHash(entry: AuditLogEntry, previousHash: string): Promise<string> {
  return sha256Hex(JSON.stringify(auditHashPayload(entry, previousHash)));
}

export async function buildAuditIntegrityReportFromRows(
  rows: QueryResultRow[],
  tenantExternalKey: string
): Promise<AuditIntegrityReport> {
  const auditLog = rows.map((row) => auditEntryFromRow(row as AuditLogRow, tenantExternalKey));
  let previousHash = "GENESIS";
  let sealedEntries = 0;

  for (const entry of [...auditLog].reverse()) {
    if (!entry.previousHash || !entry.hash) {
      return {
        checkedAt: new Date().toISOString(),
        firstInvalidEntryId: entry.id,
        firstInvalidReason: "Audit entry is missing hash seal.",
        latestHash: previousHash === "GENESIS" ? undefined : previousHash,
        sealedEntries,
        totalEntries: auditLog.length,
        valid: false
      };
    }

    if (entry.previousHash !== previousHash) {
      return {
        checkedAt: new Date().toISOString(),
        firstInvalidEntryId: entry.id,
        firstInvalidReason: "Audit entry previous hash does not match the chain.",
        latestHash: previousHash === "GENESIS" ? undefined : previousHash,
        sealedEntries,
        totalEntries: auditLog.length,
        valid: false
      };
    }

    const expectedHash = await auditEntryHash(entry, previousHash);

    if (entry.hash !== expectedHash) {
      return {
        checkedAt: new Date().toISOString(),
        firstInvalidEntryId: entry.id,
        firstInvalidReason: "Audit entry hash does not match its payload.",
        latestHash: previousHash === "GENESIS" ? undefined : previousHash,
        sealedEntries,
        totalEntries: auditLog.length,
        valid: false
      };
    }

    sealedEntries += 1;
    previousHash = entry.hash;
  }

  return {
    checkedAt: new Date().toISOString(),
    latestHash: previousHash === "GENESIS" ? undefined : previousHash,
    sealedEntries,
    totalEntries: auditLog.length,
    valid: true
  };
}

export function createAuditReadModel<Config>(dependencies: AuditReadModelDependencies<Config>) {
  async function readAuditLogFromPostgres(
    input: AuditReadModelInput<Config>
  ): Promise<AuditLogEntry[]> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "audit_log_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "audit_log_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "audit.read",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const result = await client.query(auditLogReadModelSql, [tenantUuid]);
        return auditLogEntriesFromRows(result.rows, input.tenantExternalKey);
      }
    });
  }

  async function readAuditLogIntegrityFromPostgres(
    input: AuditReadModelInput<Config>
  ): Promise<AuditIntegrityReport> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "audit_log_integrity_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "audit_log_integrity_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "audit.read",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const result = await client.query(auditLogIntegrityReadModelSql, [tenantUuid]);
        return buildAuditIntegrityReportFromRows(result.rows, input.tenantExternalKey);
      }
    });
  }

  return {
    readAuditLogFromPostgres,
    readAuditLogIntegrityFromPostgres
  };
}
