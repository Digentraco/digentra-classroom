import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  LaunchOperationsPolicy,
  ReviewLaunchWorkOrderSlaInput,
  RunLaunchSlaMonitorInput,
  UpdateLaunchOperationsPolicyInput,
  LaunchWorkOrderSlaReviewResult,
  LaunchWorkOrder,
  OrganizationUnit
} from "../../src/features/enterprise/types";
import {
  applyLaunchSlaMonitorDigestSnapshotPatch,
  buildLaunchSlaMonitorDigest,
  buildLaunchWorkOrderQueueSummary,
  LaunchSlaMonitorTimeoutError,
  launchOperationsPolicyUpdatedAuditMetadata,
  launchSlaMonitorRunAuditMetadata,
  launchSlaMonitorRecommendedActions,
  normalizeLaunchOperationsPolicy,
  resolveLaunchSlaMonitorTimeoutMs,
  runLaunchOperationsPolicyUpdateWorkflow,
  runLaunchSlaMonitorWorkflow,
  runLaunchWorkOrderSlaReviewWorkflow,
  type LaunchOperationsActor
} from "./enterpriseLaunchOperations";
import type { LaunchWorkOrderScopeActor } from "./enterpriseLaunchWorkOrderScope";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

const now = new Date("2026-06-14T12:00:00.000Z");

function unit(overrides: Partial<OrganizationUnit>): OrganizationUnit {
  return {
    adminUserIds: [],
    createdAt: "2026-06-14T00:00:00.000Z",
    gradeBands: [],
    id: "unit",
    name: "Unit",
    status: "active",
    studentLimit: 500,
    teacherSeatLimit: 50,
    type: "school",
    ...overrides
  };
}

function workOrder(overrides: Partial<LaunchWorkOrder>): LaunchWorkOrder {
  return {
    category: "evidence_handoff",
    createdAt: "2026-06-14T00:00:00.000Z",
    description: "Unit test launch work order.",
    dueAt: "2026-06-14T20:00:00.000Z",
    id: "work_order",
    organizationUnitId: "school_a",
    organizationUnitName: "School A",
    priority: "normal",
    status: "open",
    tenantId: "tenant_unit",
    title: "Prepare launch evidence",
    ...overrides
  };
}

function snapshotFixture(): EnterpriseSnapshot {
  const district = unit({ id: "district", name: "District", type: "district" });
  const schoolA = unit({ id: "school_a", name: "School A", parentId: district.id });
  const schoolB = unit({ id: "school_b", name: "School B", parentId: district.id });
  const launchOperationsPolicy: LaunchOperationsPolicy = {
    autoReviewEnabled: true,
    dueSoonHours: 12,
    escalateOverdueHours: 48,
    notifyOnDueSoon: true,
    notifyOnOverdue: true
  };

  return {
    tenant: { id: "tenant_unit" },
    organizationUnits: [district, schoolA, schoolB],
    launchOperationsPolicy,
    launchWorkOrders: [
      workOrder({
        id: "open_due_soon",
        createdAt: "2026-06-14T00:00:00.000Z",
        dueAt: "2026-06-14T20:00:00.000Z",
        organizationUnitId: schoolA.id,
        priority: "urgent",
        status: "open"
      }),
      workOrder({
        id: "mine_overdue",
        createdAt: "2026-06-13T12:00:00.000Z",
        dueAt: "2026-06-14T10:00:00.000Z",
        organizationUnitId: schoolA.id,
        ownerUserId: "actor_school_a",
        priority: "normal",
        status: "in_progress"
      }),
      workOrder({
        id: "blocked_breached",
        createdAt: "2026-06-12T00:00:00.000Z",
        dueAt: "2026-06-12T00:00:00.000Z",
        escalationLevel: 2,
        organizationUnitId: schoolB.id,
        priority: "high",
        status: "blocked"
      }),
      workOrder({
        id: "completed_old",
        createdAt: "2026-06-10T00:00:00.000Z",
        dueAt: "2026-06-11T00:00:00.000Z",
        organizationUnitId: schoolA.id,
        status: "completed"
      })
    ]
  } as EnterpriseSnapshot;
}

describe("enterprise launch operations", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("normalizes launch operations policy with bounded SLA thresholds", () => {
    const policy = normalizeLaunchOperationsPolicy({
      autoReviewEnabled: false,
      dueSoonHours: 999,
      escalateOverdueHours: -5,
      notifyOnDueSoon: false,
      notifyOnOverdue: false
    });

    expect(policy.dueSoonHours).toBe(168);
    expect(policy.escalateOverdueHours).toBe(1);
    expect(policy.autoReviewEnabled).toBe(false);
    expect(policy.notifyOnDueSoon).toBe(false);
    expect(policy.notifyOnOverdue).toBe(false);
    expect(resolveLaunchSlaMonitorTimeoutMs({ LAUNCH_SLA_MONITOR_TIMEOUT_MS: "250" })).toBe(45_000);
    expect(resolveLaunchSlaMonitorTimeoutMs({ LAUNCH_SLA_MONITOR_TIMEOUT_MS: "9000000" })).toBe(900_000);
    expect(resolveLaunchSlaMonitorTimeoutMs({ LAUNCH_SLA_MONITOR_TIMEOUT_MS: "60000" })).toBe(60_000);
  });

  it("updates launch operations policy with bounded audit metadata", async () => {
    const workflowActor: LaunchOperationsActor = {
      id: "admin_unit",
      name: "Admin Unit",
      organizationUnitId: "district",
      roles: ["school_admin"],
      tenantId: "tenant_unit"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshotFixture(),
      updatedAt: now.toISOString()
    };

    const result = await runLaunchOperationsPolicyUpdateWorkflow({
      actor: workflowActor,
      dependencies: {
        assertTenantScoped: (actor, tenantId) => {
          expect(actor).toMatchObject(workflowActor);
          expect(tenantId).toBe(actor.tenantId);
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: "audit_launch_policy",
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        autoReviewEnabled: false,
        dueSoonHours: 24,
        escalateOverdueHours: 96,
        notifyOnDueSoon: false,
        notifyOnOverdue: true
      }
    });

    expect(result.launchOperationsPolicy).toMatchObject({
      autoReviewEnabled: false,
      dueSoonHours: 24,
      escalateOverdueHours: 96,
      notifyOnDueSoon: false,
      notifyOnOverdue: true,
      updatedAt: now.toISOString()
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "launch.operations_policy.updated",
      entityId: "launch-operations-policy",
      metadata: launchOperationsPolicyUpdatedAuditMetadata(result.launchOperationsPolicy)
    });
  });

  it("updates launch operations policy from the authoritative base snapshot when file state is stale", async () => {
    const workflowActor: LaunchOperationsActor = {
      id: "admin_unit",
      name: "Admin Unit",
      organizationUnitId: "district",
      roles: ["school_admin"],
      tenantId: "tenant_unit"
    };
    const baseSnapshot = snapshotFixture();
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...snapshotFixture(),
        launchWorkOrders: [],
        organizationUnits: [],
        tenant: {
          id: "stale_tenant"
        }
      } as unknown as EnterpriseSnapshot,
      updatedAt: now.toISOString()
    };

    const result = await runLaunchOperationsPolicyUpdateWorkflow({
      actor: workflowActor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (actor, tenantId) => {
          expect(actor).toMatchObject(workflowActor);
          expect(tenantId).toBe(actor.tenantId);
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: "audit_launch_policy_base_snapshot",
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState: vi.fn(async () => state),
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        autoReviewEnabled: false,
        dueSoonHours: 24,
        escalateOverdueHours: 96,
        notifyOnDueSoon: false,
        notifyOnOverdue: true
      }
    });

    expect(result.tenant.id).toBe("tenant_unit");
    expect(result.organizationUnits).toHaveLength(baseSnapshot.organizationUnits.length);
    expect(result.launchOperationsPolicy).toMatchObject({
      dueSoonHours: 24,
      escalateOverdueHours: 96
    });
  });

  it("persists production launch operations policy through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const workflowActor: LaunchOperationsActor = {
      id: "admin_unit",
      name: "Admin Unit",
      organizationUnitId: "district",
      roles: ["school_admin"],
      tenantId: "tenant_unit"
    };
    const baseSnapshot = snapshotFixture();
    const loadState = vi.fn(async () => {
      throw new Error("Production launch operations policy update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production launch operations policy update must not update JSON state.");
    });
    const persistLaunchOperationsPolicyUpdateToPostgres = vi.fn(
      async ({ snapshot }) => snapshot
    );

    const result = await runLaunchOperationsPolicyUpdateWorkflow({
      actor: workflowActor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (actor, tenantId) => {
          expect(actor).toMatchObject(workflowActor);
          expect(tenantId).toBe(actor.tenantId);
        },
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: auditActor.roles,
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: "audit_launch_policy_postgres",
          metadata,
          tenantId: auditActor.tenantId
        }),
        loadState,
        persistLaunchOperationsPolicyUpdateToPostgres,
        updateState
      },
      request: {
        autoReviewEnabled: false,
        dueSoonHours: 24,
        escalateOverdueHours: 96,
        notifyOnDueSoon: false,
        notifyOnOverdue: true
      }
    });

    expect(result.launchOperationsPolicy).toMatchObject({
      autoReviewEnabled: false,
      dueSoonHours: 24,
      escalateOverdueHours: 96,
      notifyOnDueSoon: false,
      notifyOnOverdue: true,
      updatedAt: now.toISOString()
    });
    expect(persistLaunchOperationsPolicyUpdateToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "launch.operations_policy.updated",
          entityId: "launch-operations-policy",
          tenantId: workflowActor.tenantId
        })
      ],
      snapshot: expect.objectContaining({
        launchOperationsPolicy: expect.objectContaining({
          dueSoonHours: 24,
          escalateOverdueHours: 96
        }),
        tenant: expect.objectContaining({
          id: workflowActor.tenantId
        })
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant persisted production launch operations policy snapshots", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const workflowActor: LaunchOperationsActor = {
      id: "admin_unit",
      name: "Admin Unit",
      organizationUnitId: "district",
      roles: ["school_admin"],
      tenantId: "tenant_unit"
    };
    const baseSnapshot = snapshotFixture();
    const loadState = vi.fn(async () => {
      throw new Error("Production launch operations policy update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production launch operations policy update must not update JSON state.");
    });
    const createAuditLogEntry = vi.fn(
      (
        auditActor,
        action,
        entityType,
        entityId,
        metadata
      ): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: auditActor.roles,
        createdAt: now.toISOString(),
        entityId,
        entityType,
        id: "audit_launch_policy_cross_tenant_postgres",
        metadata,
        tenantId: auditActor.tenantId
      })
    );
    const persistLaunchOperationsPolicyUpdateToPostgres = vi.fn(
      async ({ snapshot }: { auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot }) => ({
        ...snapshot,
        tenant: {
          ...snapshot.tenant,
          id: "tenant_escape"
        }
      })
    );

    await expect(
      runLaunchOperationsPolicyUpdateWorkflow({
        actor: workflowActor,
        baseSnapshot,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry,
          loadState,
          persistLaunchOperationsPolicyUpdateToPostgres,
          updateState
        },
        request: {
          autoReviewEnabled: false,
          dueSoonHours: 24,
          escalateOverdueHours: 96,
          notifyOnDueSoon: false,
          notifyOnOverdue: true
        }
      })
    ).rejects.toMatchObject({
      message: "Persisted launch operations policy snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(persistLaunchOperationsPolicyUpdateToPostgres).toHaveBeenCalledTimes(1);
  });

  it("requires a PostgreSQL-backed base snapshot for production launch operations policy updates", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const workflowActor: LaunchOperationsActor = {
      id: "admin_unit",
      name: "Admin Unit",
      organizationUnitId: "district",
      roles: ["school_admin"],
      tenantId: "tenant_unit"
    };
    const loadState = vi.fn(async () => {
      throw new Error("Production launch operations policy update must not load JSON state.");
    });
    const updateState = vi.fn();

    await expect(
      runLaunchOperationsPolicyUpdateWorkflow({
        actor: workflowActor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          persistLaunchOperationsPolicyUpdateToPostgres: vi.fn(),
          updateState
        },
        request: {
          autoReviewEnabled: false,
          dueSoonHours: 24,
          escalateOverdueHours: 96,
          notifyOnDueSoon: false,
          notifyOnOverdue: true
        }
      })
    ).rejects.toMatchObject({
      status: 503,
      message:
        "PostgreSQL-authoritative launch operations policy update requires a PostgreSQL-backed base snapshot."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects launch operations policy updates outside tenant scope", async () => {
    const workflowActor: LaunchOperationsActor = {
      id: "admin_unit",
      name: "Admin Unit",
      organizationUnitId: "district",
      roles: ["school_admin"],
      tenantId: "other_tenant"
    };
    const assertTenantScoped = vi.fn((actor, tenantId) => {
      if (tenantId !== actor.tenantId) {
        throw new Error("Tenant mismatch");
      }
    });
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshotFixture(),
      updatedAt: now.toISOString()
    };
    const createAuditLogEntry = vi.fn();

    await expect(
      runLaunchOperationsPolicyUpdateWorkflow({
        actor: workflowActor,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState: async () => state,
          updateState: async (mutator) => {
            state = mutator(state);
            return state;
          }
        },
        request: {
          autoReviewEnabled: true,
          dueSoonHours: 12,
          escalateOverdueHours: 48,
          notifyOnDueSoon: true,
          notifyOnOverdue: true
        }
      })
    ).rejects.toMatchObject({
      message: "Launch operations policy baseline snapshot is not scoped to the acting tenant.",
      status: 403
    });
    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed launch policy input before mutation state access", async () => {
    const workflowActor: LaunchOperationsActor = {
      id: "admin_unit",
      name: "Admin Unit",
      organizationUnitId: "district",
      roles: ["school_admin"],
      tenantId: "tenant_unit"
    };
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => ({
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshotFixture(),
      updatedAt: now.toISOString()
    }));
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid launch policy input");
    });
    const createAuditLogEntry = vi.fn();

    await expect(
      runLaunchOperationsPolicyUpdateWorkflow({
        actor: workflowActor,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: {
          autoReviewEnabled: true,
          dueSoonHours: 999,
          escalateOverdueHours: 48,
          notifyOnDueSoon: true,
          notifyOnOverdue: true,
          tenantId: "attacker_tenant"
        } as unknown as UpdateLaunchOperationsPolicyInput
      })
    ).rejects.toThrow("Enterprise launch operations policy input is invalid");

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed launch operations policy actors before state access", async () => {
    const workflowActor: LaunchOperationsActor = {
      id: "admin_unit",
      name: "Admin\u0000Unit",
      organizationUnitId: "district",
      roles: ["school_admin"],
      tenantId: "tenant_unit"
    };
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => ({
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshotFixture(),
      updatedAt: now.toISOString()
    }));
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid launch policy actor");
    });
    const createAuditLogEntry = vi.fn();

    await expect(
      runLaunchOperationsPolicyUpdateWorkflow({
        actor: workflowActor,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: {
          autoReviewEnabled: true,
          dueSoonHours: 12,
          escalateOverdueHours: 48,
          notifyOnDueSoon: true,
          notifyOnOverdue: true
        }
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise launch operations policy actor is invalid"),
      status: 400
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant launch operations policy base snapshots before state access", async () => {
    const workflowActor: LaunchOperationsActor = {
      id: "admin_unit",
      name: "Admin Unit",
      organizationUnitId: "district",
      roles: ["school_admin"],
      tenantId: "tenant_unit"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshotFixture(),
      updatedAt: now.toISOString()
    };
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async () => state);
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
      state = mutator(state);
      return state;
    });
    const createAuditLogEntry = vi.fn();
    const baseSnapshot = {
      ...snapshotFixture(),
      tenant: { id: "tenant_escape" }
    } as EnterpriseSnapshot;

    await expect(
      runLaunchOperationsPolicyUpdateWorkflow({
        actor: workflowActor,
        baseSnapshot,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: {
          autoReviewEnabled: true,
          dueSoonHours: 12,
          escalateOverdueHours: 48,
          notifyOnDueSoon: true,
          notifyOnOverdue: true
        }
      })
    ).rejects.toMatchObject({
      message: "Launch operations policy base snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant launch operations policy live state before audit or persistence", async () => {
    const workflowActor: LaunchOperationsActor = {
      id: "admin_unit",
      name: "Admin Unit",
      organizationUnitId: "district",
      roles: ["school_admin"],
      tenantId: "tenant_unit"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshotFixture(),
      updatedAt: now.toISOString()
    };
    const liveState: EnterpriseStateFile = {
      ...state,
      snapshot: {
        ...snapshotFixture(),
        tenant: { id: "tenant_escape" }
      } as EnterpriseSnapshot
    };
    const assertTenantScoped = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      runLaunchOperationsPolicyUpdateWorkflow({
        actor: workflowActor,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState: async () => state,
          updateState: async (mutator) => {
            state = mutator(liveState);
            return state;
          }
        },
        request: {
          autoReviewEnabled: false,
          dueSoonHours: 24,
          escalateOverdueHours: 96,
          notifyOnDueSoon: false,
          notifyOnOverdue: true
        }
      })
    ).rejects.toMatchObject({
      message: "Launch operations policy live snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(assertTenantScoped).toHaveBeenCalledTimes(1);
    expect(assertTenantScoped).toHaveBeenNthCalledWith(1, expect.objectContaining(workflowActor), "tenant_unit");
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(liveState.snapshot.launchOperationsPolicy?.dueSoonHours).toBe(12);
    expect(liveState.auditLog).toEqual([]);
  });

  it("summarizes launch work-order queues by actor scope and SLA status", () => {
    const actor: LaunchWorkOrderScopeActor = {
      id: "actor_school_a",
      roles: ["school_admin"],
      organizationUnitId: "school_a"
    };
    const queue = buildLaunchWorkOrderQueueSummary(snapshotFixture(), actor);

    expect(queue).toMatchObject({
      assignedToMe: 1,
      averageHoursOpen: 18,
      breached: 0,
      canManageAll: false,
      completed: 1,
      dueSoon: 1,
      inProgress: 1,
      open: 1,
      overdue: 1,
      slaReviewRecommended: true,
      total: 3,
      unassigned: 1,
      urgent: 1,
      visibleOrganizationUnitId: "school_a",
      visibleOrganizationUnitName: "School A",
      visibleScope: "organization_unit"
    });
    expect(queue.workOrders.map((order) => order.id)).toEqual([
      "open_due_soon",
      "mine_overdue",
      "completed_old"
    ]);
    expect(queue.workOrders.map((order) => order.slaStatus)).toEqual([
      "due_soon",
      "overdue",
      "on_track"
    ]);
  });

  it("summarizes tenant-wide queues and monitor digest actions", () => {
    const queue = buildLaunchWorkOrderQueueSummary(snapshotFixture());
    const digest = buildLaunchSlaMonitorDigest({
      actor: {
        id: "owner",
        name: "Owner",
        organizationUnitId: undefined,
        roles: ["owner"],
        tenantId: "tenant_unit"
      },
      createdAt: now.toISOString(),
      escalated: 1,
      eventsCreated: 2,
      notificationsCreated: 2,
      note: "Monitor run",
      policy: normalizeLaunchOperationsPolicy(snapshotFixture().launchOperationsPolicy),
      queue,
      status: "completed",
      trigger: "manual"
    });

    expect(queue).toMatchObject({
      breached: 1,
      overdue: 2,
      total: 4,
      visibleScope: "tenant"
    });
    expect(digest.id).toMatch(/^launch_sla_digest_/);
    expect(digest.workOrderIds).toEqual(["blocked_breached", "open_due_soon", "mine_overdue"]);
    expect(digest.recommendedActions).toEqual([
      "Escalate breached launch work orders to the district implementation owner.",
      "Clear overdue launch work orders before the next rollout checkpoint.",
      "Confirm owners for due-soon launch work orders.",
      "Assign every open launch work order to an accountable owner."
    ]);
    expect(launchSlaMonitorRecommendedActions(queue, "skipped")).toEqual([
      "Enable launch SLA auto review before scheduled monitoring can run."
    ]);
    expect(launchSlaMonitorRecommendedActions(queue, "failed")).toEqual([
      "Review the failed server-side launch SLA monitor digest before retrying.",
      "Reduce monitor scope or raise LAUNCH_SLA_MONITOR_TIMEOUT_MS through controlled backend configuration."
    ]);
    expect(
      launchSlaMonitorRunAuditMetadata(digest)
    ).toEqual({
      breached: 1,
      dueSoon: 1,
      escalated: 1,
      eventsCreated: 2,
      notificationsCreated: 2,
      overdue: 2,
      status: "completed",
      trigger: "manual",
      workOrderCount: 3
    });

    const patched = applyLaunchSlaMonitorDigestSnapshotPatch(
      {
        ...snapshotFixture(),
        launchSlaDigests: []
      } as EnterpriseSnapshot,
      digest
    );
    expect(patched.launchSlaDigests[0]).toBe(digest);
  });

  it("runs launch SLA monitor workflow and persists a completed digest", async () => {
    const workflowActor: LaunchOperationsActor = {
      id: "owner",
      name: "Owner",
      organizationUnitId: undefined,
      roles: ["owner"],
      tenantId: "tenant_unit"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...snapshotFixture(),
        launchSlaDigests: []
      } as EnterpriseSnapshot,
      updatedAt: now.toISOString()
    };
    const reviewLaunchWorkOrderSla = vi.fn(
      async (): Promise<LaunchWorkOrderSlaReviewResult> => ({
        snapshot: state.snapshot,
        queue: buildLaunchWorkOrderQueueSummary(state.snapshot, workflowActor),
        reviewedAt: now.toISOString(),
        eventsCreated: 2,
        notificationsCreated: 1,
        escalated: 1
      })
    );

    const result = await runLaunchSlaMonitorWorkflow({
      actor: workflowActor,
      dependencies: {
        assertTenantScoped: (actor, tenantId) => {
          expect(actor).toBe(workflowActor);
          expect(tenantId).toBe("tenant_unit");
        },
        createAuditLogEntry: (actor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: "audit_launch_monitor",
          metadata,
          tenantId: actor.tenantId
        }),
        loadState: async () => state,
        reviewLaunchWorkOrderSla,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: { trigger: "manual", note: "Monitor now" }
    });

    expect(reviewLaunchWorkOrderSla).toHaveBeenCalledWith(
      {
        dueSoonHours: 12,
        escalateOverdueHours: 48,
        note: "Monitor now"
      },
      workflowActor,
      expect.objectContaining({
        tenant: expect.objectContaining({ id: "tenant_unit" })
      })
    );
    expect(result.digest).toMatchObject({
      status: "completed",
      trigger: "manual",
      eventsCreated: 2,
      notificationsCreated: 1,
      escalated: 1
    });
    expect(state.snapshot.launchSlaDigests[0]).toBe(result.digest);
    expect(state.auditLog[0]).toMatchObject({
      action: "launch.sla_monitor.run",
      metadata: {
        status: "completed",
        trigger: "manual"
      }
    });
  });

  it("runs launch SLA monitor from the authoritative base snapshot when file state is stale", async () => {
    const workflowActor: LaunchOperationsActor = {
      id: "owner",
      name: "Owner",
      organizationUnitId: undefined,
      roles: ["owner"],
      tenantId: "tenant_unit"
    };
    const baseSnapshot = {
      ...snapshotFixture(),
      launchSlaDigests: []
    } as EnterpriseSnapshot;
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...snapshotFixture(),
        launchSlaDigests: [],
        launchWorkOrders: [],
        tenant: {
          id: "stale_tenant"
        }
      } as unknown as EnterpriseSnapshot,
      updatedAt: now.toISOString()
    };
    const reviewLaunchWorkOrderSla = vi.fn(
      async (
        _request: unknown,
        _actor: LaunchOperationsActor,
        childBaseSnapshot?: EnterpriseSnapshot
      ): Promise<LaunchWorkOrderSlaReviewResult> => {
        expect(childBaseSnapshot).toBe(baseSnapshot);

        return {
          snapshot: baseSnapshot,
          queue: buildLaunchWorkOrderQueueSummary(baseSnapshot, workflowActor),
          reviewedAt: now.toISOString(),
          eventsCreated: 1,
          notificationsCreated: 1,
          escalated: 0
        };
      }
    );

    const result = await runLaunchSlaMonitorWorkflow({
      actor: workflowActor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (actor, tenantId) => {
          expect(actor).toBe(workflowActor);
          expect(tenantId).toBe("tenant_unit");
        },
        createAuditLogEntry: (actor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: "audit_launch_monitor_base_snapshot",
          metadata,
          tenantId: actor.tenantId
        }),
        loadState: async () => state,
        reviewLaunchWorkOrderSla,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: { trigger: "manual" }
    });

    expect(result.snapshot.tenant.id).toBe("tenant_unit");
    expect(state.snapshot.launchWorkOrders).toHaveLength(baseSnapshot.launchWorkOrders.length);
    expect(state.snapshot.launchSlaDigests[0]).toBe(result.digest);
  });

  it("persists failed digest evidence and throws when the launch SLA monitor exceeds server-side timeout", async () => {
    const workflowActor: LaunchOperationsActor = {
      id: "owner",
      name: "Owner",
      organizationUnitId: undefined,
      roles: ["owner"],
      tenantId: "tenant_unit"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...snapshotFixture(),
        launchSlaDigests: []
      } as EnterpriseSnapshot,
      updatedAt: now.toISOString()
    };
    const reviewLaunchWorkOrderSla = vi.fn(
      () => new Promise<LaunchWorkOrderSlaReviewResult>(() => undefined)
    );

    const runPromise = runLaunchSlaMonitorWorkflow({
      actor: workflowActor,
      dependencies: {
        assertTenantScoped: (actor, tenantId) => {
          expect(actor).toBe(workflowActor);
          expect(tenantId).toBe("tenant_unit");
        },
        createAuditLogEntry: (actor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: new Date(Date.now()).toISOString(),
          entityId,
          entityType,
          id: "audit_launch_monitor_timeout",
          metadata,
          tenantId: actor.tenantId
        }),
        loadState: async () => state,
        maxRuntimeMs: 100,
        nowMs: () => Date.now(),
        reviewLaunchWorkOrderSla,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: { trigger: "manual" }
    }).catch((caughtError) => caughtError);

    await vi.advanceTimersByTimeAsync(100);

    const error = await runPromise;

    expect(error).toBeInstanceOf(LaunchSlaMonitorTimeoutError);
    expect(error).toMatchObject({
      status: 503,
      timeoutMs: 100
    });
    expect(reviewLaunchWorkOrderSla).toHaveBeenCalledWith(
      {
        dueSoonHours: 12,
        escalateOverdueHours: 48,
        note: "Launch SLA monitor reviewed work orders."
      },
      workflowActor,
      expect.objectContaining({
        tenant: expect.objectContaining({ id: "tenant_unit" })
      })
    );
    expect(error.result.digest).toMatchObject({
      status: "failed",
      trigger: "manual",
      failureReason: "server_timeout",
      runtimeMs: 100,
      timeoutMs: 100,
      workOrderIds: [],
      note: "Launch SLA monitor timed out after 100ms before completion."
    });
    expect(error.result.digest.recommendedActions).toEqual([
      "Review the failed server-side launch SLA monitor digest before retrying.",
      "Reduce monitor scope or raise LAUNCH_SLA_MONITOR_TIMEOUT_MS through controlled backend configuration."
    ]);
    expect(state.snapshot.launchSlaDigests[0]).toBe(error.result.digest);
    expect(state.auditLog[0]).toMatchObject({
      action: "launch.sla_monitor.run",
      metadata: {
        status: "failed",
        trigger: "manual",
        failureReason: "server_timeout",
        runtimeMs: 100,
        timeoutMs: 100,
        workOrderCount: 0
      }
    });
  });

  it("runs launch work-order SLA review workflow with audit and scoped visibility", async () => {
    const workflowActor: LaunchOperationsActor = {
      id: "actor_school_a",
      name: "School A Admin",
      organizationUnitId: "school_a",
      roles: ["school_admin"],
      tenantId: "tenant_unit"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...snapshotFixture(),
        adminNotifications: []
      } as EnterpriseSnapshot,
      updatedAt: now.toISOString()
    };

    const result = await runLaunchWorkOrderSlaReviewWorkflow({
      actor: workflowActor,
      dependencies: {
        assertTenantScoped: (actor, tenantId) => {
          expect(actor).toBe(workflowActor);
          expect(tenantId).toBe("tenant_unit");
        },
        createAuditLogEntry: (actor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: "audit_launch_sla_review",
          metadata,
          tenantId: actor.tenantId
        }),
        loadState: async () => state,
        nowMs: () => now.getTime(),
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        note: "School A launch SLA review"
      }
    });

    expect(result).toMatchObject({
      escalated: 0,
      eventsCreated: 2,
      notificationsCreated: 2,
      reviewedAt: now.toISOString()
    });
    expect(result.queue.visibleScope).toBe("organization_unit");
    expect(state.snapshot.adminNotifications).toHaveLength(2);
    const hiddenWorkOrder = state.snapshot.launchWorkOrders.find(
      (item) => item.id === "blocked_breached"
    );

    expect(hiddenWorkOrder).toMatchObject({
      escalationLevel: 2
    });
    expect(hiddenWorkOrder).not.toHaveProperty("slaStatus");
    expect(state.snapshot.launchWorkOrders.find((item) => item.id === "open_due_soon")).toMatchObject({
      slaStatus: "due_soon"
    });
    expect(state.snapshot.launchWorkOrders.find((item) => item.id === "mine_overdue")).toMatchObject({
      slaStatus: "overdue"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "launch.work_order.sla_reviewed",
      entityId: "tenant_unit",
      metadata: {
        dueSoonHours: 12,
        escalated: 0,
        eventsCreated: 2,
        notificationsCreated: 2
      }
    });
  });

  it("rejects malformed launch work-order SLA review input before state access", async () => {
    const workflowActor: LaunchOperationsActor = {
      id: "actor_school_a",
      name: "School A Admin",
      organizationUnitId: "school_a",
      roles: ["school_admin"],
      tenantId: "tenant_unit"
    };
    const assertTenantScoped = vi.fn();
    const createAuditLogEntry = vi.fn(
      (actor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: actor.id,
        actorName: actor.name,
        actorRoles: actor.roles,
        createdAt: now.toISOString(),
        entityId,
        entityType,
        id: "audit_launch_sla_review_invalid",
        metadata,
        tenantId: actor.tenantId
      })
    );
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => ({
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshotFixture() as EnterpriseSnapshot,
      updatedAt: now.toISOString()
    }));
    const updateState = vi.fn(
      async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
        mutator({
          auditLog: [],
          schemaVersion: 1,
          snapshot: snapshotFixture() as EnterpriseSnapshot,
          updatedAt: now.toISOString()
        })
    );

    await expect(
      runLaunchWorkOrderSlaReviewWorkflow({
        actor: workflowActor,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          nowMs: () => now.getTime(),
          updateState
        },
        request: {
          dueSoonHours: "soon",
          escalateOverdueHours: 0,
          note: "Unsafe\u0000SLA review note",
          tenantId: "tenant_escape"
        } as unknown as ReviewLaunchWorkOrderSlaInput
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise launch work-order SLA review input is invalid"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("runs launch work-order SLA review from the authoritative base snapshot when file state is stale", async () => {
    const workflowActor: LaunchOperationsActor = {
      id: "actor_school_a",
      name: "School A Admin",
      organizationUnitId: "school_a",
      roles: ["school_admin"],
      tenantId: "tenant_unit"
    };
    const baseSnapshot = {
      ...snapshotFixture(),
      adminNotifications: []
    } as EnterpriseSnapshot;
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...snapshotFixture(),
        adminNotifications: [],
        launchWorkOrders: [],
        tenant: {
          id: "stale_tenant"
        }
      } as unknown as EnterpriseSnapshot,
      updatedAt: now.toISOString()
    };

    const result = await runLaunchWorkOrderSlaReviewWorkflow({
      actor: workflowActor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (actor, tenantId) => {
          expect(actor).toBe(workflowActor);
          expect(tenantId).toBe("tenant_unit");
        },
        createAuditLogEntry: (actor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: "audit_launch_sla_review_base_snapshot",
          metadata,
          tenantId: actor.tenantId
        }),
        loadState: async () => state,
        nowMs: () => now.getTime(),
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        note: "Base snapshot SLA review"
      }
    });

    expect(result.snapshot.tenant.id).toBe("tenant_unit");
    expect(result.snapshot.launchWorkOrders.find((item) => item.id === "open_due_soon")).toMatchObject({
      slaStatus: "due_soon"
    });
    expect(state.snapshot.launchWorkOrders).toHaveLength(baseSnapshot.launchWorkOrders.length);
  });

  it("persists production launch work-order SLA review through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const workflowActor: LaunchOperationsActor = {
      id: "actor_school_a",
      name: "School A Admin",
      organizationUnitId: "school_a",
      roles: ["school_admin"],
      tenantId: "tenant_unit"
    };
    const baseSnapshot = {
      ...snapshotFixture(),
      adminNotifications: []
    } as EnterpriseSnapshot;
    const loadState = vi.fn(async () => {
      throw new Error("Production launch SLA review must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production launch SLA review must not update JSON state.");
    });
    const persistLaunchWorkOrderSlaReviewToPostgres = vi.fn(
      async ({ snapshot }) => snapshot
    );

    const result = await runLaunchWorkOrderSlaReviewWorkflow({
      actor: workflowActor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (actor, tenantId) => {
          expect(actor).toBe(workflowActor);
          expect(tenantId).toBe(actor.tenantId);
        },
        createAuditLogEntry: (actor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: "audit_launch_sla_review_postgres",
          metadata,
          tenantId: actor.tenantId
        }),
        loadState,
        nowMs: () => now.getTime(),
        persistLaunchWorkOrderSlaReviewToPostgres,
        updateState
      },
      request: {
        note: "Production SLA review"
      }
    });

    expect(result).toMatchObject({
      escalated: 0,
      eventsCreated: 2,
      notificationsCreated: 2,
      reviewedAt: now.toISOString()
    });
    expect(persistLaunchWorkOrderSlaReviewToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "launch.work_order.sla_reviewed",
          entityId: "tenant_unit",
          tenantId: workflowActor.tenantId
        })
      ],
      snapshot: expect.objectContaining({
        adminNotifications: expect.arrayContaining([
          expect.objectContaining({ tenantId: workflowActor.tenantId })
        ]),
        launchWorkOrders: expect.arrayContaining([
          expect.objectContaining({
            id: "open_due_soon",
            slaStatus: "due_soon"
          })
        ]),
        tenant: expect.objectContaining({ id: workflowActor.tenantId })
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("persists production launch SLA monitor digest through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const workflowActor: LaunchOperationsActor = {
      id: "owner",
      name: "Owner",
      roles: ["owner"],
      tenantId: "tenant_unit"
    };
    const baseSnapshot = {
      ...snapshotFixture(),
      launchOperationsPolicy: {
        ...snapshotFixture().launchOperationsPolicy,
        autoReviewEnabled: false
      },
      launchSlaDigests: []
    } as EnterpriseSnapshot;
    const loadState = vi.fn(async () => {
      throw new Error("Production launch SLA monitor must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production launch SLA monitor must not update JSON state.");
    });
    const reviewLaunchWorkOrderSla = vi.fn(async () => {
      throw new Error("Production scheduled paused monitor must not review work orders.");
    });
    const persistLaunchSlaMonitorRunToPostgres = vi.fn(
      async ({ snapshot }) => snapshot
    );

    const result = await runLaunchSlaMonitorWorkflow({
      actor: workflowActor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (actor, tenantId) => {
          expect(actor).toBe(workflowActor);
          expect(tenantId).toBe(actor.tenantId);
        },
        createAuditLogEntry: (actor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: "audit_launch_monitor_postgres",
          metadata,
          tenantId: actor.tenantId
        }),
        loadState,
        nowMs: () => now.getTime(),
        persistLaunchSlaMonitorRunToPostgres,
        reviewLaunchWorkOrderSla,
        updateState
      },
      request: { trigger: "scheduled" }
    });

    expect(result.digest).toMatchObject({
      status: "skipped",
      trigger: "scheduled",
      note: "Launch SLA auto review is paused."
    });
    expect(persistLaunchSlaMonitorRunToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "launch.sla_monitor.run",
          entityId: "tenant_unit",
          tenantId: workflowActor.tenantId
        })
      ],
      snapshot: expect.objectContaining({
        launchSlaDigests: [
          expect.objectContaining({
            status: "skipped",
            trigger: "scheduled"
          })
        ],
        tenant: expect.objectContaining({ id: workflowActor.tenantId })
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(reviewLaunchWorkOrderSla).not.toHaveBeenCalled();
  });

  it("requires PostgreSQL authority before production launch SLA mutations", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const workflowActor: LaunchOperationsActor = {
      id: "owner",
      name: "Owner",
      roles: ["owner"],
      tenantId: "tenant_unit"
    };
    const baseSnapshot = snapshotFixture();
    const loadState = vi.fn(async () => {
      throw new Error("Production launch SLA mutation must not load JSON state.");
    });
    const updateState = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      runLaunchWorkOrderSlaReviewWorkflow({
        actor: workflowActor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: {
          note: "Production review without authority"
        }
      })
    ).rejects.toThrow(
      "PostgreSQL-authoritative launch SLA review requires a PostgreSQL-backed base snapshot."
    );

    await expect(
      runLaunchSlaMonitorWorkflow({
        actor: workflowActor,
        baseSnapshot,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry,
          loadState,
          reviewLaunchWorkOrderSla: vi.fn(),
          updateState
        },
        request: {
          trigger: "scheduled"
        }
      })
    ).rejects.toThrow(
      "PostgreSQL-authoritative launch SLA persistence is required before launch SLA monitor in production."
    );

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed launch SLA monitor input before state access", async () => {
    const workflowActor: LaunchOperationsActor = {
      id: "owner",
      name: "Owner",
      roles: ["owner"],
      tenantId: "tenant_unit"
    };
    const assertTenantScoped = vi.fn();
    const createAuditLogEntry = vi.fn(
      (actor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: actor.id,
        actorName: actor.name,
        actorRoles: actor.roles,
        createdAt: now.toISOString(),
        entityId,
        entityType,
        id: "audit_launch_sla_monitor_invalid",
        metadata,
        tenantId: actor.tenantId
      })
    );
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => ({
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshotFixture() as EnterpriseSnapshot,
      updatedAt: now.toISOString()
    }));
    const reviewLaunchWorkOrderSla = vi.fn(async () => {
      throw new Error("SLA review should not run for invalid monitor input");
    });
    const updateState = vi.fn(
      async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
        mutator({
          auditLog: [],
          schemaVersion: 1,
          snapshot: snapshotFixture() as EnterpriseSnapshot,
          updatedAt: now.toISOString()
        })
    );

    await expect(
      runLaunchSlaMonitorWorkflow({
        actor: workflowActor,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          reviewLaunchWorkOrderSla,
          nowMs: () => now.getTime(),
          updateState
        },
        request: {
          note: "Unsafe\u0000SLA monitor note",
          tenantId: "tenant_escape",
          trigger: "external"
        } as unknown as RunLaunchSlaMonitorInput
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise launch SLA monitor input is invalid"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(reviewLaunchWorkOrderSla).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("skips scheduled launch SLA monitor workflow when auto review is paused", async () => {
    const workflowActor: LaunchOperationsActor = {
      id: "owner",
      name: "Owner",
      roles: ["owner"],
      tenantId: "tenant_unit"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...snapshotFixture(),
        launchOperationsPolicy: {
          ...snapshotFixture().launchOperationsPolicy,
          autoReviewEnabled: false
        },
        launchSlaDigests: []
      } as EnterpriseSnapshot,
      updatedAt: now.toISOString()
    };
    const reviewLaunchWorkOrderSla = vi.fn();

    const result = await runLaunchSlaMonitorWorkflow({
      actor: workflowActor,
      dependencies: {
        assertTenantScoped: () => undefined,
        createAuditLogEntry: (actor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: now.toISOString(),
          entityId,
          entityType,
          id: "audit_launch_monitor_skipped",
          metadata,
          tenantId: actor.tenantId
        }),
        loadState: async () => state,
        reviewLaunchWorkOrderSla,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: { trigger: "scheduled" }
    });

    expect(reviewLaunchWorkOrderSla).not.toHaveBeenCalled();
    expect(result.digest).toMatchObject({
      status: "skipped",
      trigger: "scheduled",
      note: "Launch SLA auto review is paused."
    });
    expect(result.digest.recommendedActions).toEqual([
      "Enable launch SLA auto review before scheduled monitoring can run."
    ]);
  });
});
