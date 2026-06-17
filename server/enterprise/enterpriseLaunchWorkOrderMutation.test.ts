import { describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  EnterpriseRole,
  LaunchWorkOrder,
  PolicyViolation
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyLaunchWorkOrderMutation,
  applyLaunchWorkOrderMutationStatePatch,
  launchWorkOrderPolicyViolationResolvedAuditMetadata,
  launchWorkOrderUpdatedAuditMetadata,
  prepareLaunchWorkOrderMutation,
  runLaunchWorkOrderUpdateWorkflow,
  type LaunchWorkOrderUpdateWorkflowDependencies
} from "./enterpriseLaunchWorkOrderMutation";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function snapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    ...overrides
  };
}

function workOrder(overrides: Partial<LaunchWorkOrder> = {}): LaunchWorkOrder {
  return {
    ...clone(enterpriseSnapshot.launchWorkOrders[0]),
    id: "launch_work_order_unit",
    organizationUnitId: enterpriseSnapshot.organizationUnits[0].id,
    organizationUnitName: enterpriseSnapshot.organizationUnits[0].name,
    sourcePolicyViolationId: undefined,
    status: "open",
    ...overrides
  };
}

const ownerActor: {
  id: string;
  name: string;
  organizationUnitId?: string;
  roles: EnterpriseRole[];
  tenantId: string;
} = {
  id: enterpriseSnapshot.user.id,
  name: enterpriseSnapshot.user.name,
  organizationUnitId: undefined,
  roles: ["owner"],
  tenantId: enterpriseSnapshot.tenant.id
};

function policyViolation(overrides: Partial<PolicyViolation> = {}): PolicyViolation {
  return {
    action: "assignment.create",
    actorId: "user_unit",
    actorName: "Unit Admin",
    createdAt: "2026-06-14T00:00:00.000Z",
    decisionId: "decision_unit",
    entityId: "resource_unit",
    entityType: "resource",
    id: "policy_violation_unit",
    reasons: ["Unit policy violation"],
    severity: "warning",
    tenantId: enterpriseSnapshot.tenant.id,
    status: "open",
    ...overrides
  };
}

function stateFile(input: {
  launchWorkOrders: LaunchWorkOrder[];
  policyViolations?: PolicyViolation[];
}): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot: snapshot({
      launchWorkOrders: input.launchWorkOrders,
      policyViolations: input.policyViolations ?? []
    }),
    updatedAt: "2026-06-14T00:00:00.000Z"
  };
}

function workflowDependencies(
  stateRef: { state: EnterpriseStateFile }
): LaunchWorkOrderUpdateWorkflowDependencies<typeof ownerActor> {
  return {
    assertTenantScoped: vi.fn((actor, tenantId) => {
      expect(actor.tenantId).toBe(tenantId);
    }),
    createAuditLogEntry: vi.fn(
      (_actor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: ownerActor.id,
        actorName: ownerActor.name,
        actorRoles: ownerActor.roles,
        createdAt: "2026-06-14T00:00:00.000Z",
        entityId,
        entityType,
        id: `audit_${action}`,
        metadata,
        tenantId: ownerActor.tenantId
      })
    ),
    isLaunchWorkOrderVisibleToActor: vi.fn(() => true),
    loadState: vi.fn(async () => stateRef.state),
    updateState: vi.fn(async (mutator) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    })
  };
}

describe("enterprise launch work order mutation", () => {
  it("requires a completion note before resolving a linked policy violation", () => {
    const violation: PolicyViolation = {
      action: "assignment.create",
      actorId: "user_unit",
      actorName: "Unit Admin",
      createdAt: "2026-06-14T00:00:00.000Z",
      decisionId: "decision_unit",
      entityId: "resource_unit",
      entityType: "resource",
      id: "policy_violation_unit",
      reasons: ["Unit policy violation"],
      severity: "warning",
      tenantId: enterpriseSnapshot.tenant.id,
      status: "open"
    };

    expect(() =>
      prepareLaunchWorkOrderMutation({
        actor: ownerActor,
        mutation: {
          id: "launch_work_order_unit",
          status: "completed"
        },
        snapshot: snapshot({ policyViolations: [violation] }),
        workOrder: workOrder({ sourcePolicyViolationId: violation.id })
      })
    ).toThrow(
      "Policy remediation work orders require a completion note before resolving the linked violation."
    );
  });

  it("creates assignment and escalation evidence for owner and blocked status changes", () => {
    const targetOwner = enterpriseSnapshot.teachers.find((teacher) => teacher.status === "active")!;
    const order = workOrder({
      escalationLevel: 1,
      organizationUnitId: targetOwner.organizationUnitId ?? enterpriseSnapshot.organizationUnits[0].id,
      ownerName: "Previous Owner",
      ownerUserId: "teacher_previous",
      status: "in_progress"
    });
    const preparation = prepareLaunchWorkOrderMutation({
      actor: ownerActor,
      mutation: {
        id: order.id,
        note: "Blocked by SSO evidence.",
        ownerUserId: targetOwner.id,
        status: "blocked"
      },
      now: "2026-06-14T00:00:00.000Z",
      snapshot: snapshot(),
      workOrder: order
    });

    expect(preparation.assignmentEvent).toMatchObject({
      actorId: ownerActor.id,
      nextOwnerName: targetOwner.name,
      note: "Blocked by SSO evidence.",
      previousOwnerName: "Previous Owner"
    });
    expect(preparation.escalationNotification).toMatchObject({
      category: "launch_readiness",
      entityId: order.id,
      severity: "critical",
      status: "unread"
    });
    expect(preparation.escalationEvent).toMatchObject({
      level: 2,
      notificationId: preparation.escalationNotification?.id,
      reason: "Blocked by SSO evidence."
    });
  });

  it("applies launch work order mutation without changing unrelated fields", () => {
    const violation: PolicyViolation = {
      action: "assignment.create",
      actorId: "user_unit",
      actorName: "Unit Admin",
      createdAt: "2026-06-14T00:00:00.000Z",
      decisionId: "decision_unit",
      entityId: "resource_unit",
      entityType: "resource",
      id: "policy_violation_unit",
      reasons: ["Unit policy violation"],
      severity: "warning",
      tenantId: enterpriseSnapshot.tenant.id,
      status: "open"
    };
    const order = workOrder({
      assignmentHistory: [],
      completedAt: undefined,
      escalationHistory: [],
      sourcePolicyViolationId: violation.id,
      status: "open"
    });
    const preparation = prepareLaunchWorkOrderMutation({
      actor: ownerActor,
      mutation: {
        dueAt: "2026-07-01T00:00:00.000Z",
        id: order.id,
        note: "Resolved with launch evidence.",
        priority: "urgent",
        status: "completed"
      },
      now: "2026-06-14T00:00:00.000Z",
      snapshot: snapshot({ policyViolations: [violation] }),
      workOrder: order
    });

    const updated = applyLaunchWorkOrderMutation({
      assignmentEvent: preparation.assignmentEvent,
      escalationEvent: preparation.escalationEvent,
      mutation: {
        dueAt: "2026-07-01T00:00:00.000Z",
        id: order.id,
        note: "Resolved with launch evidence.",
        priority: "urgent",
        status: "completed"
      },
      now: preparation.now,
      targetOwner: preparation.targetOwner,
      workOrder: order
    });
    const auditEntry: AuditLogEntry = {
      action: "launch.work_order.updated",
      actorId: ownerActor.id,
      actorName: ownerActor.name,
      actorRoles: ownerActor.roles,
      createdAt: "2026-06-14T00:00:00.000Z",
      entityId: order.id,
      entityType: "launch_work_order",
      id: "audit_work_order_updated",
      metadata: launchWorkOrderUpdatedAuditMetadata({
        mutation: {
          dueAt: "2026-07-01T00:00:00.000Z",
          id: order.id,
          note: "Resolved with launch evidence.",
          priority: "urgent",
          status: "completed"
        },
        preparation,
        workOrder: order
      }),
      tenantId: enterpriseSnapshot.tenant.id
    };
    const state = applyLaunchWorkOrderMutationStatePatch({
      actorName: ownerActor.name,
      auditEntries: [auditEntry],
      mutation: {
        dueAt: "2026-07-01T00:00:00.000Z",
        id: order.id,
        note: "Resolved with launch evidence.",
        priority: "urgent",
        status: "completed"
      },
      preparation,
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: snapshot({
          launchWorkOrders: [order],
          policyViolations: [violation]
        }),
        updatedAt: "2026-06-14T00:00:00.000Z"
      },
      workOrder: order
    });

    expect(updated).toMatchObject({
      completedAt: "2026-06-14T00:00:00.000Z",
      dueAt: "2026-07-01T00:00:00.000Z",
      id: order.id,
      priority: "urgent",
      status: "completed",
      updatedAt: "2026-06-14T00:00:00.000Z"
    });
    expect(state.auditLog[0]).toBe(auditEntry);
    expect(state.snapshot.launchWorkOrders[0]).toMatchObject({
      id: order.id,
      status: "completed"
    });
    expect(state.snapshot.policyViolations[0]).toMatchObject({
      id: violation.id,
      resolutionNote: "Resolved with launch evidence. Remediated through work order launch_work_order_unit.",
      resolvedBy: ownerActor.name,
      status: "resolved"
    });
    expect(
      launchWorkOrderPolicyViolationResolvedAuditMetadata({
        policyResolutionNote: preparation.policyResolutionNote,
        workOrder: order
      })
    ).toEqual({
      resolutionNote: "Resolved with launch evidence.",
      sourceWorkOrderId: order.id,
      status: "resolved"
    });
  });

  it("runs launch work order update workflow with live policy resolution audit", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-14T00:00:00.000Z"));
    const violation = policyViolation();
    const order = workOrder({
      sourcePolicyViolationId: violation.id,
      status: "open"
    });
    const stateRef = {
      state: stateFile({
        launchWorkOrders: [order],
        policyViolations: [violation]
      })
    };
    const dependencies = workflowDependencies(stateRef);

    const result = await runLaunchWorkOrderUpdateWorkflow({
      actor: ownerActor,
      dependencies,
      request: {
        id: order.id,
        note: "Resolved with launch evidence.",
        status: "completed"
      }
    });

    expect(result.launchWorkOrders[0]).toMatchObject({
      completedAt: "2026-06-14T00:00:00.000Z",
      id: order.id,
      status: "completed"
    });
    expect(result.policyViolations[0]).toMatchObject({
      id: violation.id,
      resolutionNote: "Resolved with launch evidence. Remediated through work order launch_work_order_unit.",
      resolvedBy: ownerActor.name,
      status: "resolved"
    });
    expect(dependencies.createAuditLogEntry).toHaveBeenCalledTimes(2);
    expect(stateRef.state.auditLog.map((entry) => entry.action)).toEqual([
      "launch.work_order.updated",
      "policy.violation.resolved"
    ]);
    vi.useRealTimers();
  });

  it("uses the authoritative snapshot for linked policy remediation when file state is stale", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-14T00:00:00.000Z"));
    const violation = policyViolation();
    const staleOrder = workOrder({
      sourcePolicyViolationId: undefined,
      status: "open"
    });
    const authoritativeOrder = workOrder({
      sourcePolicyViolationId: violation.id,
      status: "open"
    });
    const stateRef = {
      state: stateFile({
        launchWorkOrders: [staleOrder],
        policyViolations: []
      })
    };
    const baseSnapshot = snapshot({
      launchWorkOrders: [authoritativeOrder],
      policyViolations: [violation]
    });

    const result = await runLaunchWorkOrderUpdateWorkflow({
      actor: ownerActor,
      baseSnapshot,
      dependencies: workflowDependencies(stateRef),
      request: {
        id: authoritativeOrder.id,
        note: "Resolved with authoritative DB evidence.",
        status: "completed"
      }
    });

    expect(result.launchWorkOrders[0]).toMatchObject({
      completedAt: "2026-06-14T00:00:00.000Z",
      sourcePolicyViolationId: violation.id,
      status: "completed"
    });
    expect(result.policyViolations[0]).toMatchObject({
      id: violation.id,
      resolutionNote:
        "Resolved with authoritative DB evidence. Remediated through work order launch_work_order_unit.",
      status: "resolved"
    });
    expect(stateRef.state.snapshot.policyViolations[0]).toMatchObject({
      id: violation.id,
      status: "resolved"
    });
    vi.useRealTimers();
  });

  it("rechecks live work order existence before writing update audits", async () => {
    const order = workOrder();
    const stateRef = {
      state: stateFile({
        launchWorkOrders: [order]
      })
    };
    const dependencies = workflowDependencies(stateRef);
    const updateState = dependencies.updateState as unknown as {
      mockImplementationOnce: (
        implementation: (
          mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
        ) => Promise<EnterpriseStateFile>
      ) => void;
    };
    updateState.mockImplementationOnce(async (mutator) => {
      stateRef.state = {
        ...stateRef.state,
        snapshot: {
          ...stateRef.state.snapshot,
          launchWorkOrders: []
        }
      };
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    });

    await expect(
      runLaunchWorkOrderUpdateWorkflow({
        actor: ownerActor,
        dependencies,
        request: {
          id: order.id,
          status: "blocked"
        }
      })
    ).rejects.toThrow("Launch work order was not found.");
    expect(dependencies.createAuditLogEntry).not.toHaveBeenCalled();
  });
});
