import { describe, expect, it } from "vitest";
import type {
  WorkerStudentAssignment,
  WorkerTemplateAssignmentClassroom
} from "./assignmentWriteModel";
import type { WorkerSessionAuthority } from "./sessionAuthority";
import {
  buildWorkerAdoptionAssignmentResource,
  defaultWorkerAdoptionReadinessNote,
  workerAdoptionAssignmentDueAt,
  workerAdoptionReadinessMilestoneIds,
  workerAdoptionResourceSubject,
  workerAdoptionResourceType,
  workerResourceTypeLabel
} from "./adoptionReadinessRuntimePrimitives";

function authority(): WorkerSessionAuthority {
  return {
    expiresAt: "2026-07-11T17:00:00.000Z",
    externalKey: "session_adoption_001",
    roles: ["school_admin"],
    userExternalKey: "user_admin_001",
    userName: "Ada Admin",
    userUuid: "00000000-0000-4000-8000-000000000001"
  };
}

function assignment(
  overrides: Partial<WorkerStudentAssignment> = {}
): WorkerStudentAssignment {
  return {
    classroomId: "classroom_science_001",
    deliveryReadiness: {},
    deliveryStatus: "not_ready",
    dueAt: "2026-07-12T09:00:00.000Z",
    id: "assignment_photosynthesis_001",
    resourceType: "quiz",
    status: "draft",
    studentCompletionRate: 0,
    studentVisible: false,
    tenantId: "tenant_northview",
    title: "Photosynthesis Check",
    ...overrides
  };
}

function classroom(
  overrides: Partial<WorkerTemplateAssignmentClassroom> = {}
): WorkerTemplateAssignmentClassroom {
  return {
    gradeLevel: "Grade 7",
    id: "classroom_science_001",
    subjectFocus: ["Science"],
    ...overrides
  };
}

describe("adoption readiness runtime primitives", () => {
  it("uses a trimmed explicit note and preserves the established fallback", () => {
    const requestBody = { note: "  District handoff approved.  " };

    expect(defaultWorkerAdoptionReadinessNote({
      authority: authority(),
      requestBody
    })).toBe("District handoff approved.");
    expect(requestBody).toEqual({ note: "  District handoff approved.  " });
    expect(defaultWorkerAdoptionReadinessNote({
      authority: authority(),
      requestBody: { note: "   " }
    })).toBe(
      "Adoption readiness hardened by Ada Admin; launch handoff, teacher enablement, classroom delivery, and LMS readiness were reconciled."
    );
  });

  it("selects the canonical adoption milestones", () => {
    expect([...workerAdoptionReadinessMilestoneIds({})]).toEqual([
      "success_launch_gate",
      "success_teacher_enablement"
    ]);
    expect([
      ...workerAdoptionReadinessMilestoneIds({ completeTeacherEnablement: true })
    ]).toEqual(["success_launch_gate", "success_teacher_enablement"]);
    expect([
      ...workerAdoptionReadinessMilestoneIds({ completeTeacherEnablement: false })
    ]).toEqual(["success_launch_gate"]);
  });

  it("preserves future and equal due dates and extends stale or invalid values", () => {
    const now = new Date("2026-07-11T09:00:00.000Z");

    expect(workerAdoptionAssignmentDueAt({
      assignment: { dueAt: "2026-07-12T09:00:00.000Z" },
      now
    })).toBe("2026-07-12T09:00:00.000Z");
    expect(workerAdoptionAssignmentDueAt({
      assignment: { dueAt: "2026-07-11T09:00:00.000Z" },
      now
    })).toBe("2026-07-11T09:00:00.000Z");
    expect(workerAdoptionAssignmentDueAt({
      assignment: { dueAt: "2026-07-10T09:00:00.000Z" },
      now
    })).toBe("2026-07-18T09:00:00.000Z");
    expect(workerAdoptionAssignmentDueAt({
      assignment: { dueAt: "not-an-iso-date" },
      now
    })).toBe("2026-07-18T09:00:00.000Z");
  });

  it("normalizes resource labels, types, and subjects with canonical fallbacks", () => {
    expect(workerResourceTypeLabel("exit_ticket")).toBe("Exit Ticket");
    expect(workerResourceTypeLabel("__")).toBe("Worksheet");
    expect(workerAdoptionResourceType(assignment({ resourceType: "QUIZ" }))).toBe("quiz");
    expect(workerAdoptionResourceType(assignment({ resourceType: "presentation" }))).toBe(
      "worksheet"
    );
    expect(workerAdoptionResourceType(assignment({ resourceType: "" }))).toBe("worksheet");
    expect(workerAdoptionResourceSubject(classroom({
      subjectFocus: ["English Language Arts"]
    }))).toBe("english_language_arts");
    expect(workerAdoptionResourceSubject(classroom({
      subjectFocus: ["Robotics & Design"]
    }))).toBe("general");
    expect(workerAdoptionResourceSubject(classroom({ subjectFocus: [] }))).toBe("general");
  });

  it("builds the exact deterministic adoption resource and governance payload", () => {
    const resource = buildWorkerAdoptionAssignmentResource({
      assignment: assignment(),
      classroom: classroom(),
      now: "2026-07-11T09:00:00.000Z"
    });

    expect(resource).toEqual({
      answerKey: [],
      createdAt: "2026-07-11T09:00:00.000Z",
      gradeLevel: "Grade 7",
      governance: {
        checkedAt: "2026-07-11T09:00:00.000Z",
        copyrightNotice: "No copyrighted source text was reproduced for this adoption handoff.",
        evaluationId: "assignment_photosynthesis_001_adoption_eval",
        flags: [],
        modelProvider: "digentra-worker-adoption-hardening",
        provenance: {
          inputFingerprint: "assignment_photosynthesis_001_adoption",
          promptPolicyVersion: "digentra-resource-policy-2026-06",
          source: "structured_prompt"
        },
        riskLevel: "low",
        safetyNotice: "Generated classroom material should be reviewed by a teacher before use.",
        status: "cleared",
        teacherReviewRequired: false
      },
      id: "assignment_photosynthesis_001_adoption_resource",
      input: {
        colorMode: "black_white",
        detailLevel: "standard",
        difficulty: "easy",
        gradeLevel: "Grade 7",
        includeAnswerKey: true,
        questionCount: 5,
        resourceType: "quiz",
        subject: "science",
        topic: "Photosynthesis Check",
        visualStyle: "clean"
      },
      questions: [],
      resourceType: "Quiz",
      sections: [
        {
          body: "This quiz was prepared for the enterprise adoption handoff.",
          heading: "Launch Activity"
        }
      ],
      studentInstructions: "Complete the activity and be ready to discuss your answers in class.",
      subject: "science",
      subtitle: "Grade 7 Quiz",
      teacherNote: "Teacher note: Review this launch handoff resource before classroom use.",
      title: "Photosynthesis Check",
      vocabulary: []
    });
  });

  it("builds canonical fallback resource fields when optional inputs are absent", () => {
    const resource = buildWorkerAdoptionAssignmentResource({
      assignment: assignment({ resourceType: undefined }),
      classroom: classroom({ gradeLevel: undefined, subjectFocus: ["   "] }),
      now: "2026-07-11T09:00:00.000Z"
    });

    expect(resource).toMatchObject({
      gradeLevel: "Adult / General",
      input: {
        gradeLevel: "Adult / General",
        resourceType: "worksheet",
        subject: "general"
      },
      resourceType: "Worksheet",
      subject: "general",
      subtitle: "Adult / General Worksheet"
    });
  });

  it("does not mutate assignment or classroom inputs", () => {
    const sourceAssignment = assignment();
    const sourceClassroom = classroom();
    const assignmentBefore = structuredClone(sourceAssignment);
    const classroomBefore = structuredClone(sourceClassroom);

    buildWorkerAdoptionAssignmentResource({
      assignment: sourceAssignment,
      classroom: sourceClassroom,
      now: "2026-07-11T09:00:00.000Z"
    });

    expect(sourceAssignment).toEqual(assignmentBefore);
    expect(sourceClassroom).toEqual(classroomBefore);
  });
});
