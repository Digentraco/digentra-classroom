import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry,
  DeprovisionEnterpriseUserInput,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyEnterpriseUserDeprovisioning,
  prepareEnterpriseUserDeprovisioning,
  runEnterpriseUserDeprovisioningWorkflow
} from "./enterpriseUserDeprovisioning";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function snapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    ...overrides
  };
}

const actor = {
  id: enterpriseSnapshot.user.id,
  name: enterpriseSnapshot.user.name,
  roles: enterpriseSnapshot.user.roles,
  tenantId: enterpriseSnapshot.tenant.id
};

describe("enterprise user deprovisioning", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("requires an audit reason and blocks self-deprovisioning", () => {
    expect(() =>
      prepareEnterpriseUserDeprovisioning({
        actor,
        mutation: {
          reason: "  ",
          userId: "teacher_001",
          userType: "teacher"
        },
        snapshot: snapshot()
      })
    ).toThrow("Deprovision reason is required.");

    expect(() =>
      prepareEnterpriseUserDeprovisioning({
        actor,
        mutation: {
          reason: "Leaving district.",
          userId: enterpriseSnapshot.user.id,
          userType: "teacher"
        },
        snapshot: snapshot()
      })
    ).toThrow("Admins cannot deprovision themselves.");
  });

  it("rejects malformed deprovisioning input before state access", async () => {
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => ({
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: "2026-06-15T00:00:00.000Z"
    }));
    const updateState = vi.fn(
      async (
        mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> => mutator(await loadState())
    );
    const assertTenantScoped = vi.fn();
    const createAuditLogEntry = vi.fn(
      (
        _actor: typeof actor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId?: string,
        metadata?: AuditLogEntry["metadata"]
      ): AuditLogEntry => ({
        action,
        actorId: _actor.id,
        actorName: _actor.name,
        actorRoles: _actor.roles,
        createdAt: "2026-06-15T00:00:00.000Z",
        entityId,
        entityType,
        id: `audit_invalid_${action}_${entityId}`,
        metadata,
        tenantId: _actor.tenantId
      })
    );

    await expect(
      runEnterpriseUserDeprovisioningWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: {
          reason: "Unsafe\u0000reason",
          tenantId: "tenant_escape",
          userId: "../teacher_001",
          userType: "staff"
        } as unknown as DeprovisionEnterpriseUserInput
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise user deprovisioning input is invalid"),
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("prepares and applies teacher deprovisioning with session and assignment evidence", () => {
    const teacher = enterpriseSnapshot.teachers.find((item) => item.status === "active")!;
    const classroom = enterpriseSnapshot.classrooms.find((item) => item.teacherId === teacher.id)!;
    const activeSession = {
      ...clone(enterpriseSnapshot.sessions[0]),
      id: "session_teacher_unit",
      status: "active" as const,
      userId: teacher.id
    };
    const openAssignment = {
      ...clone(enterpriseSnapshot.assignments[0]),
      classroomId: classroom.id,
      id: "assignment_teacher_unit",
      status: "assigned" as const
    };
    const state = snapshot({
      assignments: [openAssignment],
      sessions: [activeSession]
    });
    const preparation = prepareEnterpriseUserDeprovisioning({
      actor,
      mutation: {
        reason: "Teacher left the school.",
        userId: teacher.id,
        userType: "teacher"
      },
      now: "2026-06-14T00:00:00.000Z",
      snapshot: state
    });

    expect(preparation).toMatchObject({
      affectedAssignmentIds: ["assignment_teacher_unit"],
      revokedSessionIds: ["session_teacher_unit"],
      reason: "Teacher left the school."
    });
    expect(preparation.notification).toMatchObject({
      entityId: teacher.id,
      severity: "warning",
      title: "Teacher deprovisioned"
    });

    const updated = applyEnterpriseUserDeprovisioning(state, preparation, actor);
    expect(updated.teachers.find((item) => item.id === teacher.id)).toMatchObject({
      deprovisionReason: "Teacher left the school.",
      deprovisionedAt: "2026-06-14T00:00:00.000Z",
      status: "deprovisioned"
    });
    expect(updated.sessions.find((session) => session.id === activeSession.id)).toMatchObject({
      revokedAt: "2026-06-14T00:00:00.000Z",
      status: "revoked"
    });
  });

  it("prepares and applies student deprovisioning with classroom and session updates", () => {
    const student = enterpriseSnapshot.students.find((item) => item.status === "active")!;
    const activeSession = {
      ...clone(enterpriseSnapshot.sessions[0]),
      id: "session_student_unit",
      status: "active" as const,
      userId: student.id
    };
    const visibleAssignment = {
      ...clone(enterpriseSnapshot.assignments[0]),
      classroomId: student.classroomId,
      id: "assignment_student_unit",
      status: "assigned" as const,
      studentVisible: true
    };
    const state = snapshot({
      assignments: [visibleAssignment],
      sessions: [activeSession]
    });
    const classroomBefore = state.classrooms.find((classroom) => classroom.id === student.classroomId)!;
    const preparation = prepareEnterpriseUserDeprovisioning({
      actor,
      mutation: {
        reason: "Student transferred.",
        userId: student.id,
        userType: "student"
      },
      now: "2026-06-14T00:00:00.000Z",
      snapshot: state
    });
    const updated = applyEnterpriseUserDeprovisioning(state, preparation, actor);

    expect(preparation).toMatchObject({
      affectedAssignmentIds: ["assignment_student_unit"],
      revokedSessionIds: ["session_student_unit"]
    });
    expect(updated.students.find((item) => item.id === student.id)).toMatchObject({
      activeAssignments: 0,
      deprovisionReason: "Student transferred.",
      status: "deprovisioned"
    });
    expect(updated.classrooms.find((classroom) => classroom.id === student.classroomId)?.studentCount).toBe(
      Math.max(0, classroomBefore.studentCount - 1)
    );
    expect(updated.sessions.find((session) => session.id === activeSession.id)).toMatchObject({
      revokedAt: "2026-06-14T00:00:00.000Z",
      status: "revoked"
    });
  });

  it("runs deprovisioning against live state before writing audit evidence", async () => {
    const teacher = enterpriseSnapshot.teachers.find((item) => item.status === "active")!;
    const liveSession = {
      ...clone(enterpriseSnapshot.sessions[0]),
      id: "session_live",
      status: "active" as const,
      userId: teacher.id
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({
        sessions: []
      }),
      updatedAt: "2026-06-15T00:00:00.000Z"
    };
    const auditEntry = (
      action: AuditAction,
      entityType: AuditLogEntry["entityType"],
      entityId?: string,
      metadata?: AuditLogEntry["metadata"]
    ): AuditLogEntry => ({
      action,
      actorId: actor.id,
      actorName: actor.name,
      actorRoles: actor.roles,
      createdAt: "2026-06-15T00:00:00.000Z",
      entityId,
      entityType,
      id: `audit_${action}_${entityId}`,
      metadata,
      tenantId: actor.tenantId
    });

    const result = await runEnterpriseUserDeprovisioningWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (_actor, tenantId) => {
          if (tenantId) {
            expect(tenantId).toBe(_actor.tenantId);
          }
        },
        createAuditLogEntry: (_actor, action, entityType, entityId, metadata) =>
          auditEntry(action, entityType, entityId, metadata),
        loadState: async () => state,
        now: () => "2026-06-15T12:00:00.000Z",
        updateState: async (mutator) => {
          state = {
            ...state,
            snapshot: {
              ...state.snapshot,
              sessions: [liveSession]
            }
          };
          state = mutator(state);
          return state;
        }
      },
      request: {
        reason: "Teacher left the district.",
        userId: teacher.id,
        userType: "teacher"
      }
    });

    expect(result.revokedSessionIds).toEqual(["session_live"]);
    expect(result.snapshot.teachers.find((item) => item.id === teacher.id)).toMatchObject({
      deprovisionedAt: "2026-06-15T12:00:00.000Z",
      status: "deprovisioned"
    });
    expect(state.auditLog).toEqual([
      expect.objectContaining({
        action: "teacher.deprovisioned",
        entityId: teacher.id,
        metadata: expect.objectContaining({
          notificationId: result.notificationId,
          revokedSessionCount: 1
        })
      }),
      expect.objectContaining({
        action: "session.revoked",
        entityId: "session_live",
        metadata: {
          deviceName: liveSession.deviceName,
          source: "deprovisioning",
          userId: teacher.id
        }
      })
    ]);
  });

  it("deprovisions users from the authoritative base snapshot when file state is stale", async () => {
    const teacher = enterpriseSnapshot.teachers.find((item) => item.status === "active")!;
    const liveSession = {
      ...clone(enterpriseSnapshot.sessions[0]),
      id: "session_base_deprovision",
      status: "active" as const,
      userId: teacher.id
    };
    const baseSnapshot = snapshot({
      sessions: [liveSession],
      teachers: [teacher]
    });
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({
        sessions: [],
        teachers: []
      }),
      updatedAt: "2026-06-15T00:00:00.000Z"
    };

    const result = await runEnterpriseUserDeprovisioningWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (_actor, tenantId) => {
          if (tenantId) {
            expect(tenantId).toBe(_actor.tenantId);
          }
        },
        createAuditLogEntry: (_actor, action, entityType, entityId, metadata) => ({
          action,
          actorId: _actor.id,
          actorName: _actor.name,
          actorRoles: _actor.roles,
          createdAt: "2026-06-15T12:00:00.000Z",
          entityId,
          entityType,
          id: `audit_base_${action}_${entityId}`,
          metadata,
          tenantId: _actor.tenantId
        }),
        loadState: async () => state,
        now: () => "2026-06-15T12:00:00.000Z",
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        reason: "Teacher left the district.",
        userId: teacher.id,
        userType: "teacher"
      }
    });

    expect(result.revokedSessionIds).toEqual(["session_base_deprovision"]);
    expect(result.snapshot.teachers.find((item) => item.id === teacher.id)).toMatchObject({
      deprovisionedAt: "2026-06-15T12:00:00.000Z",
      status: "deprovisioned"
    });
    expect(result.snapshot.sessions.find((item) => item.id === liveSession.id)).toMatchObject({
      status: "revoked"
    });
    expect(state.auditLog.map((entry) => entry.action)).toEqual([
      "teacher.deprovisioned",
      "session.revoked"
    ]);
  });

  it("persists production user deprovisioning through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const teacher = enterpriseSnapshot.teachers.find((item) => item.status === "active")!;
    const liveSession = {
      ...clone(enterpriseSnapshot.sessions[0]),
      id: "session_pg_deprovision",
      status: "active" as const,
      userId: teacher.id
    };
    const baseSnapshot = snapshot({
      sessions: [liveSession],
      teachers: [teacher]
    });
    const loadState = vi.fn(async () => {
      throw new Error("Production user deprovisioning must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production user deprovisioning must not update JSON state.");
    });
    const persistEnterpriseUserDeprovisioningToPostgres = vi.fn(
      async ({ snapshot: persistedSnapshot }) => persistedSnapshot
    );

    const result = await runEnterpriseUserDeprovisioningWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (_actor, tenantId) => {
          expect(tenantId).toBe(_actor.tenantId);
        },
        createAuditLogEntry: (_actor, action, entityType, entityId, metadata) => ({
          action,
          actorId: _actor.id,
          actorName: _actor.name,
          actorRoles: _actor.roles,
          createdAt: "2026-06-20T00:00:00.000Z",
          entityId,
          entityType,
          id: `audit_pg_${action}_${entityId}`,
          metadata,
          tenantId: _actor.tenantId
        }),
        loadState,
        now: () => "2026-06-20T00:00:00.000Z",
        persistEnterpriseUserDeprovisioningToPostgres,
        updateState
      },
      request: {
        reason: "Teacher left the district.",
        userId: teacher.id,
        userType: "teacher"
      }
    });

    expect(result.revokedSessionIds).toEqual(["session_pg_deprovision"]);
    expect(result.snapshot.teachers.find((item) => item.id === teacher.id)).toMatchObject({
      deprovisionedAt: "2026-06-20T00:00:00.000Z",
      status: "deprovisioned"
    });
    expect(result.snapshot.sessions.find((item) => item.id === liveSession.id)).toMatchObject({
      status: "revoked"
    });
    expect(persistEnterpriseUserDeprovisioningToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "teacher.deprovisioned",
          entityId: teacher.id,
          tenantId: enterpriseSnapshot.tenant.id
        }),
        expect.objectContaining({
          action: "session.revoked",
          entityId: "session_pg_deprovision",
          tenantId: enterpriseSnapshot.tenant.id
        })
      ],
      snapshot: expect.objectContaining({
        tenant: expect.objectContaining({
          id: enterpriseSnapshot.tenant.id
        })
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("requires a PostgreSQL-backed base snapshot for production user deprovisioning", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production user deprovisioning must not load JSON state.");
    });
    const updateState = vi.fn();

    await expect(
      runEnterpriseUserDeprovisioningWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          persistEnterpriseUserDeprovisioningToPostgres: vi.fn(),
          updateState
        },
        request: {
          reason: "Teacher left the district.",
          userId: "teacher_001",
          userType: "teacher"
        }
      })
    ).rejects.toMatchObject({
      status: 503,
      message:
        "PostgreSQL-authoritative user deprovisioning requires a PostgreSQL-backed base snapshot."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });
});
