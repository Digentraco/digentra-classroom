import { describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  LaunchWorkOrder,
  PolicyViolation
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  runPolicyReadinessHardeningWorkflow,
  runPolicyViolationStatusUpdateWorkflow,
  type PolicyReadinessHardeningWorkflowDependencies,
  type PolicyViolationWorkflowActor,
  type PolicyViolationStatusWorkflowDependencies
} from "./enterprisePolicyViolationWorkflow";

const now = new Date("2026-06-15T12:00:00.000Z");

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function actor(): PolicyViolationWorkflowActor {
  return {
    id: "admin_unit",
    tenantId: enterpriseSnapshot.tenant.id,
    name: "Admin Unit"
  };
}

function violation(overrides: Partial<PolicyViolation> = {}): PolicyViolation {
  return {
    id: "policy_violation_unit",
    tenantId: enterpriseSnapshot.tenant.id,
    decisionId: "policy_decision_unit",
    action: "assignment.deliver",
    severity: "critical",
    status: "open",
    actorId: "teacher_unit",
    actorName: "Teacher Unit",
    entityType: "assignment",
    entityId: "assignment_unit",
    reasons: ["Student delivery is blocked."],
    createdAt: "2026-06-15T00:00:00.000Z",
    ...overrides
  };
}

function stateWithViolation(policyViolation: PolicyViolation): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot: {
      ...clone(enterpriseSnapshot),
      policyViolations: [policyViolation]
    } as EnterpriseSnapshot,
    updatedAt: now.toISOString()
  };
}

function workOrder(overrides: Partial<LaunchWorkOrder> = {}): LaunchWorkOrder {
  return {
    id: "work_order_unit",
    tenantId: enterpriseSnapshot.tenant.id,
    organizationUnitId: "org_unit",
    organizationUnitName: "Unit School",
    category: "policy_remediation",
    title: "Resolve policy violation",
    description: "Resolve policy violation before launch.",
    priority: "urgent",
    status: "open",
    dueAt: "2026-06-16T00:00:00.000Z",
    sourcePolicyViolationId: "policy_violation_unit",
    createdAt: now.toISOString(),
    ...overrides
  };
}

function stateWithPolicyReadiness(input: {
  launchWorkOrders?: LaunchWorkOrder[];
  policyViolations: PolicyViolation[];
}): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot: {
      ...clone(enterpriseSnapshot),
      launchWorkOrders: input.launchWorkOrders ?? [],
      policyViolations: input.policyViolations
    } as EnterpriseSnapshot,
    updatedAt: now.toISOString()
  };
}

function dependencies(
  stateRef: { state: EnterpriseStateFile }
): PolicyViolationStatusWorkflowDependencies<PolicyViolationWorkflowActor> {
  return {
    assertTenantScoped: (scopedActor, tenantId) => {
      expect(scopedActor.tenantId).toBe(tenantId);
    },
    createAuditLogEntry: (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
      action,
      actorId: auditActor.id,
      actorName: auditActor.name,
      actorRoles: ["school_admin"],
      createdAt: now.toISOString(),
      entityId,
      entityType,
      id: `audit_${action}`,
      metadata,
      tenantId: auditActor.tenantId
    }),
    loadState: async () => stateRef.state,
    updateState: async (mutator) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    }
  };
}

function readinessDependencies(
  stateRef: { state: EnterpriseStateFile }
): PolicyReadinessHardeningWorkflowDependencies<PolicyViolationWorkflowActor> {
  return {
    assertTenantScoped: vi.fn((scopedActor, tenantId) => {
      expect(scopedActor.tenantId).toBe(tenantId);
    }),
    buildEnterpriseProcurementReadinessPacket: vi.fn(
      (stateSnapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]) =>
        ({
          auditLogCount: auditLog.length,
          tenantId: stateSnapshot.tenant.id
        }) as unknown as EnterpriseProcurementReadinessPacket
    ),
    buildEnterpriseTrustEvidencePacket: vi.fn(
      (stateSnapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]) =>
        ({
          auditLogCount: auditLog.length,
          tenantId: stateSnapshot.tenant.id
        }) as never
    ),
    createPolicyViolationWorkOrders: vi.fn(async (request) => {
      const createdWorkOrder = workOrder();
      stateRef.state = {
        ...stateRef.state,
        snapshot: {
          ...stateRef.state.snapshot,
          launchWorkOrders: [createdWorkOrder, ...stateRef.state.snapshot.launchWorkOrders]
        }
      };

      return {
        queue: {} as never,
        skippedViolationIds: [],
        snapshot: stateRef.state.snapshot,
        workOrders: [createdWorkOrder]
      };
    }),
    loadState: vi.fn(async () => stateRef.state),
    updateLaunchWorkOrder: vi.fn(async (request) => {
      stateRef.state = {
        ...stateRef.state,
        snapshot: {
          ...stateRef.state.snapshot,
          launchWorkOrders: stateRef.state.snapshot.launchWorkOrders.map((item) =>
            item.id === request.id
              ? {
                  ...item,
                  completedAt: now.toISOString(),
                  status: request.status ?? item.status,
                  updatedAt: now.toISOString()
                }
              : item
          ),
          policyViolations: stateRef.state.snapshot.policyViolations.map((item) =>
            item.id === "policy_violation_unit"
              ? {
                  ...item,
                  resolvedAt: now.toISOString(),
                  resolvedBy: "Admin Unit",
                  resolutionNote: request.note,
                  status: "resolved"
                }
              : item
          )
        }
      };

      return stateRef.state.snapshot;
    }),
    updatePolicyViolationStatus: vi.fn(async (violationId, request, workflowActor) => {
      stateRef.state = {
        ...stateRef.state,
        snapshot: {
          ...stateRef.state.snapshot,
          policyViolations: stateRef.state.snapshot.policyViolations.map((item) =>
            item.id === violationId
              ? {
                  ...item,
                  resolvedAt: now.toISOString(),
                  resolvedBy: workflowActor.name,
                  resolutionNote: request.resolutionNote,
                  status: request.status
                }
              : item
          )
        }
      };

      return stateRef.state.snapshot;
    })
  };
}

describe("enterprise policy violation workflow", () => {
  it("acknowledges open policy violations with audit evidence", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const stateRef = { state: stateWithViolation(violation()) };

    const snapshot = await runPolicyViolationStatusUpdateWorkflow({
      actor: actor(),
      dependencies: dependencies(stateRef),
      request: { status: "acknowledged" },
      violationId: "policy_violation_unit"
    });

    expect(snapshot.policyViolations[0]).toMatchObject({
      status: "acknowledged",
      acknowledgedAt: now.toISOString(),
      acknowledgedBy: "Admin Unit"
    });
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "policy.violation.acknowledged",
      entityType: "policy_violation",
      entityId: "policy_violation_unit",
      metadata: {
        action: "assignment.deliver",
        severity: "critical",
        status: "acknowledged",
        resolutionNote: null
      }
    });
    vi.useRealTimers();
  });

  it("resolves policy violations only with a resolution note", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const stateRef = { state: stateWithViolation(violation()) };

    await expect(
      runPolicyViolationStatusUpdateWorkflow({
        actor: actor(),
        dependencies: dependencies(stateRef),
        request: { status: "resolved" },
        violationId: "policy_violation_unit"
      })
    ).rejects.toThrow("Resolution note is required.");

    const snapshot = await runPolicyViolationStatusUpdateWorkflow({
      actor: actor(),
      dependencies: dependencies(stateRef),
      request: {
        status: "resolved",
        resolutionNote: "  Remediation evidence attached. "
      },
      violationId: "policy_violation_unit"
    });

    expect(snapshot.policyViolations[0]).toMatchObject({
      status: "resolved",
      resolvedAt: now.toISOString(),
      resolvedBy: "Admin Unit",
      resolutionNote: "Remediation evidence attached."
    });
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "policy.violation.resolved",
      metadata: {
        resolutionNote: "Remediation evidence attached.",
        status: "resolved"
      }
    });
    vi.useRealTimers();
  });

  it("rejects updates for already resolved policy violations", async () => {
    const stateRef = {
      state: stateWithViolation(violation({ status: "resolved" }))
    };

    await expect(
      runPolicyViolationStatusUpdateWorkflow({
        actor: actor(),
        dependencies: dependencies(stateRef),
        request: { status: "acknowledged" },
        violationId: "policy_violation_unit"
      })
    ).rejects.toThrow("Resolved policy violations cannot be updated.");
  });

  it("updates policy violation status from the authoritative snapshot when file state is stale", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const stateRef = {
      state: stateWithViolation(violation({ status: "resolved" }))
    };
    const baseSnapshot = {
      ...stateRef.state.snapshot,
      policyViolations: [violation({ status: "open" })]
    } as EnterpriseSnapshot;

    const snapshot = await runPolicyViolationStatusUpdateWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: dependencies(stateRef),
      request: { status: "acknowledged" },
      violationId: "policy_violation_unit"
    });

    expect(snapshot.policyViolations[0]).toMatchObject({
      acknowledgedAt: now.toISOString(),
      acknowledgedBy: "Admin Unit",
      status: "acknowledged"
    });
    expect(stateRef.state.snapshot.policyViolations[0]).toMatchObject({
      status: "acknowledged"
    });
    vi.useRealTimers();
  });

  it("hardens policy readiness through work orders and direct violation resolution", async () => {
    const stateRef = {
      state: stateWithPolicyReadiness({
        policyViolations: [
          violation({ id: "policy_violation_unit", status: "open" }),
          violation({ id: "direct_violation", status: "acknowledged" })
        ]
      })
    };
    const workflowActor = actor();
    const workflowDependencies = readinessDependencies(stateRef);

    const result = await runPolicyReadinessHardeningWorkflow({
      actor: workflowActor,
      dependencies: workflowDependencies,
      request: { note: "Launch policy remediation complete." }
    });

    expect(workflowDependencies.createPolicyViolationWorkOrders).toHaveBeenCalledWith(
      { note: "Launch policy remediation complete." },
      workflowActor,
      undefined
    );
    expect(workflowDependencies.updateLaunchWorkOrder).toHaveBeenCalledWith(
      {
        id: "work_order_unit",
        note: "Launch policy remediation complete.",
        status: "completed"
      },
      workflowActor,
      expect.objectContaining({
        tenant: expect.objectContaining({ id: enterpriseSnapshot.tenant.id })
      })
    );
    expect(workflowDependencies.updatePolicyViolationStatus).toHaveBeenCalledWith(
      "direct_violation",
      {
        resolutionNote: "Launch policy remediation complete.",
        status: "resolved"
      },
      workflowActor,
      expect.objectContaining({
        tenant: expect.objectContaining({ id: enterpriseSnapshot.tenant.id })
      })
    );
    expect(result).toMatchObject({
      completedWorkOrderIds: ["work_order_unit"],
      createdWorkOrderIds: ["work_order_unit"],
      openPolicyViolations: 0,
      resolvedViolationIds: ["policy_violation_unit", "direct_violation"]
    });
  });

  it("passes the authoritative base snapshot through policy readiness hardening children", async () => {
    const stateRef = {
      state: stateWithPolicyReadiness({
        launchWorkOrders: [],
        policyViolations: []
      })
    };
    const baseState = stateWithPolicyReadiness({
      policyViolations: [violation({ id: "policy_violation_unit", status: "open" })]
    });
    const baseSnapshot = baseState.snapshot;
    const workflowDependencies = readinessDependencies(stateRef);
    const createdWorkOrder = workOrder();

    workflowDependencies.createPolicyViolationWorkOrders = vi.fn(
      async (_request, _actor, childBaseSnapshot) => {
        expect(childBaseSnapshot).toBe(baseSnapshot);
        stateRef.state = {
          ...stateRef.state,
          snapshot: {
            ...baseSnapshot,
            launchWorkOrders: [createdWorkOrder]
          }
        };

        return {
          queue: {} as never,
          skippedViolationIds: [],
          snapshot: stateRef.state.snapshot,
          workOrders: [createdWorkOrder]
        };
      }
    );

    const result = await runPolicyReadinessHardeningWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: workflowDependencies,
      request: { note: "Base snapshot remediation complete." }
    });

    expect(workflowDependencies.updateLaunchWorkOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "work_order_unit"
      }),
      actor(),
      expect.objectContaining({
        launchWorkOrders: expect.arrayContaining([createdWorkOrder])
      })
    );
    expect(result.createdWorkOrderIds).toEqual(["work_order_unit"]);
  });

  it("uses the default policy readiness note when the request note is blank", async () => {
    const stateRef = {
      state: stateWithPolicyReadiness({
        policyViolations: [violation({ id: "policy_violation_unit", status: "open" })]
      })
    };
    const workflowDependencies = readinessDependencies(stateRef);

    await runPolicyReadinessHardeningWorkflow({
      actor: actor(),
      dependencies: workflowDependencies,
      request: { note: "   " }
    });

    expect(workflowDependencies.createPolicyViolationWorkOrders).toHaveBeenCalledWith(
      {
        note: "Policy remediation completed by Admin Unit; violations were reviewed and resolved for procurement evidence."
      },
      actor(),
      undefined
    );
  });
});
