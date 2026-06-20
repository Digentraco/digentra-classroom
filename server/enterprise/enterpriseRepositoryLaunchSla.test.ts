import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseRole,
  EnterpriseSnapshot,
  LaunchOperationsPolicy,
  LaunchWorkOrder,
  OrganizationUnit
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

function unit(overrides: Partial<OrganizationUnit>): OrganizationUnit {
  return {
    adminUserIds: [],
    createdAt: "2026-06-20T00:00:00.000Z",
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
    createdAt: "2026-06-20T00:00:00.000Z",
    description: "Repository launch SLA work order.",
    dueAt: "2026-06-20T20:00:00.000Z",
    id: "launch_sla_work_order",
    organizationUnitId: "school_a",
    organizationUnitName: "School A",
    priority: "normal",
    status: "open",
    tenantId: "tenant_unit",
    title: "Prepare launch evidence",
    ...overrides
  };
}

function launchSlaSnapshot(paused = false): EnterpriseSnapshot {
  const district = unit({ id: "district", name: "District", type: "district" });
  const schoolA = unit({ id: "school_a", name: "School A", parentId: district.id });
  const launchOperationsPolicy: LaunchOperationsPolicy = {
    autoReviewEnabled: !paused,
    dueSoonHours: 12,
    escalateOverdueHours: 48,
    notifyOnDueSoon: true,
    notifyOnOverdue: true
  };

  return {
    ...enterpriseSnapshot,
    adminNotifications: [],
    launchOperationsPolicy,
    launchSlaDigests: [],
    launchWorkOrders: [
      workOrder({
        id: "open_due_soon",
        dueAt: "2026-06-20T20:00:00.000Z",
        priority: "urgent"
      })
    ],
    organizationUnits: [district, schoolA],
    tenant: { ...enterpriseSnapshot.tenant, id: "tenant_unit" },
    user: {
      ...enterpriseSnapshot.user,
      id: "owner",
      name: "Owner"
    }
  };
}

describe("enterprise repository launch SLA PostgreSQL authority", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("writes production launch SLA review and monitor through PostgreSQL operational authority without JSON mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-20T12:00:00.000Z"));

    const baseSnapshot = launchSlaSnapshot();
    const pausedSnapshot = launchSlaSnapshot(true);
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production launch SLA mutation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production launch SLA mutation must not update JSON state.");
    });
    const mirrorEnterpriseOperationalStateToPostgres = vi.fn(
      async (_snapshot: EnterpriseSnapshot, _auditLog: AuditLogEntry[]) => ({
        collections: 1,
        records: 1,
        singletons: 0
      })
    );
    const maybeMirrorEnterpriseOperationalResultToPostgres = vi.fn(async () => {
      throw new Error("Production launch SLA mutation must not use operational mirror fallback.");
    });

    vi.doMock("./enterpriseRepositoryKernel", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseRepositoryKernel")>();

      return {
        ...original,
        assertTenantScoped: (
          actor: { tenantId: string },
          tenantId?: string
        ) => {
          if (actor.tenantId !== tenantId) {
            throw new Error("Tenant mismatch");
          }
        },
        createAuditLogEntry: (
          actor: {
            id: string;
            name: string;
            roles: AuditLogEntry["actorRoles"];
            requestId?: string;
            tenantId: string;
          },
          action: AuditLogEntry["action"],
          entityType: AuditLogEntry["entityType"],
          entityId?: string,
          metadata?: AuditLogEntry["metadata"]
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: "2026-06-20T12:00:00.000Z",
          entityId,
          entityType,
          id: `audit_repo_${action}_${entityId}`,
          metadata,
          requestId: actor.requestId,
          tenantId: actor.tenantId
        }),
        loadState,
        updateState
      };
    });
    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        maybeMirrorEnterpriseOperationalResultToPostgres,
        mirrorEnterpriseOperationalStateToPostgres
      };
    });

    const { reviewLaunchWorkOrderSla, runLaunchSlaMonitor } =
      await import("./enterpriseRepository");
    const actor = {
      id: "owner",
      name: "Owner",
      roles: ["owner"] as EnterpriseRole[],
      tenantId: "tenant_unit"
    };
    const review = await reviewLaunchWorkOrderSla(
      {
        note: "Production launch SLA review"
      },
      actor,
      baseSnapshot
    );
    const monitor = await runLaunchSlaMonitor(
      {
        trigger: "scheduled"
      },
      actor,
      pausedSnapshot
    );

    expect(review).toMatchObject({
      eventsCreated: 1,
      notificationsCreated: 1,
      reviewedAt: "2026-06-20T12:00:00.000Z"
    });
    expect(monitor.digest).toMatchObject({
      status: "skipped",
      trigger: "scheduled"
    });
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        launchWorkOrders: [
          expect.objectContaining({
            id: "open_due_soon",
            slaStatus: "due_soon"
          })
        ],
        tenant: expect.objectContaining({ id: "tenant_unit" })
      }),
      [
        expect.objectContaining({
          action: "launch.work_order.sla_reviewed",
          entityType: "enterprise"
        })
      ]
    );
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        launchSlaDigests: [
          expect.objectContaining({
            status: "skipped",
            trigger: "scheduled"
          })
        ],
        tenant: expect.objectContaining({ id: "tenant_unit" })
      }),
      [
        expect.objectContaining({
          action: "launch.sla_monitor.run",
          entityType: "enterprise"
        })
      ]
    );
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled();
  });
});
