import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  CustomerSuccessMilestone,
  CustomerSuccessPlan,
  EnterpriseSnapshot,
  TenantHealthScore,
  UpdateCustomerSuccessMilestoneInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyCustomerSuccessMilestoneUpdate,
  buildReviewedTenantHealth,
  buildTenantHealthReviewNotification,
  customerSuccessMilestoneUpdatedAuditMetadata,
  runCustomerSuccessMilestoneUpdateWorkflow,
  runTenantHealthReviewWorkflow,
  tenantHealthReviewedAuditMetadata,
  type CustomerSuccessMutationActor
} from "./enterpriseCustomerSuccessMutation";

const now = "2026-06-15T12:00:00.000Z";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function tenantHealth(overrides: Partial<TenantHealthScore> = {}): TenantHealthScore {
  return {
    daysToRenewal: 45,
    generatedAt: "2026-06-14T00:00:00.000Z",
    recommendedActions: [],
    renewalAt: "2026-07-30T00:00:00.000Z",
    score: 68,
    signals: [],
    status: "at_risk",
    ...overrides
  };
}

function milestone(overrides: Partial<CustomerSuccessMilestone> = {}): CustomerSuccessMilestone {
  return {
    id: "milestone_unit",
    ownerRole: "school_admin",
    status: "not_started",
    title: "Complete teacher enablement",
    ...overrides
  };
}

function successPlan(overrides: Partial<CustomerSuccessPlan> = {}): CustomerSuccessPlan {
  return {
    goals: ["Launch with confidence"],
    lifecycleStage: "implementation",
    milestones: [milestone()],
    ownerName: "CS Lead",
    tenantId: "tenant_unit",
    updatedAt: "2026-06-14T00:00:00.000Z",
    ...overrides
  };
}

function snapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    adminNotifications: [],
    customerSuccessPlan: successPlan(),
    tenant: {
      ...enterpriseSnapshot.tenant,
      id: "tenant_unit",
      name: "Unit Tenant"
    },
    tenantHealth: tenantHealth(),
    ...overrides
  };
}

function actor(): CustomerSuccessMutationActor {
  return {
    id: "admin_unit",
    name: "Admin Unit",
    tenantId: "tenant_unit"
  };
}

function auditEntry(
  auditActor: CustomerSuccessMutationActor,
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    action,
    actorId: auditActor.id,
    actorName: auditActor.name,
    actorRoles: ["school_admin"],
    createdAt: now,
    entityId,
    entityType,
    id: `audit_${action}_${entityId ?? "none"}`,
    metadata,
    tenantId: auditActor.tenantId
  };
}

describe("enterprise customer success mutation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("builds reviewed tenant health, notifications, and audit metadata", () => {
    const reviewed = buildReviewedTenantHealth({
      actorName: "Admin Unit",
      now,
      tenantHealth: tenantHealth()
    });
    const notification = buildTenantHealthReviewNotification({
      id: "notification_health",
      now,
      tenantHealth: reviewed,
      tenantId: "tenant_unit",
      tenantName: "Unit Tenant"
    });

    expect(reviewed).toMatchObject({
      reviewedAt: now,
      reviewedByName: "Admin Unit"
    });
    expect(notification).toMatchObject({
      category: "customer_success",
      entityId: "tenant_unit",
      id: "notification_health",
      message: "Unit Tenant is at risk with a health score of 68.",
      severity: "warning"
    });
    expect(tenantHealthReviewedAuditMetadata(reviewed)).toEqual({
      daysToRenewal: 45,
      score: 68,
      status: "at_risk"
    });
  });

  it("reviews tenant health from the live state before writing", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    let firstWrite = true;

    const result = await runTenantHealthReviewWorkflow({
      actor: actor(),
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: auditEntry,
        loadState: async () => state,
        notificationIdFactory: () => "notification_health",
        updateState: async (mutator) => {
          if (firstWrite) {
            firstWrite = false;
            state = {
              ...state,
              snapshot: {
                ...state.snapshot,
                tenantHealth: tenantHealth({
                  score: 41,
                  status: "critical"
                })
              }
            };
          }

          state = mutator(state);
          return state;
        }
      }
    });

    expect(result.tenantHealth).toMatchObject({
      reviewedAt: now,
      reviewedByName: "Admin Unit",
      score: 41,
      status: "critical"
    });
    expect(result.adminNotifications[0]).toMatchObject({
      id: "notification_health",
      message: "Unit Tenant is critical with a health score of 41.",
      severity: "critical"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "tenant.health.reviewed",
      metadata: {
        score: 41,
        status: "critical"
      }
    });
  });

  it("reviews tenant health from the authoritative base snapshot when file state is stale", async () => {
    const staleSnapshot = snapshot({
      adminNotifications: [],
      tenantHealth: tenantHealth({
        score: 12,
        status: "critical"
      })
    });
    const baseSnapshot = snapshot({
      adminNotifications: [
        {
          category: "customer_success",
          createdAt: now,
          entityId: "tenant_unit",
          entityType: "tenant_health",
          id: "notification_existing",
          message: "Existing base notification",
          severity: "warning",
          status: "unread",
          tenantId: "tenant_unit",
          title: "Existing"
        }
      ],
      tenantHealth: tenantHealth({
        score: 74,
        status: "healthy"
      })
    });
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: staleSnapshot,
      updatedAt: now
    };

    const result = await runTenantHealthReviewWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: auditEntry,
        loadState: async () => state,
        notificationIdFactory: () => "notification_should_not_be_created",
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      }
    });

    expect(result.tenantHealth).toMatchObject({
      reviewedAt: now,
      reviewedByName: "Admin Unit",
      score: 74,
      status: "healthy"
    });
    expect(result.adminNotifications.map((notification) => notification.id)).toEqual([
      "notification_existing"
    ]);
    expect(state.auditLog[0]).toMatchObject({
      action: "tenant.health.reviewed",
      metadata: {
        score: 74,
        status: "healthy"
      }
    });
  });

  it("persists production tenant health reviews through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = snapshot({
      tenantHealth: tenantHealth({
        score: 38,
        status: "critical"
      })
    });
    const loadState = vi.fn(async () => {
      throw new Error("Production tenant health review must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production tenant health review must not mutate JSON state.");
    });
    const persistCustomerSuccessMutationToPostgres = vi.fn(async ({ auditLog, snapshot }) => {
      expect(auditLog).toEqual([
        expect.objectContaining({
          action: "tenant.health.reviewed",
          entityId: baseSnapshot.tenant.id,
          tenantId: actor().tenantId
        })
      ]);
      expect(snapshot.tenantHealth).toMatchObject({
        reviewedByName: actor().name,
        score: 38,
        status: "critical"
      });
      expect(snapshot.adminNotifications[0]).toMatchObject({
        id: "notification_postgres_health",
        severity: "critical"
      });
      return snapshot;
    });

    const result = await runTenantHealthReviewWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: auditEntry,
        loadState,
        notificationIdFactory: () => "notification_postgres_health",
        persistCustomerSuccessMutationToPostgres,
        updateState
      }
    });

    expect(result.tenantHealth).toMatchObject({
      reviewedByName: actor().name,
      status: "critical"
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistCustomerSuccessMutationToPostgres).toHaveBeenCalledTimes(1);
  });

  it("requires PostgreSQL authority before production tenant health review state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production tenant health review must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production tenant health review must not mutate JSON state.");
    });

    await expect(
      runTenantHealthReviewWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: auditEntry,
          loadState,
          updateState
        }
      })
    ).rejects.toMatchObject({
      message: "PostgreSQL-authoritative tenant health review requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("updates milestones and audit metadata", () => {
    const updated = applyCustomerSuccessMilestoneUpdate({
      milestone: milestone(),
      now,
      request: {
        id: "milestone_unit",
        note: "  Completed in kickoff. ",
        status: "completed"
      }
    });

    expect(updated).toMatchObject({
      completedAt: now,
      note: "Completed in kickoff.",
      status: "completed",
      updatedAt: now
    });
    expect(
      customerSuccessMilestoneUpdatedAuditMetadata({
        id: "milestone_unit",
        note: "  Completed in kickoff. ",
        status: "completed"
      })
    ).toEqual({
      note: "Completed in kickoff.",
      status: "completed"
    });
  });

  it("rejects milestone writes when the live milestone disappears", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    let firstWrite = true;

    await expect(
      runCustomerSuccessMilestoneUpdateWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry: auditEntry,
          loadState: async () => state,
          updateState: async (mutator) => {
            if (firstWrite) {
              firstWrite = false;
              state = {
                ...state,
                snapshot: {
                  ...state.snapshot,
                  customerSuccessPlan: {
                    ...state.snapshot.customerSuccessPlan,
                    milestones: []
                  }
                }
              };
            }

            state = mutator(state);
            return state;
          }
        },
        request: {
          id: "milestone_unit",
          note: "Done",
          status: "completed"
        }
      })
    ).rejects.toThrow("Customer success milestone was not found.");

    expect(state.snapshot.customerSuccessPlan.milestones).toHaveLength(0);
    expect(state.auditLog).toHaveLength(0);
  });

  it("rejects malformed customer success milestone input before state access", async () => {
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("loadState should not run for invalid customer success input");
    });
    const updateState = vi.fn(
      async (
        _mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => {
        throw new Error("updateState should not run for invalid customer success input");
      }
    );

    await expect(
      runCustomerSuccessMilestoneUpdateWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry: auditEntry,
          loadState,
          updateState
        },
        request: {
          id: "milestone_unit",
          status: "done"
        } as unknown as UpdateCustomerSuccessMilestoneInput
      })
    ).rejects.toMatchObject({
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("persists production customer success milestone updates through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = snapshot();
    const loadState = vi.fn(async () => {
      throw new Error("Production customer success milestone update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production customer success milestone update must not mutate JSON state.");
    });
    const persistCustomerSuccessMutationToPostgres = vi.fn(async ({ auditLog, snapshot }) => {
      expect(auditLog).toEqual([
        expect.objectContaining({
          action: "success.milestone.updated",
          entityId: "milestone_unit",
          tenantId: actor().tenantId
        })
      ]);
      expect(snapshot.customerSuccessPlan.milestones[0]).toMatchObject({
        id: "milestone_unit",
        note: "Completed from Postgres authority.",
        status: "completed"
      });
      return snapshot;
    });

    const result = await runCustomerSuccessMilestoneUpdateWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: auditEntry,
        loadState,
        persistCustomerSuccessMutationToPostgres,
        updateState
      },
      request: {
        id: "milestone_unit",
        note: "  Completed from Postgres authority. ",
        status: "completed"
      }
    });

    expect(result.customerSuccessPlan.milestones[0]).toMatchObject({
      completedAt: now,
      id: "milestone_unit",
      status: "completed"
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(persistCustomerSuccessMutationToPostgres).toHaveBeenCalledTimes(1);
  });

  it("requires PostgreSQL authority before production customer success milestone state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production customer success milestone update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production customer success milestone update must not mutate JSON state.");
    });

    await expect(
      runCustomerSuccessMilestoneUpdateWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: auditEntry,
          loadState,
          updateState
        },
        request: {
          id: "milestone_unit",
          status: "completed"
        }
      })
    ).rejects.toMatchObject({
      message: "PostgreSQL-authoritative customer success milestone update requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });
});
