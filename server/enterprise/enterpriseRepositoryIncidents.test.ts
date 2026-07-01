import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseIncident,
  EnterpriseRole,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function incident(overrides: Partial<EnterpriseIncident> = {}): EnterpriseIncident {
  return {
    category: "availability",
    createdAt: "2026-06-20T00:00:00.000Z",
    description: "Repository production incident.",
    dueAt: "2026-06-20T04:00:00.000Z",
    id: "incident_repo_unit",
    impact: "Impact assessment pending.",
    ownerRole: "school_admin",
    runbookSteps: [
      {
        dueAt: "2026-06-20T01:00:00.000Z",
        id: "incident_repo_ack",
        ownerRole: "school_admin",
        status: "pending",
        title: "Acknowledge"
      }
    ],
    severity: "sev2",
    status: "open",
    tenantId: enterpriseSnapshot.tenant.id,
    timeline: [
      {
        actorId: enterpriseSnapshot.user.id,
        actorName: enterpriseSnapshot.user.name,
        createdAt: "2026-06-20T00:00:00.000Z",
        id: "incident_repo_timeline_created",
        message: "Created.",
        type: "created"
      }
    ],
    title: "Repository production incident",
    updatedAt: "2026-06-20T00:00:00.000Z",
    ...overrides
  };
}

function incidentSnapshot(): EnterpriseSnapshot {
  const snapshot = clone(enterpriseSnapshot);

  return {
    ...snapshot,
    adminNotifications: [],
    enterpriseIncidents: [incident({ tenantId: snapshot.tenant.id })],
    launchWorkOrders: []
  };
}

describe("enterprise repository incident PostgreSQL authority", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("writes production incident create and update through PostgreSQL operational authority without JSON mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-20T00:00:00.000Z"));

    const baseSnapshot = incidentSnapshot();
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production incident mutation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production incident mutation must not update JSON state.");
    });
    const mirrorEnterpriseOperationalStateToPostgres = vi.fn(
      async (_snapshot: EnterpriseSnapshot, _auditLog: AuditLogEntry[]) => ({
        collections: 1,
        records: 1,
        singletons: 0
      })
    );
    const persistEnterpriseOperationalCollectionDeltaToPostgres = vi.fn(
      async (input: { snapshot: EnterpriseSnapshot }) => input.snapshot
    );
    const maybeMirrorEnterpriseOperationalResultToPostgres = vi.fn(async () => {
      throw new Error("Production incident mutation must not use operational mirror fallback.");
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
          createdAt: "2026-06-20T00:00:00.000Z",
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
        mirrorEnterpriseOperationalStateToPostgres,
        persistEnterpriseOperationalCollectionDeltaToPostgres
      };
    });

    const { createEnterpriseIncident, updateEnterpriseIncident } =
      await import("./enterpriseRepository");
    const actor = {
      id: baseSnapshot.user.id,
      name: baseSnapshot.user.name,
      roles: ["school_admin"] as EnterpriseRole[],
      tenantId: baseSnapshot.tenant.id
    };
    const created = await createEnterpriseIncident(
      {
        category: "availability",
        createWorkOrder: false,
        description: "Repository production incident create.",
        severity: "sev2",
        title: "Repository incident create"
      },
      actor,
      baseSnapshot
    );
    const updated = await updateEnterpriseIncident(
      {
        id: "incident_repo_unit",
        runbookStepId: "incident_repo_ack",
        runbookStepStatus: "completed",
        status: "triaging"
      },
      actor,
      baseSnapshot
    );

    expect(created.incident).toMatchObject({
      severity: "sev2",
      status: "open",
      title: "Repository incident create"
    });
    expect(updated.incident).toMatchObject({
      id: "incident_repo_unit",
      status: "triaging"
    });
    expect(persistEnterpriseOperationalCollectionDeltaToPostgres).toHaveBeenCalledTimes(2);
    expect(persistEnterpriseOperationalCollectionDeltaToPostgres).toHaveBeenNthCalledWith(1, {
      auditLog: [
        expect.objectContaining({
          action: "incident.created",
          entityType: "enterprise_incident"
        })
      ],
      collections: [
        { field: "enterpriseIncidents", recordType: "enterprise_incident" },
        { field: "adminNotifications", recordType: "admin_notification" },
        { field: "launchWorkOrders", recordType: "launch_work_order" }
      ],
      previousSnapshot: baseSnapshot,
      snapshot: expect.objectContaining({
        enterpriseIncidents: [
          expect.objectContaining({
            status: "open",
            title: "Repository incident create"
          }),
          expect.objectContaining({
            id: "incident_repo_unit"
          })
        ],
        tenant: expect.objectContaining({ id: baseSnapshot.tenant.id })
      })
    });
    expect(persistEnterpriseOperationalCollectionDeltaToPostgres).toHaveBeenNthCalledWith(2, {
      auditLog: expect.arrayContaining([
        expect.objectContaining({
          action: "incident.runbook_step.updated",
          entityId: "incident_repo_unit"
        }),
        expect.objectContaining({
          action: "incident.updated",
          entityId: "incident_repo_unit"
        })
      ]),
      collections: [
        { field: "enterpriseIncidents", recordType: "enterprise_incident" },
        { field: "adminNotifications", recordType: "admin_notification" },
        { field: "launchWorkOrders", recordType: "launch_work_order" }
      ],
      previousSnapshot: baseSnapshot,
      snapshot: expect.objectContaining({
        enterpriseIncidents: [
          expect.objectContaining({
            id: "incident_repo_unit",
            status: "triaging"
          })
        ],
        tenant: expect.objectContaining({ id: baseSnapshot.tenant.id })
      })
    });
    expect(mirrorEnterpriseOperationalStateToPostgres).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled();

  });
});
