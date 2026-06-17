import type { PoolClient } from "pg";
import { legacyIdToUuid } from "../db/legacyIds";
import { getPostgresPool, withPostgresTransaction } from "../db/pool";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import { loadState } from "./enterpriseRepositoryKernel";
import { mirrorEnterpriseGovernanceStateToPostgres } from "./enterprisePostgresGovernanceWrites";
import { shouldUsePostgresEnterpriseState } from "./enterpriseRuntimeBackend";

type JsonMap = Record<string, unknown>;

export const OPERATIONAL_COLLECTION_DEFINITIONS = [
  { field: "adminNotifications", recordType: "admin_notification" },
  { field: "approvals", recordType: "approval_request" },
  { field: "compliancePolicies", recordType: "compliance_policy" },
  { field: "continuityBackups", recordType: "continuity_backup" },
  { field: "curriculumStandards", recordType: "curriculum_standard" },
  { field: "dataExports", recordType: "data_export" },
  { field: "retentionRuns", recordType: "data_retention_run" },
  { field: "dataSubjectRequests", recordType: "data_subject_request" },
  { field: "enterpriseIncidents", recordType: "enterprise_incident" },
  { field: "idpDirectoryEventQueue", recordType: "idp_directory_event" },
  { field: "idpDirectorySyncJobs", recordType: "idp_directory_sync_job" },
  { field: "idpDirectorySyncRuns", recordType: "idp_directory_sync_run" },
  { field: "implementationChecklist", recordType: "implementation_checklist_item" },
  { field: "launchSlaDigests", recordType: "launch_sla_digest" },
  { field: "launchWorkOrders", recordType: "launch_work_order" },
  { field: "legalDocuments", recordType: "legal_document" },
  { field: "lmsSyncRuns", recordType: "lms_sync_run" },
  { field: "planLimitEvents", recordType: "plan_limit_event" },
  { field: "policyViolations", recordType: "policy_violation" },
  { field: "reportExports", recordType: "report_export" },
  { field: "restoreDrills", recordType: "restore_drill" },
  { field: "reviewTasks", recordType: "review_task" },
  { field: "rosterImportIssueQueue", recordType: "roster_import_issue" },
  { field: "rosterImportRuns", recordType: "roster_import_run" },
  { field: "rosterSyncJobs", recordType: "roster_sync_job" },
  { field: "rosterSyncRuns", recordType: "roster_sync_run" },
  { field: "serviceHealthChecks", recordType: "service_health_check" },
  { field: "ssoClaimMappings", recordType: "sso_claim_mapping" },
  { field: "supportCases", recordType: "support_case" },
  { field: "accessibilityArtifacts", recordType: "accessibility_artifact" }
] as const satisfies readonly {
  field: keyof EnterpriseSnapshot;
  recordType: string;
}[];

export const OPERATIONAL_SINGLETON_DEFINITIONS = [
  { field: "analytics", recordType: "analytics_snapshot" },
  { field: "customerSuccessPlan", recordType: "customer_success_plan" },
  { field: "implementationSummary", recordType: "implementation_summary" },
  { field: "launchReadiness", recordType: "launch_readiness" },
  { field: "planUsage", recordType: "plan_usage_snapshot" },
  { field: "tenantHealth", recordType: "tenant_health" }
] as const satisfies readonly {
  field: keyof EnterpriseSnapshot;
  recordType: string;
}[];

const operationalRecordTypes = [
  ...OPERATIONAL_COLLECTION_DEFINITIONS.map((definition) => definition.recordType),
  ...OPERATIONAL_SINGLETON_DEFINITIONS.map((definition) => definition.recordType)
];

export interface OperationalRecordSummary {
  collections: number;
  records: number;
  singletons: number;
}

export interface OperationalRecordRow {
  external_key: string;
  payload: unknown;
  record_type: string;
}

export interface OperationalRecordUpsertInput {
  externalKey: string;
  orderIndex?: number;
  payload: JsonMap;
  recordType: string;
}

export interface OperationalRecordUpsertResult {
  databaseId: string;
  externalKey: string;
  recordType: string;
}

function json(value: unknown): string {
  return JSON.stringify(value ?? {});
}

function asRecord(value: unknown): JsonMap {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as JsonMap;
  }

  return {};
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value ? value : undefined;
}

function timestampOrNull(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

function operationalRecordUuid(recordType: string, externalKey: string): string {
  return legacyIdToUuid("enterprise_operational_record", `${recordType}:${externalKey}`);
}

function orgUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_organization_unit", legacyId);
}

async function resolveTenantId(
  client: PoolClient,
  tenantExternalKey: string
): Promise<string> {
  const result = await client.query<{ id: string }>(
    `
      SELECT id
      FROM enterprise_tenants
      WHERE external_key = $1 AND deleted_at IS NULL
      LIMIT 1
    `,
    [tenantExternalKey]
  );
  const tenantId = result.rows[0]?.id;

  if (!tenantId) {
    throw new Error(`PostgreSQL tenant ${tenantExternalKey} was not found.`);
  }

  return tenantId;
}

function titleForRecord(payload: JsonMap, fallback: string): string | undefined {
  return optionalString(payload.title) ??
    optionalString(payload.name) ??
    optionalString(payload.reportType) ??
    optionalString(payload.category) ??
    optionalString(payload.scope) ??
    optionalString(payload.metric) ??
    fallback;
}

function statusForRecord(payload: JsonMap): string | undefined {
  return optionalString(payload.status) ??
    optionalString(payload.lifecycleStage) ??
    optionalString(payload.billingStatus) ??
    optionalString(payload.readinessStatus);
}

function severityForRecord(payload: JsonMap): string | undefined {
  return optionalString(payload.severity) ??
    optionalString(payload.priority) ??
    optionalString(payload.riskLevel) ??
    optionalString(payload.slaStatus);
}

function relatedEntityTypeForRecord(payload: JsonMap): string | undefined {
  return optionalString(payload.entityType) ??
    optionalString(payload.sourceEntityType) ??
    optionalString(payload.sourceAction);
}

function relatedEntityIdForRecord(payload: JsonMap): string | undefined {
  return optionalString(payload.entityId) ??
    optionalString(payload.sourceEntityId) ??
    optionalString(payload.assignmentId) ??
    optionalString(payload.approvalId) ??
    optionalString(payload.resourceId);
}

function dueAtForRecord(payload: JsonMap): string | null {
  return timestampOrNull(payload.dueAt) ??
    timestampOrNull(payload.nextRunAt) ??
    timestampOrNull(payload.reviewDueAt);
}

function startedAtForRecord(payload: JsonMap): string | null {
  return timestampOrNull(payload.startedAt) ?? timestampOrNull(payload.queuedAt);
}

function completedAtForRecord(payload: JsonMap): string | null {
  return timestampOrNull(payload.completedAt) ??
    timestampOrNull(payload.resolvedAt) ??
    timestampOrNull(payload.closedAt);
}

function occurredAtForRecord(payload: JsonMap): string | null {
  return timestampOrNull(payload.createdAt) ??
    timestampOrNull(payload.updatedAt) ??
    timestampOrNull(payload.generatedAt);
}

async function upsertOperationalRecord(
  client: PoolClient,
  input: {
    externalKey: string;
    orderIndex: number;
    payload: JsonMap;
    recordType: string;
    tenantId: string;
  }
): Promise<string> {
  const organizationUnitId = optionalString(input.payload.organizationUnitId);

  await client.query(
    `
      INSERT INTO enterprise_operational_records (
        id, tenant_id, external_key, record_type, status, title, severity,
        organization_unit_id, related_entity_type, related_entity_id, order_index,
        due_at, started_at, completed_at, occurred_at, payload, created_at,
        updated_at, deleted_at
      )
      VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
        $11, $12, $13, $14, $15, $16, now(), now(), NULL
      )
      ON CONFLICT (id) DO UPDATE SET
        external_key = EXCLUDED.external_key,
        record_type = EXCLUDED.record_type,
        status = EXCLUDED.status,
        title = EXCLUDED.title,
        severity = EXCLUDED.severity,
        organization_unit_id = EXCLUDED.organization_unit_id,
        related_entity_type = EXCLUDED.related_entity_type,
        related_entity_id = EXCLUDED.related_entity_id,
        order_index = EXCLUDED.order_index,
        due_at = EXCLUDED.due_at,
        started_at = EXCLUDED.started_at,
        completed_at = EXCLUDED.completed_at,
        occurred_at = EXCLUDED.occurred_at,
        payload = EXCLUDED.payload,
        updated_at = now(),
        deleted_at = NULL
    `,
    [
      operationalRecordUuid(input.recordType, input.externalKey),
      input.tenantId,
      input.externalKey,
      input.recordType,
      statusForRecord(input.payload) ?? null,
      titleForRecord(input.payload, input.externalKey) ?? null,
      severityForRecord(input.payload) ?? null,
      organizationUnitId ? orgUuid(organizationUnitId) : null,
      relatedEntityTypeForRecord(input.payload) ?? null,
      relatedEntityIdForRecord(input.payload) ?? null,
      input.orderIndex,
      dueAtForRecord(input.payload),
      startedAtForRecord(input.payload),
      completedAtForRecord(input.payload),
      occurredAtForRecord(input.payload),
      json(input.payload)
    ]
  );

  return operationalRecordUuid(input.recordType, input.externalKey);
}

export async function upsertEnterpriseOperationalRecordToPostgres(input: {
  externalKey: string;
  orderIndex?: number;
  payload: JsonMap;
  recordType: string;
  tenantExternalKey: string;
}): Promise<OperationalRecordUpsertResult> {
  const [result] = await upsertEnterpriseOperationalRecordsToPostgres({
    records: [input],
    tenantExternalKey: input.tenantExternalKey
  });

  if (!result) {
    throw new Error("PostgreSQL operational record upsert returned no result.");
  }

  return result;
}

export async function upsertEnterpriseOperationalRecordsToPostgres(input: {
  records: OperationalRecordUpsertInput[];
  tenantExternalKey: string;
}): Promise<OperationalRecordUpsertResult[]> {
  return withPostgresTransaction(async (client) => {
    const tenantId = await resolveTenantId(client, input.tenantExternalKey);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    const results: OperationalRecordUpsertResult[] = [];

    for (const [index, record] of input.records.entries()) {
      const databaseId = await upsertOperationalRecord(client, {
        externalKey: record.externalKey,
        orderIndex: record.orderIndex ?? index,
        payload: record.payload,
        recordType: record.recordType,
        tenantId
      });

      results.push({
        databaseId,
        externalKey: record.externalKey,
        recordType: record.recordType
      });
    }

    return results;
  }, getPostgresPool());
}

async function syncOperationalCollection(
  client: PoolClient,
  tenantId: string,
  recordType: string,
  records: unknown[]
): Promise<number> {
  const databaseIds: string[] = [];

  for (const [orderIndex, record] of records.entries()) {
    const payload = asRecord(record);
    const externalKey = optionalString(payload.id) ?? `${recordType}_${orderIndex}`;
    const databaseId = await upsertOperationalRecord(client, {
      externalKey,
      orderIndex,
      payload,
      recordType,
      tenantId
    });
    databaseIds.push(databaseId);
  }

  await client.query(
    `
      UPDATE enterprise_operational_records
      SET deleted_at = now(), updated_at = now()
      WHERE tenant_id = $1
        AND record_type = $2
        AND deleted_at IS NULL
        AND NOT (id = ANY($3::uuid[]))
    `,
    [tenantId, recordType, databaseIds]
  );

  return records.length;
}

async function syncOperationalSingleton(
  client: PoolClient,
  tenantId: string,
  recordType: string,
  field: keyof EnterpriseSnapshot,
  value: unknown
): Promise<number> {
  const payload = asRecord(value);

  await upsertOperationalRecord(client, {
    externalKey: String(field),
    orderIndex: 0,
    payload,
    recordType,
    tenantId
  });

  return 1;
}

export function countOperationalRecords(snapshot: EnterpriseSnapshot): OperationalRecordSummary {
  const collections = OPERATIONAL_COLLECTION_DEFINITIONS.reduce((total, definition) => {
    const value = snapshot[definition.field];
    return total + (Array.isArray(value) ? value.length : 0);
  }, 0);

  return {
    collections,
    records: collections + OPERATIONAL_SINGLETON_DEFINITIONS.length,
    singletons: OPERATIONAL_SINGLETON_DEFINITIONS.length
  };
}

export async function syncEnterpriseOperationalRecordsSnapshotToPostgres(
  snapshot: EnterpriseSnapshot
): Promise<OperationalRecordSummary> {
  return withPostgresTransaction(async (client) => {
    const tenantId = await resolveTenantId(client, snapshot.tenant.id);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    let records = 0;

    for (const definition of OPERATIONAL_COLLECTION_DEFINITIONS) {
      const value = snapshot[definition.field];
      records += await syncOperationalCollection(
        client,
        tenantId,
        definition.recordType,
        Array.isArray(value) ? value : []
      );
    }

    for (const definition of OPERATIONAL_SINGLETON_DEFINITIONS) {
      records += await syncOperationalSingleton(
        client,
        tenantId,
        definition.recordType,
        definition.field,
        snapshot[definition.field]
      );
    }

    return {
      collections: records - OPERATIONAL_SINGLETON_DEFINITIONS.length,
      records,
      singletons: OPERATIONAL_SINGLETON_DEFINITIONS.length
    };
  }, getPostgresPool());
}

export async function readEnterpriseOperationalRecordRows(
  client: PoolClient,
  tenantId: string
): Promise<OperationalRecordRow[]> {
  const result = await client.query<OperationalRecordRow>(
    `
      SELECT external_key, record_type, payload
      FROM enterprise_operational_records
      WHERE tenant_id = $1
        AND deleted_at IS NULL
        AND record_type = ANY($2::text[])
      ORDER BY record_type, order_index, occurred_at DESC NULLS LAST, updated_at DESC
    `,
    [tenantId, operationalRecordTypes]
  );

  return result.rows;
}

export function buildEnterpriseOperationalSnapshotPatch(
  rows: OperationalRecordRow[]
): Partial<EnterpriseSnapshot> {
  const rowsByType = new Map<string, OperationalRecordRow[]>();

  for (const row of rows) {
    rowsByType.set(row.record_type, [
      ...(rowsByType.get(row.record_type) ?? []),
      row
    ]);
  }

  const patch: Partial<Record<keyof EnterpriseSnapshot, unknown>> = {};

  for (const definition of OPERATIONAL_COLLECTION_DEFINITIONS) {
    patch[definition.field] = (rowsByType.get(definition.recordType) ?? [])
      .map((row) => row.payload);
  }

  for (const definition of OPERATIONAL_SINGLETON_DEFINITIONS) {
    const payload = rowsByType.get(definition.recordType)?.[0]?.payload;

    if (payload) {
      patch[definition.field] = payload;
    }
  }

  return patch as Partial<EnterpriseSnapshot>;
}

export async function mirrorEnterpriseOperationalStateToPostgres(
  snapshot: EnterpriseSnapshot,
  auditLog: AuditLogEntry[]
): Promise<OperationalRecordSummary> {
  await mirrorEnterpriseGovernanceStateToPostgres(snapshot, auditLog);
  return syncEnterpriseOperationalRecordsSnapshotToPostgres(snapshot);
}

export async function maybeMirrorEnterpriseOperationalSnapshotToPostgres(
  snapshot: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  if (!shouldUsePostgresEnterpriseState()) {
    return snapshot;
  }

  const state = await loadState({ bypassCache: true });
  await mirrorEnterpriseOperationalStateToPostgres(snapshot, state.auditLog);
  return snapshot;
}

export async function maybeMirrorEnterpriseOperationalResultToPostgres<
  Result extends { snapshot: EnterpriseSnapshot }
>(result: Result): Promise<Result> {
  await maybeMirrorEnterpriseOperationalSnapshotToPostgres(result.snapshot);
  return result;
}
