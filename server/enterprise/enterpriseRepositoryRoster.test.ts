import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  RosterImportResult,
  RosterSyncJobRunResult
} from "../../src/features/enterprise/types";
import type { EnterpriseActor } from "./enterpriseActor";

const actor: EnterpriseActor = {
  id: "user_001",
  tenantId: "tenant_northview",
  name: "Avery Coleman",
  email: "avery.coleman@northview.edu",
  roles: ["owner", "school_admin", "curriculum_lead"]
};

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function auditEntry(action: AuditLogEntry["action"], entityId: string): AuditLogEntry {
  return {
    action,
    actorId: actor.id,
    actorName: actor.name,
    actorRoles: actor.roles,
    createdAt: "2026-06-18T00:00:00.000Z",
    entityId,
    entityType: "roster_import",
    id: `audit_${action}_${entityId}`,
    metadata: {},
    tenantId: actor.tenantId
  };
}

afterEach(() => {
  vi.doUnmock("./enterpriseRosterImport");
  vi.doUnmock("./enterpriseOperationalStatusMutation");
  vi.doUnmock("./enterprisePostgresOperationalRecords");
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetModules();
});

describe("enterprise repository roster PostgreSQL authority", () => {
  it("routes PostgreSQL-backed roster writes through PostgreSQL authority without mirror fallback", async () => {
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");
    vi.resetModules();

    const baseSnapshot = clone(enterpriseSnapshot);
    const mirrorEnterpriseOperationalStateToPostgres = vi.fn(async () => ({
      collections: 1,
      records: 1,
      singletons: 0
    }));
    const persistEnterpriseRosterImportDeltaToPostgres = vi.fn(async ({ snapshot }) => snapshot);
    const maybeMirrorEnterpriseOperationalResultToPostgres = vi.fn(async () => {
      throw new Error("Production roster result writes must not use mirror fallback.");
    });
    const maybeMirrorEnterpriseOperationalSnapshotToPostgres = vi.fn(async () => {
      throw new Error("Production roster snapshot writes must not use mirror fallback.");
    });

    const runRosterImportWorkflow = vi.fn(async (input) => {
      expect(input.baseSnapshot).toBe(baseSnapshot);
      expect(input.dependencies.persistRosterImportToPostgres).toBeDefined();
      await input.dependencies.persistRosterImportToPostgres({
        auditLog: [auditEntry("roster.import.applied", "roster_import_unit")],
        snapshot: baseSnapshot
      });

      return {
        snapshot: baseSnapshot,
        importRun: {
          id: "roster_import_unit"
        }
      } as RosterImportResult;
    });
    const runRosterSyncJobUpsertWorkflow = vi.fn(async (input) => {
      expect(input.baseSnapshot).toBe(baseSnapshot);
      expect(input.dependencies.persistRosterSyncJobUpsertToPostgres).toBeDefined();
      await input.dependencies.persistRosterSyncJobUpsertToPostgres({
        auditLog: [auditEntry("roster.sync.scheduled", "roster_sync_job_unit")],
        snapshot: baseSnapshot
      });

      return baseSnapshot;
    });
    const runRosterSyncJobWorkflow = vi.fn(async (input) => {
      expect(input.baseSnapshot).toBe(baseSnapshot);
      expect(input.dependencies.persistRosterSyncJobRunToPostgres).toBeDefined();
      await input.dependencies.persistRosterSyncJobRunToPostgres({
        auditLog: [auditEntry("roster.sync.run", "roster_sync_run_unit")],
        snapshot: baseSnapshot
      });

      return {
        snapshot: baseSnapshot,
        importRun: {
          id: "roster_import_unit"
        },
        syncRun: {
          id: "roster_sync_run_unit"
        }
      } as RosterSyncJobRunResult;
    });
    const runRosterImportIssueStatusUpdateWorkflow = vi.fn(async (input) => {
      expect(input.baseSnapshot).toBe(baseSnapshot);
      expect(input.dependencies.persistRosterImportIssueStatusUpdateToPostgres).toBeDefined();
      await input.dependencies.persistRosterImportIssueStatusUpdateToPostgres({
        auditLog: [auditEntry("roster.import_issue.updated", "roster_issue_unit")],
        snapshot: baseSnapshot
      });

      return baseSnapshot;
    });

    vi.doMock("./enterpriseRosterImport", async (importOriginal) => {
      const original = await importOriginal<typeof import("./enterpriseRosterImport")>();

      return {
        ...original,
        runRosterImportWorkflow,
        runRosterSyncJobUpsertWorkflow,
        runRosterSyncJobWorkflow
      };
    });
    vi.doMock("./enterpriseOperationalStatusMutation", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterpriseOperationalStatusMutation")>();

      return {
        ...original,
        runRosterImportIssueStatusUpdateWorkflow
      };
    });
    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        mirrorEnterpriseOperationalStateToPostgres,
        maybeMirrorEnterpriseOperationalResultToPostgres,
        maybeMirrorEnterpriseOperationalSnapshotToPostgres,
        persistEnterpriseRosterImportDeltaToPostgres
      };
    });

    const {
      runRosterImport,
      runRosterSyncJob,
      updateRosterImportIssueStatus,
      upsertRosterSyncJob
    } = await import("./enterpriseRepositoryRoster");

    await expect(
      runRosterImport(
        {
          source: "manual",
          mode: "apply",
          teachers: [{ name: "Ada", email: "ada@school.example" }],
          classrooms: [],
          students: []
        },
        actor,
        baseSnapshot
      )
    ).resolves.toMatchObject({ importRun: { id: "roster_import_unit" } });
    await expect(
      upsertRosterSyncJob(
        {
          source: "sis",
          providerName: "SIS",
          enabled: true,
          frequency: "daily",
          mode: "dry_run",
          samplePayload: {
            teachers: [{ name: "Ada", email: "ada@school.example" }],
            classrooms: [],
            students: []
          }
        },
        actor,
        baseSnapshot
      )
    ).resolves.toBe(baseSnapshot);
    await expect(
      runRosterSyncJob({ jobId: "roster_sync_job_unit" }, actor, baseSnapshot)
    ).resolves.toMatchObject({ syncRun: { id: "roster_sync_run_unit" } });
    await expect(
      updateRosterImportIssueStatus(
        {
          id: "roster_issue_unit",
          status: "resolved"
        },
        actor,
        baseSnapshot
      )
    ).resolves.toBe(baseSnapshot);

    expect(runRosterImportWorkflow).toHaveBeenCalledTimes(1);
    expect(runRosterSyncJobUpsertWorkflow).toHaveBeenCalledTimes(1);
    expect(runRosterSyncJobWorkflow).toHaveBeenCalledTimes(1);
    expect(runRosterImportIssueStatusUpdateWorkflow).toHaveBeenCalledTimes(1);
    expect(persistEnterpriseRosterImportDeltaToPostgres).toHaveBeenCalledTimes(1);
    expect(persistEnterpriseRosterImportDeltaToPostgres).toHaveBeenCalledWith({
      auditLog: [expect.objectContaining({ action: "roster.import.applied" })],
      previousSnapshot: baseSnapshot,
      snapshot: baseSnapshot
    });
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledTimes(3);
    expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled();
  });
});
