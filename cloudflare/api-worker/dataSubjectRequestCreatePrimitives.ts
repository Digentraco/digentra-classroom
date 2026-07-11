import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import { isRecord, nonEmptyString } from "./requestPrimitives";
import { workerStudentIdentifier } from "./studentIdentityPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type DataSubjectRequestType = "access" | "export" | "correction" | "deletion";

export type WorkerDataSubjectRequestCreateInput = {
  reason?: string;
  requestType: DataSubjectRequestType;
  requesterName: string;
  studentId: string;
};

const dataSubjectRequestTypes = new Set<DataSubjectRequestType>([
  "access",
  "export",
  "correction",
  "deletion"
]);

export function isDataSubjectRequestType(value: unknown): value is DataSubjectRequestType {
  return typeof value === "string" &&
    dataSubjectRequestTypes.has(value as DataSubjectRequestType);
}

function dataSubjectRequestCreateInputText(value: unknown, maxLength: number): string {
  const candidate = nonEmptyString(value);

  if (
    !candidate ||
    candidate.length > maxLength ||
    /[\u0000-\u001F\u007F]/.test(candidate)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return candidate;
}

function optionalDataSubjectRequestCreateInputText(
  value: unknown,
  maxLength: number
): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return dataSubjectRequestCreateInputText(value, maxLength);
}

export async function dataSubjectRequestCreateInputFromRequest(
  request: Request
): Promise<WorkerDataSubjectRequestCreateInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "reason" &&
      key !== "requesterName" &&
      key !== "requestType" &&
      key !== "studentId"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    parsed,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  if (!dataSubjectRequestTypes.has(parsed.requestType as DataSubjectRequestType)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(optionalDataSubjectRequestCreateInputText(parsed.reason, 500)
      ? { reason: optionalDataSubjectRequestCreateInputText(parsed.reason, 500) }
      : {}),
    requestType: parsed.requestType as DataSubjectRequestType,
    requesterName: dataSubjectRequestCreateInputText(parsed.requesterName, 120),
    studentId: workerStudentIdentifier(parsed.studentId)
  };
}
