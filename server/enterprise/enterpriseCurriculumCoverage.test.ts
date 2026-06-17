import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  Assignment,
  CurriculumStandard,
  EnterpriseSnapshot,
  StudentSubmission
} from "../../src/features/enterprise/types";
import { buildCurriculumCoverageReport } from "./enterpriseCurriculumCoverage";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function snapshotFixture(): EnterpriseSnapshot {
  return clone(enterpriseSnapshot);
}

describe("enterprise curriculum coverage", () => {
  it("separates covered, assessed, gap, and needs-evidence standards", () => {
    const snapshot = snapshotFixture();
    const standards = snapshot.curriculumStandards.slice(0, 3) as [
      CurriculumStandard,
      CurriculumStandard,
      CurriculumStandard
    ];
    const assignment = {
      ...snapshot.assignments[0],
      standardIds: [standards[0].id, standards[1].id]
    } satisfies Assignment;
    const submission = {
      ...snapshot.studentSubmissions[0],
      assignmentId: assignment.id,
      status: "reviewed",
      score: 4,
      maxScore: 5,
      rubricScores: [
        {
          criterionId: "crit_unit_coverage",
          label: "Unit coverage",
          score: 4,
          maxScore: 5,
          standardIds: [standards[0].id]
        }
      ]
    } satisfies StudentSubmission;

    const report = buildCurriculumCoverageReport({
      ...snapshot,
      assignments: [assignment],
      curriculumStandards: standards,
      studentSubmissions: [submission]
    });

    expect(report.standards).toBe(3);
    expect(report.coveredStandards).toBe(2);
    expect(report.assessedStandards).toBe(1);
    expect(report.coverageRate).toBe(0.67);
    expect(report.masteryRate).toBe(0.8);
    expect(report.gapStandards.map((standard) => standard.id)).toEqual([standards[2].id]);
    expect(report.needsEvidenceStandards.map((standard) => standard.id)).toEqual([
      standards[1].id
    ]);
  });
});
