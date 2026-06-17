import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  CustomerSuccessMilestone,
  CustomerSuccessPlan,
  EnterpriseSnapshot,
  TenantHealthScore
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
});
