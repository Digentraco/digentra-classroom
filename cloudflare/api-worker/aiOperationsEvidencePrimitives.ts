import type { QueryResultRow } from "pg";
import { operationalRecordPayloadDigest } from "./cryptoPrimitives";
import {
  isRecord,
  isoTimestamp,
  nonEmptyString,
  stringArray
} from "./requestPrimitives";

export type WorkerAiOperationsEvidenceCategory =
  | "ai_evaluation_regression"
  | "ai_provider_failover"
  | "ai_provider_observability";

export type WorkerAiOperationsEvidenceRecordType =
  | "ai_evaluation_regression_evidence"
  | "ai_provider_failover_evidence"
  | "ai_provider_observability_evidence";

export type WorkerAiOperationsEvidenceStatus = "failed" | "passed";
export type WorkerAiOperationsEvidenceSeverity = "critical" | "info";
export type WorkerAiOperationsEvidenceExportProfile = "incident_review" | "procurement";

export type WorkerAiOperationsEvidenceRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  payload_integrity_version: string | null;
  payload_sha256: string | null;
  record_type: string;
};

export type WorkerAiOperationsEvidenceRecord = {
  category: WorkerAiOperationsEvidenceCategory;
  checks: {
    failed: string[];
    passed: number;
    total: number;
  };
  completedAt: string;
  evidence: string[];
  generatedAt: string;
  id: string;
  incidentUse: string;
  recommendations: string[];
  releaseGate: string;
  severity: WorkerAiOperationsEvidenceSeverity;
  sourceAction: "ai_operations_evidence_archive";
  sourceEntityId: string;
  sourceEntityType: "enterprise_readiness_report";
  sourceReport: {
    path: string;
    sha256: string;
  };
  status: WorkerAiOperationsEvidenceStatus;
  tenantId: string;
  title: string;
};

export type WorkerAiOperationsEvidenceFilter = {
  category?: WorkerAiOperationsEvidenceCategory;
  exportProfile?: WorkerAiOperationsEvidenceExportProfile;
  limit?: number;
  releaseGate?: string;
  status?: WorkerAiOperationsEvidenceStatus;
};

export type WorkerAiOperationsEvidenceExportBundle = {
  checklist: string[];
  filters: WorkerAiOperationsEvidenceFilter;
  generatedAt: string;
  includedRecordIds: string[];
  profile: WorkerAiOperationsEvidenceExportProfile;
  summary: {
    byCategory: Record<WorkerAiOperationsEvidenceCategory, number>;
    critical: number;
    failed: number;
    passed: number;
    total: number;
  };
};

export const workerAiOperationsEvidenceCategories = [
  "ai_evaluation_regression",
  "ai_provider_failover",
  "ai_provider_observability"
] as const satisfies readonly WorkerAiOperationsEvidenceCategory[];

export const workerAiOperationsEvidenceCategorySet =
  new Set<WorkerAiOperationsEvidenceCategory>(workerAiOperationsEvidenceCategories);

export const workerAiOperationsEvidenceRecordTypes = [
  "ai_evaluation_regression_evidence",
  "ai_provider_failover_evidence",
  "ai_provider_observability_evidence"
] as const satisfies readonly WorkerAiOperationsEvidenceRecordType[];

export const workerAiOperationsEvidenceRecordTypeByCategory = {
  ai_evaluation_regression: "ai_evaluation_regression_evidence",
  ai_provider_failover: "ai_provider_failover_evidence",
  ai_provider_observability: "ai_provider_observability_evidence"
} as const satisfies Record<
  WorkerAiOperationsEvidenceCategory,
  WorkerAiOperationsEvidenceRecordType
>;

export const workerAiOperationsEvidenceCategoryByRecordType = {
  ai_evaluation_regression_evidence: "ai_evaluation_regression",
  ai_provider_failover_evidence: "ai_provider_failover",
  ai_provider_observability_evidence: "ai_provider_observability"
} as const satisfies Record<
  WorkerAiOperationsEvidenceRecordType,
  WorkerAiOperationsEvidenceCategory
>;

export const workerAiOperationsEvidenceStatuses = new Set<WorkerAiOperationsEvidenceStatus>([
  "failed",
  "passed"
]);

export const workerAiOperationsEvidenceSeverities =
  new Set<WorkerAiOperationsEvidenceSeverity>(["critical", "info"]);

export const workerAiOperationsEvidenceExportProfiles =
  new Set<WorkerAiOperationsEvidenceExportProfile>(["incident_review", "procurement"]);

const operationalRecordPayloadIntegrityVersion = "canonical-json-sha256-v1";

function optionalNonNegativeInteger(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.round(value))
    : undefined;
}

export function aiOperationsEvidenceRowFromQueryRow(
  row: QueryResultRow
): WorkerAiOperationsEvidenceRow {
  return {
    external_key: nonEmptyString(row.external_key) ?? "unknown_ai_operations_evidence",
    payload: row.payload,
    payload_integrity_version: nonEmptyString(row.payload_integrity_version) ?? null,
    payload_sha256: nonEmptyString(row.payload_sha256) ?? null,
    record_type: nonEmptyString(row.record_type) ?? "unknown_ai_operations_evidence_type"
  };
}

export function aiOperationsEvidenceCategory(
  value: unknown
): WorkerAiOperationsEvidenceCategory | undefined {
  const candidate = nonEmptyString(value);

  return candidate &&
    workerAiOperationsEvidenceCategorySet.has(candidate as WorkerAiOperationsEvidenceCategory)
    ? (candidate as WorkerAiOperationsEvidenceCategory)
    : undefined;
}

export function aiOperationsEvidenceRecordType(
  value: unknown
): WorkerAiOperationsEvidenceRecordType | undefined {
  const candidate = nonEmptyString(value);

  return candidate &&
    (workerAiOperationsEvidenceRecordTypes as readonly string[]).includes(candidate)
    ? (candidate as WorkerAiOperationsEvidenceRecordType)
    : undefined;
}

export function aiOperationsEvidenceStatus(
  value: unknown
): WorkerAiOperationsEvidenceStatus | undefined {
  const candidate = nonEmptyString(value);

  return candidate &&
    workerAiOperationsEvidenceStatuses.has(candidate as WorkerAiOperationsEvidenceStatus)
    ? (candidate as WorkerAiOperationsEvidenceStatus)
    : undefined;
}

export function aiOperationsEvidenceSeverity(
  value: unknown
): WorkerAiOperationsEvidenceSeverity | undefined {
  const candidate = nonEmptyString(value);

  return candidate &&
    workerAiOperationsEvidenceSeverities.has(candidate as WorkerAiOperationsEvidenceSeverity)
    ? (candidate as WorkerAiOperationsEvidenceSeverity)
    : undefined;
}

export function aiOperationsEvidenceChecks(
  value: unknown
): WorkerAiOperationsEvidenceRecord["checks"] | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const passed = optionalNonNegativeInteger(value.passed);
  const total = optionalNonNegativeInteger(value.total);
  const failed = stringArray(value.failed);

  if (passed === undefined || total === undefined) {
    return undefined;
  }

  return {
    failed,
    passed,
    total
  };
}

export function aiOperationsEvidenceSourceReport(
  value: unknown
): WorkerAiOperationsEvidenceRecord["sourceReport"] | undefined {
  if (!isRecord(value)) {
    return undefined;
  }

  const path = nonEmptyString(value.path);
  const sha256 = nonEmptyString(value.sha256);

  return path && sha256
    ? {
        path,
        sha256
      }
    : undefined;
}

async function assertAiOperationsEvidencePayloadDigest(
  row: WorkerAiOperationsEvidenceRow
): Promise<void> {
  if (row.payload_integrity_version !== operationalRecordPayloadIntegrityVersion) {
    throw new Error("unsupported_operational_record_payload_integrity_version");
  }

  if (!row.payload_sha256) {
    throw new Error("missing_operational_record_payload_digest");
  }

  const actualDigest = await operationalRecordPayloadDigest(row.payload);

  if (row.payload_sha256 !== actualDigest) {
    throw new Error("operational_record_payload_digest_mismatch");
  }
}

export async function aiOperationsEvidenceFromRow(
  row: WorkerAiOperationsEvidenceRow,
  tenantExternalKey: string
): Promise<WorkerAiOperationsEvidenceRecord> {
  await assertAiOperationsEvidencePayloadDigest(row);

  const payload = isRecord(row.payload) ? row.payload : undefined;
  const recordType = aiOperationsEvidenceRecordType(row.record_type);
  const category = aiOperationsEvidenceCategory(payload?.category);
  const checks = aiOperationsEvidenceChecks(payload?.checks);
  const severity = aiOperationsEvidenceSeverity(payload?.severity);
  const sourceReport = aiOperationsEvidenceSourceReport(payload?.sourceReport);
  const status = aiOperationsEvidenceStatus(payload?.status);
  const completedAt = isoTimestamp(payload?.completedAt);
  const generatedAt = isoTimestamp(payload?.generatedAt);
  const id = nonEmptyString(payload?.id);
  const incidentUse = nonEmptyString(payload?.incidentUse);
  const releaseGate = nonEmptyString(payload?.releaseGate);
  const sourceEntityId = nonEmptyString(payload?.sourceEntityId);
  const tenantId = nonEmptyString(payload?.tenantId);
  const title = nonEmptyString(payload?.title);

  if (
    !payload ||
    !recordType ||
    !category ||
    workerAiOperationsEvidenceCategoryByRecordType[recordType] !== category ||
    !checks ||
    !completedAt ||
    !generatedAt ||
    !id ||
    !incidentUse ||
    !releaseGate ||
    !severity ||
    !sourceEntityId ||
    !sourceReport ||
    !status ||
    tenantId !== tenantExternalKey ||
    !title ||
    payload.sourceAction !== "ai_operations_evidence_archive" ||
    payload.sourceEntityType !== "enterprise_readiness_report"
  ) {
    throw new Error("invalid_ai_operations_evidence_payload");
  }

  return {
    category,
    checks,
    completedAt,
    evidence: stringArray(payload.evidence),
    generatedAt,
    id,
    incidentUse,
    recommendations: stringArray(payload.recommendations),
    releaseGate,
    severity,
    sourceAction: "ai_operations_evidence_archive",
    sourceEntityId,
    sourceEntityType: "enterprise_readiness_report",
    sourceReport,
    status,
    tenantId,
    title
  };
}

export function emptyAiOperationsEvidenceCategorySummary(): Record<
  WorkerAiOperationsEvidenceCategory,
  number
> {
  return {
    ai_evaluation_regression: 0,
    ai_provider_failover: 0,
    ai_provider_observability: 0
  };
}

export function aiOperationsEvidenceChecklistForProfile(input: {
  evidence: WorkerAiOperationsEvidenceRecord[];
  profile: WorkerAiOperationsEvidenceExportProfile;
}): string[] {
  const failedRecords = input.evidence.filter((record) => record.status === "failed");
  const common = [
    "Attach source report checksums and release gate names to the evidence packet.",
    "Regenerate the archive after every AI readiness gate run before production promotion."
  ];

  if (input.profile === "incident_review") {
    return [
      "Review failed or critical AI operations evidence before reopening provider traffic.",
      "Link incident tickets to failed check names and the affected release gate.",
      ...common,
      failedRecords.length
        ? `Escalate ${failedRecords.length} failed AI evidence record(s) for incident commander review.`
        : "No failed AI evidence records are included in this incident-review export."
    ];
  }

  return [
    "Include only tenant-scoped records approved for procurement and trust review.",
    "Confirm every included AI evidence record is passed before marking procurement ready.",
    ...common,
    failedRecords.length
      ? `Procurement packet is not ready: ${failedRecords.length} failed evidence record(s) included.`
      : "Procurement packet can cite the included passed evidence records."
  ];
}

export function buildAiOperationsEvidenceExport(input: {
  evidence: WorkerAiOperationsEvidenceRecord[];
  filters: WorkerAiOperationsEvidenceFilter;
  profile: WorkerAiOperationsEvidenceExportProfile;
}): WorkerAiOperationsEvidenceExportBundle {
  const byCategory = emptyAiOperationsEvidenceCategorySummary();

  for (const record of input.evidence) {
    byCategory[record.category] += 1;
  }

  return {
    checklist: aiOperationsEvidenceChecklistForProfile({
      evidence: input.evidence,
      profile: input.profile
    }),
    filters: input.filters,
    generatedAt: new Date().toISOString(),
    includedRecordIds: input.evidence.map((record) => record.id),
    profile: input.profile,
    summary: {
      byCategory,
      critical: input.evidence.filter((record) => record.severity === "critical").length,
      failed: input.evidence.filter((record) => record.status === "failed").length,
      passed: input.evidence.filter((record) => record.status === "passed").length,
      total: input.evidence.length
    }
  };
}
