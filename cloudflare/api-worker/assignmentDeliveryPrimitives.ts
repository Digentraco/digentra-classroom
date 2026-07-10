import { approvalSubmissionSafeTextPattern } from "./approvalSubmissionPrimitives";
import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerAssignmentDeliveryInput = {
  action: "close" | "publish" | "remind";
  note?: string;
};

export function assignmentDeliveryPayloadError(
  status: 400 | 401 | 403 | 404 | 409 | 503,
  code: string
): WorkerAuthorizationError {
  return new WorkerAuthorizationError(status, code);
}

export function assignmentLmsSyncPayloadError(
  status: 400 | 401 | 403 | 404 | 409 | 503,
  code: string
): WorkerAuthorizationError {
  return new WorkerAuthorizationError(status, code);
}

export function optionalAssignmentDeliveryNote(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (
    typeof value !== "string" ||
    value.trim().length > 500 ||
    !approvalSubmissionSafeTextPattern.test(value)
  ) {
    throw assignmentDeliveryPayloadError(400, "invalid_request_body");
  }

  return value.trim() || undefined;
}

export async function assignmentDeliveryInputFromRequest(
  request: Request
): Promise<WorkerAssignmentDeliveryInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw assignmentLmsSyncPayloadError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw assignmentDeliveryPayloadError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) => key !== "action" && key !== "note")
  ) {
    throw assignmentDeliveryPayloadError(400, "invalid_request_body");
  }

  if (
    parsed.action !== "publish" &&
    parsed.action !== "close" &&
    parsed.action !== "remind"
  ) {
    throw assignmentDeliveryPayloadError(400, "invalid_request_body");
  }

  const note = optionalAssignmentDeliveryNote(parsed.note);

  return {
    action: parsed.action,
    ...(note ? { note } : {})
  };
}
