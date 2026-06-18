import { describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  buildLocalLaunchBillingActivationInput,
  buildLocalLaunchReadiness,
  createLocalReviewTaskArtifacts,
  defaultLocalLaunchReadinessNote,
  normalizeLocalReviewTasks,
  recomputeApprovalQueue,
  runLocalLaunchApprovalHardening,
  runLocalLaunchReadinessHardening,
  selectLocalActiveReviewTaskIdsForPendingApprovals,
  selectLocalPendingLaunchApprovals,
  selectLocalRequiredLaunchChecklistItems
} from "./enterpriseLocalLaunchReadiness";
import type {
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterpriseLaunchReadinessResult,
  LaunchEvidencePacket
} from "./types";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe("enterprise local launch readiness", () => {
  it("builds launch readiness checks without depending on mutable API state", () => {
    const readiness = buildLocalLaunchReadiness(enterpriseSnapshot);
    const checkIds = readiness.checks.map((check) => check.id);

    expect(readiness.requiredSteps).toBeGreaterThan(0);
    expect(readiness.completedRequiredSteps).toBeLessThanOrEqual(readiness.requiredSteps);
    expect(readiness.generatedAt).toEqual(expect.any(String));
    expect(checkIds).toEqual(
      expect.arrayContaining([
        "required_checklist",
        "identity_security",
        "review_queue_sla",
        "lms_handoff"
      ])
    );
  });

  it("normalizes pending approval review tasks and notifications", () => {
    const approval = enterpriseSnapshot.approvals.find((item) => item.status === "pending");

    expect(approval).toBeDefined();

    const [task] = normalizeLocalReviewTasks([], [approval!], enterpriseSnapshot.tenant.id);
    const artifacts = createLocalReviewTaskArtifacts(approval!, enterpriseSnapshot.tenant.id);

    expect(task).toMatchObject({
      approvalId: approval!.id,
      tenantId: enterpriseSnapshot.tenant.id,
      status: expect.stringMatching(/open|overdue|in_progress|blocked|completed/)
    });
    expect(artifacts.notification).toMatchObject({
      entityId: artifacts.task.id,
      tenantId: enterpriseSnapshot.tenant.id
    });
  });

  it("routes local session policy exception reviews to owner security notification", () => {
    const approval = {
      ...enterpriseSnapshot.approvals[0],
      id: "approval_local_session_policy",
      requestType: "session_policy_exception" as const,
      title: "Privileged mobile session anomaly"
    };
    const [task] = normalizeLocalReviewTasks([], [approval], enterpriseSnapshot.tenant.id);
    const artifacts = createLocalReviewTaskArtifacts(approval, enterpriseSnapshot.tenant.id);

    expect(task).toMatchObject({
      assignedRole: "owner",
      priority: "urgent",
      taskType: "session_policy_exception_approval"
    });
    expect(artifacts.notification).toMatchObject({
      category: "security",
      title: "Session policy exception needs owner review"
    });
  });

  it("recomputes local approval queue and plan usage consistently", () => {
    const recomputed = recomputeApprovalQueue(enterpriseSnapshot);

    expect(recomputed.launchReadiness).toMatchObject({
      checks: expect.any(Array),
      generatedAt: expect.any(String)
    });
    expect(recomputed.planUsage.teacherSeatsUsed).toBeGreaterThan(0);
    expect(recomputed.reviewTasks.length).toBeGreaterThanOrEqual(
      enterpriseSnapshot.reviewTasks.length
    );
  });

  it("selects local launch hardening work and billing activation input", () => {
    const snapshot: EnterpriseSnapshot = {
      ...clone(enterpriseSnapshot),
      tenant: {
        ...clone(enterpriseSnapshot.tenant),
        billingEmail: undefined,
        billingStatus: "trialing"
      },
      implementationChecklist: [
        {
          ...clone(enterpriseSnapshot.implementationChecklist[0]),
          id: "check_required",
          required: true,
          status: "in_progress"
        },
        {
          ...clone(enterpriseSnapshot.implementationChecklist[0]),
          id: "check_done",
          required: true,
          status: "completed"
        }
      ],
      approvals: [
        {
          ...clone(enterpriseSnapshot.approvals[0]),
          id: "approval_pending",
          status: "pending"
        },
        {
          ...clone(enterpriseSnapshot.approvals[0]),
          id: "approval_approved",
          status: "approved"
        }
      ],
      reviewTasks: [
        {
          ...clone(enterpriseSnapshot.reviewTasks[0]),
          id: "task_pending",
          approvalId: "approval_pending",
          status: "open"
        }
      ]
    };

    expect(defaultLocalLaunchReadinessNote(snapshot)).toContain(snapshot.user.name);
    expect(selectLocalRequiredLaunchChecklistItems(snapshot).map((item) => item.id)).toEqual([
      "check_required"
    ]);
    expect(selectLocalPendingLaunchApprovals(snapshot).map((approval) => approval.id)).toEqual([
      "approval_pending"
    ]);
    expect(selectLocalActiveReviewTaskIdsForPendingApprovals(snapshot)).toEqual([
      "task_pending"
    ]);
    expect(buildLocalLaunchBillingActivationInput({
      actorEmail: "admin@example.edu",
      request: {},
      snapshot
    })).toMatchObject({
      billingEmail: "admin@example.edu",
      billingStatus: "active"
    });
    expect(buildLocalLaunchBillingActivationInput({
      request: {
        activateBilling: false
      },
      snapshot
    })).toBeUndefined();
  });

  it("runs local launch readiness hardening through prerequisites, checklist, approvals, and billing", async () => {
    let snapshot: EnterpriseSnapshot = {
      ...clone(enterpriseSnapshot),
      tenant: {
        ...clone(enterpriseSnapshot.tenant),
        billingEmail: undefined,
        billingStatus: "trialing"
      },
      implementationChecklist: [
        {
          ...clone(enterpriseSnapshot.implementationChecklist[0]),
          id: "check_required",
          required: true,
          status: "in_progress"
        }
      ],
      approvals: [
        {
          ...clone(enterpriseSnapshot.approvals[0]),
          id: "approval_pending",
          status: "pending"
        }
      ],
      reviewTasks: [
        {
          ...clone(enterpriseSnapshot.reviewTasks[0]),
          id: "task_pending",
          approvalId: "approval_pending",
          status: "open"
        }
      ]
    };
    const calls: string[] = [];
    const procurementReadiness = {
      status: "ready"
    } as unknown as EnterpriseProcurementReadinessPacket;
    const trustEvidence = {
      status: "ready"
    } as unknown as EnterpriseTrustEvidencePacket;

    const result = await runLocalLaunchReadinessHardening({
      actorEmail: "admin@example.edu",
      buildProcurementReadiness: () => procurementReadiness,
      buildTrustEvidence: () => trustEvidence,
      getSnapshot: () => snapshot,
      hardenAccessReviewReadiness: vi.fn(async () => {
        calls.push("access_review");
      }),
      hardenAiSafetyReadiness: vi.fn(async () => {
        calls.push("ai_safety");
      }),
      hardenDataGovernanceReadiness: vi.fn(async () => {
        calls.push("data_governance");
      }),
      hardenIdpDirectoryReadiness: vi.fn(async () => {
        calls.push("idp");
      }),
      hardenPolicyReadiness: vi.fn(async () => {
        calls.push("policy");
      }),
      hardenSsoReadiness: vi.fn(async () => {
        calls.push("sso");
      }),
      input: {
        note: " Launch ready. "
      },
      updateApprovalStatus: vi.fn(async (approvalId, status) => {
        calls.push(`approval:${approvalId}:${status}`);
        snapshot = {
          ...snapshot,
          approvals: snapshot.approvals.map((approval) =>
            approval.id === approvalId ? { ...approval, status } : approval
          ),
          reviewTasks: snapshot.reviewTasks.map((task) =>
            task.approvalId === approvalId ? { ...task, status: "completed" } : task
          )
        };
        return snapshot;
      }),
      updateImplementationChecklistItem: vi.fn(async (input) => {
        calls.push(`checklist:${input.id}:${input.status}`);
        snapshot = {
          ...snapshot,
          implementationChecklist: snapshot.implementationChecklist.map((item) =>
            item.id === input.id ? { ...item, status: input.status } : item
          )
        };
        return snapshot;
      }),
      updateTenantPlan: vi.fn(async (input) => {
        calls.push(`billing:${input.billingStatus}:${input.billingEmail}`);
        snapshot = {
          ...snapshot,
          tenant: {
            ...snapshot.tenant,
            ...input
          }
        };
        return snapshot;
      })
    });

    expect(calls).toEqual([
      "sso",
      "idp",
      "access_review",
      "data_governance",
      "policy",
      "ai_safety",
      "checklist:check_required:completed",
      "approval:approval_pending:approved",
      "billing:active:admin@example.edu"
    ]);
    expect(result).toMatchObject({
      completedChecklistItemIds: ["check_required"],
      approvedApprovalIds: ["approval_pending"],
      completedReviewTaskIds: ["task_pending"],
      billingActivated: true
    });
    expect(result.procurementReadiness).toBe(procurementReadiness);
    expect(result.trustEvidence).toBe(trustEvidence);
  });

  it("runs local launch approval through readiness, activation, and owner sign-off", async () => {
    let snapshot: EnterpriseSnapshot = {
      ...clone(enterpriseSnapshot),
      tenant: {
        ...clone(enterpriseSnapshot.tenant),
        status: "implementation"
      }
    };
    const procurementReadiness = {
      status: "ready"
    } as unknown as EnterpriseProcurementReadinessPacket;
    const trustEvidence = {
      status: "ready"
    } as unknown as EnterpriseTrustEvidencePacket;
    const readinessResult = {
      approvedApprovalIds: ["approval_pending"],
      billingActivated: true,
      completedChecklistItemIds: ["check_required"],
      completedReviewTaskIds: ["task_pending"],
      procurementReadiness,
      snapshot,
      trustEvidence
    } satisfies HardenEnterpriseLaunchReadinessResult;
    const signedOffEvidence = {
      ownerSignOff: {
        status: "signed_off"
      }
    } as unknown as LaunchEvidencePacket;
    const hardenLaunchReadiness = vi.fn(async () => readinessResult);
    const activateTenantLaunch = vi.fn(async () => {
      snapshot = {
        ...snapshot,
        tenant: {
          ...snapshot.tenant,
          status: "active"
        }
      };
      return snapshot;
    });
    const buildLaunchEvidence = vi.fn(() => ({
      ownerSignOff: {
        status: "ready"
      }
    }) as unknown as LaunchEvidencePacket);
    const signOffTenantLaunch = vi.fn(async () => signedOffEvidence);

    const result = await runLocalLaunchApprovalHardening({
      activateTenantLaunch,
      buildLaunchEvidence,
      buildProcurementReadiness: () => procurementReadiness,
      buildTrustEvidence: () => trustEvidence,
      getSnapshot: () => snapshot,
      hardenLaunchReadiness,
      input: {
        acknowledgeCriticalRisks: true,
        acknowledgeWarnings: true,
        note: " Launch approval ready. "
      },
      signOffTenantLaunch
    });

    expect(hardenLaunchReadiness).toHaveBeenCalledWith({
      activateBilling: undefined,
      note: "Launch approval ready."
    });
    expect(activateTenantLaunch).toHaveBeenCalledWith({
      acknowledgeWarnings: true
    });
    expect(signOffTenantLaunch).toHaveBeenCalledWith({
      acknowledgeCriticalRisks: true,
      acknowledgeWarnings: true,
      note: "Launch approval ready."
    });
    expect(result).toMatchObject({
      approvedApprovalIds: ["approval_pending"],
      billingActivated: true,
      completedChecklistItemIds: ["check_required"],
      completedReviewTaskIds: ["task_pending"],
      ownerSignedOff: true,
      tenantActivated: true
    });
    expect(result.launchEvidence).toBe(signedOffEvidence);
    expect(result.procurementReadiness).toBe(procurementReadiness);
    expect(result.trustEvidence).toBe(trustEvidence);
  });
});
