import { isRecord, nonEmptyString, workerPathParamPattern } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerCreateStudentInput = {
  classroomId: string;
  gradeLevel: string;
  name: string;
  organizationUnitId?: string;
};

function workerStudentName(value: unknown): string {
  const name = nonEmptyString(value);

  if (!name || name.length < 2 || name.length > 120) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return name;
}

function workerStudentGradeLevel(value: unknown): string {
  const gradeLevel = nonEmptyString(value);

  if (!gradeLevel || gradeLevel.length > 40) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return gradeLevel;
}

export function workerStudentIdentifier(value: unknown): string {
  const identifier = nonEmptyString(value);

  if (!identifier || identifier.length > 160 || !workerPathParamPattern.test(identifier)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return identifier;
}

export async function createStudentInputFromRequest(
  request: Request
): Promise<WorkerCreateStudentInput> {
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

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "classroomId" &&
      key !== "gradeLevel" &&
      key !== "name" &&
      key !== "organizationUnitId"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const organizationUnitId = parsed.organizationUnitId === undefined
    ? undefined
    : workerStudentIdentifier(parsed.organizationUnitId);

  return {
    classroomId: workerStudentIdentifier(parsed.classroomId),
    gradeLevel: workerStudentGradeLevel(parsed.gradeLevel),
    name: workerStudentName(parsed.name),
    ...(organizationUnitId ? { organizationUnitId } : {})
  };
}
