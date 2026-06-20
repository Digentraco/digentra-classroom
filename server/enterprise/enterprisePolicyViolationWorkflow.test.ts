import { afterEach, describe, expect, it, vi } from "vitest";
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
    assertTenantScoped: vi.fn((scopedActor, tenantId) => {
      expect(scopedActor.tenantId).toBe(tenantId);
    }),
    createAuditLogEntry: vi.fn((auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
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
    })),
    loadState: vi.fn(async () => stateRef.state),
    updateState: vi.fn(async (mutator) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    })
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
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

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

  it("persists production policy violation status updates through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    vi.useFakeTimers();
    vi.setSystemTime(now);

    const stateRef = {
      state: stateWithViolation(violation({ status: "resolved" }))
    };
    const workflowDependencies = dependencies(stateRef);
    workflowDependencies.loadState = vi.fn(async () => {
      throw new Error("Production policy violation status update must not load JSON state.");
    });
    workflowDependencies.updateState = vi.fn(async () => {
      throw new Error("Production policy violation status update must not update JSON state.");
    });
    const persistPolicyViolationStatusUpdateToPostgres = vi.fn(
      async (input: {
        auditLog: AuditLogEntry[];
        snapshot: EnterpriseSnapshot;
      }) => input.snapshot
    );
    workflowDependencies.persistPolicyViolationStatusUpdateToPostgres =
      persistPolicyViolationStatusUpdateToPostgres;

    const snapshot = await runPolicyViolationStatusUpdateWorkflow({
      actor: actor(),
      baseSnapshot: {
        ...stateRef.state.snapshot,
        policyViolations: [violation({ status: "open" })]
      } as EnterpriseSnapshot,
      dependencies: workflowDependencies,
      request: {
        resolutionNote: "Production remediation evidence attached.",
        status: "resolved"
      },
      violationId: "policy_violation_unit"
    });

    expect(snapshot.policyViolations[0]).toMatchObject({
      resolutionNote: "Production remediation evidence attached.",
      resolvedAt: now.toISOString(),
      resolvedBy: "Admin Unit",
      status: "resolved"
    });
    expect(persistPolicyViolationStatusUpdateToPostgres).toHaveBeenCalledTimes(1);
    expect(
      persistPolicyViolationStatusUpdateToPostgres.mock.calls[0][0].auditLog.map(
        (entry) => entry.action
      )
    ).toEqual(["policy.violation.resolved"]);
    expect(workflowDependencies.loadState).not.toHaveBeenCalled();
    expect(workflowDependencies.updateState).not.toHaveBeenCalled();
  });

  it("requires PostgreSQL authority before production policy violation status updates", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const stateRef = { state: stateWithViolation(violation()) };
    const workflowDependencies = dependencies(stateRef);
    workflowDependencies.loadState = vi.fn(async () => {
      throw new Error("Production policy violation status update must not load JSON state.");
    });
    workflowDependencies.updateState = vi.fn(async () => {
      throw new Error("Production policy violation status update must not update JSON state.");
    });
    workflowDependencies.persistPolicyViolationStatusUpdateToPostgres = vi.fn(
      async (input: {
        auditLog: AuditLogEntry[];
        snapshot: EnterpriseSnapshot;
      }) => input.snapshot
    );

    await expect(
      runPolicyViolationStatusUpdateWorkflow({
        actor: actor(),
        dependencies: workflowDependencies,
        request: { status: "acknowledged" },
        violationId: "policy_violation_unit"
      })
    ).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative policy violation status update requires a PostgreSQL-backed base snapshot.",
      status: 503
    });

    const dependenciesWithoutPersist = dependencies(stateRef);
    dependenciesWithoutPersist.loadState = workflowDependencies.loadState;
    dependenciesWithoutPersist.updateState = workflowDependencies.updateState;

    await expect(
      runPolicyViolationStatusUpdateWorkflow({
        actor: actor(),
        baseSnapshot: stateRef.state.snapshot,
        dependencies: dependenciesWithoutPersist,
        request: { status: "acknowledged" },
        violationId: "policy_violation_unit"
      })
    ).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative policy violation status update persistence is required in production.",
      status: 503
    });

    expect(workflowDependencies.loadState).not.toHaveBeenCalled();
    expect(workflowDependencies.updateState).not.toHaveBeenCalled();
  });

  it("rejects malformed policy violation status input before state access", async () => {
    const stateRef = { state: stateWithViolation(violation()) };
    const workflowDependencies = dependencies(stateRef);

    await expect(
      runPolicyViolationStatusUpdateWorkflow({
        actor: actor(),
        dependencies: workflowDependencies,
        request: {
          resolutionNote: "bad\u0000note",
          status: "open",
          tenantId: "tenant_injection"
        } as never,
        violationId: "../policy_violation_unit"
      })
    ).rejects.toMatchObject({
      status: 400
    });

    expect(workflowDependencies.loadState).not.toHaveBeenCalled();
    expect(workflowDependencies.updateState).not.toHaveBeenCalled();
    expect(workflowDependencies.createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed policy violation actors before status state access", async () => {
    const stateRef = { state: stateWithViolation(violation()) };
    const workflowDependencies = dependencies(stateRef);

    await expect(
      runPolicyViolationStatusUpdateWorkflow({
        actor: {
          id: "../admin_unit",
          name: "",
          tenantId: enterpriseSnapshot.tenant.id
        } as PolicyViolationWorkflowActor,
        dependencies: workflowDependencies,
        request: { status: "acknowledged" },
        violationId: "policy_violation_unit"
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise policy violation workflow actor is invalid"),
      status: 400
    });

    expect(workflowDependencies.loadState).not.toHaveBeenCalled();
    expect(workflowDependencies.updateState).not.toHaveBeenCalled();
    expect(workflowDependencies.createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant policy violation status base snapshots before state access", async () => {
    const stateRef = { state: stateWithViolation(violation()) };
    const workflowDependencies = dependencies(stateRef);
    const crossTenantSnapshot = {
      ...stateRef.state.snapshot,
      tenant: {
        ...stateRef.state.snapshot.tenant,
        id: "tenant_escape"
      }
    } as EnterpriseSnapshot;
    workflowDependencies.assertTenantScoped = vi.fn();

    await expect(
      runPolicyViolationStatusUpdateWorkflow({
        actor: actor(),
        baseSnapshot: crossTenantSnapshot,
        dependencies: workflowDependencies,
        request: { status: "acknowledged" },
        violationId: "policy_violation_unit"
      })
    ).rejects.toMatchObject({
      message: "Policy violation status base snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(workflowDependencies.assertTenantScoped).not.toHaveBeenCalled();
    expect(workflowDependencies.loadState).not.toHaveBeenCalled();
    expect(workflowDependencies.updateState).not.toHaveBeenCalled();
    expect(workflowDependencies.createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant persisted production policy violation status snapshots", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const stateRef = { state: stateWithViolation(violation({ status: "open" })) };
    const workflowDependencies = dependencies(stateRef);
    workflowDependencies.loadState = vi.fn(async () => {
      throw new Error("Production policy violation status update must not load JSON state.");
    });
    workflowDependencies.updateState = vi.fn(async () => {
      throw new Error("Production policy violation status update must not update JSON state.");
    });
    const persistPolicyViolationStatusUpdateToPostgres = vi.fn(
      async ({ snapshot }: { auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot }) => ({
        ...snapshot,
        tenant: {
          ...snapshot.tenant,
          id: "tenant_escape"
        }
      })
    );
    workflowDependencies.persistPolicyViolationStatusUpdateToPostgres =
      persistPolicyViolationStatusUpdateToPostgres;

    await expect(
      runPolicyViolationStatusUpdateWorkflow({
        actor: actor(),
        baseSnapshot: stateRef.state.snapshot,
        dependencies: workflowDependencies,
        request: {
          resolutionNote: "Production remediation evidence attached.",
          status: "resolved"
        },
        violationId: "policy_violation_unit"
      })
    ).rejects.toMatchObject({
      message: "Persisted policy violation status snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(workflowDependencies.loadState).not.toHaveBeenCalled();
    expect(workflowDependencies.updateState).not.toHaveBeenCalled();
    expect(persistPolicyViolationStatusUpdateToPostgres).toHaveBeenCalledTimes(1);
  });

  it("rejects cross-tenant policy violation status live state before audit or persistence", async () => {
    let state = stateWithViolation(violation({ status: "open" }));
    const workflowDependencies = dependencies({ state });
    workflowDependencies.loadState = vi.fn(async () => state);
    workflowDependencies.updateState = vi.fn(async (mutator) => {
      const crossTenantState = {
        ...state,
        snapshot: {
          ...state.snapshot,
          tenant: {
            ...state.snapshot.tenant,
            id: "tenant_escape"
          }
        }
      };
      state = mutator(crossTenantState);
      return state;
    });

    await expect(
      runPolicyViolationStatusUpdateWorkflow({
        actor: actor(),
        dependencies: workflowDependencies,
        request: { status: "acknowledged" },
        violationId: "policy_violation_unit"
      })
    ).rejects.toMatchObject({
      message: "Policy violation status live snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(workflowDependencies.createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed policy violation actors before policy readiness state access", async () => {
    const stateRef = {
      state: stateWithPolicyReadiness({
        policyViolations: [violation({ id: "policy_violation_unit", status: "open" })]
      })
    };
    const workflowDependencies = readinessDependencies(stateRef);

    await expect(
      runPolicyReadinessHardeningWorkflow({
        actor: {
          id: "../admin_unit",
          name: "",
          tenantId: enterpriseSnapshot.tenant.id
        } as PolicyViolationWorkflowActor,
        dependencies: workflowDependencies,
        request: { note: "Policy remediation complete." }
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise policy violation workflow actor is invalid"),
      status: 400
    });

    expect(workflowDependencies.createPolicyViolationWorkOrders).not.toHaveBeenCalled();
    expect(workflowDependencies.loadState).not.toHaveBeenCalled();
    expect(workflowDependencies.updateLaunchWorkOrder).not.toHaveBeenCalled();
    expect(workflowDependencies.updatePolicyViolationStatus).not.toHaveBeenCalled();
    expect(workflowDependencies.buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(workflowDependencies.buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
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

  it("hardens production policy readiness through PostgreSQL-authoritative child snapshots without file reloads", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const linkedViolation = violation({ id: "policy_violation_unit", status: "open" });
    const directViolation = violation({ id: "direct_violation", status: "acknowledged" });
    const baseState = stateWithPolicyReadiness({
      policyViolations: [linkedViolation, directViolation]
    });
    const baseSnapshot = baseState.snapshot;
    const createdWorkOrder = workOrder({
      id: "work_order_linked",
      sourcePolicyViolationId: linkedViolation.id
    });
    const createdSnapshot = {
      ...baseSnapshot,
      launchWorkOrders: [createdWorkOrder]
    } as EnterpriseSnapshot;
    const afterWorkOrderSnapshot = {
      ...createdSnapshot,
      launchWorkOrders: [
        {
          ...createdWorkOrder,
          completedAt: now.toISOString(),
          status: "completed",
          updatedAt: now.toISOString()
        }
      ],
      policyViolations: createdSnapshot.policyViolations.map((item) =>
        item.id === linkedViolation.id
          ? {
              ...item,
              resolutionNote: "Launch policy remediation complete.",
              resolvedAt: now.toISOString(),
              resolvedBy: "Admin Unit",
              status: "resolved"
            }
          : item
      )
    } as EnterpriseSnapshot;
    const finalSnapshot = {
      ...afterWorkOrderSnapshot,
      policyViolations: afterWorkOrderSnapshot.policyViolations.map((item) =>
        item.id === directViolation.id
          ? {
              ...item,
              resolutionNote: "Launch policy remediation complete.",
              resolvedAt: now.toISOString(),
              resolvedBy: "Admin Unit",
              status: "resolved"
            }
          : item
      )
    } as EnterpriseSnapshot;
    const workflowActor = actor();
    const baseAuditLog: AuditLogEntry[] = [
      {
        action: "policy.violation.resolved",
        actorId: workflowActor.id,
        actorName: workflowActor.name,
        actorRoles: ["school_admin"],
        createdAt: now.toISOString(),
        entityId: linkedViolation.id,
        entityType: "policy_violation",
        id: "audit_policy_readiness_base",
        metadata: { status: "resolved" },
        tenantId: workflowActor.tenantId
      }
    ];
    const stateRef = { state: baseState };
    const workflowDependencies = readinessDependencies(stateRef);

    workflowDependencies.loadState = vi.fn(async () => {
      throw new Error("Production policy readiness hardening must not load JSON state.");
    });
    workflowDependencies.createPolicyViolationWorkOrders = vi.fn(
      async (request, scopedActor, childBaseSnapshot) => {
        expect(request).toEqual({ note: "Launch policy remediation complete." });
        expect(scopedActor).toEqual(workflowActor);
        expect(childBaseSnapshot).toBe(baseSnapshot);

        return {
          queue: {} as never,
          skippedViolationIds: [],
          snapshot: createdSnapshot,
          workOrders: [createdWorkOrder]
        };
      }
    );
    workflowDependencies.updateLaunchWorkOrder = vi.fn(
      async (request, scopedActor, childBaseSnapshot) => {
        expect(request).toEqual({
          id: createdWorkOrder.id,
          note: "Launch policy remediation complete.",
          status: "completed"
        });
        expect(scopedActor).toEqual(workflowActor);
        expect(childBaseSnapshot).toBe(createdSnapshot);

        return afterWorkOrderSnapshot;
      }
    );
    workflowDependencies.updatePolicyViolationStatus = vi.fn(
      async (violationId, request, scopedActor, childBaseSnapshot) => {
        expect(violationId).toBe(directViolation.id);
        expect(request).toEqual({
          resolutionNote: "Launch policy remediation complete.",
          status: "resolved"
        });
        expect(scopedActor).toEqual(workflowActor);
        expect(childBaseSnapshot).toBe(afterWorkOrderSnapshot);

        return finalSnapshot;
      }
    );

    const result = await runPolicyReadinessHardeningWorkflow({
      actor: workflowActor,
      baseAuditLog,
      baseSnapshot,
      dependencies: workflowDependencies,
      request: { note: "Launch policy remediation complete." }
    });

    expect(result).toMatchObject({
      completedWorkOrderIds: [createdWorkOrder.id],
      createdWorkOrderIds: [createdWorkOrder.id],
      openPolicyViolations: 0,
      resolvedViolationIds: [linkedViolation.id, directViolation.id]
    });
    expect(result.snapshot).toBe(finalSnapshot);
    expect(workflowDependencies.loadState).not.toHaveBeenCalled();
    expect(workflowDependencies.buildEnterpriseProcurementReadinessPacket).toHaveBeenCalledWith(
      finalSnapshot,
      baseAuditLog
    );
    expect(workflowDependencies.buildEnterpriseTrustEvidencePacket).toHaveBeenCalledWith(
      finalSnapshot,
      baseAuditLog
    );
  });

  it("requires PostgreSQL authority before production policy readiness hardening state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const stateRef = {
      state: stateWithPolicyReadiness({
        policyViolations: [violation({ id: "policy_violation_unit", status: "open" })]
      })
    };
    const workflowDependencies = readinessDependencies(stateRef);

    await expect(
      runPolicyReadinessHardeningWorkflow({
        actor: actor(),
        dependencies: workflowDependencies,
        request: { note: "Policy remediation complete." }
      })
    ).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative policy readiness hardening requires a PostgreSQL-backed base snapshot.",
      status: 503
    });

    expect(workflowDependencies.loadState).not.toHaveBeenCalled();
    expect(workflowDependencies.createPolicyViolationWorkOrders).not.toHaveBeenCalled();
    expect(workflowDependencies.updateLaunchWorkOrder).not.toHaveBeenCalled();
    expect(workflowDependencies.updatePolicyViolationStatus).not.toHaveBeenCalled();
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

  it("rejects malformed policy readiness hardening input before child mutations or state access", async () => {
    const stateRef = {
      state: stateWithPolicyReadiness({
        policyViolations: [violation({ id: "policy_violation_unit", status: "open" })]
      })
    };
    const workflowDependencies = readinessDependencies(stateRef);

    await expect(
      runPolicyReadinessHardeningWorkflow({
        actor: actor(),
        dependencies: workflowDependencies,
        request: {
          note: "policy\u0000note",
          tenantId: "tenant_injection"
        } as never
      })
    ).rejects.toMatchObject({
      status: 400
    });

    expect(workflowDependencies.createPolicyViolationWorkOrders).not.toHaveBeenCalled();
    expect(workflowDependencies.loadState).not.toHaveBeenCalled();
    expect(workflowDependencies.updateLaunchWorkOrder).not.toHaveBeenCalled();
    expect(workflowDependencies.updatePolicyViolationStatus).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant policy readiness base snapshots before state access", async () => {
    const stateRef = {
      state: stateWithPolicyReadiness({
        policyViolations: [violation({ id: "policy_violation_unit", status: "open" })]
      })
    };
    const workflowDependencies = readinessDependencies(stateRef);
    const crossTenantSnapshot = {
      ...stateRef.state.snapshot,
      tenant: {
        ...stateRef.state.snapshot.tenant,
        id: "tenant_escape"
      }
    } as EnterpriseSnapshot;
    workflowDependencies.assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant policy readiness baseline rejected");
    });

    await expect(
      runPolicyReadinessHardeningWorkflow({
        actor: actor(),
        baseSnapshot: crossTenantSnapshot,
        dependencies: workflowDependencies,
        request: { note: "Policy remediation complete." }
      })
    ).rejects.toThrow("cross-tenant policy readiness baseline rejected");

    expect(workflowDependencies.assertTenantScoped).toHaveBeenCalledWith(
      actor(),
      "tenant_escape"
    );
    expect(workflowDependencies.loadState).not.toHaveBeenCalled();
    expect(workflowDependencies.createPolicyViolationWorkOrders).not.toHaveBeenCalled();
    expect(workflowDependencies.updateLaunchWorkOrder).not.toHaveBeenCalled();
    expect(workflowDependencies.updatePolicyViolationStatus).not.toHaveBeenCalled();
    expect(workflowDependencies.buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(workflowDependencies.buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant policy readiness work-order creation snapshots before child updates", async () => {
    const stateRef = {
      state: stateWithPolicyReadiness({
        policyViolations: [violation({ id: "policy_violation_unit", status: "open" })]
      })
    };
    const workflowDependencies = readinessDependencies(stateRef);
    const baseSnapshot = stateRef.state.snapshot;
    const crossTenantSnapshot = {
      ...baseSnapshot,
      tenant: {
        ...baseSnapshot.tenant,
        id: "tenant_escape"
      }
    } as EnterpriseSnapshot;
    workflowDependencies.assertTenantScoped = vi.fn((_actor, tenantId) => {
      if (tenantId === "tenant_escape") {
        throw new Error("cross-tenant policy readiness creation snapshot rejected");
      }
    });
    workflowDependencies.createPolicyViolationWorkOrders = vi.fn(async () => ({
      queue: {} as never,
      skippedViolationIds: [],
      snapshot: crossTenantSnapshot,
      workOrders: [workOrder()]
    }));

    await expect(
      runPolicyReadinessHardeningWorkflow({
        actor: actor(),
        baseSnapshot,
        dependencies: workflowDependencies,
        request: { note: "Policy remediation complete." }
      })
    ).rejects.toThrow("cross-tenant policy readiness creation snapshot rejected");

    expect(workflowDependencies.createPolicyViolationWorkOrders).toHaveBeenCalledTimes(1);
    expect(workflowDependencies.loadState).not.toHaveBeenCalled();
    expect(workflowDependencies.updateLaunchWorkOrder).not.toHaveBeenCalled();
    expect(workflowDependencies.updatePolicyViolationStatus).not.toHaveBeenCalled();
    expect(workflowDependencies.buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(workflowDependencies.buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant policy readiness work-order snapshots before readiness merge", async () => {
    const createdWorkOrder = workOrder();
    const stateRef = {
      state: stateWithPolicyReadiness({
        launchWorkOrders: [createdWorkOrder],
        policyViolations: []
      })
    };
    const workflowDependencies = readinessDependencies(stateRef);
    const baseSnapshot = stateRef.state.snapshot;
    const crossTenantSnapshot = {
      ...baseSnapshot,
      tenant: {
        ...baseSnapshot.tenant,
        id: "tenant_escape"
      }
    } as EnterpriseSnapshot;
    workflowDependencies.assertTenantScoped = vi.fn((_actor, tenantId) => {
      if (tenantId === "tenant_escape") {
        throw new Error("cross-tenant policy readiness work-order snapshot rejected");
      }
    });
    workflowDependencies.createPolicyViolationWorkOrders = vi.fn(async () => ({
      queue: {} as never,
      skippedViolationIds: [],
      snapshot: baseSnapshot,
      workOrders: [createdWorkOrder]
    }));
    workflowDependencies.updateLaunchWorkOrder = vi.fn(async () => crossTenantSnapshot);

    await expect(
      runPolicyReadinessHardeningWorkflow({
        actor: actor(),
        baseSnapshot,
        dependencies: workflowDependencies,
        request: { note: "Policy remediation complete." }
      })
    ).rejects.toThrow("cross-tenant policy readiness work-order snapshot rejected");

    expect(workflowDependencies.updateLaunchWorkOrder).toHaveBeenCalledTimes(1);
    expect(workflowDependencies.updatePolicyViolationStatus).not.toHaveBeenCalled();
    expect(workflowDependencies.buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(workflowDependencies.buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant policy violation resolution snapshots before evidence", async () => {
    const stateRef = {
      state: stateWithPolicyReadiness({
        launchWorkOrders: [],
        policyViolations: [violation({ id: "direct_violation", status: "open" })]
      })
    };
    const workflowDependencies = readinessDependencies(stateRef);
    const baseSnapshot = stateRef.state.snapshot;
    const crossTenantSnapshot = {
      ...baseSnapshot,
      tenant: {
        ...baseSnapshot.tenant,
        id: "tenant_escape"
      }
    } as EnterpriseSnapshot;
    workflowDependencies.assertTenantScoped = vi.fn((_actor, tenantId) => {
      if (tenantId === "tenant_escape") {
        throw new Error("cross-tenant policy readiness violation snapshot rejected");
      }
    });
    workflowDependencies.createPolicyViolationWorkOrders = vi.fn(async () => ({
      queue: {} as never,
      skippedViolationIds: [],
      snapshot: baseSnapshot,
      workOrders: []
    }));
    workflowDependencies.updatePolicyViolationStatus = vi.fn(async () => crossTenantSnapshot);

    await expect(
      runPolicyReadinessHardeningWorkflow({
        actor: actor(),
        baseSnapshot,
        dependencies: workflowDependencies,
        request: { note: "Policy remediation complete." }
      })
    ).rejects.toThrow("cross-tenant policy readiness violation snapshot rejected");

    expect(workflowDependencies.updatePolicyViolationStatus).toHaveBeenCalledTimes(1);
    expect(workflowDependencies.buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(workflowDependencies.buildEnterpriseTrustEvidencePacket).not.toHaveBeenCalled();
  });
});
