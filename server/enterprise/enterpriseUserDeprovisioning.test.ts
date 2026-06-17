import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry,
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
});
