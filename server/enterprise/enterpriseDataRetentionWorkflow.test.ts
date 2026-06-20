import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyDataRetentionStatePatch,
  buildDataRetentionRunPlan,
  dataRetentionRunAuditMetadata,
  runDataRetentionWorkflow
} from "./enterpriseDataRetentionWorkflow";

const NOW = "2026-06-15T12:00:00.000Z";
const OLD = "2026-04-01T12:00:00.000Z";
const FRESH = "2026-06-10T12:00:00.000Z";

function auditEntry(overrides: Partial<AuditLogEntry> = {}): AuditLogEntry {
  return {
    id: overrides.id ?? "audit_unit",
    actorId: "admin_unit",
    actorName: "Admin Unit",
    actorRoles: ["school_admin"],
    action: overrides.action ?? "data.retention.run",
    entityType: overrides.entityType ?? "retention_run",
    entityId: overrides.entityId,
    createdAt: overrides.createdAt ?? NOW,
    metadata: overrides.metadata
  };
}

function stateWithRetentionPolicy(input: {
  legalHoldEnabled?: boolean;
} = {}): EnterpriseStateFile {
  return {
    schemaVersion: 1,
    updatedAt: NOW,
    auditLog: [
      auditEntry({ id: "audit_old", createdAt: OLD, action: "policy.decision.recorded" }),
      auditEntry({ id: "audit_fresh", createdAt: FRESH, action: "policy.decision.recorded" })
    ],
    snapshot: {
      tenant: {
        id: "tenant_unit"
      },
      securityPolicy: {
        dataRetentionDays: 30,
        legalHoldEnabled: input.legalHoldEnabled,
        legalHoldReason: input.legalHoldEnabled ? "District litigation hold" : undefined
      },
      policyDecisions: [
        { id: "decision_old", createdAt: OLD },
        { id: "decision_fresh", createdAt: FRESH }
      ],
      policyViolations: [
        { id: "violation_old", createdAt: OLD },
        { id: "violation_fresh", createdAt: FRESH }
      ],
      sessions: [
        { id: "session_old_expired", status: "expired", expiresAt: OLD },
        { id: "session_old_active", status: "active", expiresAt: OLD },
        { id: "session_fresh_expired", status: "expired", expiresAt: FRESH }
      ],
      invitations: [
        { id: "invitation_old_expired", status: "expired", expiresAt: OLD },
        { id: "invitation_old_pending", status: "pending", expiresAt: OLD },
        { id: "invitation_fresh_accepted", status: "accepted", acceptedAt: FRESH }
      ],
      retentionRuns: []
    } as unknown as EnterpriseSnapshot
  };
}

describe("enterprise data retention workflow", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("builds an apply plan and removes only expired records before the cutoff", () => {
    const state = stateWithRetentionPolicy();
    const plan = buildDataRetentionRunPlan({
      actor: {
        id: "admin_unit",
        tenantId: "tenant_unit",
        name: "Admin Unit"
      },
      input: { mode: "apply" },
      now: NOW,
      retentionRunId: "retention_unit",
      state
    });
    const audit = auditEntry({
      id: "audit_retention_unit",
      entityId: plan.retentionRun.id,
      metadata: dataRetentionRunAuditMetadata(plan.retentionRun)
    });
    const patched = applyDataRetentionStatePatch({
      auditEntry: audit,
      plan,
      state
    });

    expect(plan.shouldApplyRemoval).toBe(true);
    expect(plan.retentionRun.summary).toMatchObject({
      auditLog: 1,
      policyDecisions: 1,
      policyViolations: 1,
      expiredSessions: 1,
      expiredInvitations: 1
    });
    expect(plan.retentionRun.removed).toEqual(plan.retentionRun.summary);
    expect(patched.snapshot.retentionRuns[0]).toEqual(plan.retentionRun);
    expect(patched.auditLog.map((entry) => entry.id)).toEqual([
      "audit_retention_unit",
      "audit_fresh"
    ]);
    expect(patched.snapshot.policyDecisions.map((decision) => decision.id)).toEqual([
      "decision_fresh"
    ]);
    expect(patched.snapshot.policyViolations.map((violation) => violation.id)).toEqual([
      "violation_fresh"
    ]);
    expect(patched.snapshot.sessions.map((session) => session.id)).toEqual([
      "session_old_active",
      "session_fresh_expired"
    ]);
    expect(patched.snapshot.invitations.map((invitation) => invitation.id)).toEqual([
      "invitation_old_pending",
      "invitation_fresh_accepted"
    ]);
  });

  it("records legal hold retention runs without removing records", () => {
    const state = stateWithRetentionPolicy({ legalHoldEnabled: true });
    const plan = buildDataRetentionRunPlan({
      actor: {
        id: "admin_unit",
        tenantId: "tenant_unit",
        name: "Admin Unit"
      },
      input: { mode: "apply" },
      now: NOW,
      retentionRunId: "retention_hold_unit",
      state
    });
    const patched = applyDataRetentionStatePatch({
      auditEntry: auditEntry({
        id: "audit_hold_unit",
        entityId: plan.retentionRun.id,
        metadata: dataRetentionRunAuditMetadata(plan.retentionRun)
      }),
      plan,
      state
    });

    expect(plan.shouldApplyRemoval).toBe(false);
    expect(plan.retentionRun.removed).toEqual({
      auditLog: 0,
      policyDecisions: 0,
      policyViolations: 0,
      expiredSessions: 0,
      expiredInvitations: 0
    });
    expect(plan.retentionRun.legalHoldEnabled).toBe(true);
    expect(plan.retentionRun.legalHoldReason).toBe("District litigation hold");
    expect(patched.auditLog).toHaveLength(3);
    expect(patched.snapshot.policyDecisions).toHaveLength(2);
    expect(patched.snapshot.policyViolations).toHaveLength(2);
    expect(patched.snapshot.sessions).toHaveLength(3);
    expect(patched.snapshot.invitations).toHaveLength(3);
  });

  it("runs retention workflow and writes audit from live state", async () => {
    let state = stateWithRetentionPolicy();
    const assertTenantScoped = vi.fn();

    const result = await runDataRetentionWorkflow({
      actor: {
        id: "admin_unit",
        tenantId: "tenant_unit",
        name: "Admin Unit"
      },
      dependencies: {
        assertTenantScoped,
        createAuditLogEntry: (
          actor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: ["school_admin"],
          createdAt: NOW,
          entityId,
          entityType,
          id: "audit_retention_workflow",
          metadata,
          tenantId: actor.tenantId
        }),
        createRetentionRunId: () => "retention_workflow_unit",
        now: () => NOW,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        mode: "apply"
      }
    });

    expect(assertTenantScoped).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: "tenant_unit" }),
      "tenant_unit"
    );
    expect(result.retentionRuns[0]).toMatchObject({
      id: "retention_workflow_unit",
      removed: {
        auditLog: 1,
        expiredInvitations: 1,
        expiredSessions: 1,
        policyDecisions: 1,
        policyViolations: 1
      }
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "data.retention.run",
      entityId: "retention_workflow_unit",
      metadata: expect.objectContaining({
        removedAuditLog: 1,
        removedExpiredInvitations: 1,
        removedExpiredSessions: 1
      })
    });
  });

  it("rejects malformed retention requests before mutation state access", async () => {
    const assertTenantScoped = vi.fn();
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator(stateWithRetentionPolicy())
    );

    await expect(runDataRetentionWorkflow({
      actor: {
        id: "admin_unit",
        tenantId: "tenant_unit",
        name: "Admin Unit"
      },
      dependencies: {
        assertTenantScoped,
        createAuditLogEntry: (
          actor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: ["school_admin"],
          createdAt: NOW,
          entityId,
          entityType,
          id: "audit_retention_invalid",
          metadata,
          tenantId: actor.tenantId
        }),
        updateState
      },
      request: {
        mode: "destroy",
        tenantId: "tenant_evil"
      } as never
    })).rejects.toMatchObject({
      status: 400
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant base-snapshot retention runs before mutation state access", async () => {
    const crossTenantSnapshot = {
      ...stateWithRetentionPolicy().snapshot,
      tenant: {
        id: "tenant_escape"
      }
    } as EnterpriseSnapshot;
    const assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant retention base snapshot rejected");
    });
    const createAuditLogEntry = vi.fn(() => {
      throw new Error("createAuditLogEntry should not run for cross-tenant retention.");
    });
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator(stateWithRetentionPolicy())
    );

    await expect(runDataRetentionWorkflow({
      actor: {
        id: "admin_unit",
        tenantId: "tenant_unit",
        name: "Admin Unit"
      },
      baseSnapshot: crossTenantSnapshot,
      dependencies: {
        assertTenantScoped,
        createAuditLogEntry,
        updateState
      },
      request: {
        mode: "apply"
      }
    })).rejects.toThrow("cross-tenant retention base snapshot rejected");

    expect(assertTenantScoped).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: "tenant_unit" }),
      "tenant_escape"
    );
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant live-state retention runs before audit or patch creation", async () => {
    let state = stateWithRetentionPolicy();
    state = {
      ...state,
      snapshot: {
        ...state.snapshot,
        tenant: {
          id: "tenant_escape"
        }
      } as EnterpriseSnapshot
    };
    const assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant retention live state rejected");
    });
    const createAuditLogEntry = vi.fn(() => {
      throw new Error("createAuditLogEntry should not run for cross-tenant retention live state.");
    });
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
      state = mutator(state);
      return state;
    });

    await expect(runDataRetentionWorkflow({
      actor: {
        id: "admin_unit",
        tenantId: "tenant_unit",
        name: "Admin Unit"
      },
      dependencies: {
        assertTenantScoped,
        createAuditLogEntry,
        updateState
      },
      request: {
        mode: "apply"
      }
    })).rejects.toThrow("cross-tenant retention live state rejected");

    expect(updateState).toHaveBeenCalledTimes(1);
    expect(assertTenantScoped).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: "tenant_unit" }),
      "tenant_escape"
    );
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(state.snapshot.retentionRuns).toHaveLength(0);
    expect(state.auditLog.map((entry) => entry.id)).toEqual([
      "audit_old",
      "audit_fresh"
    ]);
  });

  it("runs retention from the authoritative base snapshot when file state is stale", async () => {
    let state = stateWithRetentionPolicy();
    const baseSnapshot = stateWithRetentionPolicy({ legalHoldEnabled: true }).snapshot;
    const assertTenantScoped = vi.fn();

    const result = await runDataRetentionWorkflow({
      actor: {
        id: "admin_unit",
        tenantId: "tenant_unit",
        name: "Admin Unit"
      },
      baseSnapshot,
      dependencies: {
        assertTenantScoped,
        createAuditLogEntry: (
          actor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: ["school_admin"],
          createdAt: NOW,
          entityId,
          entityType,
          id: "audit_retention_base_snapshot",
          metadata,
          tenantId: actor.tenantId
        }),
        createRetentionRunId: () => "retention_base_snapshot",
        now: () => NOW,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        mode: "apply"
      }
    });

    expect(assertTenantScoped).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: "tenant_unit" }),
      "tenant_unit"
    );
    expect(result.retentionRuns[0]).toMatchObject({
      id: "retention_base_snapshot",
      legalHoldEnabled: true,
      legalHoldReason: "District litigation hold",
      removed: {
        auditLog: 0,
        expiredInvitations: 0,
        expiredSessions: 0,
        policyDecisions: 0,
        policyViolations: 0
      }
    });
    expect(state.snapshot.policyDecisions).toHaveLength(2);
    expect(state.auditLog).toHaveLength(3);
  });

  it("persists production PostgreSQL-authoritative retention runs without JSON state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseState = stateWithRetentionPolicy();
    const updateState = vi.fn(async () => {
      throw new Error("Production retention must not update JSON state.");
    });
    const persistDataRetentionRunToPostgres = vi.fn(async ({ snapshot }) => snapshot);

    const result = await runDataRetentionWorkflow({
      actor: {
        id: "admin_unit",
        tenantId: "tenant_unit",
        name: "Admin Unit"
      },
      baseAuditLog: baseState.auditLog,
      baseSnapshot: baseState.snapshot,
      dependencies: {
        assertTenantScoped: vi.fn(),
        createAuditLogEntry: (
          actor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: ["school_admin"],
          createdAt: NOW,
          entityId,
          entityType,
          id: "audit_retention_pg",
          metadata,
          tenantId: actor.tenantId
        }),
        createRetentionRunId: () => "retention_postgres_authority",
        now: () => NOW,
        persistDataRetentionRunToPostgres,
        updateState
      },
      request: {
        mode: "apply"
      }
    });

    expect(result.retentionRuns[0]).toMatchObject({
      id: "retention_postgres_authority",
      removed: {
        auditLog: 1,
        expiredInvitations: 1,
        expiredSessions: 1,
        policyDecisions: 1,
        policyViolations: 1
      }
    });
    expect(persistDataRetentionRunToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "data.retention.run",
          entityId: "retention_postgres_authority"
        })
      ],
      snapshot: expect.objectContaining({
        retentionRuns: [
          expect.objectContaining({ id: "retention_postgres_authority" })
        ]
      })
    });
    expect(updateState).not.toHaveBeenCalled();
  });

  it("requires a PostgreSQL base snapshot and persistence hook in production retention mode", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator(stateWithRetentionPolicy())
    );

    await expect(runDataRetentionWorkflow({
      actor: {
        id: "admin_unit",
        tenantId: "tenant_unit",
        name: "Admin Unit"
      },
      dependencies: {
        assertTenantScoped: vi.fn(),
        createAuditLogEntry: vi.fn(),
        updateState
      },
      request: {
        mode: "apply"
      }
    })).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative data retention persistence requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(updateState).not.toHaveBeenCalled();
  });
});
