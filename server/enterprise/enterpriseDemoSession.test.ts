import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSession,
  EnterpriseSnapshot,
  StudentAccount
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyEnterpriseDemoSessionSnapshotPatch,
  enterpriseDemoSessionCreatedAuditMetadata,
  resolveEnterpriseDemoSessionSubject,
  runEnterpriseDemoSessionCreationWorkflow
} from "./enterpriseDemoSession";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function session(overrides: Partial<EnterpriseSession> = {}): EnterpriseSession {
  return {
    createdAt: "2026-06-15T12:00:00.000Z",
    deviceName: "Managed Mac",
    expiresAt: "2026-06-16T12:00:00.000Z",
    id: "session_unit",
    ipAddress: "127.0.0.1",
    lastSeenAt: "2026-06-15T12:00:00.000Z",
    roles: ["teacher"],
    status: "active",
    tenantId: enterpriseSnapshot.tenant.id,
    userId: "teacher_001",
    userName: "Teacher One",
    ...overrides
  };
}

function snapshotWithTenant(
  snapshot: EnterpriseSnapshot,
  tenantId: string
): EnterpriseSnapshot {
  return {
    ...snapshot,
    tenant: {
      ...snapshot.tenant,
      id: tenantId
    }
  };
}

describe("enterprise demo session", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("resolves active teacher subjects and builds session audit metadata", () => {
    const snapshot = clone(enterpriseSnapshot);
    const teacher = {
      ...snapshot.teachers[0],
      status: "active" as const
    };
    snapshot.teachers = [teacher];
    const subject = resolveEnterpriseDemoSessionSubject({
      contextTenantId: enterpriseSnapshot.tenant.id,
      isActiveStudentAccount: () => true,
      request: {
        deviceName: "Managed Mac",
        userId: teacher.id
      },
      snapshot
    });
    const activeSession = session({
      deviceName: "Managed Mac",
      roles: subject.roles,
      userId: subject.id,
      userName: subject.name
    });
    const patched = applyEnterpriseDemoSessionSnapshotPatch(
      {
        ...snapshot,
        sessions: []
      } as EnterpriseSnapshot,
      activeSession
    );

    expect(subject).toMatchObject({
      email: teacher.email,
      id: teacher.id,
      name: teacher.name,
      organizationUnitId: teacher.organizationUnitId,
      roles: teacher.roles
    });
    expect(patched.sessions[0]).toBe(activeSession);
    expect(enterpriseDemoSessionCreatedAuditMetadata({ session: activeSession, subject })).toEqual({
      demo: true,
      deviceName: "Managed Mac",
      userId: teacher.id
    });
  });

  it("rejects inactive students through the injected account policy", () => {
    const student = {
      ...enterpriseSnapshot.students[0],
      id: "student_inactive"
    } as StudentAccount;

    expect(() =>
      resolveEnterpriseDemoSessionSubject({
        contextTenantId: enterpriseSnapshot.tenant.id,
        isActiveStudentAccount: () => false,
        request: {
          deviceName: "Student iPad",
          userId: student.id
        },
        snapshot: {
          ...clone(enterpriseSnapshot),
          students: [student]
        } as EnterpriseSnapshot
      })
    ).toThrow("Only active students can create a session.");
  });

  it("runs demo session creation through live state and writes audit evidence", async () => {
    const snapshot = clone(enterpriseSnapshot);
    const teacher = {
      ...snapshot.teachers[0],
      status: "active" as const
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...snapshot,
        sessions: [],
        teachers: [teacher]
      },
      updatedAt: "2026-06-15T00:00:00.000Z"
    };
    const context = {
      ipAddress: "127.0.0.1",
      requestId: "request_unit",
      tenantId: enterpriseSnapshot.tenant.id,
      userAgent: "Vitest"
    };

    const result = await runEnterpriseDemoSessionCreationWorkflow({
      context,
      dependencies: {
        actorFromSessionSubject: (_context, subject, sessionId) => ({
          ...subject,
          tenantId: _context.tenantId,
          sessionId
        }),
        createAuditLogEntry: (
          actor,
          action: AuditAction,
          entityType: AuditLogEntry["entityType"],
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: "2026-06-15T00:00:00.000Z",
          entityId,
          entityType,
          id: "audit_session_created",
          metadata,
          tenantId: actor.tenantId
        }),
        createSessionRecord: (_context, subject, deviceName) =>
          session({
            deviceName,
            id: "session_new",
            roles: subject.roles,
            tenantId: _context.tenantId,
            userEmail: subject.email,
            userId: subject.id,
            userName: subject.name
          }),
        isActiveStudentAccount: (account) => account.status === "active",
        loadState: async () => state,
        recordBlockedSessionAttempt: async () => undefined,
        sessionPolicyBlockReason: () => undefined,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        deviceName: "Managed Mac",
        userId: teacher.id
      }
    });

    expect(result.session).toMatchObject({
      deviceName: "Managed Mac",
      id: "session_new",
      userId: teacher.id
    });
    expect(result.snapshot.sessions[0]).toBe(result.session);
    expect(state.auditLog[0]).toMatchObject({
      action: "session.created",
      entityId: "session_new",
      metadata: {
        demo: true,
        deviceName: "Managed Mac",
        userId: teacher.id
      }
    });
  });

  it("creates demo sessions from the authoritative base snapshot when file state is stale", async () => {
    const snapshot = clone(enterpriseSnapshot);
    const teacher = {
      ...snapshot.teachers[0],
      status: "active" as const
    };
    const baseSnapshot = {
      ...snapshot,
      sessions: [],
      teachers: [teacher]
    } as EnterpriseSnapshot;
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...snapshot,
        sessions: [],
        teachers: []
      } as EnterpriseSnapshot,
      updatedAt: "2026-06-15T00:00:00.000Z"
    };
    const context = {
      ipAddress: "127.0.0.1",
      requestId: "request_base_demo",
      tenantId: enterpriseSnapshot.tenant.id,
      userAgent: "Vitest"
    };

    const result = await runEnterpriseDemoSessionCreationWorkflow({
      baseSnapshot,
      context,
      dependencies: {
        actorFromSessionSubject: (_context, subject, sessionId) => ({
          ...subject,
          tenantId: _context.tenantId,
          sessionId
        }),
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
          actorRoles: actor.roles,
          createdAt: "2026-06-15T00:00:00.000Z",
          entityId,
          entityType,
          id: "audit_base_demo_session_created",
          metadata,
          tenantId: actor.tenantId
        }),
        createSessionRecord: (_context, subject, deviceName) =>
          session({
            deviceName,
            id: "session_base_demo",
            roles: subject.roles,
            tenantId: _context.tenantId,
            userEmail: subject.email,
            userId: subject.id,
            userName: subject.name
          }),
        isActiveStudentAccount: (account) => account.status === "active",
        loadState: async () => state,
        recordBlockedSessionAttempt: async () => {
          throw new Error("Base snapshot demo session should not block.");
        },
        sessionPolicyBlockReason: (snapshotForPolicy) => {
          expect(snapshotForPolicy.teachers).toEqual(baseSnapshot.teachers);
          return undefined;
        },
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        deviceName: "Managed Mac",
        userId: teacher.id
      }
    });

    expect(result.session).toMatchObject({
      id: "session_base_demo",
      userId: teacher.id
    });
    expect(result.snapshot.sessions[0]).toBe(result.session);
    expect(state.auditLog[0]).toMatchObject({
      action: "session.created",
      entityId: "session_base_demo"
    });
  });

  it("rejects demo session creation when live state no longer allows the subject", async () => {
    const snapshot = clone(enterpriseSnapshot);
    const teacher = {
      ...snapshot.teachers[0],
      status: "active" as const
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...snapshot,
        sessions: [],
        teachers: [teacher]
      },
      updatedAt: "2026-06-15T00:00:00.000Z"
    };

    await expect(runEnterpriseDemoSessionCreationWorkflow({
      context: {
        tenantId: enterpriseSnapshot.tenant.id
      },
      dependencies: {
        actorFromSessionSubject: (_context, subject, sessionId) => ({
          ...subject,
          tenantId: _context.tenantId,
          sessionId
        }),
        createAuditLogEntry: (actor, action, entityType, entityId, metadata): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: "2026-06-15T00:00:00.000Z",
          entityId,
          entityType,
          id: "audit_session_created",
          metadata,
          tenantId: actor.tenantId
        }),
        createSessionRecord: (_context, subject, deviceName) =>
          session({
            deviceName,
            id: "session_new",
            roles: subject.roles,
            tenantId: _context.tenantId,
            userId: subject.id,
            userName: subject.name
          }),
        isActiveStudentAccount: (account) => account.status === "active",
        loadState: async () => state,
        recordBlockedSessionAttempt: async () => undefined,
        sessionPolicyBlockReason: () => undefined,
        updateState: async (mutator) => {
          state = {
            ...state,
            snapshot: {
              ...state.snapshot,
              teachers: [
                {
                  ...teacher,
                  status: "deprovisioned"
                }
              ]
            }
          };
          state = mutator(state);
          return state;
        }
      },
      request: {
        deviceName: "Managed Mac",
        userId: teacher.id
      }
    })).rejects.toThrow("Only active staff can create a session.");
    expect(state.auditLog).toEqual([]);
  });

  it("rejects cross-tenant demo session base snapshots before state access", async () => {
    const snapshot = clone(enterpriseSnapshot);
    const teacher = {
      ...snapshot.teachers[0],
      status: "active" as const
    };
    const loadState = vi.fn(async () => {
      throw new Error("Cross-tenant demo session must not load state.");
    });
    const updateState = vi.fn();
    const createSessionRecord = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      runEnterpriseDemoSessionCreationWorkflow({
        baseSnapshot: snapshotWithTenant(
          {
            ...snapshot,
            sessions: [],
            teachers: [teacher]
          } as EnterpriseSnapshot,
          "tenant_escape"
        ),
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: vi.fn(),
          createAuditLogEntry,
          createSessionRecord,
          isActiveStudentAccount: vi.fn(),
          loadState,
          recordBlockedSessionAttempt: vi.fn(),
          sessionPolicyBlockReason: vi.fn(),
          updateState
        },
        request: {
          deviceName: "Managed Mac",
          userId: teacher.id
        }
      })
    ).rejects.toThrow("Demo session snapshot is not scoped to the request tenant.");

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createSessionRecord).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant demo session current state before session creation", async () => {
    const snapshot = clone(enterpriseSnapshot);
    const teacher = {
      ...snapshot.teachers[0],
      status: "active" as const
    };
    const state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshotWithTenant(
        {
          ...snapshot,
          sessions: [],
          teachers: [teacher]
        } as EnterpriseSnapshot,
        "tenant_escape"
      ),
      updatedAt: "2026-06-15T00:00:00.000Z"
    };
    const updateState = vi.fn();
    const createSessionRecord = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      runEnterpriseDemoSessionCreationWorkflow({
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: vi.fn(),
          createAuditLogEntry,
          createSessionRecord,
          isActiveStudentAccount: vi.fn(),
          loadState: async () => state,
          recordBlockedSessionAttempt: vi.fn(),
          sessionPolicyBlockReason: vi.fn(),
          updateState
        },
        request: {
          deviceName: "Managed Mac",
          userId: teacher.id
        }
      })
    ).rejects.toThrow("Demo session snapshot is not scoped to the request tenant.");

    expect(updateState).not.toHaveBeenCalled();
    expect(createSessionRecord).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(state.auditLog).toEqual([]);
  });

  it("rejects cross-tenant demo session live snapshots before session creation", async () => {
    const snapshot = clone(enterpriseSnapshot);
    const teacher = {
      ...snapshot.teachers[0],
      status: "active" as const
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...snapshot,
        sessions: [],
        teachers: [teacher]
      },
      updatedAt: "2026-06-15T00:00:00.000Z"
    };
    const createSessionRecord = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      runEnterpriseDemoSessionCreationWorkflow({
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: vi.fn(),
          createAuditLogEntry,
          createSessionRecord,
          isActiveStudentAccount: vi.fn(),
          loadState: async () => state,
          recordBlockedSessionAttempt: vi.fn(),
          sessionPolicyBlockReason: vi.fn(),
          updateState: async (mutator) => {
            state = {
              ...state,
              snapshot: snapshotWithTenant(state.snapshot, "tenant_escape")
            };
            state = mutator(state);
            return state;
          }
        },
        request: {
          deviceName: "Managed Mac",
          userId: teacher.id
        }
      })
    ).rejects.toThrow("Demo session snapshot is not scoped to the request tenant.");

    expect(createSessionRecord).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(state.auditLog).toEqual([]);
  });

  it("rejects cross-tenant demo session records before audit persistence", async () => {
    const snapshot = clone(enterpriseSnapshot);
    const teacher = {
      ...snapshot.teachers[0],
      status: "active" as const
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...snapshot,
        sessions: [],
        teachers: [teacher]
      },
      updatedAt: "2026-06-15T00:00:00.000Z"
    };
    const updateState = vi.fn(async (mutator) => {
      state = mutator(state);
      return state;
    });
    const createAuditLogEntry = vi.fn();

    await expect(
      runEnterpriseDemoSessionCreationWorkflow({
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: (_context, subject, sessionId) => ({
            ...subject,
            tenantId: _context.tenantId,
            sessionId
          }),
          createAuditLogEntry,
          createSessionRecord: (_context, subject, deviceName) =>
            session({
              deviceName,
              id: "session_cross_tenant",
              roles: subject.roles,
              tenantId: "tenant_escape",
              userEmail: subject.email,
              userId: subject.id,
              userName: subject.name
            }),
          isActiveStudentAccount: (account) => account.status === "active",
          loadState: async () => state,
          recordBlockedSessionAttempt: vi.fn(),
          sessionPolicyBlockReason: vi.fn(),
          updateState
        },
        request: {
          deviceName: "Managed Mac",
          userId: teacher.id
        }
      })
    ).rejects.toThrow("Demo session record is not scoped to the request tenant.");

    expect(updateState).toHaveBeenCalledTimes(1);
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(state.auditLog).toEqual([]);
  });

  it("rejects cross-tenant demo session actors before audit persistence", async () => {
    const snapshot = clone(enterpriseSnapshot);
    const teacher = {
      ...snapshot.teachers[0],
      status: "active" as const
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...snapshot,
        sessions: [],
        teachers: [teacher]
      },
      updatedAt: "2026-06-15T00:00:00.000Z"
    };
    const updateState = vi.fn(async (mutator) => {
      state = mutator(state);
      return state;
    });
    const createAuditLogEntry = vi.fn();

    await expect(
      runEnterpriseDemoSessionCreationWorkflow({
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: (_context, subject, sessionId) => ({
            ...subject,
            tenantId: "tenant_escape",
            sessionId
          }),
          createAuditLogEntry,
          createSessionRecord: (_context, subject, deviceName) =>
            session({
              deviceName,
              id: "session_actor_cross_tenant",
              roles: subject.roles,
              tenantId: _context.tenantId,
              userEmail: subject.email,
              userId: subject.id,
              userName: subject.name
            }),
          isActiveStudentAccount: (account) => account.status === "active",
          loadState: async () => state,
          recordBlockedSessionAttempt: vi.fn(),
          sessionPolicyBlockReason: vi.fn(),
          updateState
        },
        request: {
          deviceName: "Managed Mac",
          userId: teacher.id
        }
      })
    ).rejects.toThrow("Demo session actor is not scoped to the request tenant.");

    expect(updateState).toHaveBeenCalledTimes(1);
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(state.auditLog).toEqual([]);
  });

  it("rejects malformed demo session input before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid demo session input.");
    });
    const updateState = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      runEnterpriseDemoSessionCreationWorkflow({
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: vi.fn(),
          createAuditLogEntry,
          createSessionRecord: vi.fn(),
          isActiveStudentAccount: vi.fn(),
          loadState,
          recordBlockedSessionAttempt: vi.fn(),
          sessionPolicyBlockReason: vi.fn(),
          updateState
        },
        request: {
          deviceName: "Managed\u0000Mac",
          tenantId: "tenant_escape",
          userId: "../teacher_001"
        } as never
      })
    ).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining("Enterprise demo session input is invalid")
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("blocks enterprise production demo session creation before state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Enterprise production demo session creation must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Enterprise production demo session creation must not update JSON state.");
    });
    const createSessionRecord = vi.fn();
    const createAuditLogEntry = vi.fn();
    const recordBlockedSessionAttempt = vi.fn(async () => undefined);

    await expect(
      runEnterpriseDemoSessionCreationWorkflow({
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: vi.fn(),
          createAuditLogEntry,
          createSessionRecord,
          isActiveStudentAccount: vi.fn(),
          loadState,
          recordBlockedSessionAttempt,
          sessionPolicyBlockReason: vi.fn(),
          updateState
        },
        request: {
          deviceName: "Managed Mac",
          userId: "teacher_001"
        }
      })
    ).rejects.toMatchObject({
      status: 403,
      message: "Demo session creation is disabled."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createSessionRecord).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(recordBlockedSessionAttempt).not.toHaveBeenCalled();
  });

  it("blocks demo session creation in production and when demo generation is disabled", async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const originalAllowDemoGeneration = process.env.ALLOW_DEMO_GENERATION;
    const request = {
      deviceName: "Managed Mac",
      userId: "teacher_001"
    };
    const blockedDependencies = {
      actorFromSessionSubject: () => {
        throw new Error("Demo session guard should run before actor creation.");
      },
      createAuditLogEntry: () => {
        throw new Error("Demo session guard should run before audit creation.");
      },
      createSessionRecord: () => {
        throw new Error("Demo session guard should run before session creation.");
      },
      isActiveStudentAccount: () => true,
      loadState: async () => {
        throw new Error("Demo session guard should run before state loading.");
      },
      recordBlockedSessionAttempt: async () => undefined,
      sessionPolicyBlockReason: () => undefined,
      updateState: async () => {
        throw new Error("Demo session guard should run before state mutation.");
      }
    };

    try {
      process.env.NODE_ENV = "production";
      process.env.ALLOW_DEMO_GENERATION = "true";

      await expect(
        runEnterpriseDemoSessionCreationWorkflow({
          context: {
            tenantId: enterpriseSnapshot.tenant.id
          },
          dependencies: blockedDependencies,
          request
        })
      ).rejects.toThrow("Demo session creation is disabled.");

      process.env.NODE_ENV = "development";
      process.env.ALLOW_DEMO_GENERATION = "false";

      await expect(
        runEnterpriseDemoSessionCreationWorkflow({
          context: {
            tenantId: enterpriseSnapshot.tenant.id
          },
          dependencies: blockedDependencies,
          request
        })
      ).rejects.toThrow("Demo session creation is disabled.");
    } finally {
      process.env.NODE_ENV = originalNodeEnv;

      if (originalAllowDemoGeneration === undefined) {
        delete process.env.ALLOW_DEMO_GENERATION;
      } else {
        process.env.ALLOW_DEMO_GENERATION = originalAllowDemoGeneration;
      }
    }
  });
});
