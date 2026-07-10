import { approvalSubmissionSafeTextPattern } from "./approvalSubmissionPrimitives";
import { isRecord, isoTimestamp, workerPathParamPattern } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerTemplateAssignmentInput = {
  attachRubric: boolean;
  classroomId: string;
  dueAt: string;
  lmsIntegrationId?: string;
  publishImmediately?: boolean;
  syncToLms?: boolean;
  title?: string;
};

export function templateAssignmentPayloadError(
  status: 400 | 401 | 403 | 404 | 409 | 503,
  code: string
): WorkerAuthorizationError {
  return new WorkerAuthorizationError(status, code);
}

export function requiredTemplateAssignmentText(
  value: unknown,
  maxLength: number
): string {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > maxLength ||
    !approvalSubmissionSafeTextPattern.test(value)
  ) {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  return value.trim();
}

export function optionalTemplateAssignmentText(
  value: unknown,
  maxLength: number
): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return requiredTemplateAssignmentText(value, maxLength);
}

export function optionalTemplateAssignmentBoolean(value: unknown): boolean | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "boolean") {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  return value;
}

export function requiredTemplateAssignmentBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  return value;
}

export function templateAssignmentIdentifier(value: unknown): string {
  const candidate = requiredTemplateAssignmentText(value, 160);

  if (!workerPathParamPattern.test(candidate)) {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  return candidate;
}

export function optionalTemplateAssignmentIdentifier(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return templateAssignmentIdentifier(value);
}

export function templateAssignmentDueAt(value: unknown): string {
  if (typeof value !== "string") {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  const parsed = isoTimestamp(value.trim());

  if (!parsed) {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  return parsed;
}

export async function templateAssignmentInputFromRequest(
  request: Request
): Promise<WorkerTemplateAssignmentInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  const allowedKeys = [
    "attachRubric",
    "classroomId",
    "dueAt",
    "lmsIntegrationId",
    "publishImmediately",
    "syncToLms",
    "title"
  ];

  if (Object.keys(parsed).some((key) => !allowedKeys.includes(key))) {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  const syncToLms = optionalTemplateAssignmentBoolean(parsed.syncToLms);
  const lmsIntegrationId = optionalTemplateAssignmentIdentifier(parsed.lmsIntegrationId);

  if (lmsIntegrationId && syncToLms !== true) {
    throw templateAssignmentPayloadError(400, "invalid_request_body");
  }

  return {
    attachRubric: requiredTemplateAssignmentBoolean(parsed.attachRubric),
    classroomId: templateAssignmentIdentifier(parsed.classroomId),
    dueAt: templateAssignmentDueAt(parsed.dueAt),
    ...(lmsIntegrationId ? { lmsIntegrationId } : {}),
    ...(optionalTemplateAssignmentBoolean(parsed.publishImmediately) !== undefined
      ? { publishImmediately: optionalTemplateAssignmentBoolean(parsed.publishImmediately) }
      : {}),
    ...(syncToLms !== undefined ? { syncToLms } : {}),
    ...(optionalTemplateAssignmentText(parsed.title, 120)
      ? { title: optionalTemplateAssignmentText(parsed.title, 120) }
      : {})
  };
}
