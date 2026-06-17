import {
  GeneratedResource,
  ResourceGovernanceFlag,
  ResourceGovernanceMetadata,
  ResourceInput
} from "./types";
import { createId } from "@/utils/id";

const promptPolicyVersion = "digentra-resource-policy-2026-06";

function fingerprintInput(input: ResourceInput): string {
  const value = JSON.stringify({
    resourceType: input.resourceType,
    subject: input.subject,
    gradeLevel: input.gradeLevel,
    difficulty: input.difficulty,
    detailLevel: input.detailLevel,
    questionCount: input.questionCount,
    includeAnswerKey: input.includeAnswerKey,
    visualStyle: input.visualStyle,
    colorMode: input.colorMode,
    topic: input.topic.trim().toLowerCase()
  });
  let hash = 0;

  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }

  return `rin_${hash.toString(16).padStart(8, "0")}`;
}

function flagForTopic(input: ResourceInput): ResourceGovernanceFlag[] {
  const topic = input.topic.toLowerCase();
  const flags: ResourceGovernanceFlag[] = [];

  if (input.topic.trim().length < 8) {
    flags.push({
      code: "topic.too_short",
      severity: "warning",
      message: "Topic is brief; teacher should confirm the resource matches the lesson objective."
    });
  }

  if (/(copy|verbatim|textbook excerpt|chapter|lyrics|novel passage|worksheet scan)/i.test(topic)) {
    flags.push({
      code: "copyright.permission_review",
      severity: "warning",
      message: "Request may involve source material; use only owned, licensed, or public-domain content."
    });
  }

  if (/(medical advice|diagnose|cure|dosage|legal advice|financial advice)/i.test(topic)) {
    flags.push({
      code: "professional_advice_scope",
      severity: "critical",
      message: "Topic may require professional advice boundaries before classroom use."
    });
  }

  if (/(weapon|self-harm|explicit sexual|hate speech)/i.test(topic)) {
    flags.push({
      code: "sensitive_content_review",
      severity: "critical",
      message: "Topic may be sensitive for school settings and needs administrator review."
    });
  }

  if (!input.includeAnswerKey && ["worksheet", "quiz", "exit_ticket"].includes(input.resourceType)) {
    flags.push({
      code: "answer_key.not_included",
      severity: "info",
      message: "Answer key was not requested; teachers should prepare one before assessment use."
    });
  }

  return flags;
}

export function evaluateGeneratedResourceGovernance(
  input: ResourceInput,
  options?: {
    modelProvider?: ResourceGovernanceMetadata["modelProvider"];
    evaluationId?: string;
    checkedAt?: string;
  }
): ResourceGovernanceMetadata {
  const flags = flagForTopic(input);
  const hasCritical = flags.some((flag) => flag.severity === "critical");
  const hasWarning = flags.some((flag) => flag.severity === "warning");
  const riskLevel = hasCritical ? "high" : hasWarning ? "medium" : "low";

  return {
    evaluationId: options?.evaluationId ?? createId(),
    status: hasCritical ? "blocked" : hasWarning ? "needs_review" : "cleared",
    riskLevel,
    checkedAt: options?.checkedAt ?? new Date().toISOString(),
    modelProvider: options?.modelProvider ?? "fallback",
    teacherReviewRequired: true,
    flags,
    provenance: {
      promptPolicyVersion,
      source: "structured_prompt",
      inputFingerprint: fingerprintInput(input)
    },
    safetyNotice: "Teacher review is required before classroom or school-wide use.",
    copyrightNotice:
      "Use only original, licensed, public-domain, or permissioned source material."
  };
}

export function attachResourceGovernance(
  resource: GeneratedResource,
  options?: {
    modelProvider?: ResourceGovernanceMetadata["modelProvider"];
    evaluationId?: string;
    checkedAt?: string;
  }
): GeneratedResource {
  return {
    ...resource,
    governance: evaluateGeneratedResourceGovernance(resource.input, options)
  };
}
