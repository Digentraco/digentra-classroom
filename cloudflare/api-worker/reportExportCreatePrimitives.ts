import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import { isRecord, isoTimestamp, timestampMs } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type EnterpriseReportType =
  | "usage_summary"
  | "audit_activity"
  | "capacity_planning"
  | "launch_operations"
  | "access_review_evidence"
  | "launch_evidence"
  | "renewal_evidence"
  | "trust_evidence"
  | "procurement_readiness"
  | "enterprise_evidence_bundle";

export type EnterpriseReportFormat = "json" | "csv";

export type WorkerReportExportCreateInput = {
  format: EnterpriseReportFormat;
  periodEnd?: string;
  periodStart?: string;
  reportType: EnterpriseReportType;
};

const reportExportCreateBodyKeys = new Set([
  "format",
  "periodEnd",
  "periodStart",
  "reportType"
]);
const enterpriseReportTypes = new Set<EnterpriseReportType>([
  "usage_summary",
  "audit_activity",
  "capacity_planning",
  "launch_operations",
  "access_review_evidence",
  "launch_evidence",
  "renewal_evidence",
  "trust_evidence",
  "procurement_readiness",
  "enterprise_evidence_bundle"
]);
const enterpriseReportFormats = new Set<EnterpriseReportFormat>(["json", "csv"]);

function reportExportInvalidRequest(): WorkerAuthorizationError {
  return new WorkerAuthorizationError(400, "invalid_request_body");
}

function reportExportPeriodTimestamp(value: unknown, nowMs: number): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value !== "string") {
    throw reportExportInvalidRequest();
  }

  const timestamp = isoTimestamp(value.trim());

  if (!timestamp) {
    throw reportExportInvalidRequest();
  }

  const timestampValue = timestampMs(timestamp);

  if (timestampValue === undefined || timestampValue > nowMs + 5 * 60 * 1000) {
    throw reportExportInvalidRequest();
  }

  return timestamp;
}

export async function reportExportCreateInputFromRequest(
  request: Request,
  now: Date
): Promise<WorkerReportExportCreateInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 2048) {
    throw reportExportInvalidRequest();
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw reportExportInvalidRequest();
  }

  const rawBody = await request.text();

  if (rawBody.length > 2048) {
    throw reportExportInvalidRequest();
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw reportExportInvalidRequest();
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) => !reportExportCreateBodyKeys.has(key))
  ) {
    throw reportExportInvalidRequest();
  }

  assertNoOutboxSecretFields(parsed, reportExportInvalidRequest);

  if (!enterpriseReportTypes.has(parsed.reportType as EnterpriseReportType)) {
    throw reportExportInvalidRequest();
  }

  if (!enterpriseReportFormats.has(parsed.format as EnterpriseReportFormat)) {
    throw reportExportInvalidRequest();
  }

  const nowMs = now.getTime();

  if (!Number.isFinite(nowMs)) {
    throw reportExportInvalidRequest();
  }

  const periodStart = reportExportPeriodTimestamp(parsed.periodStart, nowMs);
  const periodEnd = reportExportPeriodTimestamp(parsed.periodEnd, nowMs);

  if (Boolean(periodStart) !== Boolean(periodEnd)) {
    throw reportExportInvalidRequest();
  }

  if (
    periodStart &&
    periodEnd &&
    (timestampMs(periodStart) ?? Number.POSITIVE_INFINITY) >
      (timestampMs(periodEnd) ?? Number.NEGATIVE_INFINITY)
  ) {
    throw reportExportInvalidRequest();
  }

  return {
    format: parsed.format as EnterpriseReportFormat,
    ...(periodEnd ? { periodEnd } : {}),
    ...(periodStart ? { periodStart } : {}),
    reportType: parsed.reportType as EnterpriseReportType
  };
}
