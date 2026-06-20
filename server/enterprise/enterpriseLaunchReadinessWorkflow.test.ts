import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterpriseLaunchReadinessResult,
  LaunchEvidencePacket
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  activateLaunchBillingIfNeeded,
  approvePendingLaunchApprovals,
  defaultLaunchReadinessNote,
  hardenLaunchReadinessPrerequisites,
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
  afterEach(() => {
    vi.unstubAllEnvs();
  });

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
      "assert:tenant_unit",
      "assert:tenant_unit",
      "sso",
      "idp",
      "access_review",
      "data_governance",
      "policy",
      "ai_safety",
      "assert:tenant_unit",
      "checklist:step_required:completed",
      "assert:tenant_unit",
      "approval:approval_pending:approved",
      "assert:tenant_unit",
      "billing:active:admin@example.edu",
      "assert:tenant_unit",
      "assert:tenant_unit"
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

  it("rejects malformed prerequisite helper notes before child hardening calls", async () => {
    const hardenEnterpriseSsoReadiness = vi.fn(async () => {
      throw new Error("SSO readiness should not run for invalid launch prerequisite notes.");
    });
    const hardenEnterpriseIdpDirectoryReadiness = vi.fn();
    const hardenEnterpriseAccessReviewReadiness = vi.fn();
    const hardenEnterpriseDataGovernanceReadiness = vi.fn();
    const hardenEnterprisePolicyReadiness = vi.fn();
    const hardenEnterpriseAiSafetyReadiness = vi.fn();
    const assertTenantScoped = vi.fn();

    await expect(
      hardenLaunchReadinessPrerequisites({
        actor: {
          id: "admin_unit",
          tenantId: "tenant_unit",
          name: "Admin Unit",
          email: "admin@example.edu"
        },
        baseSnapshot: workflowState().snapshot,
        dependencies: {
          assertTenantScoped,
          hardenEnterpriseAccessReviewReadiness,
          hardenEnterpriseAiSafetyReadiness,
          hardenEnterpriseDataGovernanceReadiness,
          hardenEnterpriseIdpDirectoryReadiness,
          hardenEnterprisePolicyReadiness,
          hardenEnterpriseSsoReadiness
        },
        note: "Launch\u0000prerequisite"
      })
    ).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining("Enterprise launch readiness hardening input is invalid")
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(hardenEnterpriseSsoReadiness).not.toHaveBeenCalled();
    expect(hardenEnterpriseIdpDirectoryReadiness).not.toHaveBeenCalled();
    expect(hardenEnterpriseAccessReviewReadiness).not.toHaveBeenCalled();
    expect(hardenEnterpriseDataGovernanceReadiness).not.toHaveBeenCalled();
    expect(hardenEnterprisePolicyReadiness).not.toHaveBeenCalled();
    expect(hardenEnterpriseAiSafetyReadiness).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant prerequisite helper calls before child hardening", async () => {
    const hardenEnterpriseSsoReadiness = vi.fn(async () => {
      throw new Error("SSO readiness should not run for cross-tenant launch prerequisites.");
    });
    const hardenEnterpriseIdpDirectoryReadiness = vi.fn();
    const hardenEnterpriseAccessReviewReadiness = vi.fn();
    const hardenEnterpriseDataGovernanceReadiness = vi.fn();
    const hardenEnterprisePolicyReadiness = vi.fn();
    const hardenEnterpriseAiSafetyReadiness = vi.fn();
    const assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant launch prerequisite scope rejected");
    });

    await expect(
      hardenLaunchReadinessPrerequisites({
        actor: {
          id: "admin_escape",
          tenantId: "tenant_escape",
          name: "Admin Escape",
          email: "admin@example.edu"
        },
        baseSnapshot: workflowState().snapshot,
        dependencies: {
          assertTenantScoped,
          hardenEnterpriseAccessReviewReadiness,
          hardenEnterpriseAiSafetyReadiness,
          hardenEnterpriseDataGovernanceReadiness,
          hardenEnterpriseIdpDirectoryReadiness,
          hardenEnterprisePolicyReadiness,
          hardenEnterpriseSsoReadiness
        },
        note: "Launch prerequisite ready"
      })
    ).rejects.toThrow("cross-tenant launch prerequisite scope rejected");

    expect(assertTenantScoped).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: "tenant_escape" }),
      "tenant_unit"
    );
    expect(hardenEnterpriseSsoReadiness).not.toHaveBeenCalled();
    expect(hardenEnterpriseIdpDirectoryReadiness).not.toHaveBeenCalled();
    expect(hardenEnterpriseAccessReviewReadiness).not.toHaveBeenCalled();
    expect(hardenEnterpriseDataGovernanceReadiness).not.toHaveBeenCalled();
    expect(hardenEnterprisePolicyReadiness).not.toHaveBeenCalled();
    expect(hardenEnterpriseAiSafetyReadiness).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant approval helper calls before approval mutation", async () => {
    const setApprovalStatus = vi.fn(async () => {
      throw new Error("setApprovalStatus should not run for cross-tenant launch approvals.");
    });
    const assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant launch approval scope rejected");
    });

    await expect(
      approvePendingLaunchApprovals({
        actor: {
          id: "admin_escape",
          tenantId: "tenant_escape",
          name: "Admin Escape",
          email: "admin@example.edu"
        },
        baseSnapshot: workflowState().snapshot,
        dependencies: {
          assertTenantScoped,
          setApprovalStatus
        }
      })
    ).rejects.toThrow("cross-tenant launch approval scope rejected");

    expect(assertTenantScoped).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: "tenant_escape" }),
      "tenant_unit"
    );
    expect(setApprovalStatus).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant billing helper calls before plan mutation", async () => {
    const updateTenantPlan = vi.fn(async () => {
      throw new Error("updateTenantPlan should not run for cross-tenant launch billing.");
    });
    const assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant launch billing scope rejected");
    });

    await expect(
      activateLaunchBillingIfNeeded({
        actor: {
          id: "admin_escape",
          tenantId: "tenant_escape",
          name: "Admin Escape",
          email: "admin@example.edu"
        },
        baseSnapshot: workflowState().snapshot,
        dependencies: {
          assertTenantScoped,
          updateTenantPlan
        },
        request: {
          activateBilling: true
        }
      })
    ).rejects.toThrow("cross-tenant launch billing scope rejected");

    expect(assertTenantScoped).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: "tenant_escape" }),
      "tenant_unit"
    );
    expect(updateTenantPlan).not.toHaveBeenCalled();
  });

  it("rejects malformed launch readiness hardening input before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid launch readiness hardening input.");
    });
    const updateTenantPlan = vi.fn();
    const updateImplementationChecklistItem = vi.fn();
    const setApprovalStatus = vi.fn();
    const hardenEnterpriseSsoReadiness = vi.fn();

    await expect(
      runEnterpriseLaunchReadinessHardening({
        actor: {
          id: "admin_unit",
          tenantId: "tenant_unit",
          name: "Admin Unit",
          email: "admin@example.edu"
        },
        dependencies: {
          assertTenantScoped: vi.fn(),
          buildEnterpriseProcurementReadinessPacket: vi.fn(),
          buildEnterpriseTrustEvidencePacket: vi.fn(),
          hardenEnterpriseAccessReviewReadiness: vi.fn(),
          hardenEnterpriseAiSafetyReadiness: vi.fn(),
          hardenEnterpriseDataGovernanceReadiness: vi.fn(),
          hardenEnterpriseIdpDirectoryReadiness: vi.fn(),
          hardenEnterprisePolicyReadiness: vi.fn(),
          hardenEnterpriseSsoReadiness,
          loadState,
          setApprovalStatus,
          updateImplementationChecklistItem,
          updateTenantPlan
        },
        request: {
          activateBilling: "yes",
          note: "Launch\u0000ready",
          tenantId: "tenant_escape"
        } as never
      })
    ).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining("Enterprise launch readiness hardening input is invalid")
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(hardenEnterpriseSsoReadiness).not.toHaveBeenCalled();
    expect(updateImplementationChecklistItem).not.toHaveBeenCalled();
    expect(setApprovalStatus).not.toHaveBeenCalled();
    expect(updateTenantPlan).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant launch readiness hardening base snapshots before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for cross-tenant launch readiness hardening.");
    });
    const hardenEnterpriseSsoReadiness = vi.fn(async () => {
      throw new Error("SSO readiness should not run for cross-tenant launch readiness hardening.");
    });
    const updateImplementationChecklistItem = vi.fn();
    const setApprovalStatus = vi.fn();
    const updateTenantPlan = vi.fn();
    const assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant launch readiness baseline rejected");
    });
    const crossTenantSnapshot = {
      ...workflowState().snapshot,
      tenant: {
        ...workflowState().snapshot.tenant,
        id: "tenant_escape"
      }
    } as EnterpriseSnapshot;

    await expect(
      runEnterpriseLaunchReadinessHardening({
        actor: {
          id: "admin_unit",
          tenantId: "tenant_unit",
          name: "Admin Unit",
          email: "admin@example.edu"
        },
        baseSnapshot: crossTenantSnapshot,
        dependencies: {
          assertTenantScoped,
          buildEnterpriseProcurementReadinessPacket: vi.fn(),
          buildEnterpriseTrustEvidencePacket: vi.fn(),
          hardenEnterpriseAccessReviewReadiness: vi.fn(),
          hardenEnterpriseAiSafetyReadiness: vi.fn(),
          hardenEnterpriseDataGovernanceReadiness: vi.fn(),
          hardenEnterpriseIdpDirectoryReadiness: vi.fn(),
          hardenEnterprisePolicyReadiness: vi.fn(),
          hardenEnterpriseSsoReadiness,
          loadState,
          setApprovalStatus,
          updateImplementationChecklistItem,
          updateTenantPlan
        },
        request: {
          note: "Launch readiness hardening"
        }
      })
    ).rejects.toThrow("cross-tenant launch readiness baseline rejected");

    expect(assertTenantScoped).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: "tenant_unit" }),
      "tenant_escape"
    );
    expect(loadState).not.toHaveBeenCalled();
    expect(hardenEnterpriseSsoReadiness).not.toHaveBeenCalled();
    expect(updateImplementationChecklistItem).not.toHaveBeenCalled();
    expect(setApprovalStatus).not.toHaveBeenCalled();
    expect(updateTenantPlan).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant launch readiness latest state before evidence", async () => {
    let workflowSnapshot = workflowState().snapshot;
    const staleState = workflowState();
    const crossTenantLatestState = workflowState();
    crossTenantLatestState.snapshot = {
      ...crossTenantLatestState.snapshot,
      tenant: {
        ...crossTenantLatestState.snapshot.tenant,
        id: "tenant_escape"
      }
    } as EnterpriseSnapshot;
    const loadState = vi
      .fn(async (): Promise<EnterpriseStateFile> => staleState)
      .mockResolvedValueOnce(crossTenantLatestState);
    const buildEnterpriseProcurementReadinessPacket = vi.fn();
    const buildEnterpriseTrustEvidencePacket = vi.fn();
    const assertTenantScoped = vi.fn((_actor, tenantId) => {
      if (tenantId === "tenant_escape") {
        throw new Error("cross-tenant launch readiness latest state rejected");
      }
    });

    await expect(
      runEnterpriseLaunchReadinessHardening({
        actor: {
          id: "admin_unit",
          tenantId: "tenant_unit",
          name: "Admin Unit",
          email: "admin@example.edu"
        },
        baseSnapshot: workflowSnapshot,
        dependencies: {
          assertTenantScoped,
          buildEnterpriseProcurementReadinessPacket,
          buildEnterpriseTrustEvidencePacket,
          hardenEnterpriseAccessReviewReadiness: vi.fn(async () => workflowSnapshot),
          hardenEnterpriseAiSafetyReadiness: vi.fn(async () => workflowSnapshot),
          hardenEnterpriseDataGovernanceReadiness: vi.fn(async () => workflowSnapshot),
          hardenEnterpriseIdpDirectoryReadiness: vi.fn(async () => workflowSnapshot),
          hardenEnterprisePolicyReadiness: vi.fn(async () => workflowSnapshot),
          hardenEnterpriseSsoReadiness: vi.fn(async () => workflowSnapshot),
          loadState,
          setApprovalStatus: vi.fn(async (approvalId, status) => {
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
          }),
          updateImplementationChecklistItem: vi.fn(async (input) => {
            workflowSnapshot = {
              ...workflowSnapshot,
              implementationChecklist: workflowSnapshot.implementationChecklist.map((item) =>
                item.id === input.id ? { ...item, status: input.status } : item
              )
            };
            return workflowSnapshot;
          }),
          updateTenantPlan: vi.fn(async (input) => {
            workflowSnapshot = {
              ...workflowSnapshot,
              tenant: {
                ...workflowSnapshot.tenant,
                ...input
              }
            };
            return workflowSnapshot;
          })
        },
        request: {
          note: "Launch readiness hardening"
        }
      })
    ).rejects.toThrow("cross-tenant launch readiness latest state rejected");

    expect(loadState).toHaveBeenCalledTimes(1);
    expect(assertTenantScoped).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: "tenant_unit" }),
      "tenant_escape"
    );
    expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("hardens production launch readiness through PostgreSQL-authoritative child snapshots without file reloads", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const actor = {
      id: "admin_unit",
      tenantId: "tenant_unit",
      name: "Admin Unit",
      email: "admin@example.edu"
    };
    const baseSnapshot = workflowState().snapshot;
    const prerequisiteSnapshot = {
      ...baseSnapshot,
      launchReadiness: {
        status: "ready"
      }
    } as unknown as EnterpriseSnapshot;
    const checklistSnapshot = {
      ...prerequisiteSnapshot,
      implementationChecklist: prerequisiteSnapshot.implementationChecklist.map((item) =>
        item.id === "step_required" ? { ...item, status: "completed" } : item
      )
    } as EnterpriseSnapshot;
    const approvalSnapshot = {
      ...checklistSnapshot,
      approvals: checklistSnapshot.approvals.map((approval) =>
        approval.id === "approval_pending" ? { ...approval, status: "approved" } : approval
      ),
      reviewTasks: checklistSnapshot.reviewTasks.map((task) =>
        task.approvalId === "approval_pending" ? { ...task, status: "completed" } : task
      )
    } as EnterpriseSnapshot;
    const billingSnapshot = {
      ...approvalSnapshot,
      tenant: {
        ...approvalSnapshot.tenant,
        billingStatus: "active",
        billingEmail: actor.email
      }
    } as EnterpriseSnapshot;
    const baseAuditLog: EnterpriseStateFile["auditLog"] = [
      {
        action: "lms.readiness_hardened",
        actorId: actor.id,
        actorName: actor.name,
        actorRoles: ["owner"],
        createdAt: NOW,
        entityId: "tenant_unit",
        entityType: "enterprise",
        id: "audit_launch_readiness_base",
        metadata: {},
        tenantId: actor.tenantId
      }
    ];
    const loadState = vi.fn(async () => {
      throw new Error("Production launch readiness hardening must not load JSON state.");
    });
    const calls: string[] = [];

    const result = await runEnterpriseLaunchReadinessHardening({
      actor,
      baseAuditLog,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: vi.fn((scopedActor, tenantId) => {
          expect(scopedActor).toBe(actor);
          expect(tenantId).toBe("tenant_unit");
        }),
        buildEnterpriseProcurementReadinessPacket: vi.fn((snapshot, auditLog) => {
          expect(snapshot).toBe(billingSnapshot);
          expect(auditLog).toBe(baseAuditLog);
          return { status: "ready" } as unknown as EnterpriseProcurementReadinessPacket;
        }),
        buildEnterpriseTrustEvidencePacket: vi.fn((snapshot, auditLog) => {
          expect(snapshot).toBe(billingSnapshot);
          expect(auditLog).toBe(baseAuditLog);
          return { status: "ready" } as unknown as EnterpriseTrustEvidencePacket;
        }),
        hardenEnterpriseAccessReviewReadiness: vi.fn(async (_input, _actor, childSnapshot) => {
          calls.push("access_review");
          expect(childSnapshot).toBe(prerequisiteSnapshot);
          return prerequisiteSnapshot;
        }),
        hardenEnterpriseAiSafetyReadiness: vi.fn(async (_input, _actor, childSnapshot) => {
          calls.push("ai_safety");
          expect(childSnapshot).toBe(prerequisiteSnapshot);
          return prerequisiteSnapshot;
        }),
        hardenEnterpriseDataGovernanceReadiness: vi.fn(async (_input, _actor, childSnapshot) => {
          calls.push("data_governance");
          expect(childSnapshot).toBe(prerequisiteSnapshot);
          return prerequisiteSnapshot;
        }),
        hardenEnterpriseIdpDirectoryReadiness: vi.fn(async (_input, _actor, childSnapshot) => {
          calls.push("idp");
          expect(childSnapshot).toBe(prerequisiteSnapshot);
          return prerequisiteSnapshot;
        }),
        hardenEnterprisePolicyReadiness: vi.fn(async (_input, _actor, childSnapshot) => {
          calls.push("policy");
          expect(childSnapshot).toBe(prerequisiteSnapshot);
          return prerequisiteSnapshot;
        }),
        hardenEnterpriseSsoReadiness: vi.fn(async (_input, _actor, childSnapshot) => {
          calls.push("sso");
          expect(childSnapshot).toBe(baseSnapshot);
          return prerequisiteSnapshot;
        }),
        loadState,
        setApprovalStatus: vi.fn(async (approvalId, status, _actor, childSnapshot) => {
          calls.push(`approval:${approvalId}:${status}`);
          expect(childSnapshot).toBe(checklistSnapshot);
          return approvalSnapshot;
        }),
        updateImplementationChecklistItem: vi.fn(async (input, _actor, childSnapshot) => {
          calls.push(`checklist:${input.id}:${input.status}`);
          expect(childSnapshot).toBe(prerequisiteSnapshot);
          return checklistSnapshot;
        }),
        updateTenantPlan: vi.fn(async (input, _actor, childSnapshot) => {
          calls.push(`billing:${input.billingStatus}:${input.billingEmail}`);
          expect(childSnapshot).toBe(approvalSnapshot);
          return billingSnapshot;
        })
      },
      request: {
        activateBilling: true,
        note: "  Production readiness  "
      }
    });

    expect(calls).toEqual([
      "sso",
      "idp",
      "access_review",
      "data_governance",
      "policy",
      "ai_safety",
      "checklist:step_required:completed",
      "approval:approval_pending:approved",
      "billing:active:admin@example.edu"
    ]);
    expect(result).toMatchObject({
      approvedApprovalIds: ["approval_pending"],
      billingActivated: true,
      completedChecklistItemIds: ["step_required"],
      completedReviewTaskIds: ["task_pending"]
    });
    expect(result.snapshot).toBe(billingSnapshot);
    expect(loadState).not.toHaveBeenCalled();
  });

  it("requires PostgreSQL authority before production launch readiness hardening state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production launch readiness hardening must not load JSON state.");
    });
    const hardenEnterpriseSsoReadiness = vi.fn();
    const updateImplementationChecklistItem = vi.fn();
    const setApprovalStatus = vi.fn();
    const updateTenantPlan = vi.fn();

    await expect(
      runEnterpriseLaunchReadinessHardening({
        actor: {
          id: "admin_unit",
          tenantId: "tenant_unit",
          name: "Admin Unit",
          email: "admin@example.edu"
        },
        dependencies: {
          assertTenantScoped: vi.fn(),
          buildEnterpriseProcurementReadinessPacket: vi.fn(),
          buildEnterpriseTrustEvidencePacket: vi.fn(),
          hardenEnterpriseAccessReviewReadiness: vi.fn(),
          hardenEnterpriseAiSafetyReadiness: vi.fn(),
          hardenEnterpriseDataGovernanceReadiness: vi.fn(),
          hardenEnterpriseIdpDirectoryReadiness: vi.fn(),
          hardenEnterprisePolicyReadiness: vi.fn(),
          hardenEnterpriseSsoReadiness,
          loadState,
          setApprovalStatus,
          updateImplementationChecklistItem,
          updateTenantPlan
        },
        request: {
          note: "Launch readiness hardening"
        }
      })
    ).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative launch readiness hardening requires a PostgreSQL-backed base snapshot.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(hardenEnterpriseSsoReadiness).not.toHaveBeenCalled();
    expect(updateImplementationChecklistItem).not.toHaveBeenCalled();
    expect(setApprovalStatus).not.toHaveBeenCalled();
    expect(updateTenantPlan).not.toHaveBeenCalled();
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
        assertTenantScoped: vi.fn(),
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

  it("hardens production launch approval through PostgreSQL-authoritative child snapshots without file reloads", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const calls: string[] = [];
    const actor = {
      id: "admin_unit",
      tenantId: "tenant_unit",
      name: "Admin Unit",
      email: "admin@example.edu"
    };
    const baseSnapshot = {
      ...workflowState().snapshot,
      tenant: {
        ...workflowState().snapshot.tenant,
        status: "implementation"
      }
    } as EnterpriseSnapshot;
    const readinessSnapshot = {
      ...baseSnapshot,
      tenant: {
        ...baseSnapshot.tenant,
        billingStatus: "active"
      }
    } as EnterpriseSnapshot;
    const activatedSnapshot = {
      ...readinessSnapshot,
      tenant: {
        ...readinessSnapshot.tenant,
        status: "active"
      }
    } as EnterpriseSnapshot;
    const signedOffSnapshot = {
      ...activatedSnapshot,
      customerSuccessPlan: {
        lifecycleStage: "adoption",
        updatedAt: NOW
      }
    } as unknown as EnterpriseSnapshot;
    const baseAuditLog: EnterpriseStateFile["auditLog"] = [
      {
        action: "tenant.launch.activated",
        actorId: actor.id,
        actorName: actor.name,
        actorRoles: ["owner"],
        createdAt: NOW,
        entityId: "tenant_unit",
        entityType: "enterprise",
        id: "audit_launch_approval_base",
        metadata: {},
        tenantId: actor.tenantId
      }
    ];
    const launchEvidenceFor = (snapshot: EnterpriseSnapshot): LaunchEvidencePacket =>
      ({
        ownerSignOff: {
          status: snapshot === signedOffSnapshot ? "signed_off" : "ready"
        }
      }) as unknown as LaunchEvidencePacket;
    const loadState = vi.fn(async () => {
      throw new Error("Production launch approval hardening must not load JSON state.");
    });
    const buildEnterpriseLaunchEvidencePacket = vi.fn(
      (snapshot: EnterpriseSnapshot) => launchEvidenceFor(snapshot)
    );

    const result = await runEnterpriseLaunchApprovalHardeningWorkflow({
      actor,
      baseAuditLog,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: vi.fn((scopedActor, tenantId) => {
          expect(scopedActor).toBe(actor);
          expect(tenantId).toBe("tenant_unit");
        }),
        activateTenantLaunch: vi.fn(async (_scopedActor, request, childSnapshot) => {
          calls.push(`activate:${request?.acknowledgeWarnings}`);
          expect(childSnapshot).toBe(readinessSnapshot);
          return activatedSnapshot;
        }),
        buildEnterpriseLaunchEvidencePacket,
        buildEnterpriseProcurementReadinessPacket: vi.fn((snapshot, auditLog) => {
          expect(snapshot).toBe(signedOffSnapshot);
          expect(auditLog).toBe(baseAuditLog);
          return { status: "ready" } as unknown as EnterpriseProcurementReadinessPacket;
        }),
        buildEnterpriseTrustEvidencePacket: vi.fn((snapshot, auditLog) => {
          expect(snapshot).toBe(signedOffSnapshot);
          expect(auditLog).toBe(baseAuditLog);
          return { status: "ready" } as unknown as EnterpriseTrustEvidencePacket;
        }),
        hardenEnterpriseLaunchReadiness: vi.fn(async (input, scopedActor, childSnapshot) => {
          calls.push(`readiness:${input.note}:${input.activateBilling}`);
          expect(scopedActor).toBe(actor);
          expect(childSnapshot).toBe(baseSnapshot);

          return {
            approvedApprovalIds: ["approval_pending"],
            billingActivated: true,
            completedChecklistItemIds: ["step_required"],
            completedReviewTaskIds: ["task_pending"],
            procurementReadiness: { status: "ready" } as unknown as EnterpriseProcurementReadinessPacket,
            snapshot: readinessSnapshot,
            trustEvidence: { status: "ready" } as unknown as EnterpriseTrustEvidencePacket
          };
        }),
        loadState,
        signOffTenantLaunch: vi.fn(async (input, scopedActor, childSnapshot) => {
          calls.push(
            `signoff:${input.acknowledgeWarnings}:${input.acknowledgeCriticalRisks}:${input.note}`
          );
          expect(scopedActor).toBe(actor);
          expect(childSnapshot).toBe(activatedSnapshot);

          return {
            ...launchEvidenceFor(signedOffSnapshot),
            snapshot: signedOffSnapshot
          } as LaunchEvidencePacket;
        })
      },
      request: {
        acknowledgeCriticalRisks: true,
        acknowledgeWarnings: true,
        activateBilling: true,
        note: "  Production launch approval  "
      }
    });

    expect(calls).toEqual([
      "readiness:Production launch approval:true",
      "activate:true",
      "signoff:true:true:Production launch approval"
    ]);
    expect(result).toMatchObject({
      approvedApprovalIds: ["approval_pending"],
      billingActivated: true,
      completedChecklistItemIds: ["step_required"],
      completedReviewTaskIds: ["task_pending"],
      ownerSignedOff: true,
      tenantActivated: true
    });
    expect(result.snapshot).toBe(signedOffSnapshot);
    expect(result.launchEvidence.ownerSignOff.status).toBe("signed_off");
    expect(loadState).not.toHaveBeenCalled();
    expect(buildEnterpriseLaunchEvidencePacket).toHaveBeenLastCalledWith(
      signedOffSnapshot,
      baseAuditLog
    );
  });

  it("requires PostgreSQL authority before production launch approval hardening state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production launch approval hardening must not load JSON state.");
    });
    const hardenEnterpriseLaunchReadiness = vi.fn();
    const activateTenantLaunch = vi.fn();
    const signOffTenantLaunch = vi.fn();

    await expect(
      runEnterpriseLaunchApprovalHardeningWorkflow({
        actor: {
          id: "admin_unit",
          tenantId: "tenant_unit",
          name: "Admin Unit",
          email: "admin@example.edu"
        },
        dependencies: {
          assertTenantScoped: vi.fn(),
          activateTenantLaunch,
          buildEnterpriseLaunchEvidencePacket: vi.fn(),
          buildEnterpriseProcurementReadinessPacket: vi.fn(),
          buildEnterpriseTrustEvidencePacket: vi.fn(),
          hardenEnterpriseLaunchReadiness,
          loadState,
          signOffTenantLaunch
        },
        request: {
          note: "Launch approval hardening"
        }
      })
    ).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative launch approval hardening requires a PostgreSQL-backed base snapshot.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(hardenEnterpriseLaunchReadiness).not.toHaveBeenCalled();
    expect(activateTenantLaunch).not.toHaveBeenCalled();
    expect(signOffTenantLaunch).not.toHaveBeenCalled();
  });

  it("rejects malformed launch approval hardening input before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid launch approval hardening input.");
    });
    const hardenEnterpriseLaunchReadiness = vi.fn();
    const activateTenantLaunch = vi.fn();
    const signOffTenantLaunch = vi.fn();

    await expect(
      runEnterpriseLaunchApprovalHardeningWorkflow({
        actor: {
          id: "admin_unit",
          tenantId: "tenant_unit",
          name: "Admin Unit",
          email: "admin@example.edu"
        },
        dependencies: {
          assertTenantScoped: vi.fn(),
          activateTenantLaunch,
          buildEnterpriseLaunchEvidencePacket: vi.fn(),
          buildEnterpriseProcurementReadinessPacket: vi.fn(),
          buildEnterpriseTrustEvidencePacket: vi.fn(),
          hardenEnterpriseLaunchReadiness,
          loadState,
          signOffTenantLaunch
        },
        request: {
          acknowledgeCriticalRisks: "yes",
          acknowledgeWarnings: "true",
          activateBilling: true,
          note: "Approval\u0000ready",
          tenantId: "tenant_escape"
        } as never
      })
    ).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining("Enterprise launch approval hardening input is invalid")
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(hardenEnterpriseLaunchReadiness).not.toHaveBeenCalled();
    expect(activateTenantLaunch).not.toHaveBeenCalled();
    expect(signOffTenantLaunch).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant launch approval hardening base snapshots before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for cross-tenant launch approval hardening.");
    });
    const hardenEnterpriseLaunchReadiness = vi.fn(async () => {
      throw new Error("launch readiness should not run for cross-tenant launch approval.");
    });
    const activateTenantLaunch = vi.fn();
    const signOffTenantLaunch = vi.fn();
    const assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant launch approval baseline rejected");
    });
    const crossTenantSnapshot = {
      ...workflowState().snapshot,
      tenant: {
        ...workflowState().snapshot.tenant,
        id: "tenant_escape"
      }
    } as EnterpriseSnapshot;

    await expect(
      runEnterpriseLaunchApprovalHardeningWorkflow({
        actor: {
          id: "admin_unit",
          tenantId: "tenant_unit",
          name: "Admin Unit",
          email: "admin@example.edu"
        },
        baseSnapshot: crossTenantSnapshot,
        dependencies: {
          assertTenantScoped,
          activateTenantLaunch,
          buildEnterpriseLaunchEvidencePacket: vi.fn(),
          buildEnterpriseProcurementReadinessPacket: vi.fn(),
          buildEnterpriseTrustEvidencePacket: vi.fn(),
          hardenEnterpriseLaunchReadiness,
          loadState,
          signOffTenantLaunch
        },
        request: {
          note: "Launch approval hardening"
        }
      })
    ).rejects.toThrow("cross-tenant launch approval baseline rejected");

    expect(assertTenantScoped).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: "tenant_unit" }),
      "tenant_escape"
    );
    expect(loadState).not.toHaveBeenCalled();
    expect(hardenEnterpriseLaunchReadiness).not.toHaveBeenCalled();
    expect(activateTenantLaunch).not.toHaveBeenCalled();
    expect(signOffTenantLaunch).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant launch approval latest state before evidence", async () => {
    const firstState = workflowState();
    const crossTenantState = workflowState();
    crossTenantState.snapshot = {
      ...crossTenantState.snapshot,
      tenant: {
        ...crossTenantState.snapshot.tenant,
        id: "tenant_escape"
      }
    } as EnterpriseSnapshot;
    const loadState = vi
      .fn(async (): Promise<EnterpriseStateFile> => firstState)
      .mockResolvedValueOnce(firstState)
      .mockResolvedValueOnce(crossTenantState);
    const buildEnterpriseLaunchEvidencePacket = vi.fn(
      (): LaunchEvidencePacket =>
        ({
          ownerSignOff: {
            status: "signed_off"
          }
        }) as unknown as LaunchEvidencePacket
    );
    const buildEnterpriseProcurementReadinessPacket = vi.fn();
    const buildEnterpriseTrustEvidencePacket = vi.fn();
    const assertTenantScoped = vi.fn((_actor, tenantId) => {
      if (tenantId === "tenant_escape") {
        throw new Error("cross-tenant launch approval evidence state rejected");
      }
    });

    await expect(
      runEnterpriseLaunchApprovalHardeningWorkflow({
        actor: {
          id: "admin_unit",
          tenantId: "tenant_unit",
          name: "Admin Unit",
          email: "admin@example.edu"
        },
        dependencies: {
          assertTenantScoped,
          activateTenantLaunch: vi.fn(async () => firstState.snapshot),
          buildEnterpriseLaunchEvidencePacket,
          buildEnterpriseProcurementReadinessPacket,
          buildEnterpriseTrustEvidencePacket,
          hardenEnterpriseLaunchReadiness: vi.fn(
            async (): Promise<HardenEnterpriseLaunchReadinessResult> => ({
              snapshot: firstState.snapshot,
              approvedApprovalIds: [],
              billingActivated: false,
              completedChecklistItemIds: [],
              completedReviewTaskIds: [],
              procurementReadiness: {} as EnterpriseProcurementReadinessPacket,
              trustEvidence: {} as EnterpriseTrustEvidencePacket
            })
          ),
          loadState,
          signOffTenantLaunch: vi.fn()
        },
        request: {
          note: "Launch approval hardening"
        }
      })
    ).rejects.toThrow("cross-tenant launch approval evidence state rejected");

    expect(loadState).toHaveBeenCalledTimes(2);
    expect(assertTenantScoped).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: "tenant_unit" }),
      "tenant_escape"
    );
    expect(buildEnterpriseLaunchEvidencePacket).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });
});
