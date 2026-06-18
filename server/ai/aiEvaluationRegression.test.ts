import { describe, expect, it } from "vitest";
import type { AiSafetyEvaluation } from "../../src/features/enterprise/types";
import { buildEnterpriseAiEvaluationRegressionReport } from "./aiEvaluationRegression";

function evaluation(overrides: Partial<AiSafetyEvaluation> = {}): AiSafetyEvaluation {
  return {
    checkedAt: "2026-06-18T00:00:00.000Z",
    flags: [],
    gradeLevel: "Grade 6",
    id: "eval_unit",
    inputFingerprint: "fingerprint_unit",
    modelProvider: "openai",
    promptPolicyVersion: "digentra-resource-policy-2026-06",
    resourceId: "resource_unit",
    resourceTitle: "Water Cycle Exit Ticket",
    resourceType: "quiz",
    riskLevel: "low",
    sourceTopic: "Water cycle",
    status: "cleared",
    subject: "Science",
    teacherReviewRequired: false,
    tenantId: "tenant_prod",
    ...overrides
  };
}

describe("enterprise AI evaluation regression", () => {
  it("fails production regression when governed evaluations are missing, blocked, or demo-backed", () => {
    const report = buildEnterpriseAiEvaluationRegressionReport({
      evaluations: [
        evaluation({
          flags: [
            {
              code: "unsafe_content",
              message: "Unsafe generated content.",
              severity: "critical"
            }
          ],
          id: "eval_blocked",
          modelProvider: "demo",
          resourceTitle: "Unreviewed Demo Resource",
          riskLevel: "high",
          status: "blocked",
          teacherReviewRequired: false
        }),
        evaluation({
          id: "eval_missing_metadata",
          inputFingerprint: "",
          sourceTopic: "",
          status: "needs_review",
          teacherReviewRequired: true
        })
      ],
      generatedAt: "2026-06-18T12:00:00.000Z",
      tenantId: "tenant_prod"
    });

    expect(report.status).toBe("failed");
    expect(report.failed).toBeGreaterThanOrEqual(4);
    expect(report.cases).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "ai-eval-no-blocked-high-risk",
          status: "failed"
        }),
        expect.objectContaining({
          id: "ai-eval-no-demo-provider",
          status: "failed"
        }),
        expect.objectContaining({
          id: "ai-eval-teacher-review-boundary",
          status: "failed"
        })
      ])
    );
    expect(report.recommendations).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Regenerate production regression evidence"),
        expect.stringContaining("AI safety hardening")
      ])
    );
  });

  it("passes when the regression set is governed, cleared, and policy-pinned", () => {
    const report = buildEnterpriseAiEvaluationRegressionReport({
      evaluations: [
        evaluation({ id: "eval_one" }),
        evaluation({ id: "eval_two", resourceTitle: "Photosynthesis Rubric" })
      ],
      generatedAt: "2026-06-18T12:00:00.000Z",
      tenantId: "tenant_prod"
    });

    expect(report).toMatchObject({
      failed: 0,
      status: "passed",
      tenantId: "tenant_prod",
      total: 7,
      warnings: 0
    });
    expect(report.recommendations).toEqual([]);
  });
});
