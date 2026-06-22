import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  ApprovalRequest,
  AuditLogEntry,
  EnterpriseSnapshot,
  PolicyDecision
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import type { GeneratedResource } from "../../src/features/resource-generation/types";
import {
  applyDirectAssignmentCreationSnapshotPatch,
  buildDirectAssignmentCreationArtifacts,
  directAssignmentCreatedAuditMetadata,
  runDirectAssignmentCreationWorkflow
} from "./enterpriseAssignmentCreation";

function resource(): GeneratedResource {
  return {
    createdAt: "2026-06-15T00:00:00.000Z",
    gradeLevel: "Grade 4",
    id: "resource_unit",
    input: {
      colorMode: "black_white",
      detailLevel: "standard",
      difficulty: "easy",
      gradeLevel: "Grade 4",
      includeAnswerKey: true,
      questionCount: 10,
      resourceType: "worksheet",
      subject: "science",
      topic: "The water cycle",
      visualStyle: "clean"
    },
    questions: [],
    resourceType: "Worksheet",
    sections: [],
    subject: "Science",
    title: "Water Cycle",
    vocabulary: []
  };
}

describe("enterprise direct assignment creation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("builds direct assignment artifacts with readiness and audit metadata", () => {
    const classroom = enterpriseSnapshot.classrooms[0];
    const generatedResource = resource();

    const approval = {
      id: "approval_unit",
      status: "approved",
      tenantId: enterpriseSnapshot.tenant.id
    } as ApprovalRequest;
    const request = {
      approvalId: approval.id,
      classroomId: classroom.id,
      dueAt: "2026-06-30T00:00:00.000Z",
      resource: generatedResource,
      resourceType: "worksheet" as const,
      title: "Water Cycle Practice"
    };
    const artifacts = buildDirectAssignmentCreationArtifacts({
      actor: {
        id: "teacher_unit",
        roles: ["teacher"],
        tenantId: enterpriseSnapshot.tenant.id
      },
      approval,
      assignmentIdFactory: () => "assign_direct",
      classroom,
      deliveryReadinessFactory: (assignment) => ({
        approvalReady: assignment.approvalStatus === "approved",
        blockers: [],
        dueDateReady: true,
        lmsReady: false,
        recommendedActions: [],
        resourceReady: Boolean(assignment.resource),
        status: "delivered",
        studentVisible: true,
        warnings: ["Ready but not published from direct creation"]
      }),
      policyDecisionId: "decision_unit",
      request
    });
    const patched = applyDirectAssignmentCreationSnapshotPatch(
      {
        ...enterpriseSnapshot,
        assignments: []
      } as EnterpriseSnapshot,
      artifacts.assignment
    );

    expect(artifacts.assignment).toMatchObject({
      approvalId: "approval_unit",
      approvalStatus: "approved",
      classroomId: classroom.id,
      deliveryStatus: "ready",
      id: "assign_direct",
      policyDecisionId: "decision_unit",
      studentVisible: false,
      title: "Water Cycle Practice"
    });
    expect(artifacts.assignment.deliveryReadiness).toMatchObject({
      status: "delivered",
      studentVisible: true
    });
    expect(patched.assignments[0]).toBe(artifacts.assignment);
    expect(
      directAssignmentCreatedAuditMetadata({
        approval,
        assignment: artifacts.assignment,
        request
      })
    ).toEqual({
      approvalId: "approval_unit",
      classroomId: classroom.id,
      deliveryStatus: "ready",
      policyDecisionId: "decision_unit",
      resourceId: generatedResource.id,
      resourceType: "worksheet"
    });
  });

  it("runs direct assignment creation workflow with policy and audit dependencies", async () => {
    const classroom = enterpriseSnapshot.classrooms[0];
    const generatedResource = resource();
    const approval = {
      id: "approval_unit",
      resource: generatedResource,
      status: "approved",
      tenantId: enterpriseSnapshot.tenant.id
    } as ApprovalRequest;
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const decision: PolicyDecision = {
      action: "assignment.create",
      actorId: actor.id,
      actorName: actor.name,
      allowed: true,
      createdAt: "2026-06-15T12:00:00.000Z",
      effect: "allow",
      entityId: classroom.id,
      entityType: "classroom",
      id: "decision_assignment_create",
      reasons: [],
      requiresApproval: false,
      ruleIds: [],
      tenantId: actor.tenantId
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...enterpriseSnapshot,
        approvals: [approval],
        assignments: []
      } as EnterpriseSnapshot,
      updatedAt: "2026-06-15T12:00:00.000Z"
    };

    const result = await runDirectAssignmentCreationWorkflow({
      actor,
      dependencies: {
        applyPolicyDecision: async (action, policyActor, context) => {
          expect(action).toBe("assignment.create");
          expect(policyActor).toMatchObject(actor);
          expect(context).toMatchObject({
            approvalStatus: "approved",
            classroomId: classroom.id,
            entityId: classroom.id,
            entityType: "classroom",
            resourceId: generatedResource.id
          });
          return decision;
        },
        assertPolicyAllowed: (policyDecision) => {
          expect(policyDecision).toBe(decision);
        },
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toMatchObject(actor);
          if (tenantId) {
            expect(tenantId).toBe(actor.tenantId);
          }
        },
        assignmentIdFactory: () => "assign_workflow",
        computeAssignmentDeliveryReadiness: (_snapshot, assignment) => ({
          approvalReady: assignment.approvalStatus === "approved",
          blockers: [],
          dueDateReady: true,
          lmsReady: false,
          recommendedActions: [],
          resourceReady: Boolean(assignment.resource),
          status: "ready",
          studentVisible: false,
          warnings: []
        }),
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: "2026-06-15T12:00:00.000Z",
          entityId,
          entityType,
          id: "audit_assignment_created",
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        resourceSafetyRiskForPolicy: () => "low",
        resourceSafetyStatusForPolicy: () => "cleared",
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        approvalId: approval.id,
        classroomId: classroom.id,
        dueAt: "2026-06-30T00:00:00.000Z",
        resource: generatedResource,
        resourceType: "worksheet",
        title: "Water Cycle Practice"
      }
    });

    expect(result.assignments[0]).toMatchObject({
      approvalId: "approval_unit",
      classroomId: classroom.id,
      id: "assign_workflow",
      policyDecisionId: "decision_assignment_create",
      status: "assigned",
      title: "Water Cycle Practice"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "assignment.created",
      entityId: "assign_workflow",
      metadata: {
        approvalId: "approval_unit",
        classroomId: classroom.id,
        deliveryStatus: "ready",
        policyDecisionId: "decision_assignment_create",
        resourceId: generatedResource.id,
        resourceType: "worksheet"
      }
    });
  });

  it("creates assignments from the authoritative snapshot when file state lacks approval", async () => {
    const classroom = enterpriseSnapshot.classrooms[0];
    const generatedResource = resource();
    const approval = {
      id: "approval_authoritative",
      resource: generatedResource,
      status: "approved",
      tenantId: enterpriseSnapshot.tenant.id
    } as ApprovalRequest;
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const decision: PolicyDecision = {
      action: "assignment.create",
      actorId: actor.id,
      actorName: actor.name,
      allowed: true,
      createdAt: "2026-06-15T12:00:00.000Z",
      effect: "allow",
      entityId: classroom.id,
      entityType: "classroom",
      id: "decision_assignment_authoritative",
      reasons: [],
      requiresApproval: false,
      ruleIds: [],
      tenantId: actor.tenantId
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...enterpriseSnapshot,
        approvals: [],
        assignments: [],
        classrooms: [classroom]
      } as EnterpriseSnapshot,
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    const baseSnapshot = {
      ...state.snapshot,
      approvals: [approval],
      classrooms: [classroom]
    } as EnterpriseSnapshot;

    const result = await runDirectAssignmentCreationWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        applyPolicyDecision: async (_action, _policyActor, context) => {
          expect(context).toMatchObject({
            approvalStatus: "approved",
            classroomId: classroom.id,
            resourceId: generatedResource.id
          });
          return decision;
        },
        assertPolicyAllowed: (policyDecision) => {
          expect(policyDecision).toBe(decision);
        },
        assertTenantScoped: () => undefined,
        assignmentIdFactory: () => "assign_authoritative",
        computeAssignmentDeliveryReadiness: (snapshotForReadiness, assignment) => {
          expect(snapshotForReadiness.approvals[0]).toMatchObject({
            id: "approval_authoritative"
          });

          return {
            approvalReady: assignment.approvalStatus === "approved",
            blockers: [],
            dueDateReady: true,
            lmsReady: false,
            recommendedActions: [],
            resourceReady: Boolean(assignment.resource),
            status: "ready",
            studentVisible: false,
            warnings: []
          };
        },
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: "2026-06-15T12:00:00.000Z",
          entityId,
          entityType,
          id: "audit_assignment_authoritative",
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        resourceSafetyRiskForPolicy: () => "low",
        resourceSafetyStatusForPolicy: () => "cleared",
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        approvalId: approval.id,
        classroomId: classroom.id,
        dueAt: "2026-06-30T00:00:00.000Z",
        resource: generatedResource,
        resourceType: "worksheet",
        title: "Authoritative Assignment"
      }
    });

    expect(result.assignments[0]).toMatchObject({
      approvalId: "approval_authoritative",
      approvalStatus: "approved",
      id: "assign_authoritative",
      policyDecisionId: "decision_assignment_authoritative"
    });
    expect(result.approvals[0]).toBe(approval);
    expect(state.snapshot.approvals[0]).toBe(approval);
    expect(state.auditLog[0]).toMatchObject({
      action: "assignment.created",
      metadata: {
        approvalId: "approval_authoritative",
        policyDecisionId: "decision_assignment_authoritative"
      }
    });
  });

  it("rejects malformed assignment creation input before state access", async () => {
    const classroom = enterpriseSnapshot.classrooms[0];
    const generatedResource = resource();
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid assignment input");
    });
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator({
        auditLog: [],
        schemaVersion: 1,
        snapshot: enterpriseSnapshot as EnterpriseSnapshot,
        updatedAt: "2026-06-15T12:00:00.000Z"
      })
    );
    const applyPolicyDecision = vi.fn(async () => ({ allowed: true } as PolicyDecision));

    await expect(
      runDirectAssignmentCreationWorkflow({
        actor,
        dependencies: {
          applyPolicyDecision,
          assertPolicyAllowed: vi.fn(),
          assertTenantScoped: vi.fn(),
          assignmentIdFactory: vi.fn(() => "assign_invalid"),
          computeAssignmentDeliveryReadiness: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          resourceSafetyRiskForPolicy: vi.fn(),
          resourceSafetyStatusForPolicy: vi.fn(),
          updateState
        },
        request: {
          classroomId: classroom.id,
          dueAt: "not-a-date",
          resource: generatedResource,
          resourceType: "worksheet",
          tenantId: "tenant_spoof",
          title: "Water Cycle Practice"
        } as never
      })
    ).rejects.toMatchObject({ status: 400 });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(applyPolicyDecision).not.toHaveBeenCalled();
  });

  it("rejects malformed assignment creation actors before state access or policy work", async () => {
    const classroom = enterpriseSnapshot.classrooms[0];
    const generatedResource = resource();
    const invalidActor = {
      id: "teacher_unit\nspoof",
      roles: ["teacher" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid assignment creation actor");
    });
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator({
        auditLog: [],
        schemaVersion: 1,
        snapshot: enterpriseSnapshot as EnterpriseSnapshot,
        updatedAt: "2026-06-15T12:00:00.000Z"
      })
    );
    const applyPolicyDecision = vi.fn(async () => ({ allowed: true } as PolicyDecision));
    const createAuditLogEntry = vi.fn();
    const persistAssignmentCreationToPostgres = vi.fn(
      async ({
        snapshot
      }: {
        auditLog: AuditLogEntry[];
        snapshot: EnterpriseSnapshot;
      }): Promise<EnterpriseSnapshot> => snapshot
    );

    await expect(
      runDirectAssignmentCreationWorkflow({
        actor: invalidActor,
        dependencies: {
          applyPolicyDecision,
          assertPolicyAllowed: vi.fn(),
          assertTenantScoped: vi.fn(),
          assignmentIdFactory: vi.fn(() => "assign_invalid_actor"),
          computeAssignmentDeliveryReadiness: vi.fn(),
          createAuditLogEntry,
          loadState,
          persistAssignmentCreationToPostgres,
          resourceSafetyRiskForPolicy: vi.fn(),
          resourceSafetyStatusForPolicy: vi.fn(),
          updateState
        },
        request: {
          classroomId: classroom.id,
          dueAt: "2026-06-30T00:00:00.000Z",
          resource: generatedResource,
          resourceType: "worksheet",
          title: "Water Cycle Practice"
        }
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise assignment creation actor is invalid"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(applyPolicyDecision).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(persistAssignmentCreationToPostgres).not.toHaveBeenCalled();
  });

  it("persists production assignment creation through PostgreSQL authority without file state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const classroom = enterpriseSnapshot.classrooms[0];
    const generatedResource = resource();
    const approval = {
      id: "approval_prod",
      resource: generatedResource,
      status: "approved",
      tenantId: enterpriseSnapshot.tenant.id
    } as ApprovalRequest;
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const decision: PolicyDecision = {
      action: "assignment.create",
      actorId: actor.id,
      actorName: actor.name,
      allowed: true,
      createdAt: "2026-06-15T12:00:00.000Z",
      effect: "allow",
      entityId: classroom.id,
      entityType: "classroom",
      id: "decision_assignment_prod",
      reasons: [],
      requiresApproval: false,
      ruleIds: [],
      tenantId: actor.tenantId
    };
    const baseSnapshot = {
      ...enterpriseSnapshot,
      approvals: [approval],
      assignments: []
    } as EnterpriseSnapshot;
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production assignment creation must not load JSON state.");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("Production assignment creation must not mutate JSON state.");
      }
    );
    const persistAssignmentCreationToPostgres = vi.fn(
      async ({
        auditLog,
        snapshot
      }: {
        auditLog: AuditLogEntry[];
        snapshot: EnterpriseSnapshot;
      }): Promise<EnterpriseSnapshot> => {
        expect(auditLog.map((entry) => entry.action)).toEqual(["assignment.created"]);
        expect(snapshot.assignments[0]).toMatchObject({
          id: "assign_prod",
          policyDecisionId: "decision_assignment_prod"
        });
        return snapshot;
      }
    );

    const result = await runDirectAssignmentCreationWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        applyPolicyDecision: vi.fn(async () => decision),
        assertPolicyAllowed: vi.fn(),
        assertTenantScoped: vi.fn(),
        assignmentIdFactory: () => "assign_prod",
        computeAssignmentDeliveryReadiness: (_snapshot, assignment) => ({
          approvalReady: assignment.approvalStatus === "approved",
          blockers: [],
          dueDateReady: true,
          lmsReady: false,
          recommendedActions: [],
          resourceReady: Boolean(assignment.resource),
          status: "ready",
          studentVisible: false,
          warnings: []
        }),
        createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: "2026-06-15T12:00:00.000Z",
          entityId,
          entityType,
          id: "audit_assignment_prod",
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState,
        persistAssignmentCreationToPostgres,
        resourceSafetyRiskForPolicy: () => "low",
        resourceSafetyStatusForPolicy: () => "cleared",
        updateState
      },
      request: {
        approvalId: approval.id,
        classroomId: classroom.id,
        dueAt: "2026-06-30T00:00:00.000Z",
        resource: generatedResource,
        resourceType: "worksheet",
        title: "Water Cycle Practice"
      }
    });

    expect(result.assignments[0]).toMatchObject({
      id: "assign_prod",
      approvalId: "approval_prod"
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistAssignmentCreationToPostgres).toHaveBeenCalledTimes(1);
  });

  it("requires PostgreSQL authority before production assignment creation state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const classroom = enterpriseSnapshot.classrooms[0];
    const generatedResource = resource();
    const actor = {
      id: "teacher_unit",
      name: "Teacher Unit",
      roles: ["teacher" as const],
      tenantId: enterpriseSnapshot.tenant.id
    };
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production assignment creation must not load JSON state.");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("Production assignment creation must not mutate JSON state.");
      }
    );
    const applyPolicyDecision = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      runDirectAssignmentCreationWorkflow({
        actor,
        dependencies: {
          applyPolicyDecision,
          assertPolicyAllowed: vi.fn(),
          assertTenantScoped: vi.fn(),
          assignmentIdFactory: () => "assign_prod",
          computeAssignmentDeliveryReadiness: vi.fn(),
          createAuditLogEntry,
          loadState,
          resourceSafetyRiskForPolicy: vi.fn(),
          resourceSafetyStatusForPolicy: vi.fn(),
          updateState
        },
        request: {
          classroomId: classroom.id,
          dueAt: "2026-06-30T00:00:00.000Z",
          resource: generatedResource,
          resourceType: "worksheet",
          title: "Water Cycle Practice"
        }
      })
    ).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative assignment creation requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(applyPolicyDecision).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });
});
