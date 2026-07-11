import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import { isRecord } from "./requestPrimitives";
import { workerStudentIdentifier } from "./studentIdentityPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type DataExportScope = "tenant" | "resources" | "students" | "audit";
export type DataExportFormat = "json" | "csv";

export type WorkerDataExportCreateInput = {
  format: DataExportFormat;
  organizationUnitId?: string;
  scope: DataExportScope;
  studentId?: string;
};

const dataExportCreateBodyKeys = new Set([
  "format",
  "organizationUnitId",
  "scope",
  "studentId"
]);
const dataExportScopes = new Set<DataExportScope>([
  "tenant",
  "resources",
  "students",
  "audit"
]);
const dataExportFormats = new Set<DataExportFormat>(["json", "csv"]);

function dataExportCreateInvalidRequest(): WorkerAuthorizationError {
  return new WorkerAuthorizationError(400, "invalid_request_body");
}

export async function dataExportCreateInputFromRequest(
  request: Request
): Promise<WorkerDataExportCreateInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 2048) {
    throw dataExportCreateInvalidRequest();
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw dataExportCreateInvalidRequest();
  }

  const rawBody = await request.text();

  if (rawBody.length > 2048) {
    throw dataExportCreateInvalidRequest();
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw dataExportCreateInvalidRequest();
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) => !dataExportCreateBodyKeys.has(key))
  ) {
    throw dataExportCreateInvalidRequest();
  }

  assertNoOutboxSecretFields(parsed, dataExportCreateInvalidRequest);

  if (!dataExportScopes.has(parsed.scope as DataExportScope)) {
    throw dataExportCreateInvalidRequest();
  }

  if (!dataExportFormats.has(parsed.format as DataExportFormat)) {
    throw dataExportCreateInvalidRequest();
  }

  const studentId = parsed.studentId === undefined || parsed.studentId === null || parsed.studentId === ""
    ? undefined
    : workerStudentIdentifier(parsed.studentId);
  const organizationUnitId =
    parsed.organizationUnitId === undefined ||
    parsed.organizationUnitId === null ||
    parsed.organizationUnitId === ""
      ? undefined
      : workerStudentIdentifier(parsed.organizationUnitId);

  if ((studentId || organizationUnitId) && parsed.scope !== "students") {
    throw dataExportCreateInvalidRequest();
  }

  if (studentId && organizationUnitId) {
    throw dataExportCreateInvalidRequest();
  }

  return {
    format: parsed.format as DataExportFormat,
    ...(organizationUnitId ? { organizationUnitId } : {}),
    scope: parsed.scope as DataExportScope,
    ...(studentId ? { studentId } : {})
  };
}
