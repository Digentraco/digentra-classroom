import { describe, expect, it } from "vitest";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import {
  averageLocalAssignmentCompletion,
  buildLocalCurriculumCoverageReport,
  buildLocalProgressAnalytics,
  clampLocalCompletionRate,
  localMasteryBandForRate,
  roundLocalRate
} from "./enterpriseLocalLearningAnalytics";
import { enterpriseSnapshot } from "./mockEnterpriseData";

describe("enterprise local learning analytics", () => {
  it("builds progress analytics and curriculum coverage from a normalized snapshot", () => {
    const snapshot = recomputeApprovalQueue(enterpriseSnapshot);
    const progress = buildLocalProgressAnalytics(snapshot);
    const coverage = buildLocalCurriculumCoverageReport(snapshot);

    expect(progress.generatedAt).toEqual(expect.any(String));
    expect(progress.studentSummaries.length).toBeGreaterThan(0);
    expect(progress.classroomSummaries.length).toBeGreaterThan(0);
    expect(progress.subjectSummaries.length).toBeGreaterThan(0);
    expect(progress.standardSummaries.length).toBeGreaterThan(0);
    expect(["low", "medium", "high"]).toContain(progress.riskLevel);
    expect(coverage.coverageRate).toBeGreaterThanOrEqual(0);
    expect(coverage.coverageRate).toBeLessThanOrEqual(1);
    expect(coverage.standards).toBe(enterpriseSnapshot.curriculumStandards.length);
    expect(coverage.subjectSummaries.length).toBeGreaterThan(0);
  });

  it("keeps rate helpers bounded and deterministic", () => {
    expect(clampLocalCompletionRate(undefined)).toBe(0);
    expect(clampLocalCompletionRate(-1)).toBe(0);
    expect(clampLocalCompletionRate(2)).toBe(1);
    expect(roundLocalRate(0.126)).toBe(0.13);
    expect(localMasteryBandForRate(0.95, 2)).toBe("advanced");
    expect(averageLocalAssignmentCompletion([])).toBe(0);
  });
});
