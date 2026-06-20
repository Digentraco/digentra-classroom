import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSession,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  revokeEnterpriseSessionState,
  runEnterpriseSessionRevocationWorkflow,
  sessionRevokedAuditMetadata,
  type EnterpriseSessionRevocationActor
} from "./enterpriseSessionRevocation";

const now = "2026-06-15T12:00:00.000Z";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function session(overrides: Partial<EnterpriseSession> = {}): EnterpriseSession {
  return {
    createdAt: "2026-06-15T10:00:00.000Z",
    deviceName: "Managed Mac",
    expiresAt: "2026-06-16T10:00:00.000Z",
    id: "session_unit",
    ipAddress: "127.0.0.1",
    lastSeenAt: "2026-06-15T11:00:00.000Z",
    roles: ["teacher"],
    status: "active",
    tenantId: "tenant_unit",
    userEmail: "teacher@school.example",
    userId: "teacher_unit",
    userName: "Unit Teacher",
    ...overrides
  };
}

function snapshot(sourceSession = session()): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    sessions: [sourceSession],
    tenant: {
      ...enterpriseSnapshot.tenant,
      id: "tenant_unit"
    }
  };
}

function snapshotWithTenant(
  sourceSnapshot: EnterpriseSnapshot,
  tenantId: string
): EnterpriseSnapshot {
  return {
    ...sourceSnapshot,
    tenant: {
      ...sourceSnapshot.tenant,
      id: tenantId
    }
  };
}

function actor(): EnterpriseSessionRevocationActor {
  return {
    id: "admin_unit",
    name: "Admin Unit",
    tenantId: "tenant_unit"
  };
}

function assertTenantScoped(
  scopedActor: EnterpriseSessionRevocationActor,
  tenantId?: string
): void {
  if (tenantId !== scopedActor.tenantId) {
    throw new Error("Tenant mismatch");
  }
}

function auditEntry(
  auditActor: EnterpriseSessionRevocationActor,
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    action,
    actorId: auditActor.id,
    actorName: "Admin Unit",
    actorRoles: ["school_admin"],
    createdAt: now,
    entityId,
    entityType,
    id: `audit_${action}_${entityId ?? "none"}`,
    metadata,
    tenantId: auditActor.tenantId
  };
}

describe("enterprise session revocation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("builds revoked session state and audit metadata", () => {
    const sourceSession = session();

    expect(
      revokeEnterpriseSessionState({
        revokedAt: now,
        session: sourceSession
      })
    ).toMatchObject({
      id: "session_unit",
      revokedAt: now,
      status: "revoked"
    });
    expect(sessionRevokedAuditMetadata(sourceSession)).toEqual({
      deviceName: "Managed Mac",
      userId: "teacher_unit"
    });
  });

  it("revokes live active sessions through injected dependencies", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    let firstWrite = true;

    const result = await runEnterpriseSessionRevocationWorkflow({
      actor: actor(),
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: auditEntry,
        loadState: async () => state,
        updateState: async (mutator) => {
          if (firstWrite) {
            firstWrite = false;
            state = {
              ...state,
              snapshot: {
                ...state.snapshot,
                sessions: [
                  {
                    ...state.snapshot.sessions[0],
                    deviceName: "Live Browser"
                  }
                ]
              }
            };
          }

          state = mutator(state);
          return state;
        }
      },
      sessionId: "session_unit"
    });

    expect(result.sessions[0]).toMatchObject({
      deviceName: "Live Browser",
      status: "revoked"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "session.revoked",
      metadata: {
        deviceName: "Live Browser",
        userId: "teacher_unit"
      }
    });
  });

  it("revokes sessions from the authoritative base snapshot when file state is stale", async () => {
    const baseSnapshot = snapshot();
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...snapshot(),
        sessions: []
      },
      updatedAt: now
    };

    const result = await runEnterpriseSessionRevocationWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: auditEntry,
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      sessionId: "session_unit"
    });

    expect(result.sessions[0]).toMatchObject({
      id: "session_unit",
      status: "revoked"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "session.revoked",
      entityId: "session_unit"
    });
  });

  it("rejects revocation when the live session is no longer active", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    let firstWrite = true;

    await expect(
      runEnterpriseSessionRevocationWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry: vi.fn(),
          loadState: async () => state,
          updateState: async (mutator) => {
            if (firstWrite) {
              firstWrite = false;
              state = {
                ...state,
                snapshot: {
                  ...state.snapshot,
                  sessions: [
                    {
                      ...state.snapshot.sessions[0],
                      status: "revoked"
                    }
                  ]
                }
              };
            }

            state = mutator(state);
            return state;
          }
        },
        sessionId: "session_unit"
      })
    ).rejects.toThrow("Only active sessions can be revoked.");

    expect(state.snapshot.sessions[0]).toMatchObject({
      status: "revoked"
    });
    expect(state.auditLog).toHaveLength(0);
  });

  it("rejects malformed session revocation identifiers before state access", async () => {
    const assertTenantScoped = vi.fn();
    const createAuditLogEntry = vi.fn();
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid session revocation input.");
    });
    const updateState = vi.fn();

    await expect(
      runEnterpriseSessionRevocationWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          updateState
        },
        sessionId: "../session_unit"
      })
    ).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining("Enterprise session id input is invalid")
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed session revocation actors before state access", async () => {
    const scopedAssertion = vi.fn(assertTenantScoped);
    const createAuditLogEntry = vi.fn(auditEntry);
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid session revocation actor.");
    });
    const updateState = vi.fn();

    await expect(
      runEnterpriseSessionRevocationWorkflow({
        actor: {
          ...actor(),
          name: "Admin\u0000Unit"
        },
        dependencies: {
          assertTenantScoped: scopedAssertion,
          createAuditLogEntry,
          loadState,
          updateState
        },
        sessionId: "session_unit"
      })
    ).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining("Enterprise session revocation actor is invalid")
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(scopedAssertion).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("persists production session revocation through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = snapshot();
    const loadState = vi.fn(async () => {
      throw new Error("Production session revocation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production session revocation must not update JSON state.");
    });
    const persistEnterpriseSessionRevocationToPostgres = vi.fn(
      async ({ snapshot: persistedSnapshot }) => persistedSnapshot
    );

    const result = await runEnterpriseSessionRevocationWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: {
        assertTenantScoped,
        createAuditLogEntry: auditEntry,
        loadState,
        persistEnterpriseSessionRevocationToPostgres,
        updateState
      },
      sessionId: "session_unit"
    });

    expect(result.sessions[0]).toMatchObject({
      id: "session_unit",
      status: "revoked"
    });
    expect(persistEnterpriseSessionRevocationToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "session.revoked",
          entityId: "session_unit",
          tenantId: "tenant_unit"
        })
      ],
      snapshot: expect.objectContaining({
        sessions: [
          expect.objectContaining({
            id: "session_unit",
            status: "revoked"
          })
        ],
        tenant: expect.objectContaining({
          id: "tenant_unit"
        })
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant persisted production session revocation snapshots", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = snapshot();
    const loadState = vi.fn(async () => {
      throw new Error("Production session revocation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production session revocation must not update JSON state.");
    });
    const createAuditLogEntry = vi.fn(auditEntry);
    const persistEnterpriseSessionRevocationToPostgres = vi.fn(
      async ({ snapshot: persistedSnapshot }) =>
        snapshotWithTenant(persistedSnapshot, "tenant_escape")
    );

    await expect(
      runEnterpriseSessionRevocationWorkflow({
        actor: actor(),
        baseSnapshot,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          persistEnterpriseSessionRevocationToPostgres,
          updateState
        },
        sessionId: "session_unit"
      })
    ).rejects.toMatchObject({
      status: 403,
      message: "Persisted session revocation snapshot is not scoped to the acting tenant."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(persistEnterpriseSessionRevocationToPostgres).toHaveBeenCalledTimes(1);
  });

  it("rejects cross-tenant persisted production session revocation records", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = snapshot();
    const loadState = vi.fn(async () => {
      throw new Error("Production session revocation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production session revocation must not update JSON state.");
    });
    const createAuditLogEntry = vi.fn(auditEntry);
    const persistEnterpriseSessionRevocationToPostgres = vi.fn(
      async ({ snapshot: persistedSnapshot }: { snapshot: EnterpriseSnapshot }) => ({
        ...persistedSnapshot,
        sessions: persistedSnapshot.sessions.map((item) =>
          item.id === "session_unit" ? { ...item, tenantId: "tenant_escape" } : item
        )
      })
    );

    await expect(
      runEnterpriseSessionRevocationWorkflow({
        actor: actor(),
        baseSnapshot,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          persistEnterpriseSessionRevocationToPostgres,
          updateState
        },
        sessionId: "session_unit"
      })
    ).rejects.toMatchObject({
      status: 403,
      message: "Persisted session revocation record is not scoped to the acting tenant."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(persistEnterpriseSessionRevocationToPostgres).toHaveBeenCalledTimes(1);
  });

  it("requires a PostgreSQL-backed base snapshot for production session revocation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production session revocation must not load JSON state.");
    });
    const updateState = vi.fn();

    await expect(
      runEnterpriseSessionRevocationWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry: auditEntry,
          loadState,
          persistEnterpriseSessionRevocationToPostgres: vi.fn(),
          updateState
        },
        sessionId: "session_unit"
      })
    ).rejects.toMatchObject({
      status: 503,
      message: "PostgreSQL-authoritative session revocation requires a PostgreSQL-backed base snapshot."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant session revocation base snapshots before state access", async () => {
    const scopedAssertion = vi.fn(assertTenantScoped);
    const createAuditLogEntry = vi.fn(auditEntry);
    const loadState = vi.fn(async () => {
      throw new Error("Cross-tenant session revocation must not load state.");
    });
    const updateState = vi.fn();

    await expect(
      runEnterpriseSessionRevocationWorkflow({
        actor: actor(),
        baseSnapshot: snapshotWithTenant(snapshot(), "tenant_escape"),
        dependencies: {
          assertTenantScoped: scopedAssertion,
          createAuditLogEntry,
          loadState,
          updateState
        },
        sessionId: "session_unit"
      })
    ).rejects.toMatchObject({
      status: 403,
      message: "Session revocation base snapshot is not scoped to the acting tenant."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(scopedAssertion).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant session revocation current state before session lookup", async () => {
    const scopedAssertion = vi.fn(assertTenantScoped);
    const createAuditLogEntry = vi.fn(auditEntry);
    const state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshotWithTenant(snapshot(), "tenant_escape"),
      updatedAt: now
    };
    const updateState = vi.fn();

    await expect(
      runEnterpriseSessionRevocationWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: scopedAssertion,
          createAuditLogEntry,
          loadState: async () => state,
          updateState
        },
        sessionId: "session_unit"
      })
    ).rejects.toMatchObject({
      status: 403,
      message: "Session revocation baseline snapshot is not scoped to the acting tenant."
    });

    expect(updateState).not.toHaveBeenCalled();
    expect(scopedAssertion).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant session revocation live snapshots before audit persistence", async () => {
    const scopedAssertion = vi.fn(assertTenantScoped);
    const createAuditLogEntry = vi.fn(auditEntry);
    const baseSnapshot = snapshot();
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshotWithTenant(snapshot(), "tenant_escape"),
      updatedAt: now
    };

    await expect(
      runEnterpriseSessionRevocationWorkflow({
        actor: actor(),
        baseSnapshot,
        dependencies: {
          assertTenantScoped: scopedAssertion,
          createAuditLogEntry,
          loadState: async () => ({
            auditLog: [],
            schemaVersion: 1,
            snapshot: baseSnapshot,
            updatedAt: now
          }),
          updateState: async (mutator) => {
            state = mutator(state);
            return state;
          }
        },
        sessionId: "session_unit"
      })
    ).rejects.toMatchObject({
      status: 403,
      message: "Session revocation live snapshot is not scoped to the acting tenant."
    });

    expect(state.auditLog).toHaveLength(0);
    expect(scopedAssertion).toHaveBeenCalledTimes(2);
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant session revocation final snapshots before returning evidence", async () => {
    const scopedAssertion = vi.fn(assertTenantScoped);
    const createAuditLogEntry = vi.fn(auditEntry);
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };

    await expect(
      runEnterpriseSessionRevocationWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: scopedAssertion,
          createAuditLogEntry,
          loadState: async () => state,
          updateState: async (mutator) => {
            const nextState = mutator(state);
            state = {
              ...nextState,
              snapshot: snapshotWithTenant(nextState.snapshot, "tenant_escape")
            };
            return state;
          }
        },
        sessionId: "session_unit"
      })
    ).rejects.toMatchObject({
      status: 403,
      message: "Session revocation final snapshot is not scoped to the acting tenant."
    });

    expect(createAuditLogEntry).toHaveBeenCalledTimes(1);
  });
});
