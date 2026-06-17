import { describe, expect, it } from "vitest";
import type {
  Assignment,
  ClassroomGroup,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import {
  buildAdoptionAssignmentResource,
  resourceTypeLabel
} from "./enterpriseAdoptionAssignmentResource";

const now = "2026-06-15T11:00:00.000Z";

function assignment(overrides: Partial<Assignment> = {}): Assignment {
  return {
    classroomId: "classroom_unit",
    deliveryReadiness: {
      approvalReady: true,
      blockers: [],
      dueDateReady: true,
      lmsReady: true,
      recommendedActions: [],
      resourceReady: true,
      status: "ready",
      studentVisible: true,
      warnings: []
    },
    deliveryStatus: "ready",
    dueAt: "2026-06-20T00:00:00.000Z",
    id: "assignment_unit",
    resourceType: "exit_ticket",
    status: "assigned",
    studentCompletionRate: 0,
    studentVisible: false,
    tenantId: "tenant_unit",
    title: "Launch Reflection",
    ...overrides
  };
}

function classroom(overrides: Partial<ClassroomGroup> = {}): ClassroomGroup {
  return {
    gradeLevel: "Grade 5",
    id: "classroom_unit",
    name: "Grade 5 History",
    studentCount: 24,
    subjectFocus: ["history"],
    teacherId: "teacher_unit",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function snapshot(classrooms: ClassroomGroup[] = [classroom()]): EnterpriseSnapshot {
  return {
    classrooms
  } as EnterpriseSnapshot;
}

describe("enterprise adoption assignment resource", () => {
  it("labels underscore resource types for teacher-facing resource metadata", () => {
    expect(resourceTypeLabel("exit_ticket")).toBe("Exit Ticket");
    expect(resourceTypeLabel("worksheet")).toBe("Worksheet");
  });

  it("builds a governed classroom resource from assignment and classroom metadata", () => {
    const resource = buildAdoptionAssignmentResource(snapshot(), assignment(), now);

    expect(resource).toMatchObject({
      createdAt: now,
      gradeLevel: "Grade 5",
      id: "assignment_unit_adoption_resource",
      input: {
        colorMode: "black_white",
        gradeLevel: "Grade 5",
        questionCount: 5,
        resourceType: "exit_ticket",
        subject: "history",
        topic: "Launch Reflection"
      },
      resourceType: "Exit Ticket",
      subject: "history",
      subtitle: "Grade 5 Exit Ticket",
      title: "Launch Reflection"
    });
    expect(resource.governance).toMatchObject({
      checkedAt: now,
      evaluationId: "assignment_unit_adoption_eval",
      riskLevel: "low",
      status: "cleared"
    });
    expect(resource.sections[0]?.body).toContain("exit ticket");
  });

  it("falls back to general adult metadata when classroom context is absent", () => {
    const resource = buildAdoptionAssignmentResource(snapshot([]), assignment(), now);

    expect(resource.gradeLevel).toBe("Adult / General");
    expect(resource.subject).toBe("general");
    expect(resource.input.gradeLevel).toBe("Adult / General");
    expect(resource.input.subject).toBe("general");
  });
});
