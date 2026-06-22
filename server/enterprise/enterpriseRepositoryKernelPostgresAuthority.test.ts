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

function stateFile(snapshot: EnterpriseSnapshot = clone(enterpriseSnapshot)): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot,
    updatedAt: "2026-06-22T12:00:00.000Z"
  };
}

async function loadKernelWithPostgresMocks(snapshot = clone(enterpriseSnapshot)) {
  vi.resetModules();
  vi.stubEnv("APP_ENV", "production");
  vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

  const mirrorEnterpriseOperationalStateToPostgres = vi.fn(
    async (_snapshot: EnterpriseSnapshot, _auditLog: AuditLogEntry[]) => ({
      collections: 1,
      records: 1,
      singletons: 0
    })
  );
  const mirrorEnterpriseGovernanceStateToPostgres = vi.fn(
    async (_snapshot: EnterpriseSnapshot, _auditLog: AuditLogEntry[]) => undefined
  );
  const loadPostgresAuthoritativeRepositoryState = vi.fn(async () => stateFile(snapshot));
  const enterpriseStateFileFromPostgresSnapshot = vi.fn(
    ({ snapshot: stateSnapshot }: { snapshot: EnterpriseSnapshot }) => stateFile(stateSnapshot)
  );
  const createPostgresAuthoritativeStateAdapter = vi.fn(
    ({ persist, state }: {
      persist: (input: {
        auditLog: AuditLogEntry[];
        snapshot: EnterpriseSnapshot;
      }) => Promise<unknown>;
      state: EnterpriseStateFile;
    }) => {
      let currentState = state;
      let persistedAuditLog: AuditLogEntry[] = [];

      return {
        getAuditLog: () => persistedAuditLog,
        getSnapshot: () => currentState.snapshot,
        loadState: vi.fn(async () => currentState),
        updateState: vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
          const previousAuditIds = new Set(currentState.auditLog.map((entry) => entry.id));
          currentState = mutator(currentState);
          persistedAuditLog = currentState.auditLog.filter(
            (entry) => !previousAuditIds.has(entry.id)
          );
          await persist({
            auditLog: persistedAuditLog,
            snapshot: currentState.snapshot
          });
          return currentState;
        })
      };
    }
  );

  vi.doMock("./enterprisePostgresAuthoritativeState", () => ({
    createPostgresAuthoritativeStateAdapter,
    enterpriseStateFileFromPostgresSnapshot,
    loadPostgresAuthoritativeRepositoryState
  }));
  vi.doMock("./enterprisePostgresOperationalRecords", () => ({
    mirrorEnterpriseOperationalStateToPostgres
  }));
  vi.doMock("./enterprisePostgresGovernanceWrites", () => ({
    mirrorEnterpriseGovernanceStateToPostgres
  }));

  const module = await import("./enterpriseRepositoryKernel");

  return {
    createPostgresAuthoritativeStateAdapter,
    enterpriseStateFileFromPostgresSnapshot,
    loadPostgresAuthoritativeRepositoryState,
    mirrorEnterpriseGovernanceStateToPostgres,
    mirrorEnterpriseOperationalStateToPostgres,
    module
  };
}

describe("enterprise repository kernel PostgreSQL authority", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("records policy decisions through PostgreSQL governance authority in production", async () => {
    const {
      loadPostgresAuthoritativeRepositoryState,
      mirrorEnterpriseGovernanceStateToPostgres,
      mirrorEnterpriseOperationalStateToPostgres,
      module
    } = await loadKernelWithPostgresMocks();

    const decision = await module.applyPolicyDecision(
      "resource.share",
      {
        id: "user_001",
        name: "Avery Coleman",
        roles: ["owner" as EnterpriseRole],
        tenantId: enterpriseSnapshot.tenant.id
      },
      {
        entityType: "resource",
        entityId: "resource_kernel_pg"
      }
    );

    expect(loadPostgresAuthoritativeRepositoryState).toHaveBeenCalledTimes(1);
    expect(mirrorEnterpriseGovernanceStateToPostgres).toHaveBeenCalledTimes(1);
    expect(mirrorEnterpriseOperationalStateToPostgres).not.toHaveBeenCalled();
    expect(mirrorEnterpriseGovernanceStateToPostgres.mock.calls[0]?.[0].policyDecisions[0]).toEqual(
      expect.objectContaining({
        id: decision.id,
        tenantId: enterpriseSnapshot.tenant.id
      })
    );
    expect(mirrorEnterpriseGovernanceStateToPostgres.mock.calls[0]?.[1]).toEqual([
      expect.objectContaining({
        action: "policy.decision.recorded",
        entityId: decision.id
      })
    ]);
  });

  it("records blocked session attempts through PostgreSQL operational authority in production", async () => {
    const {
      enterpriseStateFileFromPostgresSnapshot,
      mirrorEnterpriseGovernanceStateToPostgres,
      mirrorEnterpriseOperationalStateToPostgres,
      module
    } = await loadKernelWithPostgresMocks();

    await module.recordBlockedSessionAttempt({
      context: {
        tenantId: enterpriseSnapshot.tenant.id
      },
      reason: "Staff SSO is enforced but the identity provider is not connected.",
      snapshot: enterpriseSnapshot,
      source: "sso",
      subject: {
        email: "teacher@northview.edu",
        id: "user_teacher_kernel",
        name: "Teacher Kernel",
        roles: ["teacher"]
      }
    });

    expect(enterpriseStateFileFromPostgresSnapshot).toHaveBeenCalledWith({
      snapshot: enterpriseSnapshot
    });
    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledTimes(1);
    expect(mirrorEnterpriseGovernanceStateToPostgres).not.toHaveBeenCalled();
    expect(mirrorEnterpriseOperationalStateToPostgres.mock.calls[0]?.[0].adminNotifications[0]).toEqual(
      expect.objectContaining({
        category: "security",
        entityId: "user_teacher_kernel",
        severity: "critical",
        title: "Session blocked for Teacher Kernel"
      })
    );
    expect(mirrorEnterpriseOperationalStateToPostgres.mock.calls[0]?.[1]).toEqual([
      expect.objectContaining({
        action: "session.blocked",
        entityId: "user_teacher_kernel"
      })
    ]);
  });

  it("records plan limit violations through PostgreSQL operational authority in production", async () => {
    const {
      mirrorEnterpriseGovernanceStateToPostgres,
      mirrorEnterpriseOperationalStateToPostgres,
      module
    } = await loadKernelWithPostgresMocks();

    await expect(
      module.assertStaffSeatCapacity(
        enterpriseSnapshot,
        {
          id: "user_001",
          name: "Avery Coleman",
          roles: ["owner" as EnterpriseRole],
          tenantId: enterpriseSnapshot.tenant.id
        },
        247
      )
    ).rejects.toMatchObject({
      status: 409
    });

    expect(mirrorEnterpriseOperationalStateToPostgres).toHaveBeenCalledTimes(1);
    expect(mirrorEnterpriseGovernanceStateToPostgres).not.toHaveBeenCalled();
    expect(mirrorEnterpriseOperationalStateToPostgres.mock.calls[0]?.[0].planLimitEvents[0]).toEqual(
      expect.objectContaining({
        metric: "teacher_seats",
        status: "blocked",
        tenantId: enterpriseSnapshot.tenant.id
      })
    );
    expect(mirrorEnterpriseOperationalStateToPostgres.mock.calls[0]?.[1]).toEqual([
      expect.objectContaining({
        action: "plan.limit.blocked",
        entityType: "plan_limit"
      })
    ]);
  });
});
