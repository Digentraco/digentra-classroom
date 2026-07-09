import type { QueryResultRow } from "pg";
import {
  boundedNumber,
  isRecord,
  isoTimestamp,
  nonEmptyString,
  nonNegativeInteger,
  stringArray
} from "./requestPrimitives";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";

/**
 * Slice S31 extracts the operational summary read boundary. Shared session
 * authority stays injected until Wave 9 consolidates it into a dedicated module.
 */

export type ServiceHealthStatus = "operational" | "degraded" | "down" | "maintenance";
export type ContinuityStatus = "ready" | "needs_attention" | "blocked";
type BackupRunStatus = "completed" | "failed" | "running";
type BackupScope = "tenant_state" | "audit_log" | "resources" | "student_records" | "reports";
type RestoreDrillStatus = "passed" | "failed" | "scheduled" | "needs_review";
type SupportCaseCategory =
  | "technical"
  | "billing"
  | "training"
  | "content_quality"
  | "security"
  | "privacy"
  | "lms";
type SupportCasePriority = "p1" | "p2" | "p3" | "p4";
type SupportCaseStatus = "open" | "in_progress" | "waiting_on_customer" | "resolved" | "closed";
type SupportChannel = "admin_portal" | "email" | "chat" | "phone";
type SupportSlaStatus = "on_track" | "due_soon" | "breached" | "resolved";
export type SupportSlaReadinessStatus = "ready" | "needs_attention" | "blocked";
type AccessibilityArtifactCategory =
  | "wcag_ui"
  | "keyboard_navigation"
  | "screen_reader"
  | "pdf_accessibility"
  | "language_access"
  | "print_accessibility";
type AccessibilityArtifactStatus = "ready" | "needs_review" | "blocked";
export type AccessibilityReadinessStatus = "ready" | "needs_attention" | "blocked";
type LegalDocumentCategory =
  | "dpa"
  | "privacy_notice"
  | "subprocessor_list"
  | "data_processing_terms"
  | "security_addendum";
type LegalDocumentStatus = "accepted" | "pending" | "needs_review" | "expired";
export type LegalPrivacyStatus = "ready" | "needs_attention" | "blocked";

type ServiceHealthRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type ServiceHealthCheck = {
  action?: string;
  category: string;
  checkedAt: string;
  evidence: string[];
  id: string;
  latencyMs: number;
  name: string;
  ownerRole: string;
  status: ServiceHealthStatus;
  tenantId: string;
  uptimePercent: number;
};

type ContinuityBackupRun = {
  checksum?: string;
  completedAt?: string;
  encrypted: boolean;
  evidence: string[];
  failureReason?: string;
  id: string;
  recordCount: number;
  retentionUntil: string;
  rpoMinutes: number;
  scope: BackupScope;
  startedAt: string;
  status: BackupRunStatus;
  storageRegion: string;
  tenantId: string;
};

type RestoreDrill = {
  action?: string;
  backupRunId: string;
  evidence: string[];
  id: string;
  nextDueAt?: string;
  recoveredRecords: number;
  restoreDrillCadenceDays?: number;
  rtoMinutes?: number;
  scheduledAt?: string;
  status: RestoreDrillStatus;
  tenantId: string;
  testedAt?: string;
  testedByName?: string;
  validationSummary: string;
};

export type ContinuityRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  record_type: string | null;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type SupportCaseRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type SupportCase = {
  action?: string;
  category: SupportCaseCategory;
  channel: SupportChannel;
  createdAt: string;
  description: string;
  escalationLevel: number;
  evidence: string[];
  firstRespondedAt?: string;
  firstResponseDueAt: string;
  id: string;
  ownerName?: string;
  ownerRole: string;
  priority: SupportCasePriority;
  requesterName: string;
  requesterRole: string;
  resolvedAt?: string;
  resolutionDueAt: string;
  slaStatus?: SupportSlaStatus;
  status: SupportCaseStatus;
  tenantId: string;
  title: string;
};

type AccessibilityArtifactRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type AccessibilityArtifact = {
  action?: string;
  category: AccessibilityArtifactCategory;
  dueAt?: string;
  evidence: string[];
  id: string;
  ownerRole: string;
  reviewedAt?: string;
  standard: string;
  status: AccessibilityArtifactStatus;
  tenantId: string;
  title: string;
};

type LegalDocumentRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

type LegalDocument = {
  acceptedAt?: string;
  action?: string;
  category: LegalDocumentCategory;
  effectiveAt?: string;
  evidence: string[];
  expiresAt?: string;
  id: string;
  ownerRole: string;
  reviewedAt?: string;
  status: LegalDocumentStatus;
  tenantId: string;
  title: string;
  version: string;
};

export type OperationalSummaryReadInput<Config> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  tenantExternalKey: string;
};

export type OperationalSummaryReadModelDependencies<Config> = {
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: "enterprise.read";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<unknown>;
  requiredSessionProof(request: Request): string;
  serviceName: string;
  tenantExternalKeyToUuid(scope: "enterprise_tenant", tenantExternalKey: string): Promise<string>;
};

const serviceHealthStatuses = new Set<ServiceHealthStatus>([
  "operational",
  "degraded",
  "down",
  "maintenance"
]);
const backupRunStatuses = new Set<BackupRunStatus>(["completed", "failed", "running"]);
const backupScopes = new Set<BackupScope>([
  "tenant_state",
  "audit_log",
  "resources",
  "student_records",
  "reports"
]);
const restoreDrillStatuses = new Set<RestoreDrillStatus>([
  "passed",
  "failed",
  "scheduled",
  "needs_review"
]);
const supportCaseCategories = new Set<SupportCaseCategory>([
  "technical",
  "billing",
  "training",
  "content_quality",
  "security",
  "privacy",
  "lms"
]);
const supportCasePriorities = new Set<SupportCasePriority>(["p1", "p2", "p3", "p4"]);
const supportCaseStatuses = new Set<SupportCaseStatus>([
  "open",
  "in_progress",
  "waiting_on_customer",
  "resolved",
  "closed"
]);
const supportChannels = new Set<SupportChannel>(["admin_portal", "email", "chat", "phone"]);
const supportSlaStatuses = new Set<SupportSlaStatus>([
  "on_track",
  "due_soon",
  "breached",
  "resolved"
]);
const accessibilityArtifactCategories = new Set<AccessibilityArtifactCategory>([
  "wcag_ui",
  "keyboard_navigation",
  "screen_reader",
  "pdf_accessibility",
  "language_access",
  "print_accessibility"
]);
const requiredAccessibilityArtifactCategories = [
  "wcag_ui",
  "keyboard_navigation",
  "screen_reader",
  "pdf_accessibility",
  "print_accessibility"
] as const satisfies readonly AccessibilityArtifactCategory[];
const accessibilityArtifactStatuses = new Set<AccessibilityArtifactStatus>([
  "ready",
  "needs_review",
  "blocked"
]);
const legalDocumentCategories = new Set<LegalDocumentCategory>([
  "dpa",
  "privacy_notice",
  "subprocessor_list",
  "data_processing_terms",
  "security_addendum"
]);
const requiredLegalDocumentCategories = [
  "dpa",
  "privacy_notice",
  "subprocessor_list",
  "data_processing_terms",
  "security_addendum"
] as const satisfies readonly LegalDocumentCategory[];
const legalDocumentStatuses = new Set<LegalDocumentStatus>([
  "accepted",
  "pending",
  "needs_review",
  "expired"
]);
const continuityRecordTypes = ["continuity_backup", "restore_drill"] as const;

const serviceHealthReadModelSql = `
SELECT external_key, status, title, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'service_health_check'
  AND deleted_at IS NULL
ORDER BY order_index ASC, title ASC, external_key ASC
`;
const continuityReadModelSql = `
SELECT external_key, record_type, status, title, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = ANY($2::text[])
  AND deleted_at IS NULL
ORDER BY record_type ASC, order_index ASC, updated_at DESC, external_key ASC
`;
const supportSlaReadModelSql = `
SELECT external_key, status, title, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'support_case'
  AND deleted_at IS NULL
ORDER BY order_index ASC, updated_at DESC, external_key ASC
`;
const accessibilityReadModelSql = `
SELECT external_key, status, title, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'accessibility_artifact'
  AND deleted_at IS NULL
ORDER BY order_index ASC, title ASC, external_key ASC
`;
const legalPrivacyReadModelSql = `
SELECT external_key, status, title, payload, updated_at
FROM enterprise_operational_records
WHERE tenant_id = $1
  AND record_type = 'legal_document'
  AND deleted_at IS NULL
ORDER BY order_index ASC, title ASC, external_key ASC
`;

function timestampMs(value: unknown): number | undefined {
  const parsed = typeof value === "string" || value instanceof Date ? Date.parse(String(value)) : NaN;

  return Number.isFinite(parsed) ? parsed : undefined;
}

function assertOperationalSummaryPayloadTenant(input: {
  context: string;
  payload: Record<string, unknown>;
  tenantExternalKey: string;
}): void {
  const payloadTenant = nonEmptyString(input.payload.tenantId);

  if (payloadTenant && payloadTenant !== input.tenantExternalKey) {
    throw new Error(`invalid_${input.context}_tenant`);
  }
}

function serviceHealthStatus(value: unknown, fallback: unknown): ServiceHealthStatus {
  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  return candidate && serviceHealthStatuses.has(candidate as ServiceHealthStatus)
    ? (candidate as ServiceHealthStatus)
    : "operational";
}

function serviceHealthPriority(status: ServiceHealthStatus): number {
  if (status === "down") {
    return 4;
  }

  if (status === "degraded") {
    return 3;
  }

  if (status === "maintenance") {
    return 2;
  }

  return 1;
}

function roundServiceMetric(value: number): number {
  return Math.round(value * 100) / 100;
}

export function checkFromServiceHealthRow(
  row: ServiceHealthRow,
  tenantExternalKey: string
): ServiceHealthCheck {
  const payload = isRecord(row.payload) ? row.payload : {};
  assertOperationalSummaryPayloadTenant({
    context: "service_health_check",
    payload,
    tenantExternalKey
  });
  const status = serviceHealthStatus(payload.status, row.status);
  const name = nonEmptyString(payload.name) ?? row.title ?? row.external_key;

  return {
    action:
      nonEmptyString(payload.action) ??
      (status === "down"
        ? "Open an incident and route ownership to operations."
        : status === "degraded"
          ? "Monitor service health and attach remediation evidence if degradation persists."
          : undefined),
    category: nonEmptyString(payload.category) ?? "core_api",
    checkedAt:
      isoTimestamp(payload.checkedAt) ??
      isoTimestamp(row.updated_at) ??
      new Date().toISOString(),
    evidence: stringArray(payload.evidence),
    id: nonEmptyString(payload.id) ?? row.external_key,
    latencyMs: nonNegativeInteger(payload.latencyMs, 0),
    name,
    ownerRole: nonEmptyString(payload.ownerRole) ?? "owner",
    status,
    tenantId: tenantExternalKey,
    uptimePercent: boundedNumber(payload.uptimePercent, 99.9, 0, 100)
  };
}

export function serviceHealthRowFromQueryRow(row: QueryResultRow): ServiceHealthRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "unknown_service",
    payload: row.payload,
    status: nonEmptyString(row.status) ?? null,
    title: nonEmptyString(row.title) ?? null,
    updated_at: row.updated_at instanceof Date || typeof row.updated_at === "string"
      ? row.updated_at
      : null
  };
}

export function buildServiceHealthSummary(checks: ServiceHealthCheck[], tenantExternalKey: string) {
  const sortedChecks = [...checks].sort((first, second) => {
    const priority = serviceHealthPriority(second.status) - serviceHealthPriority(first.status);

    return priority || first.name.localeCompare(second.name);
  });
  const operational = sortedChecks.filter((check) => check.status === "operational").length;
  const degraded = sortedChecks.filter((check) => check.status === "degraded").length;
  const down = sortedChecks.filter((check) => check.status === "down").length;
  const maintenance = sortedChecks.filter((check) => check.status === "maintenance").length;
  const averageUptimePercent = sortedChecks.length
    ? roundServiceMetric(
        sortedChecks.reduce((sum, check) => sum + check.uptimePercent, 0) / sortedChecks.length
      )
    : 100;
  const latencyValues = sortedChecks.map((check) => check.latencyMs).sort((a, b) => a - b);
  const p95Index = latencyValues.length
    ? Math.max(0, Math.ceil(latencyValues.length * 0.95) - 1)
    : 0;
  const status: ServiceHealthStatus =
    down > 0 ? "down" : degraded > 0 ? "degraded" : maintenance > 0 ? "maintenance" : "operational";

  return {
    averageUptimePercent,
    checks: sortedChecks,
    degraded,
    down,
    generatedAt: new Date().toISOString(),
    maintenance,
    operational,
    p95LatencyMs: latencyValues[p95Index] ?? 0,
    recommendedActions: sortedChecks
      .filter((check) => check.status !== "operational")
      .map((check) => check.action ?? `Review ${check.name} health evidence.`)
      .slice(0, 6),
    servicesTotal: sortedChecks.length,
    status,
    tenantId: tenantExternalKey
  };
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function optionalNonNegativeInteger(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.round(value))
    : undefined;
}

function backupRunStatus(value: unknown, fallback: unknown): BackupRunStatus {
  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  return candidate && backupRunStatuses.has(candidate as BackupRunStatus)
    ? (candidate as BackupRunStatus)
    : "completed";
}

function backupScope(value: unknown): BackupScope {
  const candidate = nonEmptyString(value);

  return candidate && backupScopes.has(candidate as BackupScope)
    ? (candidate as BackupScope)
    : "tenant_state";
}

function restoreDrillStatus(value: unknown, fallback: unknown): RestoreDrillStatus {
  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  return candidate && restoreDrillStatuses.has(candidate as RestoreDrillStatus)
    ? (candidate as RestoreDrillStatus)
    : "scheduled";
}

export function continuityBackupFromRow(row: ContinuityRow, tenantExternalKey: string): ContinuityBackupRun {
  const payload = isRecord(row.payload) ? row.payload : {};
  assertOperationalSummaryPayloadTenant({
    context: "continuity_backup",
    payload,
    tenantExternalKey
  });
  const status = backupRunStatus(payload.status, row.status);

  return {
    checksum: nonEmptyString(payload.checksum),
    completedAt: isoTimestamp(payload.completedAt),
    encrypted: booleanValue(payload.encrypted, true),
    evidence: stringArray(payload.evidence),
    failureReason: nonEmptyString(payload.failureReason),
    id: nonEmptyString(payload.id) ?? row.external_key,
    recordCount: nonNegativeInteger(payload.recordCount, 0),
    retentionUntil:
      isoTimestamp(payload.retentionUntil) ??
      new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
    rpoMinutes: nonNegativeInteger(payload.rpoMinutes, 60),
    scope: backupScope(payload.scope),
    startedAt:
      isoTimestamp(payload.startedAt) ??
      isoTimestamp(row.updated_at) ??
      new Date().toISOString(),
    status,
    storageRegion: nonEmptyString(payload.storageRegion) ?? "us-east-1",
    tenantId: tenantExternalKey
  };
}

export function restoreDrillFromRow(row: ContinuityRow, tenantExternalKey: string): RestoreDrill {
  const payload = isRecord(row.payload) ? row.payload : {};
  assertOperationalSummaryPayloadTenant({
    context: "restore_drill",
    payload,
    tenantExternalKey
  });
  const status = restoreDrillStatus(payload.status, row.status);

  return {
    action:
      nonEmptyString(payload.action) ??
      (status === "failed"
        ? "Open an incident and rerun restore validation after remediation."
        : status === "scheduled" || status === "needs_review"
          ? "Complete restore drill validation and attach evidence."
          : undefined),
    backupRunId: nonEmptyString(payload.backupRunId) ?? "unknown_backup",
    evidence: stringArray(payload.evidence),
    id: nonEmptyString(payload.id) ?? row.external_key,
    nextDueAt: isoTimestamp(payload.nextDueAt),
    recoveredRecords: nonNegativeInteger(payload.recoveredRecords, 0),
    restoreDrillCadenceDays: optionalNonNegativeInteger(payload.restoreDrillCadenceDays),
    rtoMinutes: optionalNonNegativeInteger(payload.rtoMinutes),
    scheduledAt: isoTimestamp(payload.scheduledAt),
    status,
    tenantId: tenantExternalKey,
    testedAt: isoTimestamp(payload.testedAt),
    testedByName: nonEmptyString(payload.testedByName),
    validationSummary:
      nonEmptyString(payload.validationSummary) ?? "Restore drill validation is pending."
  };
}

export function continuityRowFromQueryRow(row: QueryResultRow): ContinuityRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "unknown_continuity_record",
    payload: row.payload,
    record_type: nonEmptyString(row.record_type) ?? null,
    status: nonEmptyString(row.status) ?? null,
    title: nonEmptyString(row.title) ?? null,
    updated_at: row.updated_at instanceof Date || typeof row.updated_at === "string"
      ? row.updated_at
      : null
  };
}

export function buildContinuitySummary(input: {
  backups: ContinuityBackupRun[];
  restoreDrills: RestoreDrill[];
  tenantExternalKey: string;
}) {
  const backups = [...input.backups].sort((first, second) => {
    const secondTime = timestampMs(second.completedAt ?? second.startedAt) ?? 0;
    const firstTime = timestampMs(first.completedAt ?? first.startedAt) ?? 0;

    return secondTime - firstTime || first.id.localeCompare(second.id);
  });
  const restoreDrills = [...input.restoreDrills].sort((first, second) => {
    const secondTime = timestampMs(second.testedAt ?? second.scheduledAt) ?? 0;
    const firstTime = timestampMs(first.testedAt ?? first.scheduledAt) ?? 0;

    return secondTime - firstTime || first.id.localeCompare(second.id);
  });
  const completedBackups = backups.filter((backup) => backup.status === "completed");
  const failedBackups = backups.filter((backup) => backup.status === "failed");
  const encryptedBackups = backups.filter((backup) => backup.encrypted);
  const retainedBackups = backups.filter((backup) => {
    const retentionTime = timestampMs(backup.retentionUntil);

    return retentionTime !== undefined && retentionTime > Date.now();
  });
  const latestBackup = completedBackups[0];
  const latestRestoreDrill = restoreDrills[0];
  const latestPassedRestoreDrill = restoreDrills.find((drill) => drill.status === "passed");
  const latestRestoreDrillTime = timestampMs(
    latestRestoreDrill?.testedAt ?? latestRestoreDrill?.scheduledAt
  );
  const restoreDrillStale =
    latestRestoreDrillTime === undefined ||
    Date.now() - latestRestoreDrillTime > 90 * 24 * 60 * 60 * 1000;
  const status: ContinuityStatus =
    !latestBackup || failedBackups.length > 0 || latestRestoreDrill?.status === "failed"
      ? "blocked"
      : restoreDrillStale || !latestPassedRestoreDrill
        ? "needs_attention"
        : "ready";

  return {
    backupRuns: backups.length,
    backups,
    completedBackups: completedBackups.length,
    encryptedBackups: encryptedBackups.length,
    failedBackups: failedBackups.length,
    generatedAt: new Date().toISOString(),
    latestBackupAt: latestBackup?.completedAt ?? latestBackup?.startedAt,
    latestRestoreDrillAt: latestRestoreDrill?.testedAt ?? latestRestoreDrill?.scheduledAt,
    latestRestoreDrillStatus: latestRestoreDrill?.status,
    recommendedActions: [
      ...(!latestBackup ? ["Schedule and complete a tenant-state backup run."] : []),
      ...(failedBackups.length ? ["Resolve failed backup runs and document remediation."] : []),
      ...(restoreDrillStale || !latestPassedRestoreDrill
        ? ["Run a restore drill and attach validation evidence before launch expansion."]
        : []),
      ...(encryptedBackups.length < backups.length
        ? ["Encrypt every retained backup before enterprise launch."]
        : [])
    ].slice(0, 6),
    restoreDrills,
    retainedBackups: retainedBackups.length,
    rpoMinutes: latestBackup?.rpoMinutes,
    rtoMinutes: latestPassedRestoreDrill?.rtoMinutes,
    status,
    tenantId: input.tenantExternalKey
  };
}

function supportCaseCategory(value: unknown): SupportCaseCategory {
  const candidate = nonEmptyString(value);

  return candidate && supportCaseCategories.has(candidate as SupportCaseCategory)
    ? (candidate as SupportCaseCategory)
    : "technical";
}

function supportCasePriority(value: unknown): SupportCasePriority {
  const candidate = nonEmptyString(value);

  return candidate && supportCasePriorities.has(candidate as SupportCasePriority)
    ? (candidate as SupportCasePriority)
    : "p3";
}

function supportCaseStatus(value: unknown, fallback: unknown): SupportCaseStatus {
  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  return candidate && supportCaseStatuses.has(candidate as SupportCaseStatus)
    ? (candidate as SupportCaseStatus)
    : "open";
}

function supportChannel(value: unknown): SupportChannel {
  const candidate = nonEmptyString(value);

  return candidate && supportChannels.has(candidate as SupportChannel)
    ? (candidate as SupportChannel)
    : "admin_portal";
}

function supportSlaStatusValue(value: unknown): SupportSlaStatus | undefined {
  const candidate = nonEmptyString(value);

  return candidate && supportSlaStatuses.has(candidate as SupportSlaStatus)
    ? (candidate as SupportSlaStatus)
    : undefined;
}

function supportCaseSlaStatus(caseItem: SupportCase): SupportSlaStatus {
  if (caseItem.status === "resolved" || caseItem.status === "closed") {
    return "resolved";
  }

  if (caseItem.slaStatus) {
    return caseItem.slaStatus;
  }

  const firstResponseDue = Date.parse(caseItem.firstResponseDueAt);
  const resolutionDue = Date.parse(caseItem.resolutionDueAt);
  const dueAt = caseItem.firstRespondedAt
    ? resolutionDue
    : Math.min(firstResponseDue, resolutionDue);

  if (Number.isFinite(dueAt) && dueAt < Date.now()) {
    return "breached";
  }

  if (Number.isFinite(dueAt) && dueAt - Date.now() <= 24 * 60 * 60 * 1000) {
    return "due_soon";
  }

  return "on_track";
}

function supportCasePriorityScore(priority: SupportCasePriority): number {
  if (priority === "p1") {
    return 4;
  }

  if (priority === "p2") {
    return 3;
  }

  if (priority === "p3") {
    return 2;
  }

  return 1;
}

export function supportCaseRowFromQueryRow(row: QueryResultRow): SupportCaseRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "unknown_support_case",
    payload: row.payload,
    status: nonEmptyString(row.status) ?? null,
    title: nonEmptyString(row.title) ?? null,
    updated_at: row.updated_at instanceof Date || typeof row.updated_at === "string"
      ? row.updated_at
      : null
  };
}

export function supportCaseFromRow(row: SupportCaseRow, tenantExternalKey: string): SupportCase {
  const payload = isRecord(row.payload) ? row.payload : {};
  assertOperationalSummaryPayloadTenant({
    context: "support_case",
    payload,
    tenantExternalKey
  });
  const createdAt =
    isoTimestamp(payload.createdAt) ??
    isoTimestamp(row.updated_at) ??
    new Date().toISOString();
  const normalized: SupportCase = {
    action: nonEmptyString(payload.action),
    category: supportCaseCategory(payload.category),
    channel: supportChannel(payload.channel),
    createdAt,
    description: nonEmptyString(payload.description) ?? "Support case description is pending.",
    escalationLevel: nonNegativeInteger(payload.escalationLevel, 0),
    evidence: stringArray(payload.evidence),
    firstRespondedAt: isoTimestamp(payload.firstRespondedAt),
    firstResponseDueAt: isoTimestamp(payload.firstResponseDueAt) ?? createdAt,
    id: nonEmptyString(payload.id) ?? row.external_key,
    ownerName: nonEmptyString(payload.ownerName),
    ownerRole: nonEmptyString(payload.ownerRole) ?? "school_admin",
    priority: supportCasePriority(payload.priority),
    requesterName: nonEmptyString(payload.requesterName) ?? "Unknown requester",
    requesterRole: nonEmptyString(payload.requesterRole) ?? "teacher",
    resolvedAt: isoTimestamp(payload.resolvedAt),
    resolutionDueAt: isoTimestamp(payload.resolutionDueAt) ?? createdAt,
    slaStatus: supportSlaStatusValue(payload.slaStatus),
    status: supportCaseStatus(payload.status, row.status),
    tenantId: tenantExternalKey,
    title: nonEmptyString(payload.title) ?? row.title ?? row.external_key
  };
  const slaStatus = supportCaseSlaStatus(normalized);

  return {
    ...normalized,
    action:
      normalized.action ??
      (slaStatus === "breached"
        ? "Escalate the support case and attach remediation evidence."
        : slaStatus === "due_soon"
          ? "Confirm owner response before the support SLA expires."
          : undefined),
    slaStatus
  };
}

export function buildSupportSlaSummary(cases: SupportCase[], tenantExternalKey: string) {
  const sortedCases = [...cases].sort((first, second) => {
    const priority = supportCasePriorityScore(second.priority) - supportCasePriorityScore(first.priority);

    if (priority !== 0) {
      return priority;
    }

    return (timestampMs(second.createdAt) ?? 0) - (timestampMs(first.createdAt) ?? 0);
  });
  const activeCases = sortedCases.filter((caseItem) => {
    return caseItem.status !== "resolved" && caseItem.status !== "closed";
  });
  const resolved = sortedCases.length - activeCases.length;
  const p1 = activeCases.filter((caseItem) => caseItem.priority === "p1").length;
  const p2 = activeCases.filter((caseItem) => caseItem.priority === "p2").length;
  const dueSoon = activeCases.filter((caseItem) => caseItem.slaStatus === "due_soon").length;
  const breached = activeCases.filter((caseItem) => caseItem.slaStatus === "breached").length;
  const latestCaseAt = sortedCases
    .map((caseItem) => caseItem.createdAt)
    .sort()
    .at(-1);
  const firstResponseMinutes = sortedCases
    .filter((caseItem) => caseItem.firstRespondedAt)
    .map((caseItem) => {
      const respondedAt = timestampMs(caseItem.firstRespondedAt);
      const createdAt = timestampMs(caseItem.createdAt);

      return respondedAt !== undefined && createdAt !== undefined
        ? Math.max(0, Math.round((respondedAt - createdAt) / 60_000))
        : undefined;
    })
    .filter((value): value is number => typeof value === "number");
  const averageFirstResponseMinutes = firstResponseMinutes.length
    ? Math.round(
        firstResponseMinutes.reduce((sum, value) => sum + value, 0) / firstResponseMinutes.length
      )
    : undefined;
  const status: SupportSlaReadinessStatus =
    breached > 0 || p1 > 0
      ? "blocked"
      : dueSoon > 0 || p2 > 0 || sortedCases.length === 0
        ? "needs_attention"
        : "ready";

  return {
    active: activeCases.length,
    averageFirstResponseMinutes,
    breached,
    cases: sortedCases,
    casesTotal: sortedCases.length,
    dueSoon,
    generatedAt: new Date().toISOString(),
    latestCaseAt,
    p1,
    p2,
    recommendedActions: [
      ...(breached ? ["Escalate breached support cases and attach remediation evidence."] : []),
      ...(p1 ? ["Resolve active P1 support cases before district expansion."] : []),
      ...(dueSoon ? ["Confirm owners for support cases due within 24 hours."] : []),
      ...(p2 ? ["Review active P2 support cases during launch standup."] : []),
      ...(!sortedCases.length ? ["Create support coverage evidence before procurement review."] : [])
    ].slice(0, 6),
    resolved,
    status,
    tenantId: tenantExternalKey
  };
}

function accessibilityArtifactCategory(value: unknown): AccessibilityArtifactCategory {
  const candidate = nonEmptyString(value);

  return candidate && accessibilityArtifactCategories.has(candidate as AccessibilityArtifactCategory)
    ? (candidate as AccessibilityArtifactCategory)
    : "wcag_ui";
}

function accessibilityArtifactStatus(
  value: unknown,
  fallback: unknown
): AccessibilityArtifactStatus {
  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  return candidate && accessibilityArtifactStatuses.has(candidate as AccessibilityArtifactStatus)
    ? (candidate as AccessibilityArtifactStatus)
    : "needs_review";
}

function accessibilityArtifactPriority(status: AccessibilityArtifactStatus): number {
  if (status === "blocked") {
    return 3;
  }

  if (status === "needs_review") {
    return 2;
  }

  return 1;
}

export function accessibilityArtifactRowFromQueryRow(row: QueryResultRow): AccessibilityArtifactRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "unknown_accessibility_artifact",
    payload: row.payload,
    status: nonEmptyString(row.status) ?? null,
    title: nonEmptyString(row.title) ?? null,
    updated_at: row.updated_at instanceof Date || typeof row.updated_at === "string"
      ? row.updated_at
      : null
  };
}

export function accessibilityArtifactFromRow(
  row: AccessibilityArtifactRow,
  tenantExternalKey: string
): AccessibilityArtifact {
  const payload = isRecord(row.payload) ? row.payload : {};
  assertOperationalSummaryPayloadTenant({
    context: "accessibility_artifact",
    payload,
    tenantExternalKey
  });
  const status = accessibilityArtifactStatus(payload.status, row.status);

  return {
    action:
      nonEmptyString(payload.action) ??
      (status === "blocked"
        ? "Resolve accessibility blocker before district procurement review."
        : status === "needs_review"
          ? "Complete accessibility review and attach evidence."
          : undefined),
    category: accessibilityArtifactCategory(payload.category),
    dueAt: isoTimestamp(payload.dueAt),
    evidence: stringArray(payload.evidence),
    id: nonEmptyString(payload.id) ?? row.external_key,
    ownerRole: nonEmptyString(payload.ownerRole) ?? "school_admin",
    reviewedAt: isoTimestamp(payload.reviewedAt),
    standard: nonEmptyString(payload.standard) ?? "WCAG 2.2 AA",
    status,
    tenantId: tenantExternalKey,
    title: nonEmptyString(payload.title) ?? row.title ?? row.external_key
  };
}

export function buildAccessibilitySummary(
  artifacts: AccessibilityArtifact[],
  tenantExternalKey: string
) {
  const sortedArtifacts = [...artifacts].sort((first, second) => {
    const priority =
      accessibilityArtifactPriority(second.status) - accessibilityArtifactPriority(first.status);

    if (priority !== 0) {
      return priority;
    }

    return first.title.localeCompare(second.title);
  });
  const ready = sortedArtifacts.filter((artifact) => artifact.status === "ready").length;
  const needsReview = sortedArtifacts.filter((artifact) => artifact.status === "needs_review").length;
  const blocked = sortedArtifacts.filter((artifact) => artifact.status === "blocked").length;
  const latestReviewAt = sortedArtifacts
    .map((artifact) => artifact.reviewedAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);
  const readyCategories = new Set(
    sortedArtifacts
      .filter((artifact) => artifact.status === "ready")
      .map((artifact) => artifact.category)
  );
  const missingRequired = requiredAccessibilityArtifactCategories.filter(
    (category) => !readyCategories.has(category)
  );
  const status: AccessibilityReadinessStatus =
    blocked > 0 || missingRequired.includes("wcag_ui") || missingRequired.includes("pdf_accessibility")
      ? "blocked"
      : needsReview > 0 || missingRequired.length > 0 || sortedArtifacts.length === 0
        ? "needs_attention"
        : "ready";

  return {
    artifacts: sortedArtifacts,
    artifactsTotal: sortedArtifacts.length,
    blocked,
    generatedAt: new Date().toISOString(),
    latestReviewAt,
    needsReview,
    ready,
    recommendedActions: [
      ...(blocked ? ["Resolve blocked accessibility artifacts before procurement review."] : []),
      ...(missingRequired.length
        ? [`Complete required accessibility evidence: ${missingRequired.join(", ")}.`]
        : []),
      ...(needsReview ? ["Complete pending accessibility reviews and attach evidence."] : []),
      ...(!sortedArtifacts.length ? ["Create accessibility evidence before district procurement review."] : [])
    ].slice(0, 6),
    status,
    tenantId: tenantExternalKey
  };
}

function legalDocumentCategory(value: unknown): LegalDocumentCategory {
  const candidate = nonEmptyString(value);

  return candidate && legalDocumentCategories.has(candidate as LegalDocumentCategory)
    ? (candidate as LegalDocumentCategory)
    : "dpa";
}

function legalDocumentStatus(
  value: unknown,
  fallback: unknown,
  expiresAt?: string
): LegalDocumentStatus {
  const expiresAtMs = timestampMs(expiresAt);

  if (expiresAtMs !== undefined && expiresAtMs < Date.now()) {
    return "expired";
  }

  const candidate = nonEmptyString(value) ?? nonEmptyString(fallback);

  return candidate && legalDocumentStatuses.has(candidate as LegalDocumentStatus)
    ? (candidate as LegalDocumentStatus)
    : "pending";
}

function legalDocumentPriority(status: LegalDocumentStatus): number {
  if (status === "expired") {
    return 4;
  }

  if (status === "pending") {
    return 3;
  }

  if (status === "needs_review") {
    return 2;
  }

  return 1;
}

export function legalDocumentRowFromQueryRow(row: QueryResultRow): LegalDocumentRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "unknown_legal_document",
    payload: row.payload,
    status: nonEmptyString(row.status) ?? null,
    title: nonEmptyString(row.title) ?? null,
    updated_at: row.updated_at instanceof Date || typeof row.updated_at === "string"
      ? row.updated_at
      : null
  };
}

export function legalDocumentFromRow(row: LegalDocumentRow, tenantExternalKey: string): LegalDocument {
  const payload = isRecord(row.payload) ? row.payload : {};
  assertOperationalSummaryPayloadTenant({
    context: "legal_document",
    payload,
    tenantExternalKey
  });
  const expiresAt = isoTimestamp(payload.expiresAt);
  const status = legalDocumentStatus(payload.status, row.status, expiresAt);

  return {
    acceptedAt: isoTimestamp(payload.acceptedAt),
    action:
      nonEmptyString(payload.action) ??
      (status === "expired"
        ? "Renew or re-accept this legal document before expansion."
        : status === "pending" || status === "needs_review"
          ? "Review, accept, and attach legal evidence."
          : undefined),
    category: legalDocumentCategory(payload.category),
    effectiveAt: isoTimestamp(payload.effectiveAt),
    evidence: stringArray(payload.evidence),
    expiresAt,
    id: nonEmptyString(payload.id) ?? row.external_key,
    ownerRole: nonEmptyString(payload.ownerRole) ?? "owner",
    reviewedAt: isoTimestamp(payload.reviewedAt),
    status,
    tenantId: tenantExternalKey,
    title: nonEmptyString(payload.title) ?? row.title ?? row.external_key,
    version: nonEmptyString(payload.version) ?? "2026.1"
  };
}

export function buildLegalPrivacySummary(
  documents: LegalDocument[],
  tenantExternalKey: string
) {
  const sortedDocuments = [...documents].sort((first, second) => {
    const priority = legalDocumentPriority(second.status) - legalDocumentPriority(first.status);

    if (priority !== 0) {
      return priority;
    }

    return first.title.localeCompare(second.title);
  });
  const accepted = sortedDocuments.filter((document) => document.status === "accepted").length;
  const pending = sortedDocuments.filter((document) => document.status === "pending").length;
  const needsReview = sortedDocuments.filter((document) => document.status === "needs_review").length;
  const expired = sortedDocuments.filter((document) => document.status === "expired").length;
  const latestAcceptedAt = sortedDocuments
    .map((document) => document.acceptedAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);
  const acceptedCategories = new Set(
    sortedDocuments
      .filter((document) => document.status === "accepted")
      .map((document) => document.category)
  );
  const missingRequired = requiredLegalDocumentCategories.filter(
    (category) => !acceptedCategories.has(category)
  );
  const status: LegalPrivacyStatus =
    expired > 0 || missingRequired.includes("dpa") || missingRequired.includes("privacy_notice")
      ? "blocked"
      : pending > 0 || needsReview > 0 || missingRequired.length > 0
        ? "needs_attention"
        : "ready";

  return {
    accepted,
    documents: sortedDocuments,
    documentsTotal: sortedDocuments.length,
    expired,
    generatedAt: new Date().toISOString(),
    latestAcceptedAt,
    needsReview,
    pending,
    recommendedActions: [
      ...(expired ? ["Renew expired legal/privacy documents."] : []),
      ...(missingRequired.length
        ? [`Accept required legal document(s): ${missingRequired.join(", ")}.`]
        : []),
      ...(pending || needsReview ? ["Complete pending legal/privacy reviews."] : [])
    ].slice(0, 6),
    status,
    tenantId: tenantExternalKey
  };
}

export function createOperationalSummaryReadModel<Config>(
  dependencies: OperationalSummaryReadModelDependencies<Config>
) {
  async function readServiceHealthSummaryFromPostgres(input: OperationalSummaryReadInput<Config>) {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );
    const rows = await withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "service_health_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "service_health_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "enterprise.read",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const result = await client.query(serviceHealthReadModelSql, [tenantUuid]);
        return result.rows;
      }
    });

    return buildServiceHealthSummary(
      rows.map((row) =>
        checkFromServiceHealthRow(serviceHealthRowFromQueryRow(row), input.tenantExternalKey)
      ),
      input.tenantExternalKey
    );
  }

  async function readContinuitySummaryFromPostgres(input: OperationalSummaryReadInput<Config>) {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );
    const rows = await withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "continuity_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "continuity_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "enterprise.read",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const result = await client.query(continuityReadModelSql, [
          tenantUuid,
          [...continuityRecordTypes]
        ]);
        return result.rows;
      }
    });

    const continuityRows = rows.map(continuityRowFromQueryRow);

    return buildContinuitySummary({
      backups: continuityRows
        .filter((row) => row.record_type === "continuity_backup")
        .map((row) => continuityBackupFromRow(row, input.tenantExternalKey)),
      restoreDrills: continuityRows
        .filter((row) => row.record_type === "restore_drill")
        .map((row) => restoreDrillFromRow(row, input.tenantExternalKey)),
      tenantExternalKey: input.tenantExternalKey
    });
  }

  async function readSupportSlaSummaryFromPostgres(input: OperationalSummaryReadInput<Config>) {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );
    const rows = await withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "support_sla_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "support_sla_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "enterprise.read",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const result = await client.query(supportSlaReadModelSql, [tenantUuid]);
        return result.rows;
      }
    });

    return buildSupportSlaSummary(
      rows.map((row) => supportCaseFromRow(supportCaseRowFromQueryRow(row), input.tenantExternalKey)),
      input.tenantExternalKey
    );
  }

  async function readAccessibilitySummaryFromPostgres(input: OperationalSummaryReadInput<Config>) {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );
    const rows = await withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "accessibility_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "accessibility_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "enterprise.read",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const result = await client.query(accessibilityReadModelSql, [tenantUuid]);
        return result.rows;
      }
    });

    return buildAccessibilitySummary(
      rows.map((row) =>
        accessibilityArtifactFromRow(accessibilityArtifactRowFromQueryRow(row), input.tenantExternalKey)
      ),
      input.tenantExternalKey
    );
  }

  async function readLegalPrivacySummaryFromPostgres(input: OperationalSummaryReadInput<Config>) {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );
    const rows = await withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "legal_privacy_read_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "legal_privacy_read_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "enterprise.read",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const result = await client.query(legalPrivacyReadModelSql, [tenantUuid]);
        return result.rows;
      }
    });

    return buildLegalPrivacySummary(
      rows.map((row) =>
        legalDocumentFromRow(legalDocumentRowFromQueryRow(row), input.tenantExternalKey)
      ),
      input.tenantExternalKey
    );
  }

  return {
    readAccessibilitySummaryFromPostgres,
    readContinuitySummaryFromPostgres,
    readLegalPrivacySummaryFromPostgres,
    readServiceHealthSummaryFromPostgres,
    readSupportSlaSummaryFromPostgres
  };
}
