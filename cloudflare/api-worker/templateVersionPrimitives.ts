import { approvalSubmissionSafeTextPattern } from "./approvalSubmissionPrimitives";
import { isRecord, isoTimestamp } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerTemplateVersionCreationInput = {
  changeSummary: string;
  governanceNote?: string;
  reviewDueAt?: string;
  tags?: string[];
  title?: string;
};

export type WorkerTemplateRollbackInput = {
  rollbackNote?: string;
  versionId: string;
};

export function requiredTemplateVersionText(value: unknown, maxLength: number): string {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > maxLength ||
    !approvalSubmissionSafeTextPattern.test(value)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return value.trim();
}

export function optionalTemplateVersionText(
  value: unknown,
  maxLength: number
): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return requiredTemplateVersionText(value, maxLength);
}

export function optionalTemplateVersionTags(value: unknown): string[] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (!Array.isArray(value) || value.length > 24) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return value.map((tag) => requiredTemplateVersionText(tag, 60));
}

export function optionalTemplateVersionReviewDueAt(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const parsed = isoTimestamp(value.trim());

  if (!parsed) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return parsed;
}

export async function templateVersionInputFromRequest(
  request: Request
): Promise<WorkerTemplateVersionCreationInput> {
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

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = [
    "changeSummary",
    "governanceNote",
    "reviewDueAt",
    "tags",
    "title"
  ];

  if (Object.keys(parsed).some((key) => !allowedKeys.includes(key))) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    changeSummary: requiredTemplateVersionText(parsed.changeSummary, 500),
    ...(optionalTemplateVersionText(parsed.governanceNote, 500)
      ? { governanceNote: optionalTemplateVersionText(parsed.governanceNote, 500) }
      : {}),
    ...(optionalTemplateVersionReviewDueAt(parsed.reviewDueAt)
      ? { reviewDueAt: optionalTemplateVersionReviewDueAt(parsed.reviewDueAt) }
      : {}),
    ...(optionalTemplateVersionTags(parsed.tags)
      ? { tags: optionalTemplateVersionTags(parsed.tags) }
      : {}),
    ...(optionalTemplateVersionText(parsed.title, 120)
      ? { title: optionalTemplateVersionText(parsed.title, 120) }
      : {})
  };
}

export async function templateRollbackInputFromRequest(
  request: Request
): Promise<WorkerTemplateRollbackInput> {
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

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const allowedKeys = ["rollbackNote", "versionId"];

  if (Object.keys(parsed).some((key) => !allowedKeys.includes(key))) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    ...(optionalTemplateVersionText(parsed.rollbackNote, 500)
      ? { rollbackNote: optionalTemplateVersionText(parsed.rollbackNote, 500) }
      : {}),
    versionId: requiredTemplateVersionText(parsed.versionId, 180)
  };
}
