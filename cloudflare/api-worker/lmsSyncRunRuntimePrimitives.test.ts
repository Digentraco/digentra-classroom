import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  WorkerLmsIntegration,
  WorkerStudentAssignment,
  WorkerTemplateAssignmentClassroom
} from "./assignmentWriteModel";
import type { LmsSyncRun } from "./lmsSyncWriteModel";
import type { WorkerSessionAuthority } from "./sessionAuthority";
import {
  applyWorkerRetriedLmsSyncRun,
  assertAssignmentLmsSyncActorScope,
  assignmentLmsSyncedAuditMetadata,
  assignmentLmsSyncRetryAuditMetadata,
  createWorkerAssignmentLmsSyncRun,
  defaultWorkerLmsReadinessNote,
  lmsReadinessHardenedAuditMetadata
} from "./lmsSyncRunRuntimePrimitives";

function authority(overrides: Partial<WorkerSessionAuthority> = {}): WorkerSessionAuthority {
  return {
    expiresAt: "2026-07-11T18:00:00.000Z",
    externalKey: "session_lms_001",
    roles: ["teacher"],
    userExternalKey: "teacher_ada",
    userName: "Ada Teacher",
    userUuid: "00000000-0000-4000-8000-000000000001",
    ...overrides
  };
}

function classroom(
  overrides: Partial<WorkerTemplateAssignmentClassroom> = {}
): WorkerTemplateAssignmentClassroom {
  return {
    id: "classroom_science_001",
    name: "Science 7A",
    teacherExternalKey: "teacher_ada",
    ...overrides
  };
}

function assignment(
  overrides: Partial<WorkerStudentAssignment> = {}
): WorkerStudentAssignment {
  return {
    classroomId: "classroom_science_001",
    deliveryReadiness: {},
    deliveryStatus: "ready",
    dueAt: "2026-07-18T09:00:00.000Z",
    id: "assignment_photosynthesis_001",
    resourceType: "quiz",
    status: "assigned",
    studentCompletionRate: 0,
    studentVisible: false,
    tenantId: "tenant_northview",
    title: "Photosynthesis Check",
    ...overrides
  };
}

function integration(overrides: Partial<WorkerLmsIntegration> = {}): WorkerLmsIntegration {
  return {
    id: "integration_canvas_001",
    name: "Canvas",
    providerKey: "canvas",
    status: "connected",
    ...overrides
  };
}

function syncRun(overrides: Partial<LmsSyncRun> = {}): LmsSyncRun {
  return {
    assignmentId: "assignment_old_001",
    assignmentTitle: "Old Assignment",
    attempt: 2,
    classroomId: "classroom_science_001",
    classroomName: "Science 7A",
    errorMessage: "provider timeout",
    id: "lms_run_retry_001",
    integrationId: "integration_old_001",
    integrationName: "Old LMS",
    maxAttempts: 3,
    nextRetryAt: "2026-07-11T09:05:00.000Z",
    queuedAt: "2026-07-11T09:00:00.000Z",
    status: "failed",
    tenantId: "tenant_northview",
    ...overrides
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("LMS sync run runtime primitives", () => {
  it("allows every tenant-wide role and the classroom teacher", () => {
    for (const role of ["owner", "school_admin", "curriculum_lead"]) {
      expect(() => assertAssignmentLmsSyncActorScope({
        authority: authority({ roles: [role] }),
        classroom: classroom({ teacherExternalKey: "another_teacher" })
      })).not.toThrow();
    }

    expect(() => assertAssignmentLmsSyncActorScope({
      authority: authority(),
      classroom: classroom()
    })).not.toThrow();
  });

  it("rejects a teacher outside the assignment classroom", () => {
    expect(() => assertAssignmentLmsSyncActorScope({
      authority: authority({ userExternalKey: "teacher_outside" }),
      classroom: classroom()
    })).toThrowError(expect.objectContaining({
      code: "teacher_assignment_scope_denied",
      status: 403
    }));
  });

  it("builds the exact first-attempt sync run with a controlled UUID suffix", () => {
    vi.spyOn(crypto, "randomUUID").mockReturnValue(
      "123e4567-e89b-12d3-a456-426614174000"
    );

    expect(createWorkerAssignmentLmsSyncRun({
      assignment: assignment(),
      authority: authority(),
      classroom: classroom(),
      externalUrl: "https://canvas.example/courses/7/assignments/1",
      integration: integration(),
      now: "2026-07-11T09:00:00.000Z",
      tenantExternalKey: "tenant_northview"
    })).toEqual({
      assignmentId: "assignment_photosynthesis_001",
      assignmentTitle: "Photosynthesis Check",
      attempt: 1,
      classroomId: "classroom_science_001",
      classroomName: "Science 7A",
      completedAt: "2026-07-11T09:00:00.000Z",
      externalUrl: "https://canvas.example/courses/7/assignments/1",
      id: `lms_run_assignment_photosynthesis_001_${Date.parse(
        "2026-07-11T09:00:00.000Z"
      )}_123e4567`,
      integrationId: "integration_canvas_001",
      integrationName: "Canvas",
      maxAttempts: 3,
      queuedAt: "2026-07-11T09:00:00.000Z",
      startedAt: "2026-07-11T09:00:00.000Z",
      status: "synced",
      tenantId: "tenant_northview",
      triggeredById: "teacher_ada",
      triggeredByName: "Ada Teacher"
    });
  });

  it("projects a retry without stale failure fields or source mutation", () => {
    const source = syncRun();
    const before = structuredClone(source);

    expect(applyWorkerRetriedLmsSyncRun({
      assignment: assignment(),
      authority: authority(),
      externalUrl: "https://canvas.example/courses/7/assignments/1",
      integration: integration(),
      now: "2026-07-11T09:10:00.000Z",
      run: source
    })).toEqual({
      assignmentId: "assignment_photosynthesis_001",
      assignmentTitle: "Photosynthesis Check",
      attempt: 3,
      classroomId: "classroom_science_001",
      classroomName: "Science 7A",
      completedAt: "2026-07-11T09:10:00.000Z",
      externalUrl: "https://canvas.example/courses/7/assignments/1",
      id: "lms_run_retry_001",
      integrationId: "integration_canvas_001",
      integrationName: "Canvas",
      maxAttempts: 3,
      queuedAt: "2026-07-11T09:00:00.000Z",
      startedAt: "2026-07-11T09:10:00.000Z",
      status: "synced",
      tenantId: "tenant_northview",
      triggeredById: "teacher_ada",
      triggeredByName: "Ada Teacher"
    });
    expect(source).toEqual(before);
  });

  it("builds exact sync and retry audit metadata", () => {
    expect(assignmentLmsSyncedAuditMetadata({
      externalUrl: "https://canvas.example/courses/7/assignments/1",
      integration: integration()
    })).toEqual({
      integrationId: "integration_canvas_001",
      integrationName: "Canvas",
      lmsExternalUrl: "https://canvas.example/courses/7/assignments/1"
    });
    expect(assignmentLmsSyncRetryAuditMetadata({
      integration: integration(),
      nextAttempt: 3,
      runId: "lms_run_retry_001"
    })).toEqual({
      attempt: 3,
      integrationId: "integration_canvas_001",
      integrationName: "Canvas",
      runId: "lms_run_retry_001"
    });
  });

  it("builds the established readiness note", () => {
    expect(defaultWorkerLmsReadinessNote(authority())).toBe(
      "LMS readiness hardened by Ada Teacher; retryable sync issues and ready classroom assignments were reconciled."
    );
  });

  it("builds exact LMS readiness audit metadata", () => {
    expect(lmsReadinessHardenedAuditMetadata({
      completedChecklistItemIds: ["check_1", "check_2"],
      integration: integration(),
      note: "District LMS handoff verified.",
      retriedRunIds: ["run_1"],
      syncedAssignmentIds: ["assignment_1", "assignment_2", "assignment_3"]
    })).toEqual({
      completedChecklistItems: 2,
      integrationId: "integration_canvas_001",
      integrationName: "Canvas",
      note: "District LMS handoff verified.",
      retriedRuns: 1,
      syncedAssignments: 3
    });
  });
});
