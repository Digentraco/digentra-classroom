import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseRole,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function baseSnapshot(): EnterpriseSnapshot {
  const snapshot = clone(enterpriseSnapshot);

  return {
    ...snapshot,
    dataExports: [],
    dataSubjectRequests: [],
    retentionRuns: []
  };
}

function auditEntry(action: AuditAction, entityId: string): AuditLogEntry {
  return {
    action,
    actorId: "user_privacy",
    actorName: "Privacy Admin",
    actorRoles: ["owner"],
    createdAt: "2026-06-20T00:00:00.000Z",
    entityId,
    entityType: "enterprise",
    id: `audit_repo_${action}_${entityId}`,
    tenantId: enterpriseSnapshot.tenant.id
  };
}

describe("enterprise repository data governance PostgreSQL authority", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("routes PostgreSQL-backed data-governance lifecycle mutations through delta persistence without mirror fallback", async () => {
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const snapshot = baseSnapshot();
    const mirrorEnterpriseOperationalStateToPostgres = vi.fn(
      async (_snapshot: EnterpriseSnapshot, _auditLog: AuditLogEntry[]) => undefined
    );
    const persistEnterpriseOperationalCollectionDeltaToPostgres = vi.fn(
      async ({ snapshot }: { snapshot: EnterpriseSnapshot }) => snapshot
    );
    const maybeMirrorEnterpriseOperationalSnapshotToPostgres = vi.fn(async () => {
      throw new Error("Production data-governance mutations must not use snapshot mirror fallback.");
    });
    const maybeMirrorEnterpriseOperationalResultToPostgres = vi.fn(async () => {
      throw new Error("Production data-governance mutations must not use result mirror fallback.");
    });

    vi.doMock("./enterprisePostgresOperationalRecords", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresOperationalRecords")>();

      return {
        ...original,
        maybeMirrorEnterpriseOperationalResultToPostgres,
        maybeMirrorEnterpriseOperationalSnapshotToPostgres,
        mirrorEnterpriseOperationalStateToPostgres,
        persistEnterpriseOperationalCollectionDeltaToPostgres
      };
    });
    vi.doMock("./enterpriseDataExportWorkflow", () => ({
      runDataExportRequestWorkflow: vi.fn(async ({ baseSnapshot, dependencies }) =>
        dependencies.persistDataExportRequestToPostgres({
          auditLog: [auditEntry("data.export.requested", "export_repo")],
          snapshot: baseSnapshot
        })
      )
    }));
    vi.doMock("./enterpriseDataRetentionWorkflow", () => ({
      runDataRetentionWorkflow: vi.fn(async ({ baseSnapshot, dependencies }) =>
        dependencies.persistDataRetentionRunToPostgres({
          auditLog: [auditEntry("data.retention.run", "retention_repo")],
          snapshot: baseSnapshot
        })
      )
    }));
    vi.doMock("./enterpriseDataSubjectRequestMutation", () => ({
      runDataSubjectRequestCreationWorkflow: vi.fn(async ({ baseSnapshot, dependencies }) =>
        dependencies.persistDataSubjectRequestMutationToPostgres({
          auditLog: [auditEntry("data.subject_request.created", "dsr_repo")],
          snapshot: baseSnapshot
        })
      ),
      runDataSubjectRequestStatusUpdateWorkflow: vi.fn(async ({ baseSnapshot, dependencies }) =>
        dependencies.persistDataSubjectRequestMutationToPostgres({
          auditLog: [auditEntry("data.subject_request.updated", "dsr_repo")],
          snapshot: baseSnapshot
        })
      )
    }));

    const repository = await import("./enterpriseRepositoryDataGovernance");
    const actor = {
      id: "user_privacy",
      name: "Privacy Admin",
      roles: ["owner"] as EnterpriseRole[],
      tenantId: snapshot.tenant.id
    };

    await repository.createDataExportRequest(
      { format: "json", scope: "audit" },
      actor,
      snapshot
    );
    await repository.runDataRetention({ mode: "apply" }, actor, snapshot);
    await repository.createDataSubjectRequest(
      {
        requesterName: "Parent Reviewer",
        requestType: "access",
        studentId: snapshot.students[0].id
      },
      actor,
      snapshot
    );
    await repository.updateDataSubjectRequestStatus(
      { id: "dsr_repo", status: "fulfilled" },
      actor,
      snapshot
    );

    expect(persistEnterpriseOperationalCollectionDeltaToPostgres).toHaveBeenCalledTimes(4);
    expect(persistEnterpriseOperationalCollectionDeltaToPostgres).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        auditLog: [expect.objectContaining({ action: "data.export.requested" })],
        previousSnapshot: snapshot,
        snapshot
      })
    );
    expect(persistEnterpriseOperationalCollectionDeltaToPostgres).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        auditLog: [expect.objectContaining({ action: "data.retention.run" })],
        previousSnapshot: snapshot,
        snapshot
      })
    );
    expect(persistEnterpriseOperationalCollectionDeltaToPostgres).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        auditLog: [expect.objectContaining({ action: "data.subject_request.created" })],
        previousSnapshot: snapshot,
        snapshot
      })
    );
    expect(persistEnterpriseOperationalCollectionDeltaToPostgres).toHaveBeenNthCalledWith(
      4,
      expect.objectContaining({
        auditLog: [expect.objectContaining({ action: "data.subject_request.updated" })],
        previousSnapshot: snapshot,
        snapshot
      })
    );
    expect(mirrorEnterpriseOperationalStateToPostgres).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalResultToPostgres).not.toHaveBeenCalled();
  });
});
