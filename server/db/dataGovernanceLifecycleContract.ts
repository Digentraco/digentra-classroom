export const DATA_RETENTION_SUMMARY_FIELDS = [
  "auditLog",
  "policyDecisions",
  "policyViolations",
  "expiredSessions",
  "expiredInvitations"
] as const;

export const DATA_GOVERNANCE_OPERATIONAL_RECORD_CONTRACTS = [
  { field: "dataExports", recordType: "data_export" },
  { field: "retentionRuns", recordType: "data_retention_run" },
  { field: "dataSubjectRequests", recordType: "data_subject_request" }
] as const;

type DataGovernanceRecordType =
  (typeof DATA_GOVERNANCE_OPERATIONAL_RECORD_CONTRACTS)[number]["recordType"];

interface OperationalRecordDefinition {
  field: string;
  recordType: string;
}

interface SourceContractInput {
  dataExportWorkflowSource: string;
  dataSubjectRequestWorkflowSource: string;
  migrationSql: string;
  operationalCollectionDefinitions: readonly OperationalRecordDefinition[];
  operationalRecordsSource: string;
  retentionWorkflowSource: string;
}

export interface DataGovernanceLifecycleStaticEvaluation {
  failures: string[];
  missingMigrationRecordTypes: string[];
  missingOperationalCollections: string[];
  missingWorkflowFragments: Record<string, string[]>;
}

export interface DataGovernanceOperationalRecordRow {
  completed_at?: Date | string | null;
  external_key: string;
  occurred_at?: Date | string | null;
  payload: unknown;
  record_type: string;
  status?: string | null;
}

export interface InvalidDataGovernanceRecord {
  externalKey: string;
  failures: string[];
  recordType: string;
}

export interface DataGovernancePayloadEvaluation {
  checkedRecords: number;
  checkedRecordTypes: string[];
  failures: string[];
  invalidRecords: InvalidDataGovernanceRecord[];
}

const workflowFragments = {
  dataExport: [
    "validateCreateDataExportRequestInput",
    "assertDataExportScopeAllowed",
    "recordCountForDataExport",
    "data.export.requested",
    "data.export.completed",
    "downloadUrl",
    "completedAt"
  ],
  dataSubjectRequest: [
    "validateCreateDataSubjectRequestInput",
    "validateUpdateDataSubjectRequestInput",
    "findStudentOrThrow",
    "findDataSubjectRequestOrThrow",
    "assertTenantScoped",
    "data.subject_request.created",
    "data.subject_request.updated",
    "resolvedAt",
    "resolvedByName"
  ],
  operationalRecords: [
    "dataExports",
    "retentionRuns",
    "dataSubjectRequests",
    "statusForRecord",
    "completedAtForRecord",
    "occurredAtForRecord",
    "normalizeJsonPayload(input.payload)"
  ],
  retention: [
    "validateRunDataRetentionInput",
    "calculateRetentionSummary",
    "shouldApplyRemoval",
    "legalHoldEnabled",
    "legalHoldReason",
    "cutoffDate",
    "dataRetentionRunAuditMetadata",
    "expiredSessions",
    "expiredInvitations"
  ]
} as const;

const exportScopes = new Set(["tenant", "resources", "students", "audit"]);
const exportFormats = new Set(["json", "csv"]);
const exportStatuses = new Set(["queued", "completed", "failed"]);
const retentionModes = new Set(["dry_run", "apply"]);
const retentionStatuses = new Set(["completed", "failed"]);
const dataSubjectRequestTypes = new Set(["access", "export", "correction", "deletion"]);
const dataSubjectRequestStatuses = new Set(["open", "in_review", "fulfilled", "rejected"]);
const terminalDataSubjectRequestStatuses = new Set(["fulfilled", "rejected"]);

export function evaluateDataGovernanceLifecycleStaticContract(
  input: SourceContractInput
): DataGovernanceLifecycleStaticEvaluation {
  const operationalCollections = new Map(
    input.operationalCollectionDefinitions.map((definition) => [
      definition.field,
      definition.recordType
    ])
  );
  const missingOperationalCollections = DATA_GOVERNANCE_OPERATIONAL_RECORD_CONTRACTS
    .filter((contract) => operationalCollections.get(contract.field) !== contract.recordType)
    .map((contract) => contract.field);
  const missingMigrationRecordTypes = DATA_GOVERNANCE_OPERATIONAL_RECORD_CONTRACTS
    .filter((contract) => !input.migrationSql.includes(`'${contract.recordType}'`))
    .map((contract) => contract.recordType);
  const missingWorkflowFragments = {
    dataExport: missingFragments(input.dataExportWorkflowSource, workflowFragments.dataExport),
    dataSubjectRequest: missingFragments(
      input.dataSubjectRequestWorkflowSource,
      workflowFragments.dataSubjectRequest
    ),
    operationalRecords: missingFragments(
      input.operationalRecordsSource,
      workflowFragments.operationalRecords
    ),
    retention: missingFragments(input.retentionWorkflowSource, workflowFragments.retention)
  };
  const failures = [
    missingOperationalCollections.length
      ? "missing-data-governance-operational-collections"
      : undefined,
    missingMigrationRecordTypes.length
      ? "missing-data-governance-migration-record-types"
      : undefined,
    Object.values(missingWorkflowFragments).some((fragments) => fragments.length > 0)
      ? "missing-data-governance-workflow-fragments"
      : undefined
  ].filter((failure): failure is string => Boolean(failure));

  return {
    failures,
    missingMigrationRecordTypes,
    missingOperationalCollections,
    missingWorkflowFragments
  };
}

export function evaluateDataGovernanceOperationalRecordPayloads(
  rows: DataGovernanceOperationalRecordRow[]
): DataGovernancePayloadEvaluation {
  const invalidRecords = rows.flatMap((row) => {
    const failures = validateDataGovernanceRecord(row);

    return failures.length
      ? [
          {
            externalKey: row.external_key,
            failures,
            recordType: row.record_type
          }
        ]
      : [];
  });
  const checkedRecordTypes = Array.from(new Set(rows.map((row) => row.record_type))).sort();

  return {
    checkedRecords: rows.length,
    checkedRecordTypes,
    failures: invalidRecords.length ? ["invalid-data-governance-operational-records"] : [],
    invalidRecords
  };
}

function missingFragments(source: string, fragments: readonly string[]): string[] {
  return fragments.filter((fragment) => !source.includes(fragment));
}

function validateDataGovernanceRecord(row: DataGovernanceOperationalRecordRow): string[] {
  if (!isDataGovernanceRecordType(row.record_type)) {
    return ["unsupported-data-governance-record-type"];
  }

  const payload = asRecord(row.payload);
  const failures = validateCommonPayload(row, payload);

  if (row.record_type === "data_export") {
    failures.push(...validateDataExportPayload(payload));
  } else if (row.record_type === "data_retention_run") {
    failures.push(...validateRetentionRunPayload(payload));
  } else {
    failures.push(...validateDataSubjectRequestPayload(payload));
  }

  return failures;
}

function validateCommonPayload(
  row: DataGovernanceOperationalRecordRow,
  payload: Record<string, unknown>
): string[] {
  const status = stringValue(payload.status);
  const createdAt = stringValue(payload.createdAt);
  const expectedCompletedAt =
    stringValue(payload.completedAt) ?? stringValue(payload.resolvedAt);
  const failures = [
    requireString(payload.id, "missing-id"),
    requireString(payload.tenantId, "missing-tenant-id"),
    requireString(payload.status, "missing-status"),
    requireIsoTimestamp(createdAt, "missing-created-at")
  ];

  if (row.status && status && row.status !== status) {
    failures.push("status-column-mismatch");
  }

  if (row.occurred_at !== undefined && !row.occurred_at) {
    failures.push("missing-occurred-at-column");
  }

  if (
    expectedCompletedAt &&
    row.completed_at !== undefined &&
    row.completed_at &&
    !sameInstant(row.completed_at, expectedCompletedAt)
  ) {
    failures.push("completed-at-column-mismatch");
  }

  return failures.filter((failure): failure is string => Boolean(failure));
}

function validateDataExportPayload(payload: Record<string, unknown>): string[] {
  const status = stringValue(payload.status);
  const failures = [
    requireEnum(payload.scope, exportScopes, "invalid-export-scope"),
    requireEnum(payload.format, exportFormats, "invalid-export-format"),
    requireEnum(payload.status, exportStatuses, "invalid-export-status"),
    requireString(payload.requestedById, "missing-export-requester-id"),
    requireString(payload.requestedByName, "missing-export-requester-name"),
    requireNonNegativeInteger(payload.recordCount, "invalid-export-record-count")
  ];

  if (status === "completed") {
    failures.push(
      requireIsoTimestamp(stringValue(payload.completedAt), "missing-export-completed-at"),
      requireString(payload.downloadUrl, "missing-export-download-url")
    );
  }

  if (status === "failed") {
    failures.push(requireString(payload.failureReason, "missing-export-failure-reason"));
  }

  return failures.filter((failure): failure is string => Boolean(failure));
}

function validateRetentionRunPayload(payload: Record<string, unknown>): string[] {
  const mode = stringValue(payload.mode);
  const legalHoldEnabled = payload.legalHoldEnabled === true;
  const summary = asRecord(payload.summary);
  const removed = asRecord(payload.removed);
  const failures = [
    requireEnum(payload.mode, retentionModes, "invalid-retention-mode"),
    requireEnum(payload.status, retentionStatuses, "invalid-retention-status"),
    requirePositiveInteger(payload.retentionDays, "invalid-retention-days"),
    requireIsoTimestamp(stringValue(payload.cutoffDate), "missing-retention-cutoff-date"),
    requireIsoTimestamp(stringValue(payload.completedAt), "missing-retention-completed-at"),
    requireString(payload.startedById, "missing-retention-actor-id"),
    requireString(payload.startedByName, "missing-retention-actor-name"),
    ...validateRetentionSummary(summary, "summary"),
    ...validateRetentionSummary(removed, "removed")
  ];

  if (mode === "dry_run" && summaryHasAnyRemoved(removed)) {
    failures.push("dry-run-removed-records");
  }

  if (mode === "apply" && legalHoldEnabled && summaryHasAnyRemoved(removed)) {
    failures.push("legal-hold-removed-records");
  }

  if (mode === "apply" && legalHoldEnabled) {
    failures.push(requireString(payload.legalHoldReason, "missing-legal-hold-reason"));
  }

  if (mode === "apply" && !legalHoldEnabled) {
    for (const field of DATA_RETENTION_SUMMARY_FIELDS) {
      if (numberValue(removed[field]) !== numberValue(summary[field])) {
        failures.push(`apply-removed-${field}-does-not-match-summary`);
      }
    }
  }

  return failures.filter((failure): failure is string => Boolean(failure));
}

function validateDataSubjectRequestPayload(payload: Record<string, unknown>): string[] {
  const status = stringValue(payload.status);
  const failures = [
    requireString(payload.studentId, "missing-dsr-student-id"),
    requireString(payload.studentName, "missing-dsr-student-name"),
    requireString(payload.requesterName, "missing-dsr-requester-name"),
    requireEnum(payload.requestType, dataSubjectRequestTypes, "invalid-dsr-request-type"),
    requireEnum(payload.status, dataSubjectRequestStatuses, "invalid-dsr-status")
  ];

  if (status && terminalDataSubjectRequestStatuses.has(status)) {
    failures.push(
      requireIsoTimestamp(stringValue(payload.resolvedAt), "missing-dsr-resolved-at"),
      requireString(payload.resolvedByName, "missing-dsr-resolver-name")
    );
  }

  return failures.filter((failure): failure is string => Boolean(failure));
}

function validateRetentionSummary(
  value: Record<string, unknown>,
  prefix: string
): string[] {
  return DATA_RETENTION_SUMMARY_FIELDS
    .map((field) => requireNonNegativeInteger(value[field], `invalid-${prefix}-${field}`))
    .filter((failure): failure is string => Boolean(failure));
}

function summaryHasAnyRemoved(summary: Record<string, unknown>): boolean {
  return DATA_RETENTION_SUMMARY_FIELDS.some((field) => numberValue(summary[field]) > 0);
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return {};
}

function isDataGovernanceRecordType(value: string): value is DataGovernanceRecordType {
  return DATA_GOVERNANCE_OPERATIONAL_RECORD_CONTRACTS.some(
    (contract) => contract.recordType === value
  );
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function numberValue(value: unknown): number {
  return typeof value === "number" ? value : Number.NaN;
}

function requireString(value: unknown, failure: string): string | undefined {
  return stringValue(value) ? undefined : failure;
}

function requireEnum(
  value: unknown,
  values: ReadonlySet<string>,
  failure: string
): string | undefined {
  const normalized = stringValue(value);

  return normalized && values.has(normalized) ? undefined : failure;
}

function requireNonNegativeInteger(value: unknown, failure: string): string | undefined {
  return Number.isInteger(value) && Number(value) >= 0 ? undefined : failure;
}

function requirePositiveInteger(value: unknown, failure: string): string | undefined {
  return Number.isInteger(value) && Number(value) > 0 ? undefined : failure;
}

function requireIsoTimestamp(value: string | undefined, failure: string): string | undefined {
  return value && !Number.isNaN(Date.parse(value)) ? undefined : failure;
}

function sameInstant(left: Date | string, right: string): boolean {
  return new Date(left).getTime() === new Date(right).getTime();
}
