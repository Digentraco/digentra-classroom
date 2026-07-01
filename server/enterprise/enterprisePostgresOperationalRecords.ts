import { createHash } from "crypto";
import type { PoolClient } from "pg";
import { legacyIdToUuid } from "../db/legacyIds";
import { getPostgresPool, withPostgresTransaction } from "../db/pool";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type {
  EnterpriseAiOperationsEvidenceCategory,
  EnterpriseAiOperationsEvidenceRecord,
  EnterpriseAiOperationsEvidenceStatus
} from "../../src/features/enterprise/enterpriseAiJobs";
import { loadState } from "./enterpriseRepositoryKernel";
import {
  persistEnterpriseRosterIdentityDeltaToPostgres,
  syncAuditLog
} from "./enterprisePostgresIdentityWrites";
import { mirrorEnterpriseGovernanceStateToPostgres } from "./enterprisePostgresGovernanceWrites";
import { withEnterprisePostgresMirrorDivergenceGuard } from "./enterprisePostgresMirrorDivergence";
import { enterpriseJsonForPostgres } from "./enterprisePersistenceJson";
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
  { field: "rolePermissions", recordType: "role_permission" },
  { field: "rosterImportIssueQueue", recordType: "roster_import_issue" },
  { field: "rosterImportRuns", recordType: "roster_import_run" },
  { field: "rosterSyncJobs", recordType: "roster_sync_job" },
  { field: "rosterSyncRuns", recordType: "roster_sync_run" },
  { field: "serviceHealthChecks", recordType: "service_health_check" },
  { field: "sessionPolicyExceptionApprovals", recordType: "session_policy_exception_approval" },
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

const operationalCollectionRecordTypes = new Set<string>(
  OPERATIONAL_COLLECTION_DEFINITIONS.map((definition) => definition.recordType)
);

const aiOperationsEvidenceRecordTypes = [
  "ai_evaluation_regression_evidence",
  "ai_provider_failover_evidence",
  "ai_provider_observability_evidence"
] as const;

const allowedOperationalUpsertRecordTypes = new Set<string>([
  ...operationalRecordTypes,
  ...aiOperationsEvidenceRecordTypes
]);

const aiOperationsEvidenceRecordTypeByCategory = {
  ai_evaluation_regression: "ai_evaluation_regression_evidence",
  ai_provider_failover: "ai_provider_failover_evidence",
  ai_provider_observability: "ai_provider_observability_evidence"
} as const satisfies Record<EnterpriseAiOperationsEvidenceCategory, string>;

type AiOperationsEvidenceRecordType = typeof aiOperationsEvidenceRecordTypes[number];

export const operationalRecordPayloadIntegrityVersion = "canonical-json-sha256-v1";

export interface OperationalRecordSummary {
  collections: number;
  records: number;
  singletons: number;
}

export interface OperationalRecordRow {
  external_key: string;
  payload: unknown;
  payload_integrity_version?: string | null;
  payload_sha256?: string | null;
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

export interface AiOperationsEvidenceReadInput {
  category?: EnterpriseAiOperationsEvidenceCategory;
  limit?: number;
  releaseGate?: string;
  status?: EnterpriseAiOperationsEvidenceStatus;
  tenantExternalKey: string;
}

function isJsonObject(value: unknown): value is JsonMap {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return true;
  }

  return false;
}

export function assertOperationalRecordPayloadObject(
  value: unknown,
  context: string
): JsonMap {
  if (!isJsonObject(value)) {
    throw new Error(`Operational record payload for ${context} must be a JSON object.`);
  }

  return value;
}

export function canonicalOperationalRecordPayload(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalOperationalRecordPayload).join(",")}]`;
  }

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;

    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalOperationalRecordPayload(record[key])}`)
      .join(",")}}`;
  }

  return value === undefined ? "null" : JSON.stringify(value);
}

export function operationalRecordPayloadDigest(value: unknown): string {
  return createHash("sha256").update(canonicalOperationalRecordPayload(value)).digest("hex");
}

export function assertOperationalRecordPayloadDigest(row: OperationalRecordRow): void {
  if (
    row.payload_integrity_version &&
    row.payload_integrity_version !== operationalRecordPayloadIntegrityVersion
  ) {
    throw new Error(
      `Unsupported operational record payload integrity version for ${row.record_type}/${row.external_key}.`
    );
  }

  if (!row.payload_integrity_version) {
    throw new Error(
      `Missing operational record payload integrity version for ${row.record_type}/${row.external_key}.`
    );
  }

  if (!row.payload_sha256) {
    throw new Error(
      `Missing operational record payload digest for ${row.record_type}/${row.external_key}.`
    );
  }

  const actualDigest = operationalRecordPayloadDigest(row.payload);

  if (row.payload_sha256 !== actualDigest) {
    throw new Error(
      `Operational record payload digest mismatch for ${row.record_type}/${row.external_key}.`
    );
  }
}

function normalizeJsonPayload(value: unknown): JsonMap {
  return assertOperationalRecordPayloadObject(
    enterpriseJsonForPostgres(value),
    "operational record persistence payload"
  );
}

function json(value: unknown): string {
  return JSON.stringify(normalizeJsonPayload(value));
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value ? value : undefined;
}

function requireNonEmptyString(value: unknown, context: string): string {
  const normalized = optionalString(value);

  if (!normalized) {
    throw new Error(`${context} must be a non-empty string.`);
  }

  return normalized;
}

function optionalNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function optionalStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }

  const strings = value.filter((item): item is string => typeof item === "string");

  return strings.length === value.length ? strings : undefined;
}

function isAiOperationsEvidenceStatus(
  value: unknown
): value is EnterpriseAiOperationsEvidenceStatus {
  return value === "failed" || value === "passed";
}

function isAiOperationsEvidenceCategory(
  value: unknown
): value is EnterpriseAiOperationsEvidenceCategory {
  return value === "ai_evaluation_regression" ||
    value === "ai_provider_failover" ||
    value === "ai_provider_observability";
}

function timestampOrNull(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

function operationalRecordUuid(recordType: string, externalKey: string): string {
  return legacyIdToUuid("enterprise_operational_record", `${recordType}:${externalKey}`);
}

function stableExternalKeyForOperationalPayload(
  payload: JsonMap,
  context: string
): string {
  const externalKey = optionalString(payload.id) ?? optionalString(payload.role);

  if (!externalKey) {
    throw new Error(
      `Operational collection record ${context} must provide a stable external key in id or role.`
    );
  }

  return externalKey;
}

function assertOperationalPayloadTenantScope(
  payload: JsonMap,
  tenantExternalKey: string,
  context: string
): void {
  const payloadTenantId = optionalString(payload.tenantId);

  if (payloadTenantId && payloadTenantId !== tenantExternalKey) {
    throw new Error(
      `Operational record payload for ${context} is scoped to tenant ${payloadTenantId}, expected ${tenantExternalKey}.`
    );
  }
}

export function assertOperationalSnapshotMirrorPayloads(
  snapshot: EnterpriseSnapshot
): void {
  const tenant = assertOperationalRecordPayloadObject(snapshot.tenant, "tenant");
  const tenantExternalKey = requireNonEmptyString(
    tenant.id,
    "Operational mirror snapshot tenant id"
  );

  for (const definition of OPERATIONAL_COLLECTION_DEFINITIONS) {
    const value = snapshot[definition.field];

    if (!Array.isArray(value)) {
      throw new Error(
        `Operational collection ${String(definition.field)} must be an array before mirror writes.`
      );
    }

    const seenExternalKeys = new Set<string>();

    for (const [index, record] of value.entries()) {
      const context = `${definition.recordType}[${index}]`;
      const payload = assertOperationalRecordPayloadObject(record, context);
      const externalKey = stableExternalKeyForOperationalPayload(payload, context);

      if (seenExternalKeys.has(externalKey)) {
        throw new Error(
          `Operational collection ${String(definition.field)} contains duplicate stable external key ${externalKey}.`
        );
      }

      seenExternalKeys.add(externalKey);
      assertOperationalPayloadTenantScope(payload, tenantExternalKey, context);
    }
  }

  for (const definition of OPERATIONAL_SINGLETON_DEFINITIONS) {
    const context = `${definition.recordType}/${String(definition.field)}`;
    const payload = assertOperationalRecordPayloadObject(
      snapshot[definition.field],
      context
    );

    assertOperationalPayloadTenantScope(payload, tenantExternalKey, context);
  }
}

function assertOperationalRecordType(recordType: unknown, context: string): string {
  const normalized = requireNonEmptyString(recordType, context);

  if (!allowedOperationalUpsertRecordTypes.has(normalized)) {
    throw new Error(`Unsupported operational record type ${normalized}.`);
  }

  return normalized;
}

export function assertOperationalRecordsUpsertInput(input: {
  records: OperationalRecordUpsertInput[];
  tenantExternalKey: string;
}): void {
  const tenantExternalKey = requireNonEmptyString(
    input.tenantExternalKey,
    "Operational records upsert tenantExternalKey"
  );

  if (!Array.isArray(input.records) || input.records.length === 0) {
    throw new Error("Operational records upsert requires at least one record.");
  }

  const seenRecordKeys = new Set<string>();

  for (const [index, record] of input.records.entries()) {
    const recordType = assertOperationalRecordType(
      record.recordType,
      `Operational records upsert record ${index} recordType`
    );
    const externalKey = requireNonEmptyString(
      record.externalKey,
      `Operational records upsert record ${index} externalKey`
    );

    if (
      record.orderIndex !== undefined &&
      (!Number.isInteger(record.orderIndex) || record.orderIndex < 0)
    ) {
      throw new Error(
        `Operational records upsert record ${index} orderIndex must be a non-negative integer.`
      );
    }

    const payload = assertOperationalRecordPayloadObject(
      record.payload,
      `${recordType}/${externalKey}`
    );

    assertOperationalPayloadTenantScope(payload, tenantExternalKey, `${recordType}/${externalKey}`);

    if (operationalCollectionRecordTypes.has(recordType)) {
      const stableExternalKey = stableExternalKeyForOperationalPayload(
        payload,
        `${recordType}/${index}`
      );

      if (stableExternalKey !== externalKey) {
        throw new Error(
          `Operational record ${recordType}/${externalKey} external key does not match payload stable external key ${stableExternalKey}.`
        );
      }
    }

    if (aiOperationsEvidenceRecordTypes.includes(recordType as AiOperationsEvidenceRecordType)) {
      assertAiOperationsEvidenceRecord({
        payload,
        recordType
      });
    }

    const recordKey = `${recordType}:${externalKey}`;

    if (seenRecordKeys.has(recordKey)) {
      throw new Error(`Operational records upsert contains duplicate record ${recordKey}.`);
    }

    seenRecordKeys.add(recordKey);
  }
}

function orgUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_organization_unit", legacyId);
}

function tenantUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_tenant", legacyId);
}

async function resolveTenantId(
  client: PoolClient,
  tenantExternalKey: string
): Promise<string> {
  const expectedTenantId = tenantUuid(tenantExternalKey);

  await client.query("SELECT set_config('app.tenant_id', $1, true)", [expectedTenantId]);

  const result = await client.query<{ id: string }>(
    `
      SELECT id
      FROM enterprise_tenants
      WHERE id = $1 AND external_key = $2 AND deleted_at IS NULL
      LIMIT 1
    `,
    [expectedTenantId, tenantExternalKey]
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

function isAiOperationsEvidenceRecord(
  value: unknown
): value is EnterpriseAiOperationsEvidenceRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const record = value as Record<string, unknown>;
  const checks = record.checks as Record<string, unknown> | undefined;
  const sourceReport = record.sourceReport as Record<string, unknown> | undefined;

  return isAiOperationsEvidenceCategory(record.category) &&
    isAiOperationsEvidenceStatus(record.status) &&
    (record.severity === "critical" || record.severity === "info") &&
    optionalString(record.id) !== undefined &&
    optionalString(record.tenantId) !== undefined &&
    optionalString(record.title) !== undefined &&
    optionalString(record.releaseGate) !== undefined &&
    optionalString(record.generatedAt) !== undefined &&
    optionalString(record.completedAt) !== undefined &&
    record.sourceAction === "ai_operations_evidence_archive" &&
    record.sourceEntityType === "enterprise_readiness_report" &&
    optionalString(record.sourceEntityId) !== undefined &&
    optionalString(record.incidentUse) !== undefined &&
    optionalStringArray(record.evidence) !== undefined &&
    optionalStringArray(record.recommendations) !== undefined &&
    Boolean(checks && optionalNumber(checks.passed) !== undefined) &&
    Boolean(checks && optionalNumber(checks.total) !== undefined) &&
    Boolean(checks && optionalStringArray(checks.failed) !== undefined) &&
    Boolean(sourceReport && optionalString(sourceReport.path) !== undefined) &&
    Boolean(sourceReport && optionalString(sourceReport.sha256) !== undefined);
}

function assertAiOperationsEvidenceRecord(input: {
  payload: unknown;
  recordType: string;
}): EnterpriseAiOperationsEvidenceRecord {
  if (!isAiOperationsEvidenceRecord(input.payload)) {
    throw new Error(`Invalid AI operations evidence payload for ${input.recordType}.`);
  }

  if (aiOperationsEvidenceRecordTypeByCategory[input.payload.category] !== input.recordType) {
    throw new Error(
      `AI operations evidence payload category does not match ${input.recordType}.`
    );
  }

  return input.payload;
}

function aiOperationsEvidenceLimit(limit: number | undefined): number {
  return Number.isFinite(limit)
    ? Math.min(Math.max(Math.trunc(limit as number), 1), 100)
    : 50;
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
  const payload = normalizeJsonPayload(input.payload);
  const organizationUnitId = optionalString(payload.organizationUnitId);

  await client.query(
    `
      INSERT INTO enterprise_operational_records (
        id, tenant_id, external_key, record_type, status, title, severity,
        organization_unit_id, related_entity_type, related_entity_id, order_index,
        due_at, started_at, completed_at, occurred_at, payload, payload_sha256,
        payload_integrity_version, created_at, updated_at, deleted_at
      )
      VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
        $11, $12, $13, $14, $15, $16, $17, $18, now(), now(), NULL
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
        payload_sha256 = EXCLUDED.payload_sha256,
        payload_integrity_version = EXCLUDED.payload_integrity_version,
        updated_at = now(),
        deleted_at = NULL
    `,
    [
      operationalRecordUuid(input.recordType, input.externalKey),
      input.tenantId,
      input.externalKey,
      input.recordType,
      statusForRecord(payload) ?? null,
      titleForRecord(payload, input.externalKey) ?? null,
      severityForRecord(payload) ?? null,
      organizationUnitId ? orgUuid(organizationUnitId) : null,
      relatedEntityTypeForRecord(payload) ?? null,
      relatedEntityIdForRecord(payload) ?? null,
      input.orderIndex,
      dueAtForRecord(payload),
      startedAtForRecord(payload),
      completedAtForRecord(payload),
      occurredAtForRecord(payload),
      json(payload),
      operationalRecordPayloadDigest(payload),
      operationalRecordPayloadIntegrityVersion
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
  return persistEnterpriseOperationalRecordsToPostgres(input);
}

export async function persistEnterpriseOperationalRecordsToPostgres(input: {
  auditLog?: AuditLogEntry[];
  client?: PoolClient;
  records: OperationalRecordUpsertInput[];
  tenantExternalKey: string;
}): Promise<OperationalRecordUpsertResult[]> {
  assertOperationalRecordsUpsertInput(input);

  const persist = async (client: PoolClient) => {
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

    if (input.auditLog?.length) {
      await syncAuditLog(client, tenantId, input.auditLog);
    }

    return results;
  };

  if (input.client) {
    return persist(input.client);
  }

  return withPostgresTransaction(persist, getPostgresPool());
}

async function syncOperationalCollection(
  client: PoolClient,
  tenantId: string,
  recordType: string,
  records: unknown[]
): Promise<number> {
  const databaseIds: string[] = [];

  for (const [orderIndex, record] of records.entries()) {
    const payload = assertOperationalRecordPayloadObject(
      record,
      `${recordType}[${orderIndex}]`
    );
    const externalKey = stableExternalKeyForOperationalPayload(
      payload,
      `${recordType}[${orderIndex}]`
    );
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
  const payload = assertOperationalRecordPayloadObject(
    value,
    `${recordType}/${String(field)}`
  );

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

function changedOperationalCollectionRecords(input: {
  field: keyof EnterpriseSnapshot;
  nextSnapshot: EnterpriseSnapshot;
  previousSnapshot: EnterpriseSnapshot;
  recordType: string;
}): OperationalRecordUpsertInput[] {
  const previousRecords = input.previousSnapshot[input.field];
  const nextRecords = input.nextSnapshot[input.field];

  if (!Array.isArray(previousRecords) || !Array.isArray(nextRecords)) {
    throw new Error(`Operational roster delta field ${String(input.field)} must be an array.`);
  }

  const previousFingerprints = new Map<string, string>();

  for (const [index, record] of previousRecords.entries()) {
    const payload = assertOperationalRecordPayloadObject(
      record,
      `${input.recordType}/previous[${index}]`
    );
    const externalKey = stableExternalKeyForOperationalPayload(
      payload,
      `${input.recordType}/previous[${index}]`
    );
    previousFingerprints.set(externalKey, canonicalOperationalRecordPayload(payload));
  }

  return nextRecords.flatMap((record, orderIndex) => {
    const payload = assertOperationalRecordPayloadObject(
      record,
      `${input.recordType}/next[${orderIndex}]`
    );
    const externalKey = stableExternalKeyForOperationalPayload(
      payload,
      `${input.recordType}/next[${orderIndex}]`
    );

    if (previousFingerprints.get(externalKey) === canonicalOperationalRecordPayload(payload)) {
      return [];
    }

    return [{
      externalKey,
      orderIndex,
      payload,
      recordType: input.recordType
    }];
  });
}

function buildRosterImportOperationalDeltaRecords(input: {
  previousSnapshot: EnterpriseSnapshot;
  snapshot: EnterpriseSnapshot;
}): OperationalRecordUpsertInput[] {
  return [
    ...changedOperationalCollectionRecords({
      field: "adminNotifications",
      nextSnapshot: input.snapshot,
      previousSnapshot: input.previousSnapshot,
      recordType: "admin_notification"
    }),
    ...changedOperationalCollectionRecords({
      field: "rosterImportIssueQueue",
      nextSnapshot: input.snapshot,
      previousSnapshot: input.previousSnapshot,
      recordType: "roster_import_issue"
    }),
    ...changedOperationalCollectionRecords({
      field: "rosterImportRuns",
      nextSnapshot: input.snapshot,
      previousSnapshot: input.previousSnapshot,
      recordType: "roster_import_run"
    })
  ];
}

export async function persistEnterpriseRosterImportDeltaToPostgres(input: {
  auditLog: AuditLogEntry[];
  client?: PoolClient;
  previousSnapshot: EnterpriseSnapshot;
  snapshot: EnterpriseSnapshot;
}): Promise<EnterpriseSnapshot> {
  const records = buildRosterImportOperationalDeltaRecords(input);

  const persist = async (client: PoolClient) => {
    const tenantId = await resolveTenantId(client, input.snapshot.tenant.id);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    await persistEnterpriseRosterIdentityDeltaToPostgres({
      client,
      previousSnapshot: input.previousSnapshot,
      snapshot: input.snapshot
    });

    if (records.length > 0) {
      await persistEnterpriseOperationalRecordsToPostgres({
        auditLog: input.auditLog,
        client,
        records,
        tenantExternalKey: input.snapshot.tenant.id
      });
    } else if (input.auditLog.length > 0) {
      await syncAuditLog(client, tenantId, input.auditLog);
    }

    return input.snapshot;
  };

  if (input.client) {
    return persist(input.client);
  }

  return withPostgresTransaction(persist, getPostgresPool());
}

export async function persistEnterpriseOperationalCollectionDeltaToPostgres(input: {
  auditLog: AuditLogEntry[];
  client?: PoolClient;
  collections: {
    field: keyof EnterpriseSnapshot;
    recordType: string;
  }[];
  previousSnapshot: EnterpriseSnapshot;
  snapshot: EnterpriseSnapshot;
}): Promise<EnterpriseSnapshot> {
  const records = input.collections.flatMap((collection) =>
    changedOperationalCollectionRecords({
      field: collection.field,
      nextSnapshot: input.snapshot,
      previousSnapshot: input.previousSnapshot,
      recordType: collection.recordType
    })
  );

  const persist = async (client: PoolClient) => {
    const tenantId = await resolveTenantId(client, input.snapshot.tenant.id);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);

    if (records.length > 0) {
      await persistEnterpriseOperationalRecordsToPostgres({
        auditLog: input.auditLog,
        client,
        records,
        tenantExternalKey: input.snapshot.tenant.id
      });
    } else if (input.auditLog.length > 0) {
      await syncAuditLog(client, tenantId, input.auditLog);
    }

    return input.snapshot;
  };

  if (input.client) {
    return persist(input.client);
  }

  return withPostgresTransaction(persist, getPostgresPool());
}

async function syncEnterpriseOperationalRecordsSnapshotToPostgresWithClient(
  client: PoolClient,
  snapshot: EnterpriseSnapshot
): Promise<OperationalRecordSummary> {
  assertOperationalSnapshotMirrorPayloads(snapshot);

  const tenantId = await resolveTenantId(client, snapshot.tenant.id);
  await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
  let records = 0;

  for (const definition of OPERATIONAL_COLLECTION_DEFINITIONS) {
    const value = snapshot[definition.field];
    records += await syncOperationalCollection(
      client,
      tenantId,
      definition.recordType,
      value as unknown[]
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
}

export async function syncEnterpriseOperationalRecordsSnapshotToPostgres(
  snapshot: EnterpriseSnapshot,
  client?: PoolClient
): Promise<OperationalRecordSummary> {
  if (client) {
    return syncEnterpriseOperationalRecordsSnapshotToPostgresWithClient(client, snapshot);
  }

  return withPostgresTransaction(async (transactionClient) => {
    return syncEnterpriseOperationalRecordsSnapshotToPostgresWithClient(
      transactionClient,
      snapshot
    );
  }, getPostgresPool());
}

export async function readEnterpriseOperationalRecordRows(
  client: PoolClient,
  tenantId: string
): Promise<OperationalRecordRow[]> {
  const result = await client.query<OperationalRecordRow>(
    `
      SELECT external_key, record_type, payload, payload_sha256, payload_integrity_version
      FROM enterprise_operational_records
      WHERE tenant_id = $1
        AND deleted_at IS NULL
        AND record_type = ANY($2::text[])
      ORDER BY record_type, order_index, occurred_at DESC NULLS LAST, updated_at DESC
    `,
    [tenantId, operationalRecordTypes]
  );

  for (const row of result.rows) {
    assertOperationalRecordPayloadDigest(row);
  }

  return result.rows;
}

export async function listEnterpriseAiOperationsEvidenceFromPostgres(
  input: AiOperationsEvidenceReadInput
): Promise<EnterpriseAiOperationsEvidenceRecord[]> {
  return withPostgresTransaction(async (client) => {
    const tenantId = await resolveTenantId(client, input.tenantExternalKey);
    const recordTypes: AiOperationsEvidenceRecordType[] = input.category
      ? [aiOperationsEvidenceRecordTypeByCategory[input.category] as AiOperationsEvidenceRecordType]
      : [...aiOperationsEvidenceRecordTypes];
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    const result = await client.query<OperationalRecordRow>(
      `
        SELECT external_key, record_type, payload, payload_sha256, payload_integrity_version
        FROM enterprise_operational_records
        WHERE tenant_id = $1
          AND deleted_at IS NULL
          AND record_type = ANY($2::text[])
          AND ($3::text IS NULL OR status = $3)
          AND ($4::text IS NULL OR payload->>'releaseGate' = $4)
        ORDER BY occurred_at DESC NULLS LAST, updated_at DESC, order_index
        LIMIT $5
      `,
      [
        tenantId,
        recordTypes,
        input.status ?? null,
        input.releaseGate ?? null,
        aiOperationsEvidenceLimit(input.limit)
      ]
    );

    return result.rows.map((row) => {
      assertOperationalRecordPayloadDigest(row);

      return assertAiOperationsEvidenceRecord({
        payload: row.payload,
        recordType: row.record_type
      });
    });
  }, getPostgresPool());
}

export function buildEnterpriseOperationalSnapshotPatch(
  rows: OperationalRecordRow[]
): Partial<EnterpriseSnapshot> {
  const rowsByType = new Map<string, OperationalRecordRow[]>();

  for (const row of rows) {
    assertOperationalRecordPayloadDigest(row);
    const payload = assertOperationalRecordPayloadObject(
      row.payload,
      `${row.record_type}/${row.external_key}`
    );

    if (operationalCollectionRecordTypes.has(row.record_type)) {
      const stableExternalKey = stableExternalKeyForOperationalPayload(
        payload,
        `${row.record_type}/${row.external_key}`
      );

      if (stableExternalKey !== row.external_key) {
        throw new Error(
          `Operational persisted record ${row.record_type}/${row.external_key} external key does not match payload stable external key ${stableExternalKey}.`
        );
      }
    }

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
  auditLog: AuditLogEntry[],
  client?: PoolClient
): Promise<OperationalRecordSummary> {
  if (client) {
    await mirrorEnterpriseGovernanceStateToPostgres(snapshot, auditLog, client);
    return syncEnterpriseOperationalRecordsSnapshotToPostgres(snapshot, client);
  }

  return withPostgresTransaction(async (client) => {
    await mirrorEnterpriseGovernanceStateToPostgres(snapshot, auditLog, client);
    return syncEnterpriseOperationalRecordsSnapshotToPostgres(snapshot, client);
  }, getPostgresPool());
}

export async function maybeMirrorEnterpriseOperationalSnapshotToPostgres(
  snapshot: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  if (!shouldUsePostgresEnterpriseState()) {
    return snapshot;
  }

  return withEnterprisePostgresMirrorDivergenceGuard({
    scope: "operational",
    snapshot,
    operation: async () => {
      const state = await loadState({ bypassCache: true });
      await mirrorEnterpriseOperationalStateToPostgres(snapshot, state.auditLog);
      return snapshot;
    }
  });
}

export async function maybeMirrorEnterpriseOperationalResultToPostgres<
  Result extends { snapshot: EnterpriseSnapshot }
>(result: Result): Promise<Result> {
  await maybeMirrorEnterpriseOperationalSnapshotToPostgres(result.snapshot);
  return result;
}
