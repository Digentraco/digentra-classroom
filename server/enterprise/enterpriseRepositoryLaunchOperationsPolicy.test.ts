import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseRole,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function launchPolicySnapshot(): EnterpriseSnapshot {
  return clone(enterpriseSnapshot);
}

describe("enterprise repository launch operations policy PostgreSQL authority", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("writes production launch operations policy through PostgreSQL tenant-admin and identity authority without JSON mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = launchPolicySnapshot();
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Production launch operations policy update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production launch operations policy update must not update JSON state.");
    });
    const mirrorTenantAdminSnapshotToPostgres = vi.fn(
      async (_snapshot: EnterpriseSnapshot, _client?: unknown) => undefined
    );
    const mirrorEnterpriseIdentityStateToPostgres = vi.fn(
      async (_snapshot: EnterpriseSnapshot, _auditLog: AuditLogEntry[], _client?: unknown) =>
        undefined
    );
    const maybeMirrorEnterpriseOperationalSnapshotToPostgres = vi.fn(async () => {
      throw new Error("Production launch operations policy update must not use operational mirror fallback.");
    });
    const transactionClient = { query: vi.fn() };
    const withPostgresTransaction = vi.fn(async (callback) =>
      callback(transactionClient)
    );

    vi.doMock("../db/pool", async (importOriginal) => {
      const original = await importOriginal<typeof import("../db/pool")>();

      return {
        ...original,
        withPostgresTransaction
      };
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
        maybeMirrorEnterpriseOperationalSnapshotToPostgres
      };
    });
    vi.doMock("./enterprisePostgresTenantAdminWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresTenantAdminWrites")>();

      return {
        ...original,
        mirrorTenantAdminSnapshotToPostgres
      };
    });
    vi.doMock("./enterprisePostgresIdentityWrites", async (importOriginal) => {
      const original =
        await importOriginal<typeof import("./enterprisePostgresIdentityWrites")>();

      return {
        ...original,
        mirrorEnterpriseIdentityStateToPostgres
      };
    });

    const { updateLaunchOperationsPolicy } = await import("./enterpriseRepository");
    const actor = {
      id: baseSnapshot.user.id,
      name: baseSnapshot.user.name,
      roles: ["school_admin"] as EnterpriseRole[],
      tenantId: baseSnapshot.tenant.id
    };
    const snapshot = await updateLaunchOperationsPolicy(
      {
        autoReviewEnabled: false,
        dueSoonHours: 24,
        escalateOverdueHours: 96,
        notifyOnDueSoon: false,
        notifyOnOverdue: true
      },
      actor,
      baseSnapshot
    );

    expect(snapshot.launchOperationsPolicy).toMatchObject({
      autoReviewEnabled: false,
      dueSoonHours: 24,
      escalateOverdueHours: 96,
      notifyOnDueSoon: false,
      notifyOnOverdue: true
    });
    expect(withPostgresTransaction).toHaveBeenCalledTimes(1);
    expect(mirrorTenantAdminSnapshotToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        launchOperationsPolicy: expect.objectContaining({
          dueSoonHours: 24,
          escalateOverdueHours: 96
        }),
        tenant: expect.objectContaining({ id: baseSnapshot.tenant.id })
      }),
      transactionClient
    );
    expect(mirrorEnterpriseIdentityStateToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        launchOperationsPolicy: expect.objectContaining({
          dueSoonHours: 24,
          escalateOverdueHours: 96
        }),
        tenant: expect.objectContaining({ id: baseSnapshot.tenant.id })
      }),
      [
        expect.objectContaining({
          action: "launch.operations_policy.updated",
          entityId: "launch-operations-policy"
        })
      ],
      transactionClient
    );
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(maybeMirrorEnterpriseOperationalSnapshotToPostgres).not.toHaveBeenCalled();
  });
});
