import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type { Assignment, EnterpriseSnapshot } from "../../src/features/enterprise/types";
import {
  averageAssignmentCompletion,
  buildEnterpriseProgressAnalytics,
  masteryBandForRate,
  roundRate
} from "./enterpriseProgressAnalytics";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function snapshotFixture(): EnterpriseSnapshot {
  return clone(enterpriseSnapshot);
}

describe("enterprise progress analytics", () => {
  it("surfaces a medium risk launch gap when no assignments are visible", () => {
    const snapshot = {
      ...snapshotFixture(),
      assignments: [],
      studentSubmissions: []
    };

    const analytics = buildEnterpriseProgressAnalytics(snapshot);

    expect(analytics.visibleAssignments).toBe(0);
    expect(analytics.riskLevel).toBe("medium");
    expect(analytics.masteryBand).toBe("developing");
    expect(analytics.interventionFlags).toContain(
      "No published assignments are currently visible to students."
    );
  });

  it("marks low completion overdue assignments as high risk", () => {
    const snapshot = snapshotFixture();
    const assignment = {
      ...snapshot.assignments[0],
      dueAt: "2000-01-01T00:00:00.000Z",
      studentCompletionRate: 0.3
    } satisfies Assignment;
    const analytics = buildEnterpriseProgressAnalytics({
      ...snapshot,
      assignments: [assignment],
      studentSubmissions: []
    });

    expect(analytics.visibleAssignments).toBe(1);
    expect(analytics.overdueAssignments).toBe(1);
    expect(analytics.averageCompletionRate).toBe(0.3);
    expect(analytics.riskLevel).toBe("high");
    expect(analytics.interventionFlags).toEqual(
      expect.arrayContaining([
        "Completion is below the intervention threshold.",
        "One or more student-visible assignments are overdue."
      ])
    );
  });

  it("keeps rate helpers bounded and mastery bands deterministic", () => {
    const assignments = [
      { ...snapshotFixture().assignments[0], studentCompletionRate: 0.4 },
      { ...snapshotFixture().assignments[0], studentCompletionRate: 1.8 }
    ] satisfies Assignment[];

    expect(roundRate(0.756)).toBe(0.76);
    expect(averageAssignmentCompletion(assignments)).toBe(0.7);
    expect(masteryBandForRate(0.95, 1)).toBe("advanced");
    expect(masteryBandForRate(0.76, 1)).toBe("secure");
    expect(masteryBandForRate(0.5, 1)).toBe("approaching");
    expect(masteryBandForRate(0.99, 0)).toBe("developing");
  });
});
