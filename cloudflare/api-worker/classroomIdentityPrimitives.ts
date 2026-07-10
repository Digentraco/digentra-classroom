import { isRecord, nonEmptyString, workerPathParamPattern } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type WorkerCreateClassroomInput = {
  gradeLevel: string;
  name: string;
  organizationUnitId?: string;
  studentCount: number;
  subjectFocus: string[];
  teacherId: string;
};

const workerClassroomSubjects = new Set([
  "science",
  "social_studies",
  "history",
  "geography",
  "english_language_arts",
  "esl",
  "general"
]);

function workerClassroomName(value: unknown): string {
  const name = nonEmptyString(value);

  if (!name || name.length < 2 || name.length > 120) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return name;
}

export function workerClassroomGradeLevel(value: unknown): string {
  const gradeLevel = nonEmptyString(value);

  if (!gradeLevel || gradeLevel.length > 40) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return gradeLevel;
}

function workerClassroomIdentifier(value: unknown): string {
  const identifier = nonEmptyString(value);

  if (!identifier || identifier.length > 160 || !workerPathParamPattern.test(identifier)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return identifier;
}

export function workerClassroomStudentCount(value: unknown): number {
  if (value === undefined) {
    return 0;
  }

  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > 5000
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return value;
}

export function workerClassroomSubjectFocus(value: unknown): string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 8) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const subjects = value.map((item) => {
    const subject = nonEmptyString(item);

    if (!subject || !workerClassroomSubjects.has(subject)) {
      throw new WorkerAuthorizationError(400, "invalid_request_body");
    }

    return subject;
  });

  return Array.from(new Set(subjects));
}

export async function createClassroomInputFromRequest(
  request: Request
): Promise<WorkerCreateClassroomInput> {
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
      key !== "gradeLevel" &&
      key !== "name" &&
      key !== "organizationUnitId" &&
      key !== "studentCount" &&
      key !== "subjectFocus" &&
      key !== "teacherId"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const organizationUnitId = parsed.organizationUnitId === undefined
    ? undefined
    : workerClassroomIdentifier(parsed.organizationUnitId);

  return {
    gradeLevel: workerClassroomGradeLevel(parsed.gradeLevel),
    name: workerClassroomName(parsed.name),
    ...(organizationUnitId ? { organizationUnitId } : {}),
    studentCount: workerClassroomStudentCount(parsed.studentCount),
    subjectFocus: workerClassroomSubjectFocus(parsed.subjectFocus),
    teacherId: workerClassroomIdentifier(parsed.teacherId)
  };
}
