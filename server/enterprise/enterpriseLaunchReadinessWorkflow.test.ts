import { describe, expect, it } from "vitest";
import type {
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterpriseLaunchReadinessResult,
  LaunchEvidencePacket
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  defaultLaunchReadinessNote,
  runEnterpriseLaunchApprovalHardeningWorkflow,
  runEnterpriseLaunchReadinessHardening,
  selectActiveReviewTaskIdsForPendingApprovals
} from "./enterpriseLaunchReadinessWorkflow";

const NOW = "2026-06-15T12:00:00.000Z";

function workflowState(): EnterpriseStateFile {
  return {
    schemaVersion: 1,
    updatedAt: NOW,
    auditLog: [],
    snapshot: {
      tenant: {
        id: "tenant_unit",
        plan: "enterprise",
        billingStatus: "trialing",
        seatLimit: 25,
        studentLimit: 500,
        renewalAt: "2027-06-15T12:00:00.000Z"
      },
      implementationChecklist: [
        {
          id: "step_required",
          required: true,
          status: "blocked"
        },
        {
          id: "step_optional",
          required: false,
          status: "blocked"
        }
      ],
      approvals: [
        {
          id: "approval_pending",
          requestType: "resource",
          riskFlags: [],
          status: "pending",
          submittedAt: NOW,
          title: "Pending Approval"
        },
        {
          id: "approval_done",
          requestType: "resource",
          riskFlags: [],
          status: "approved",
          submittedAt: NOW,
          title: "Done Approval"
        }
      ],
      reviewTasks: [
        {
          id: "task_pending",
          approvalId: "approval_pending",
          status: "open"
        },
        {
          id: "task_blocked",
          approvalId: "approval_pending",
          status: "blocked"
        },
        {
          id: "task_done",
          approvalId: "approval_done",
          status: "open"
        }
      ]
    } as unknown as EnterpriseSnapshot
  };
}

describe("enterprise launch readiness workflow", () => {
  it("selects active review tasks only for pending approvals", () => {
    expect(selectActiveReviewTaskIdsForPendingApprovals(workflowState().snapshot)).toEqual([
      "task_pending"
    ]);
  });

  it("orchestrates prerequisite hardening, checklist completion, approvals, and billing", async () => {
    const calls: string[] = [];
    let state = workflowState();
    const actor = {
      id: "admin_unit",
      tenantId: "tenant_unit",
      name: "Admin Unit",
      email: "admin@example.edu"
    };
    const result = await runEnterpriseLaunchReadinessHardening({
      actor,
      request: {},
      dependencies: {
        assertTenantScoped: (_actor, tenantId) => {
          calls.push(`assert:${tenantId}`);
        },
        buildEnterpriseProcurementReadinessPacket: () =>
          ({ status: "ready" }) as unknown as EnterpriseProcurementReadinessPacket,
        buildEnterpriseTrustEvidencePacket: () =>
          ({ status: "ready" }) as unknown as EnterpriseTrustEvidencePacket,
        hardenEnterpriseAccessReviewReadiness: async () => {
          calls.push("access_review");
        },
        hardenEnterpriseAiSafetyReadiness: async () => {
          calls.push("ai_safety");
        },
        hardenEnterpriseDataGovernanceReadiness: async () => {
          calls.push("data_governance");
        },
        hardenEnterpriseIdpDirectoryReadiness: async () => {
          calls.push("idp");
        },
        hardenEnterprisePolicyReadiness: async () => {
          calls.push("policy");
        },
        hardenEnterpriseSsoReadiness: async () => {
          calls.push("sso");
        },
        loadState: async () => state,
        setApprovalStatus: async (approvalId, status) => {
          calls.push(`approval:${approvalId}:${status}`);
          state = {
            ...state,
            snapshot: {
              ...state.snapshot,
              approvals: state.snapshot.approvals.map((approval) =>
                approval.id === approvalId ? { ...approval, status } : approval
              ),
              reviewTasks: state.snapshot.reviewTasks.map((task) =>
                task.approvalId === approvalId ? { ...task, status: "completed" } : task
              )
            }
          };
          return state.snapshot;
        },
        updateImplementationChecklistItem: async (input) => {
          calls.push(`checklist:${input.id}:${input.status}`);
          state = {
            ...state,
            snapshot: {
              ...state.snapshot,
              implementationChecklist: state.snapshot.implementationChecklist.map((item) =>
                item.id === input.id ? { ...item, status: input.status } : item
              )
            }
          };
          return state.snapshot;
        },
        updateTenantPlan: async (input) => {
          calls.push(`billing:${input.billingStatus}:${input.billingEmail}`);
          state = {
            ...state,
            snapshot: {
              ...state.snapshot,
              tenant: {
                ...state.snapshot.tenant,
                ...input
              }
            }
          };
          return state.snapshot;
        }
      }
    });

    expect(calls).toEqual([
      "sso",
      "idp",
      "access_review",
      "data_governance",
      "policy",
      "ai_safety",
      "assert:tenant_unit",
      "checklist:step_required:completed",
      "approval:approval_pending:approved",
      "billing:active:admin@example.edu"
    ]);
    expect(result.completedChecklistItemIds).toEqual(["step_required"]);
    expect(result.approvedApprovalIds).toEqual(["approval_pending"]);
    expect(result.completedReviewTaskIds).toEqual(["task_pending"]);
    expect(result.billingActivated).toBe(true);
    expect(result.snapshot.tenant.billingStatus).toBe("active");
  });

  it("hardens launch readiness from the authoritative base snapshot when file state is stale", async () => {
    const staleState = workflowState();
    staleState.snapshot = {
      ...staleState.snapshot,
      approvals: [],
      implementationChecklist: [],
      reviewTasks: [],
      tenant: {
        ...staleState.snapshot.tenant,
        billingStatus: "active"
      }
    } as EnterpriseSnapshot;
    let workflowSnapshot = workflowState().snapshot;
    const seenBaseSnapshots: EnterpriseSnapshot[] = [];
    const actor = {
      id: "admin_unit",
      tenantId: "tenant_unit",
      name: "Admin Unit",
      email: "admin@example.edu"
    };

    const result = await runEnterpriseLaunchReadinessHardening({
      actor,
      baseSnapshot: workflowSnapshot,
      request: {},
      dependencies: {
        assertTenantScoped: (_actor, tenantId) => {
          expect(tenantId).toBe("tenant_unit");
        },
        buildEnterpriseProcurementReadinessPacket: () =>
          ({ status: "ready" }) as unknown as EnterpriseProcurementReadinessPacket,
        buildEnterpriseTrustEvidencePacket: () =>
          ({ status: "ready" }) as unknown as EnterpriseTrustEvidencePacket,
        hardenEnterpriseAccessReviewReadiness: async (_input, _actor, baseSnapshot) => {
          seenBaseSnapshots.push(baseSnapshot as EnterpriseSnapshot);
          return workflowSnapshot;
        },
        hardenEnterpriseAiSafetyReadiness: async (_input, _actor, baseSnapshot) => {
          seenBaseSnapshots.push(baseSnapshot as EnterpriseSnapshot);
          return workflowSnapshot;
        },
        hardenEnterpriseDataGovernanceReadiness: async (_input, _actor, baseSnapshot) => {
          seenBaseSnapshots.push(baseSnapshot as EnterpriseSnapshot);
          return workflowSnapshot;
        },
        hardenEnterpriseIdpDirectoryReadiness: async (_input, _actor, baseSnapshot) => {
          seenBaseSnapshots.push(baseSnapshot as EnterpriseSnapshot);
          return workflowSnapshot;
        },
        hardenEnterprisePolicyReadiness: async (_input, _actor, baseSnapshot) => {
          seenBaseSnapshots.push(baseSnapshot as EnterpriseSnapshot);
          return workflowSnapshot;
        },
        hardenEnterpriseSsoReadiness: async (_input, _actor, baseSnapshot) => {
          seenBaseSnapshots.push(baseSnapshot as EnterpriseSnapshot);
          return workflowSnapshot;
        },
        loadState: async () => staleState,
        setApprovalStatus: async (approvalId, status, _actor, baseSnapshot) => {
          seenBaseSnapshots.push(baseSnapshot as EnterpriseSnapshot);
          workflowSnapshot = {
            ...workflowSnapshot,
            approvals: workflowSnapshot.approvals.map((approval) =>
              approval.id === approvalId ? { ...approval, status } : approval
            ),
            reviewTasks: workflowSnapshot.reviewTasks.map((task) =>
              task.approvalId === approvalId ? { ...task, status: "completed" } : task
            )
          };
          return workflowSnapshot;
        },
        updateImplementationChecklistItem: async (input, _actor, baseSnapshot) => {
          seenBaseSnapshots.push(baseSnapshot as EnterpriseSnapshot);
          workflowSnapshot = {
            ...workflowSnapshot,
            implementationChecklist: workflowSnapshot.implementationChecklist.map((item) =>
              item.id === input.id ? { ...item, status: input.status } : item
            )
          };
          return workflowSnapshot;
        },
        updateTenantPlan: async (input, _actor, baseSnapshot) => {
          seenBaseSnapshots.push(baseSnapshot as EnterpriseSnapshot);
          workflowSnapshot = {
            ...workflowSnapshot,
            tenant: {
              ...workflowSnapshot.tenant,
              ...input
            }
          };
          return workflowSnapshot;
        }
      }
    });

    expect(result.completedChecklistItemIds).toEqual(["step_required"]);
    expect(result.approvedApprovalIds).toEqual(["approval_pending"]);
    expect(result.completedReviewTaskIds).toEqual(["task_pending"]);
    expect(result.billingActivated).toBe(true);
    expect(result.snapshot.implementationChecklist).toEqual([
      expect.objectContaining({
        id: "step_required",
        status: "completed"
      }),
      expect.objectContaining({
        id: "step_optional",
        status: "blocked"
      })
    ]);
    expect(result.snapshot.tenant.billingStatus).toBe("active");
    expect(seenBaseSnapshots.length).toBeGreaterThan(6);
    expect(seenBaseSnapshots.every((snapshot) => snapshot.tenant.id === "tenant_unit")).toBe(true);
  });

  it("uses a stable default hardening note", () => {
    expect(defaultLaunchReadinessNote({ id: "admin", tenantId: "tenant", name: "Admin Unit" })).toContain(
      "Launch readiness hardened by Admin Unit"
    );
  });

  it("hardens launch approval through readiness, tenant activation, and owner sign-off", async () => {
    const calls: string[] = [];
    let state = workflowState();
    let signedOff = false;
    const actor = {
      id: "admin_unit",
      tenantId: "tenant_unit",
      name: "Admin Unit",
      email: "admin@example.edu"
    };
    const readinessResult: HardenEnterpriseLaunchReadinessResult = {
      snapshot: state.snapshot,
      approvedApprovalIds: ["approval_pending"],
      billingActivated: true,
      completedChecklistItemIds: ["step_required"],
      completedReviewTaskIds: ["task_pending"],
      procurementReadiness: { status: "ready" } as unknown as EnterpriseProcurementReadinessPacket,
      trustEvidence: { status: "ready" } as unknown as EnterpriseTrustEvidencePacket
    };
    const launchEvidence = (): LaunchEvidencePacket =>
      ({
        ownerSignOff: {
          status: signedOff ? "signed_off" : "ready"
        }
      }) as unknown as LaunchEvidencePacket;

    const result = await runEnterpriseLaunchApprovalHardeningWorkflow({
      actor,
      dependencies: {
        activateTenantLaunch: async (_actor, request) => {
          calls.push(`activate:${request?.acknowledgeWarnings}`);
          state = {
            ...state,
            snapshot: {
              ...state.snapshot,
              tenant: {
                ...state.snapshot.tenant,
                status: "active"
              }
            }
          };
          return state.snapshot;
        },
        buildEnterpriseLaunchEvidencePacket: () => launchEvidence(),
        buildEnterpriseProcurementReadinessPacket: () =>
          ({ status: "ready" }) as unknown as EnterpriseProcurementReadinessPacket,
        buildEnterpriseTrustEvidencePacket: () =>
          ({ status: "ready" }) as unknown as EnterpriseTrustEvidencePacket,
        hardenEnterpriseLaunchReadiness: async (input) => {
          calls.push(`readiness:${input.note}:${input.activateBilling}`);
          return {
            ...readinessResult,
            snapshot: state.snapshot
          };
        },
        loadState: async () => state,
        signOffTenantLaunch: async (input) => {
          calls.push(`signoff:${input.acknowledgeWarnings}:${input.acknowledgeCriticalRisks}:${input.note}`);
          signedOff = true;
          return launchEvidence();
        }
      },
      request: {
        acknowledgeCriticalRisks: true,
        acknowledgeWarnings: true,
        activateBilling: true,
        note: "  Launch approval hardening  "
      }
    });

    expect(calls).toEqual([
      "readiness:Launch approval hardening:true",
      "activate:true",
      "signoff:true:true:Launch approval hardening"
    ]);
    expect(result).toMatchObject({
      approvedApprovalIds: ["approval_pending"],
      billingActivated: true,
      completedChecklistItemIds: ["step_required"],
      completedReviewTaskIds: ["task_pending"],
      ownerSignedOff: true,
      tenantActivated: true
    });
    expect(result.launchEvidence.ownerSignOff.status).toBe("signed_off");
    expect(result.snapshot.tenant.status).toBe("active");
  });
});
