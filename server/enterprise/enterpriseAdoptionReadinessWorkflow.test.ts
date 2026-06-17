import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry,
  Assignment,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateStore";
import {
  runEnterpriseAdoptionReadinessHardeningWorkflow,
  runAdoptionReadinessWorkflow,
  type EnterpriseAdoptionReadinessHardeningDependencies,
  type AdoptionReadinessWorkflowDependencies
} from "./enterpriseAdoptionReadinessWorkflow";
import {
  buildEnterpriseLaunchEvidencePacket,
  buildEnterpriseProcurementReadinessPacket,
  buildEnterpriseTrustEvidencePacket
} from "./enterpriseEvidenceBuilders";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function stateWithAdoptionWork(): EnterpriseStateFile {
  const assignment: Assignment = {
    ...clone(enterpriseSnapshot.assignments[0]),
    approvalStatus: "pending",
    deliveryStatus: "not_ready",
    dueAt: "2026-12-01T00:00:00.000Z",
    id: "assignment_adoption_unit",
    resource: undefined,
    studentVisible: false
  };
  const snapshot: EnterpriseSnapshot = {
    ...clone(enterpriseSnapshot),
    assignments: [assignment],
    customerSuccessPlan: {
      ...clone(enterpriseSnapshot.customerSuccessPlan),
      milestones: [
        {
          ...clone(enterpriseSnapshot.customerSuccessPlan.milestones[0]),
          id: "success_launch_gate",
          status: "not_started"
        },
        {
          ...clone(enterpriseSnapshot.customerSuccessPlan.milestones[1]),
          id: "success_teacher_enablement",
          status: "not_started"
        }
      ]
    },
    securityPolicy: {
      ...clone(enterpriseSnapshot.securityPolicy),
      allowStudentSelfAccess: false,
      requireApprovalBeforeSharing: true
    }
  };

  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot,
    updatedAt: "2026-06-14T00:00:00.000Z"
  };
}

describe("enterprise adoption readiness workflow", () => {
  it("coordinates milestones, assignment readiness, publishing, and LMS hardening", async () => {
    let state = stateWithAdoptionWork();
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const publishedAssignmentIds: string[] = [];
    const completedMilestoneIds: string[] = [];
    const dependencies: AdoptionReadinessWorkflowDependencies<typeof actor> = {
      createAuditLogEntry: (
        auditActor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId,
        metadata
      ) => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: ["school_admin"],
        createdAt: "2026-06-14T00:00:00.000Z",
        entityId,
        entityType,
        id: `audit_${entityId}`,
        metadata,
        tenantId: auditActor.tenantId
      }),
      hardenEnterpriseLmsReadiness: async () => ({
        completedChecklistItemIds: ["check_lms"],
        integrationId: "lms_google",
        lmsSyncQueue: {} as never,
        procurementReadiness: {} as never,
        retriedRunIds: ["run_retry"],
        snapshot: state.snapshot,
        syncedAssignmentIds: ["assignment_adoption_unit"],
        trustEvidence: {} as never
      }),
      isConflictError: () => false,
      loadState: async () => clone(state),
      updateAssignmentDelivery: async (input) => {
        publishedAssignmentIds.push(input.assignmentId);
      },
      updateCustomerSuccessMilestone: async (input) => {
        completedMilestoneIds.push(input.id);
        state = {
          ...state,
          snapshot: {
            ...state.snapshot,
            customerSuccessPlan: {
              ...state.snapshot.customerSuccessPlan,
              milestones: state.snapshot.customerSuccessPlan.milestones.map((milestone) =>
                milestone.id === input.id
                  ? { ...milestone, status: input.status, note: input.note }
                  : milestone
              )
            }
          }
        };
      },
      updateState: async (mutator) => {
        state = mutator(state);
        return clone(state);
      },
      updateTenantSecurityPolicy: async (policy) => {
        state = {
          ...state,
          snapshot: {
            ...state.snapshot,
            securityPolicy: {
              ...state.snapshot.securityPolicy,
              ...policy
            }
          }
        };
      }
    };

    const result = await runAdoptionReadinessWorkflow({
      actor,
      dependencies,
      note: "Adoption ready",
      request: {
        acknowledgeCriticalRisks: true,
        acknowledgeWarnings: true,
        completeTeacherEnablement: true,
        publishAssignments: true,
        syncAssignmentsToLms: true
      }
    });

    expect(result.completedMilestoneIds).toEqual([
      "success_launch_gate",
      "success_teacher_enablement"
    ]);
    expect(completedMilestoneIds).toEqual(result.completedMilestoneIds);
    expect(result.publishedAssignmentIds).toEqual(["assignment_adoption_unit"]);
    expect(publishedAssignmentIds).toEqual(["assignment_adoption_unit"]);
    expect(result.skippedAssignmentIds).toEqual([]);
    expect(result.lmsReadiness?.integrationId).toBe("lms_google");
    expect(state.snapshot.securityPolicy.allowStudentSelfAccess).toBe(true);
    expect(state.snapshot.assignments[0]).toMatchObject({
      approvalStatus: "approved",
      resource: {
        id: "assignment_adoption_unit_adoption_resource"
      }
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "assignment.adoption_prepared",
      entityId: "assignment_adoption_unit"
    });
  });

  it("runs top-level adoption hardening with launch approval and evidence packets", async () => {
    let state = stateWithAdoptionWork();
    const actor = {
      id: "admin_unit",
      name: "Aylin Demir",
      tenantId: enterpriseSnapshot.tenant.id
    };
    const launchApprovalResult = {
      launchEvidence: {} as never,
      procurementReadiness: {} as never,
      snapshot: state.snapshot,
      trustEvidence: {} as never
    } as never;
    let launchApprovalNote: string | undefined;
    const dependencies: EnterpriseAdoptionReadinessHardeningDependencies<typeof actor> = {
      buildEnterpriseLaunchEvidencePacket,
      buildEnterpriseProcurementReadinessPacket,
      buildEnterpriseTrustEvidencePacket,
      createAuditLogEntry: (
        auditActor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId,
        metadata
      ) => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: ["school_admin"],
        createdAt: "2026-06-14T00:00:00.000Z",
        entityId,
        entityType,
        id: `audit_${entityId}`,
        metadata,
        tenantId: auditActor.tenantId
      }),
      hardenEnterpriseLaunchApproval: async (input) => {
        launchApprovalNote = input.note;
        return launchApprovalResult;
      },
      hardenEnterpriseLmsReadiness: async () => undefined as never,
      isConflictError: () => false,
      loadState: async () => clone(state),
      updateAssignmentDelivery: async () => undefined,
      updateCustomerSuccessMilestone: async (input) => {
        state = {
          ...state,
          snapshot: {
            ...state.snapshot,
            customerSuccessPlan: {
              ...state.snapshot.customerSuccessPlan,
              milestones: state.snapshot.customerSuccessPlan.milestones.map((milestone) =>
                milestone.id === input.id
                  ? { ...milestone, status: input.status, note: input.note }
                  : milestone
              )
            }
          }
        };
      },
      updateState: async (mutator) => {
        state = mutator(state);
        return clone(state);
      },
      updateTenantSecurityPolicy: async (policy) => {
        state = {
          ...state,
          snapshot: {
            ...state.snapshot,
            securityPolicy: {
              ...state.snapshot.securityPolicy,
              ...policy
            }
          }
        };
      }
    };

    const result = await runEnterpriseAdoptionReadinessHardeningWorkflow({
      actor,
      dependencies,
      request: {
        acknowledgeCriticalRisks: true,
        acknowledgeWarnings: true,
        completeTeacherEnablement: true,
        note: "Adoption top-level note",
        publishAssignments: false,
        syncAssignmentsToLms: false
      }
    });

    expect(launchApprovalNote).toBe("Adoption top-level note");
    expect(result.launchApproval).toBe(launchApprovalResult);
    expect(result.launchEvidence).toBeDefined();
    expect(result.procurementReadiness.tenantId).toBe(enterpriseSnapshot.tenant.id);
    expect(result.trustEvidence.tenantId).toBe(enterpriseSnapshot.tenant.id);
  });
});
