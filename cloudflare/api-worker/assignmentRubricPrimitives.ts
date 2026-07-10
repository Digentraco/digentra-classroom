import { approvalSubmissionSafeTextPattern } from "./approvalSubmissionPrimitives";
import { isRecord, workerPathParamPattern } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerAssignmentRubricCriterionInput = {
  description: string;
  id?: string;
  label: string;
  maxScore: number;
  standardIds: string[];
};

export type WorkerAssignmentRubricInput = {
  criteria: WorkerAssignmentRubricCriterionInput[];
  standardIds: string[];
  title: string;
};

export function assignmentRubricPayloadError(
  status: 400 | 401 | 403 | 404 | 409 | 503,
  code: string
): WorkerAuthorizationError {
  return new WorkerAuthorizationError(status, code);
}

export function requiredAssignmentRubricText(value: unknown, maxLength: number): string {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > maxLength ||
    !approvalSubmissionSafeTextPattern.test(value)
  ) {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  return value.trim();
}

export function optionalAssignmentRubricIdentifier(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const candidate = requiredAssignmentRubricText(value, 80);

  if (!workerPathParamPattern.test(candidate)) {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  return candidate;
}

export function assignmentRubricStandardIds(value: unknown, maxLength: number): string[] {
  if (value === undefined) {
    return [];
  }

  if (!Array.isArray(value) || value.length > maxLength) {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  return Array.from(
    new Set(
      value.map((item) => {
        const standardId = requiredAssignmentRubricText(item, 160);

        if (!workerPathParamPattern.test(standardId)) {
          throw assignmentRubricPayloadError(400, "invalid_request_body");
        }

        return standardId;
      })
    )
  );
}

export function assignmentRubricCriterionInput(
  value: unknown
): WorkerAssignmentRubricCriterionInput {
  if (
    !isRecord(value) ||
    Object.keys(value).some((key) =>
      key !== "description" &&
      key !== "id" &&
      key !== "label" &&
      key !== "maxScore" &&
      key !== "standardIds"
    )
  ) {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  const maxScore = typeof value.maxScore === "number" ? value.maxScore : NaN;

  if (!Number.isInteger(maxScore) || maxScore < 1 || maxScore > 20) {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  const id = optionalAssignmentRubricIdentifier(value.id);

  return {
    ...(id ? { id } : {}),
    description: requiredAssignmentRubricText(value.description, 300),
    label: requiredAssignmentRubricText(value.label, 80),
    maxScore,
    standardIds: assignmentRubricStandardIds(value.standardIds, 8).sort()
  };
}

export async function assignmentRubricInputFromRequest(
  request: Request
): Promise<WorkerAssignmentRubricInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 8192) {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 8192) {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "criteria" &&
      key !== "standardIds" &&
      key !== "title"
    )
  ) {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  if (!Array.isArray(parsed.criteria) || parsed.criteria.length < 1 || parsed.criteria.length > 8) {
    throw assignmentRubricPayloadError(400, "invalid_request_body");
  }

  const criteria = parsed.criteria.map(assignmentRubricCriterionInput);
  const standardIds = Array.from(
    new Set([
      ...assignmentRubricStandardIds(parsed.standardIds, 12),
      ...criteria.flatMap((criterion) => criterion.standardIds)
    ])
  ).sort();

  return {
    criteria,
    standardIds,
    title: requiredAssignmentRubricText(parsed.title, 120)
  };
}
