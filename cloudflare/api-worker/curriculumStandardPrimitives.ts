import { approvalSubmissionSubjects } from "./approvalSubmissionPrimitives";
import { isRecord, workerPathParamPattern } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerCurriculumStandardInput = {
  code: string;
  description: string;
  gradeBand: string;
  strand?: string;
  subject: string;
};

const curriculumStandardSubjects = approvalSubmissionSubjects;

function curriculumStandardSafeText(
  value: unknown,
  maxLength: number
): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();

  if (
    !trimmed ||
    trimmed.length > maxLength ||
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(trimmed)
  ) {
    return undefined;
  }

  return trimmed;
}

export function normalizeCurriculumStandardCode(code: string): string {
  return code.trim().toUpperCase();
}

export async function curriculumStandardInputFromRequest(
  request: Request
): Promise<WorkerCurriculumStandardInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 8192) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 8192) {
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

  const keys = Object.keys(parsed);

  if (
    keys.some((key) =>
      key !== "code" &&
      key !== "description" &&
      key !== "gradeBand" &&
      key !== "strand" &&
      key !== "subject"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const code = curriculumStandardSafeText(parsed.code, 80);
  const description = curriculumStandardSafeText(parsed.description, 1000);
  const gradeBand = curriculumStandardSafeText(parsed.gradeBand, 80);
  const strand = parsed.strand === undefined
    ? undefined
    : curriculumStandardSafeText(parsed.strand, 120);
  const subject = curriculumStandardSafeText(parsed.subject, 80);

  if (
    !code ||
    !workerPathParamPattern.test(code) ||
    !description ||
    !gradeBand ||
    (parsed.strand !== undefined && !strand) ||
    !subject ||
    !curriculumStandardSubjects.has(subject)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    code: normalizeCurriculumStandardCode(code),
    description,
    gradeBand,
    ...(strand ? { strand } : {}),
    subject
  };
}
