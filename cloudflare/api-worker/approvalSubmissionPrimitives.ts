import {
  isRecord,
  isoTimestamp,
  nonEmptyString
} from "./requestPrimitives";

export type GeneratedResource = {
  answerKey?: Record<string, unknown>[];
  createdAt: string;
  governance?: Record<string, unknown>;
  gradeLevel: string;
  id: string;
  input: Record<string, unknown>;
  questions?: Record<string, unknown>[];
  resourceType: string;
  sections: Record<string, unknown>[];
  studentInstructions?: string;
  subject: string;
  subtitle?: string;
  teacherNote?: string;
  title: string;
  vocabulary?: Record<string, unknown>[];
};

export type WorkerApprovalSubmissionInput = {
  organizationUnitId?: string;
  requestType: "resource" | "template_version";
  resource: GeneratedResource;
  resourceType: string;
  reviewerNote?: string;
  riskFlags: string[];
  subject: string;
  templateId?: string;
  templateTitle?: string;
  templateVersion?: number;
  templateVersionId?: string;
  title: string;
};

type ApprovalSubmissionPayloadErrorFactory = () => Error;

const approvalSubmissionRequestTypes = new Set<WorkerApprovalSubmissionInput["requestType"]>([
  "resource",
  "template_version"
]);
export const approvalSubmissionResourceTypes = new Set([
  "worksheet",
  "quiz",
  "flashcards",
  "vocabulary",
  "exit_ticket",
  "infographic"
]);
export const approvalSubmissionSubjects = new Set([
  "science",
  "social_studies",
  "history",
  "geography",
  "english_language_arts",
  "esl",
  "general"
]);
export const approvalSubmissionIdPattern = /^[A-Za-z0-9_.:-]{1,160}$/;
export const approvalSubmissionSafeTextPattern =
  /^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]+$/;

const approvalSubmissionBodyKeys = new Set([
  "organizationUnitId",
  "requestType",
  "resource",
  "resourceType",
  "reviewerNote",
  "riskFlags",
  "subject",
  "templateId",
  "templateTitle",
  "templateVersion",
  "templateVersionId",
  "title"
]);
const approvalSubmissionResourceKeys = new Set([
  "answerKey",
  "createdAt",
  "governance",
  "gradeLevel",
  "id",
  "input",
  "questions",
  "resourceType",
  "sections",
  "studentInstructions",
  "subject",
  "subtitle",
  "teacherNote",
  "title",
  "vocabulary"
]);
const approvalSubmissionResourceInputKeys = new Set([
  "colorMode",
  "detailLevel",
  "difficulty",
  "gradeLevel",
  "includeAnswerKey",
  "questionCount",
  "resourceType",
  "subject",
  "topic",
  "visualStyle"
]);
const approvalSubmissionDifficulties = new Set(["easy", "medium", "hard"]);
const approvalSubmissionDetailLevels = new Set(["short", "standard", "detailed"]);
const approvalSubmissionVisualStyles = new Set([
  "clean",
  "kid_friendly",
  "minimal",
  "illustrated",
  "low_ink"
]);
const approvalSubmissionColorModes = new Set(["color", "black_white", "low_ink"]);

function defaultApprovalSubmissionPayloadError(): Error {
  return new Error("invalid_request_body");
}

export function assertApprovalSubmissionKeys(
  value: Record<string, unknown>,
  allowedKeys: ReadonlySet<string>,
  errorFactory: ApprovalSubmissionPayloadErrorFactory = defaultApprovalSubmissionPayloadError
): void {
  if (Object.keys(value).some((key) => !allowedKeys.has(key))) {
    throw errorFactory();
  }
}

export function approvalSubmissionText(
  input: {
    maxLength: number;
    minLength?: number;
    value: unknown;
  },
  errorFactory: ApprovalSubmissionPayloadErrorFactory = defaultApprovalSubmissionPayloadError
): string {
  const value = nonEmptyString(input.value);

  if (
    !value ||
    value.length < (input.minLength ?? 1) ||
    value.length > input.maxLength ||
    !approvalSubmissionSafeTextPattern.test(value)
  ) {
    throw errorFactory();
  }

  return value;
}

export function approvalSubmissionOptionalText(
  value: unknown,
  maxLength: number,
  errorFactory: ApprovalSubmissionPayloadErrorFactory = defaultApprovalSubmissionPayloadError
): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return approvalSubmissionText({ maxLength, value }, errorFactory);
}

export function approvalSubmissionId(
  value: unknown,
  errorFactory: ApprovalSubmissionPayloadErrorFactory = defaultApprovalSubmissionPayloadError
): string {
  const id = approvalSubmissionText({ maxLength: 160, value }, errorFactory);

  if (!approvalSubmissionIdPattern.test(id)) {
    throw errorFactory();
  }

  return id;
}

export function approvalSubmissionOptionalId(
  value: unknown,
  errorFactory: ApprovalSubmissionPayloadErrorFactory = defaultApprovalSubmissionPayloadError
): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return approvalSubmissionId(value, errorFactory);
}

function approvalSubmissionSetValue<T extends string>(
  value: unknown,
  allowed: ReadonlySet<T>,
  errorFactory: ApprovalSubmissionPayloadErrorFactory
): T {
  const candidate = nonEmptyString(value);

  if (!candidate || !allowed.has(candidate as T)) {
    throw errorFactory();
  }

  return candidate as T;
}

function approvalSubmissionRecordArray(
  value: unknown,
  maxItems: number,
  errorFactory: ApprovalSubmissionPayloadErrorFactory
): Record<string, unknown>[] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (!Array.isArray(value) || value.length > maxItems) {
    throw errorFactory();
  }

  return value.map((item) => {
    if (!isRecord(item)) {
      throw errorFactory();
    }

    return item;
  });
}

function approvalSubmissionStringList(
  value: unknown,
  maxItems: number,
  errorFactory: ApprovalSubmissionPayloadErrorFactory
): string[] {
  if (value === undefined || value === null) {
    return [];
  }

  if (!Array.isArray(value) || value.length > maxItems) {
    throw errorFactory();
  }

  return value.map((item) =>
    approvalSubmissionText({
      maxLength: 120,
      value: item
    }, errorFactory)
  );
}

function approvalSubmissionResourceInput(
  value: unknown,
  errorFactory: ApprovalSubmissionPayloadErrorFactory
): Record<string, unknown> {
  if (!isRecord(value)) {
    throw errorFactory();
  }

  assertApprovalSubmissionKeys(value, approvalSubmissionResourceInputKeys, errorFactory);
  const questionCount = value.questionCount;

  if (
    typeof questionCount !== "number" ||
    !Number.isInteger(questionCount) ||
    questionCount < 1 ||
    questionCount > 30 ||
    typeof value.includeAnswerKey !== "boolean"
  ) {
    throw errorFactory();
  }

  return {
    colorMode: approvalSubmissionSetValue(value.colorMode, approvalSubmissionColorModes, errorFactory),
    detailLevel: approvalSubmissionSetValue(value.detailLevel, approvalSubmissionDetailLevels, errorFactory),
    difficulty: approvalSubmissionSetValue(value.difficulty, approvalSubmissionDifficulties, errorFactory),
    gradeLevel: approvalSubmissionText({ maxLength: 80, value: value.gradeLevel }, errorFactory),
    includeAnswerKey: value.includeAnswerKey,
    questionCount,
    resourceType: approvalSubmissionSetValue(value.resourceType, approvalSubmissionResourceTypes, errorFactory),
    subject: approvalSubmissionSetValue(value.subject, approvalSubmissionSubjects, errorFactory),
    topic: approvalSubmissionText({ maxLength: 1000, minLength: 3, value: value.topic }, errorFactory),
    visualStyle: approvalSubmissionSetValue(value.visualStyle, approvalSubmissionVisualStyles, errorFactory)
  };
}

export function approvalSubmissionGeneratedResource(
  value: unknown,
  errorFactory: ApprovalSubmissionPayloadErrorFactory = defaultApprovalSubmissionPayloadError
): GeneratedResource {
  if (!isRecord(value)) {
    throw errorFactory();
  }

  assertApprovalSubmissionKeys(value, approvalSubmissionResourceKeys, errorFactory);
  const createdAt = isoTimestamp(value.createdAt);
  const createdAtMs = createdAt ? Date.parse(createdAt) : NaN;

  if (!createdAt || !Number.isFinite(createdAtMs) || createdAtMs > Date.now() + 300_000) {
    throw errorFactory();
  }

  const input = approvalSubmissionResourceInput(value.input, errorFactory);
  const resourceType = approvalSubmissionSetValue(
    value.resourceType,
    approvalSubmissionResourceTypes,
    errorFactory
  );
  const subject = approvalSubmissionSetValue(
    value.subject,
    approvalSubmissionSubjects,
    errorFactory
  );

  if (input.resourceType !== resourceType || input.subject !== subject) {
    throw errorFactory();
  }

  const governance = value.governance;
  if (governance !== undefined && governance !== null && !isRecord(governance)) {
    throw errorFactory();
  }

  return {
    ...(approvalSubmissionRecordArray(value.answerKey, 80, errorFactory)
      ? { answerKey: approvalSubmissionRecordArray(value.answerKey, 80, errorFactory) }
      : {}),
    createdAt,
    ...(governance ? { governance } : {}),
    gradeLevel: approvalSubmissionText({ maxLength: 80, value: value.gradeLevel }, errorFactory),
    id: approvalSubmissionId(value.id, errorFactory),
    input,
    ...(approvalSubmissionRecordArray(value.questions, 80, errorFactory)
      ? { questions: approvalSubmissionRecordArray(value.questions, 80, errorFactory) }
      : {}),
    resourceType,
    sections: approvalSubmissionRecordArray(value.sections, 100, errorFactory) ?? [],
    ...(approvalSubmissionOptionalText(value.studentInstructions, 2000, errorFactory)
      ? { studentInstructions: approvalSubmissionOptionalText(value.studentInstructions, 2000, errorFactory) }
      : {}),
    subject,
    ...(approvalSubmissionOptionalText(value.subtitle, 180, errorFactory)
      ? { subtitle: approvalSubmissionOptionalText(value.subtitle, 180, errorFactory) }
      : {}),
    ...(approvalSubmissionOptionalText(value.teacherNote, 2000, errorFactory)
      ? { teacherNote: approvalSubmissionOptionalText(value.teacherNote, 2000, errorFactory) }
      : {}),
    title: approvalSubmissionText({ maxLength: 180, value: value.title }, errorFactory),
    ...(approvalSubmissionRecordArray(value.vocabulary, 100, errorFactory)
      ? { vocabulary: approvalSubmissionRecordArray(value.vocabulary, 100, errorFactory) }
      : {})
  };
}

export async function approvalSubmissionInputFromRequest(
  request: Request,
  errorFactory: ApprovalSubmissionPayloadErrorFactory = defaultApprovalSubmissionPayloadError
): Promise<WorkerApprovalSubmissionInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 65_536) {
    throw errorFactory();
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw errorFactory();
  }

  const rawBody = await request.text();

  if (rawBody.length > 65_536) {
    throw errorFactory();
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw errorFactory();
  }

  if (!isRecord(parsed)) {
    throw errorFactory();
  }

  assertApprovalSubmissionKeys(parsed, approvalSubmissionBodyKeys, errorFactory);
  const requestType = parsed.requestType === undefined
    ? "resource"
    : approvalSubmissionSetValue(parsed.requestType, approvalSubmissionRequestTypes, errorFactory);
  const resource = approvalSubmissionGeneratedResource(parsed.resource, errorFactory);
  const resourceType = approvalSubmissionSetValue(
    parsed.resourceType,
    approvalSubmissionResourceTypes,
    errorFactory
  );
  const subject = approvalSubmissionSetValue(parsed.subject, approvalSubmissionSubjects, errorFactory);
  const templateVersion = parsed.templateVersion;

  if (resource.resourceType !== resourceType || resource.subject !== subject) {
    throw errorFactory();
  }

  if (
    templateVersion !== undefined &&
    (typeof templateVersion !== "number" ||
      !Number.isInteger(templateVersion) ||
      templateVersion < 1 ||
      templateVersion > 100_000)
  ) {
    throw errorFactory();
  }

  const organizationUnitId = approvalSubmissionOptionalId(parsed.organizationUnitId, errorFactory);
  const reviewerNote = approvalSubmissionOptionalText(parsed.reviewerNote, 500, errorFactory);
  const templateId = approvalSubmissionOptionalId(parsed.templateId, errorFactory);
  const templateTitle = approvalSubmissionOptionalText(parsed.templateTitle, 120, errorFactory);
  const templateVersionId = approvalSubmissionOptionalId(parsed.templateVersionId, errorFactory);
  const input: WorkerApprovalSubmissionInput = {
    ...(organizationUnitId ? { organizationUnitId } : {}),
    requestType,
    resource,
    resourceType,
    ...(reviewerNote ? { reviewerNote } : {}),
    riskFlags: approvalSubmissionStringList(parsed.riskFlags, 12, errorFactory),
    subject,
    ...(templateId ? { templateId } : {}),
    ...(templateTitle ? { templateTitle } : {}),
    ...(templateVersion ? { templateVersion } : {}),
    ...(templateVersionId ? { templateVersionId } : {}),
    title: approvalSubmissionText({ maxLength: 120, value: parsed.title }, errorFactory)
  };

  if (
    input.requestType === "template_version" &&
    (!input.templateId || !input.templateVersion || !input.templateVersionId)
  ) {
    throw errorFactory();
  }

  return input;
}
