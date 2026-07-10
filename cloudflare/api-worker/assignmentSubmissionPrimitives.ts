import { approvalSubmissionSafeTextPattern } from "./approvalSubmissionPrimitives";
import { isRecord, workerPathParamPattern } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerAssignmentSubmissionInput = {
  responseText: string;
  studentId: string;
};

export function assignmentSubmissionPayloadError(
  status: 400 | 401 | 403 | 404 | 409 | 503,
  code: string
): WorkerAuthorizationError {
  return new WorkerAuthorizationError(status, code);
}

export function assignmentSubmissionText(value: unknown, maxLength: number): string {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > maxLength ||
    !approvalSubmissionSafeTextPattern.test(value)
  ) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  return value.trim();
}

export function assignmentSubmissionIdentifier(value: unknown): string {
  const candidate = assignmentSubmissionText(value, 160);

  if (!workerPathParamPattern.test(candidate)) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  return candidate;
}

export async function assignmentSubmissionInputFromRequest(
  request: Request
): Promise<WorkerAssignmentSubmissionInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 8192) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 8192) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) => key !== "responseText" && key !== "studentId")
  ) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  return {
    responseText: assignmentSubmissionText(parsed.responseText, 4000),
    studentId: assignmentSubmissionIdentifier(parsed.studentId)
  };
}
