import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type { AuditLogEntry } from "../../src/features/enterprise/types";
import type { EnterpriseActor } from "./enterpriseActor";

const actor: EnterpriseActor = {
  id: "user_001",
  tenantId: "tenant_northview",
  name: "Avery Coleman",
  email: "avery.coleman@northview.edu",
  roles: ["owner", "school_admin", "curriculum_lead"]
};

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function auditEntry(action: AuditLogEntry["action"], entityId: string): AuditLogEntry {
  return {
    action,
    actorId: actor.id,
    actorName: actor.name,
    actorRoles: actor.roles,
    createdAt: "2026-06-18T00:00:00.000Z",
    entityId,
    entityType: "assignment",
    id: `audit_${action}_${entityId}`,
    metadata: {},
    tenantId: actor.tenantId
  };
}

afterEach(() => {
  vi.doUnmock("./enterpriseStudentSubmissionNormalization");
  vi.doUnmock("./enterpriseAssignmentRubricNormalization");
  vi.doUnmock("./enterpriseAssignmentCreation");
  vi.doUnmock("./enterpriseAssignmentDelivery");
  vi.doUnmock("./enterpriseApprovalWorkflow");
  vi.doUnmock("./enterprisePostgresLearningWrites");
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetModules();
});

describe("enterprise repository assignments PostgreSQL authority", () => {
  it("routes production assignment writes through PostgreSQL authority without mirror fallback", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    vi.resetModules();

    const baseSnapshot = clone(enterpriseSnapshot);
    const mirrorEnterpriseLearningStateToPostgres = vi.fn(async () => undefined);
    const maybeMirrorEnterpriseLearningSnapshotToPostgres = vi.fn(async () => {
      throw new Error("Production assignment writes must not use mirror fallback.");
    });

    const runStudentSubmissionCreationWorkflow = vi.fn(async (input) => {
      expect(input.baseSnapshot).toBe(baseSnapshot);
      expect(input.dependencies.persistStudentSubmissionMutationToPostgres).toBeDefined();
      await input.dependencies.persistStudentSubmissionMutationToPostgres({
        auditLog: [auditEntry("assignment.submission.created", "submission_unit")],
        snapshot: baseSnapshot
      });

      return baseSnapshot;
    });
    const runStudentSubmissionReviewWorkflow = vi.fn(async (input) => {
      expect(input.baseSnapshot).toBe(baseSnapshot);
      expect(input.dependencies.persistStudentSubmissionMutationToPostgres).toBeDefined();
      await input.dependencies.persistStudentSubmissionMutationToPostgres({
        auditLog: [auditEntry("assignment.submission.reviewed", "submission_unit")],
        snapshot: baseSnapshot
      });

      return baseSnapshot;
    });
    const runAssignmentRubricUpsertWorkflow = vi.fn(async (input) => {
      expect(input.baseSnapshot).toBe(baseSnapshot);
      expect(input.dependencies.persistAssignmentRubricMutationToPostgres).toBeDefined();
      await input.dependencies.persistAssignmentRubricMutationToPostgres({
        auditLog: [auditEntry("assignment.rubric.updated", "assignment_unit")],
        snapshot: baseSnapshot
      });

      return baseSnapshot;
    });
    const runDirectAssignmentCreationWorkflow = vi.fn(async (input) => {
      expect(input.baseSnapshot).toBe(baseSnapshot);
      expect(input.dependencies.persistAssignmentCreationToPostgres).toBeDefined();
      await input.dependencies.persistAssignmentCreationToPostgres({
        auditLog: [auditEntry("assignment.created", "assignment_unit")],
        snapshot: baseSnapshot
      });

      return baseSnapshot;
    });
    const runAssignmentDeliveryUpdateWorkflow = vi.fn(async (input) => {
      expect(input.baseSnapshot).toBe(baseSnapshot);
      expect(input.dependencies.persistAssignmentDeliveryMutationToPostgres).toBeDefined();
      await input.dependencies.persistAssignmentDeliveryMutationToPostgres({
        auditLog: [auditEntry("assignment.delivery.updated", "assignment_unit")],
        snapshot: baseSnapshot
      });

      return baseSnapshot;
    });
    const runApprovalSubmissionWorkflow = vi.fn(async (input) => {
      expect(input.baseSnapshot).toBe(baseSnapshot);
      expect(input.dependencies.persistApprovalSubmissionToPostgres).toBeDefined();
      await input.dependencies.persistApprovalSubmissionToPostgres({
        auditLog: [
          auditEntry("review.task.created", "review_task_unit"),
          auditEntry("approval.submitted", "approval_unit")
        ],
        snapshot: baseSnapshot
      });

      return baseSnapshot;
    });

    vi.doMock("./enterpriseStudentSubmissionNormalization", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseStudentSubmissionNormalization")>();

      return {
        ...original,
        runStudentSubmissionCreationWorkflow,
        runStudentSubmissionReviewWorkflow
      };
    });
    vi.doMock("./enterpriseAssignmentRubricNormalization", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseAssignmentRubricNormalization")>();

      return {
        ...original,
        runAssignmentRubricUpsertWorkflow
      };
    });
    vi.doMock("./enterpriseAssignmentCreation", async (importOriginal) => {
      const original = await importOriginal<typeof import("./enterpriseAssignmentCreation")>();

      return {
        ...original,
        runDirectAssignmentCreationWorkflow
      };
    });
    vi.doMock("./enterpriseAssignmentDelivery", async (importOriginal) => {
      const original = await importOriginal<typeof import("./enterpriseAssignmentDelivery")>();

      return {
        ...original,
        runAssignmentDeliveryUpdateWorkflow
      };
    });
    vi.doMock("./enterpriseApprovalWorkflow", async (importOriginal) => {
      const original = await importOriginal<typeof import("./enterpriseApprovalWorkflow")>();

      return {
        ...original,
        runApprovalSubmissionWorkflow
      };
    });
    vi.doMock("./enterprisePostgresLearningWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresLearningWrites")>();

      return {
        ...original,
        maybeMirrorEnterpriseLearningSnapshotToPostgres,
        mirrorEnterpriseLearningStateToPostgres
      };
    });

    const {
      createAssignment,
      createStudentSubmission,
      reviewStudentSubmission,
      submitApprovalRequest,
      updateAssignmentDelivery,
      upsertAssignmentRubric
    } = await import("./enterpriseRepositoryAssignments");

    await expect(
      createStudentSubmission(
        {
          assignmentId: "assignment_unit",
          responseText: "Student answer",
          studentId: "student_unit"
        },
        actor,
        baseSnapshot
      )
    ).resolves.toBe(baseSnapshot);
    await expect(
      reviewStudentSubmission(
        {
          feedback: "Reviewed",
          maxScore: 10,
          returnToStudent: true,
          score: 9,
          submissionId: "submission_unit"
        },
        actor,
        baseSnapshot
      )
    ).resolves.toBe(baseSnapshot);
    await expect(
      upsertAssignmentRubric(
        {
          assignmentId: "assignment_unit",
          criteria: [],
          standardIds: [],
          title: "Rubric"
        },
        actor,
        baseSnapshot
      )
    ).resolves.toBe(baseSnapshot);
    await expect(
      createAssignment(
        {
          classroomId: "classroom_unit",
          dueAt: "2026-06-30T00:00:00.000Z",
          resource: { id: "resource_unit" } as never,
          resourceType: "worksheet",
          title: "Assignment"
        },
        actor,
        baseSnapshot
      )
    ).resolves.toBe(baseSnapshot);
    await expect(
      updateAssignmentDelivery(
        {
          action: "publish",
          assignmentId: "assignment_unit"
        },
        actor,
        baseSnapshot
      )
    ).resolves.toBe(baseSnapshot);
    await expect(
      submitApprovalRequest(
        {
          requestType: "resource",
          resource: { id: "resource_unit" } as never,
          resourceType: "worksheet",
          riskFlags: [],
          subject: "science",
          title: "Approval"
        },
        actor,
        baseSnapshot
      )
    ).resolves.toBe(baseSnapshot);

    expect(runStudentSubmissionCreationWorkflow).toHaveBeenCalledTimes(1);
    expect(runStudentSubmissionReviewWorkflow).toHaveBeenCalledTimes(1);
    expect(runAssignmentRubricUpsertWorkflow).toHaveBeenCalledTimes(1);
    expect(runDirectAssignmentCreationWorkflow).toHaveBeenCalledTimes(1);
    expect(runAssignmentDeliveryUpdateWorkflow).toHaveBeenCalledTimes(1);
    expect(runApprovalSubmissionWorkflow).toHaveBeenCalledTimes(1);
    expect(mirrorEnterpriseLearningStateToPostgres).toHaveBeenCalledTimes(6);
    expect(maybeMirrorEnterpriseLearningSnapshotToPostgres).not.toHaveBeenCalled();
  });
});
