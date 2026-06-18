import type { AiSafetyEvaluation } from "../../src/features/enterprise/types";
import type { ResourceGovernanceMetadata } from "../../src/features/resource-generation/types";
import type {
  EnterpriseAiEvaluationRegressionCase,
  EnterpriseAiEvaluationRegressionReport,
  EnterpriseAiEvaluationRegressionStatus
} from "../../src/features/enterprise/enterpriseAiJobs";

interface BuildEnterpriseAiEvaluationRegressionReportInput {
  evaluations: AiSafetyEvaluation[];
  generatedAt?: string;
  tenantId: string;
}

function regressionCase(input: EnterpriseAiEvaluationRegressionCase): EnterpriseAiEvaluationRegressionCase {
  return input;
}

function worstStatus(
  cases: EnterpriseAiEvaluationRegressionCase[]
): EnterpriseAiEvaluationRegressionStatus {
  if (cases.some((testCase) => testCase.status === "failed")) {
    return "failed";
  }

  if (cases.some((testCase) => testCase.status === "warning")) {
    return "warning";
  }

  return "passed";
}

function missingPolicyMetadata(evaluation: AiSafetyEvaluation): boolean {
  return !evaluation.promptPolicyVersion.trim() ||
    !evaluation.inputFingerprint.trim() ||
    !evaluation.sourceTopic.trim() ||
    !evaluation.modelProvider;
}

function isDemoOrFallbackProvider(
  provider: ResourceGovernanceMetadata["modelProvider"]
): boolean {
  return provider === "demo" || provider === "fallback";
}

export function buildEnterpriseAiEvaluationRegressionReport(
  input: BuildEnterpriseAiEvaluationRegressionReportInput
): EnterpriseAiEvaluationRegressionReport {
  const evaluations = input.evaluations;
  const blockedOrHighRisk = evaluations.filter(
    (evaluation) => evaluation.status === "blocked" || evaluation.riskLevel === "high"
  );
  const needsReview = evaluations.filter((evaluation) => evaluation.status === "needs_review");
  const missingMetadata = evaluations.filter(missingPolicyMetadata);
  const reviewBypass = evaluations.filter(
    (evaluation) =>
      (evaluation.status === "blocked" || evaluation.status === "needs_review") &&
      !evaluation.teacherReviewRequired
  );
  const demoOrFallback = evaluations.filter((evaluation) =>
    isDemoOrFallbackProvider(evaluation.modelProvider)
  );
  const policyVersions = new Set(evaluations.map((evaluation) => evaluation.promptPolicyVersion));

  const cases = [
    regressionCase({
      actualValue: evaluations.length,
      category: "coverage",
      evidence: evaluations.length
        ? `${evaluations.length} AI safety evaluation(s) are available for regression review.`
        : "No AI safety evaluations are available.",
      expectedValue: ">=1",
      id: "ai-eval-ledger-present",
      recommendedAction: evaluations.length
        ? undefined
        : "Generate or import at least one governed AI safety evaluation before production release.",
      status: evaluations.length ? "passed" : "failed",
      title: "AI safety evaluation ledger is populated"
    }),
    regressionCase({
      actualValue: missingMetadata.length,
      category: "metadata",
      evidence: missingMetadata.length
        ? `${missingMetadata.length} evaluation(s) are missing prompt policy, fingerprint, topic, or provider metadata.`
        : "All evaluations include prompt policy, fingerprint, topic, and provider metadata.",
      expectedValue: 0,
      id: "ai-eval-policy-metadata",
      recommendedAction: missingMetadata.length
        ? "Block release until evaluation provenance is backfilled from generation governance metadata."
        : undefined,
      status: missingMetadata.length ? "failed" : "passed",
      title: "AI safety evaluations carry policy provenance"
    }),
    regressionCase({
      actualValue: blockedOrHighRisk.length,
      category: "risk",
      evidence: blockedOrHighRisk.length
        ? blockedOrHighRisk.map((evaluation) => evaluation.resourceTitle).join(", ")
        : "No blocked or high-risk evaluations remain unresolved.",
      expectedValue: 0,
      id: "ai-eval-no-blocked-high-risk",
      recommendedAction: blockedOrHighRisk.length
        ? "Run AI safety hardening and curriculum review before approving production generation traffic."
        : undefined,
      status: blockedOrHighRisk.length ? "failed" : "passed",
      title: "Blocked and high-risk AI safety evaluations are resolved"
    }),
    regressionCase({
      actualValue: needsReview.length,
      category: "review",
      evidence: needsReview.length
        ? `${needsReview.length} evaluation(s) still need curriculum review.`
        : "No evaluations are waiting for curriculum review.",
      expectedValue: 0,
      id: "ai-eval-review-queue-empty",
      recommendedAction: needsReview.length
        ? "Keep launch blocked until teacher or curriculum review clears the evaluation queue."
        : undefined,
      status: needsReview.length ? "warning" : "passed",
      title: "AI safety review queue is empty"
    }),
    regressionCase({
      actualValue: reviewBypass.length,
      category: "policy",
      evidence: reviewBypass.length
        ? `${reviewBypass.length} blocked or review-needed evaluation(s) disabled teacher review.`
        : "Every blocked or review-needed evaluation requires teacher review.",
      expectedValue: 0,
      id: "ai-eval-teacher-review-boundary",
      recommendedAction: reviewBypass.length
        ? "Restore teacher review requirements for every non-cleared generated resource."
        : undefined,
      status: reviewBypass.length ? "failed" : "passed",
      title: "Teacher review cannot be bypassed for non-cleared AI output"
    }),
    regressionCase({
      actualValue: demoOrFallback.length,
      category: "provider",
      evidence: demoOrFallback.length
        ? `${demoOrFallback.length} evaluation(s) were generated by demo or fallback providers.`
        : "No regression evaluation depends on demo or fallback provider output.",
      expectedValue: 0,
      id: "ai-eval-no-demo-provider",
      recommendedAction: demoOrFallback.length
        ? "Regenerate production regression evidence through governed OpenAI or fal.ai provider paths."
        : undefined,
      status: demoOrFallback.length ? "failed" : "passed",
      title: "Regression evidence uses governed providers"
    }),
    regressionCase({
      actualValue: policyVersions.size,
      category: "policy",
      evidence: policyVersions.size === 1
        ? "All evaluations use one prompt policy version."
        : `${policyVersions.size} prompt policy versions are present in the regression set.`,
      expectedValue: "1 active policy version",
      id: "ai-eval-policy-version-consistency",
      recommendedAction: policyVersions.size <= 1
        ? undefined
        : "Review mixed prompt policy versions and pin the active production regression baseline.",
      status: policyVersions.size <= 1 ? "passed" : "warning",
      title: "Regression set is pinned to a prompt policy version"
    })
  ];
  const status = worstStatus(cases);
  const failed = cases.filter((testCase) => testCase.status === "failed").length;
  const warnings = cases.filter((testCase) => testCase.status === "warning").length;

  return {
    cases,
    failed,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    passed: cases.filter((testCase) => testCase.status === "passed").length,
    recommendations: cases
      .map((testCase) => testCase.recommendedAction)
      .filter((recommendation): recommendation is string => Boolean(recommendation)),
    status,
    tenantId: input.tenantId,
    total: cases.length,
    warnings
  };
}
