import { describe, expect, it, vi } from "vitest";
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

function actor(): EnterpriseSessionRevocationActor {
  return {
    id: "admin_unit",
    tenantId: "tenant_unit"
  };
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
});
