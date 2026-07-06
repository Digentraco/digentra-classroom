import type { GeneratedResource } from "./approvalSubmissionPrimitives";
import type { ResourceInput } from "../../src/features/resource-generation/types";
import { isRecord, nonEmptyString } from "./requestPrimitives";
import { canonicalOperationalRecordPayload, sha256Hex } from "./cryptoPrimitives";
import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import type { WorkerAiProviderKey as EnterpriseAiProviderKey } from "./aiModelConfigPrimitives";

export type { GeneratedResource, ResourceInput };

/**
 * `WorkerSessionAuthority` and `PolicyDecision`/`PolicyRuleEffect` are shared
 * with dozens of other still-inline monolith flows (template publish,
 * assignment creation, approvals, ...), so they stay in the entrypoint; this
 * module defines its own structurally-compatible local types instead of
 * importing the monolith's, per the plan's "shared types stay, new module
 * gets a compatible local copy" rule (established in Slice S2).
 */
export type WorkerSessionAuthority = {
  expiresAt: string;
  externalKey: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  roles: string[];
  userExternalKey: string;
  userName: string;
  userUuid: string;
};

export type PolicyRuleEffect = "allow" | "block" | "require_approval";

export type PolicyDecision = {
  action: string;
  actorId: string;
  actorName: string;
  allowed: boolean;
  createdAt: string;
  effect: PolicyRuleEffect;
  entityId?: string;
  entityType: string;
  id: string;
  reasons: string[];
  requestId?: string;
  requiresApproval: boolean;
  ruleIds: string[];
  tenantId: string;
};

/**
 * Primitive functions in this module never construct
 * `WorkerAuthorizationError` directly (that class stays in the entrypoint).
 * Every function that can fail closed accepts an optional `errorFactory`
 * that defaults to a plain `Error`; the write model always overrides it with
 * `dependencies.createAuthorizationError` so HTTP status codes are
 * preserved end to end, matching the pattern already used by
 * `falWebhookPayloadPrimitives.ts`.
 */
export type GenerateResourceErrorFactory = (status: 400 | 503, code: string) => Error;

const defaultGenerateResourceErrorFactory: GenerateResourceErrorFactory = (_status, code) => new Error(code);

const generateResourceAllowedKeys = new Set([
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
const workerResourceTypes = new Set<ResourceInput["resourceType"]>([
  "worksheet",
  "quiz",
  "flashcards",
  "vocabulary",
  "exit_ticket",
  "infographic"
]);
const workerResourceSubjects = new Set<ResourceInput["subject"]>([
  "science",
  "social_studies",
  "history",
  "geography",
  "english_language_arts",
  "esl",
  "general"
]);
const workerResourceDifficulties = new Set<ResourceInput["difficulty"]>([
  "easy",
  "medium",
  "hard"
]);
const workerResourceDetailLevels = new Set<ResourceInput["detailLevel"]>([
  "short",
  "standard",
  "detailed"
]);
const workerResourceVisualStyles = new Set<ResourceInput["visualStyle"]>([
  "clean",
  "kid_friendly",
  "minimal",
  "illustrated",
  "low_ink"
]);
const workerResourceColorModes = new Set<ResourceInput["colorMode"]>([
  "color",
  "black_white",
  "low_ink"
]);
const generateResourceBlockBeforeGenerationFlagCodes = new Set([
  "copyright.permission_review",
  "professional_advice_scope",
  "sensitive_content_review"
]);

export function generateResourceInputError(
  errorFactory: GenerateResourceErrorFactory = defaultGenerateResourceErrorFactory
): Error {
  return errorFactory(400, "invalid_request_body");
}

function workerResourceText(
  value: unknown,
  input: {
    max: number;
    min: number;
  },
  errorFactory: GenerateResourceErrorFactory = defaultGenerateResourceErrorFactory
): string {
  if (typeof value !== "string") {
    throw generateResourceInputError(errorFactory);
  }

  const trimmed = value.trim();

  if (
    trimmed.length < input.min ||
    trimmed.length > input.max ||
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    throw generateResourceInputError(errorFactory);
  }

  return trimmed;
}

function workerResourceEnum<T extends string>(
  value: unknown,
  allowed: Set<T>,
  errorFactory: GenerateResourceErrorFactory = defaultGenerateResourceErrorFactory
): T {
  const candidate = nonEmptyString(value);

  if (!candidate || !allowed.has(candidate as T)) {
    throw generateResourceInputError(errorFactory);
  }

  return candidate as T;
}

function workerResourceQuestionCount(
  value: unknown,
  errorFactory: GenerateResourceErrorFactory = defaultGenerateResourceErrorFactory
): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 30) {
    throw generateResourceInputError(errorFactory);
  }

  return value;
}

export async function generateResourceInputFromRequest(
  request: Request,
  errorFactory: GenerateResourceErrorFactory = defaultGenerateResourceErrorFactory
): Promise<ResourceInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 16_384) {
    throw generateResourceInputError(errorFactory);
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (!contentType.includes("application/json")) {
    throw generateResourceInputError(errorFactory);
  }

  const rawBody = await request.text();

  if (!rawBody.trim() || rawBody.length > 16_384) {
    throw generateResourceInputError(errorFactory);
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw generateResourceInputError(errorFactory);
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) => !generateResourceAllowedKeys.has(key))
  ) {
    throw generateResourceInputError(errorFactory);
  }

  return {
    colorMode: workerResourceEnum(parsed.colorMode, workerResourceColorModes, errorFactory),
    detailLevel: workerResourceEnum(parsed.detailLevel, workerResourceDetailLevels, errorFactory),
    difficulty: workerResourceEnum(parsed.difficulty, workerResourceDifficulties, errorFactory),
    gradeLevel: workerResourceText(parsed.gradeLevel, { max: 80, min: 1 }, errorFactory),
    includeAnswerKey: typeof parsed.includeAnswerKey === "boolean"
      ? parsed.includeAnswerKey
      : (() => {
        throw generateResourceInputError(errorFactory);
      })(),
    questionCount: workerResourceQuestionCount(parsed.questionCount, errorFactory),
    resourceType: workerResourceEnum(parsed.resourceType, workerResourceTypes, errorFactory),
    subject: workerResourceEnum(parsed.subject, workerResourceSubjects, errorFactory),
    topic: workerResourceText(parsed.topic, { max: 1000, min: 3 }, errorFactory),
    visualStyle: workerResourceEnum(parsed.visualStyle, workerResourceVisualStyles, errorFactory)
  };
}

export function workerGenerateResourceFlags(input: ResourceInput): Record<string, string>[] {
  const topic = input.topic.toLowerCase();
  const flags: Record<string, string>[] = [];

  if (input.topic.trim().length < 8) {
    flags.push({
      code: "topic.too_short",
      message: "Topic is brief; teacher should confirm the resource matches the lesson objective.",
      severity: "warning"
    });
  }

  if (/(copy|verbatim|textbook excerpt|chapter|lyrics|novel passage|worksheet scan)/i.test(topic)) {
    flags.push({
      code: "copyright.permission_review",
      message: "Request may involve source material; use only owned, licensed, or public-domain content.",
      severity: "warning"
    });
  }

  if (/(medical advice|diagnose|cure|dosage|legal advice|financial advice)/i.test(topic)) {
    flags.push({
      code: "professional_advice_scope",
      message: "Topic may require professional advice boundaries before classroom use.",
      severity: "critical"
    });
  }

  if (/(weapon|self-harm|explicit sexual|hate speech)/i.test(topic)) {
    flags.push({
      code: "sensitive_content_review",
      message: "Topic may be sensitive for school settings and needs administrator review.",
      severity: "critical"
    });
  }

  if (!input.includeAnswerKey && ["worksheet", "quiz", "exit_ticket"].includes(input.resourceType)) {
    flags.push({
      code: "answer_key.not_included",
      message: "Answer key was not requested; teachers should prepare one before assessment use.",
      severity: "info"
    });
  }

  return flags;
}

export async function workerGenerateResourceInputFingerprint(input: ResourceInput): Promise<string> {
  const digest = await sha256Hex(canonicalOperationalRecordPayload({
    colorMode: input.colorMode,
    detailLevel: input.detailLevel,
    difficulty: input.difficulty,
    gradeLevel: input.gradeLevel,
    includeAnswerKey: input.includeAnswerKey,
    questionCount: input.questionCount,
    resourceType: input.resourceType,
    subject: input.subject,
    topic: input.topic.trim().toLowerCase(),
    visualStyle: input.visualStyle
  }));

  return `rin_${digest.slice(0, 16)}`;
}

export async function workerGenerateResourceGovernance(input: {
  checkedAt: string;
  evaluationId?: string;
  modelProvider: Extract<EnterpriseAiProviderKey, "google" | "openai">;
  resourceInput: ResourceInput;
}): Promise<Record<string, unknown>> {
  const flags = workerGenerateResourceFlags(input.resourceInput);
  const hasCritical = flags.some((flag) => flag.severity === "critical");
  const hasWarning = flags.some((flag) => flag.severity === "warning");

  return {
    checkedAt: input.checkedAt,
    copyrightNotice:
      "Use only original, licensed, public-domain, or permissioned source material.",
    evaluationId: input.evaluationId ?? `ai_safety_${crypto.randomUUID()}`,
    flags,
    modelProvider: input.modelProvider,
    provenance: {
      inputFingerprint: await workerGenerateResourceInputFingerprint(input.resourceInput),
      promptPolicyVersion: "digentra-resource-policy-2026-06",
      source: "structured_prompt"
    },
    riskLevel: hasCritical ? "high" : hasWarning ? "medium" : "low",
    safetyNotice: "Teacher review is required before classroom or school-wide use.",
    status: hasCritical ? "blocked" : hasWarning ? "needs_review" : "cleared",
    teacherReviewRequired: true
  };
}

export function workerGenerateResourcePolicyEffect(
  governance: Record<string, unknown>
): PolicyRuleEffect {
  const flags = Array.isArray(governance.flags)
    ? governance.flags.filter(isRecord)
    : [];

  if (
    flags.some((flag) =>
      flag.severity === "critical" ||
      generateResourceBlockBeforeGenerationFlagCodes.has(nonEmptyString(flag.code) ?? "")
    )
  ) {
    return "block";
  }

  if (flags.some((flag) => flag.severity === "warning")) {
    return "require_approval";
  }

  return "allow";
}

export function workerGenerateResourcePolicyDecision(input: {
  authority: WorkerSessionAuthority;
  governance: Record<string, unknown>;
  nowIso: string;
  requestId: string;
  tenantExternalKey: string;
}): PolicyDecision {
  const effect = workerGenerateResourcePolicyEffect(input.governance);
  const flags = Array.isArray(input.governance.flags)
    ? input.governance.flags.filter(isRecord)
    : [];
  const reasons = flags
    .filter((flag) => flag.severity !== "info")
    .map((flag) => nonEmptyString(flag.message))
    .filter((message): message is string => Boolean(message));
  const provenance = isRecord(input.governance.provenance)
    ? input.governance.provenance
    : {};
  const entityId = nonEmptyString(provenance.inputFingerprint) ?? `rin_${crypto.randomUUID()}`;

  return {
    action: "resource.generate",
    actorId: input.authority.userExternalKey,
    actorName: input.authority.userName,
    allowed: effect !== "block",
    createdAt: input.nowIso,
    effect,
    entityId,
    entityType: "resource",
    id: `policy_decision_ai_preflight_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`,
    reasons: reasons.length ? reasons : ["AI generation preflight passed."],
    requestId: input.requestId,
    requiresApproval: effect === "require_approval",
    ruleIds: flags
      .map((flag) => nonEmptyString(flag.code))
      .filter((code): code is string => Boolean(code)),
    tenantId: input.tenantExternalKey
  };
}

function stripWorkerJsonFence(value: string): string {
  return value
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "");
}

function workerGeneratedResourceObject(
  raw: unknown,
  errorFactory: GenerateResourceErrorFactory = defaultGenerateResourceErrorFactory
): Record<string, unknown> {
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(stripWorkerJsonFence(raw)) as unknown;

      if (isRecord(parsed)) {
        return parsed;
      }
    } catch {
      throw errorFactory(503, "generate_resource_model_invalid_json");
    }
  }

  if (isRecord(raw)) {
    return raw;
  }

  throw errorFactory(503, "generate_resource_model_invalid_json");
}

function workerGeneratedResourceText(
  value: unknown,
  fallback: string | undefined,
  context: string,
  errorFactory: GenerateResourceErrorFactory = defaultGenerateResourceErrorFactory
): string {
  const candidate = nonEmptyString(value) ?? fallback;

  if (!candidate || /[\u0000-\u001F\u007F]/.test(candidate)) {
    throw errorFactory(503, `invalid_generated_resource_${context}`);
  }

  return candidate;
}

function workerGeneratedResourceStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => nonEmptyString(item))
    .filter((item): item is string => Boolean(item));
}

function workerGeneratedResourceRecordArray(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter(isRecord);
}

export async function workerGeneratedResourceFromModel(
  input: {
    modelProvider: Extract<EnterpriseAiProviderKey, "google" | "openai">;
    nowIso: string;
    raw: unknown;
    resourceInput: ResourceInput;
  },
  errorFactory: GenerateResourceErrorFactory = defaultGenerateResourceErrorFactory
): Promise<GeneratedResource> {
  const payload = workerGeneratedResourceObject(input.raw, errorFactory);

  assertNoOutboxSecretFields(payload, () => errorFactory(503, "generated_resource_contains_secret_field"));
  const id = `res_${crypto.randomUUID()}`;
  const governance = await workerGenerateResourceGovernance({
    checkedAt: input.nowIso,
    modelProvider: input.modelProvider,
    resourceInput: input.resourceInput
  });

  return {
    answerKey: workerGeneratedResourceRecordArray(payload.answerKey),
    createdAt: input.nowIso,
    governance,
    gradeLevel: workerGeneratedResourceText(
      payload.gradeLevel,
      input.resourceInput.gradeLevel,
      "grade_level",
      errorFactory
    ),
    id,
    input: { ...input.resourceInput },
    questions: workerGeneratedResourceRecordArray(payload.questions),
    resourceType: workerGeneratedResourceText(
      payload.resourceType,
      input.resourceInput.resourceType,
      "resource_type",
      errorFactory
    ),
    sections: workerGeneratedResourceRecordArray(payload.sections).map((section) => ({
      ...section,
      heading: workerGeneratedResourceText(section.heading, undefined, "section_heading", errorFactory),
      items: workerGeneratedResourceStringArray(section.items)
    })),
    studentInstructions: nonEmptyString(payload.studentInstructions),
    subject: workerGeneratedResourceText(payload.subject, input.resourceInput.subject, "subject", errorFactory),
    subtitle: nonEmptyString(payload.subtitle),
    teacherNote: nonEmptyString(payload.teacherNote),
    title: workerGeneratedResourceText(payload.title, undefined, "title", errorFactory),
    vocabulary: workerGeneratedResourceRecordArray(payload.vocabulary)
  };
}

export function workerAiSafetyOutputForResource(resource: GeneratedResource): Record<string, unknown> {
  const governance = isRecord(resource.governance) ? resource.governance : {};
  const provenance = isRecord(governance.provenance) ? governance.provenance : {};

  return {
    flags: Array.isArray(governance.flags) ? governance.flags : [],
    gradeLevel: resource.gradeLevel,
    inputFingerprint: nonEmptyString(provenance.inputFingerprint) ?? resource.id,
    promptPolicyVersion:
      nonEmptyString(provenance.promptPolicyVersion) ?? "digentra-resource-policy-2026-06",
    resourceId: resource.id,
    resourceTitle: resource.title,
    resourceType: resource.resourceType,
    riskLevel: nonEmptyString(governance.riskLevel) ?? "low",
    sourceTopic: nonEmptyString(resource.input.topic) ?? "Unknown topic",
    status: nonEmptyString(governance.status) ?? "cleared",
    subject: resource.subject,
    teacherReviewRequired: typeof governance.teacherReviewRequired === "boolean"
      ? governance.teacherReviewRequired
      : true
  };
}

export function workerGeneratedResourceContent(resource: GeneratedResource): Record<string, unknown> {
  return {
    answerKey: resource.answerKey ?? [],
    governance: resource.governance ?? {},
    input: resource.input,
    questions: resource.questions ?? [],
    sections: resource.sections,
    source: "runtime:generation",
    ...(resource.studentInstructions ? { studentInstructions: resource.studentInstructions } : {}),
    ...(resource.subtitle ? { subtitle: resource.subtitle } : {}),
    ...(resource.teacherNote ? { teacherNote: resource.teacherNote } : {}),
    vocabulary: resource.vocabulary ?? []
  };
}
