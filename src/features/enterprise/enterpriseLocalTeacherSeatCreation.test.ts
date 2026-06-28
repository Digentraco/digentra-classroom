import { describe, expect, it } from "vitest";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import { runLocalTeacherSeatCreation } from "./enterpriseLocalTeacherSeatCreation";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-18T02:00:00.000Z";

function snapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function auditEntry(
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    id: `audit_${action}_${entityId ?? "none"}`,
    tenantId: enterpriseSnapshot.tenant.id,
    actorId: enterpriseSnapshot.user.id,
    actorName: enterpriseSnapshot.user.name,
    actorRoles: enterpriseSnapshot.user.roles,
    action,
    entityType,
    entityId,
    createdAt: now,
    metadata
  };
}

describe("enterprise local teacher seat creation", () => {
  it("creates invited teacher seats with normalized email and audit evidence", () => {
    const baseSnapshot = snapshot();
    const result = runLocalTeacherSeatCreation({
      input: {
        name: "  Alan Turing  ",
        email: " ALAN.TURING@Northview.edu ",
        roles: ["teacher", "curriculum_lead"],
        organizationUnitId: "org_school_northview_elementary"
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      teacherId: "teacher_created_test",
      createAuditLogEntry: auditEntry,
      recomputeSnapshot: recomputeApprovalQueue
    });

    expect(result.teacher).toMatchObject({
      id: "teacher_created_test",
      tenantId: baseSnapshot.tenant.id,
      name: "Alan Turing",
      email: "alan.turing@northview.edu",
      organizationUnitId: "org_school_northview_elementary",
      roles: ["teacher", "curriculum_lead"],
      status: "invited",
      resourcesCreated: 0,
      lastActiveAt: now
    });
    expect(result.snapshot.teachers[0]).toEqual(result.teacher);
    expect(result.auditLog[0]).toMatchObject({
      action: "teacher.invited",
      entityType: "teacher",
      entityId: "teacher_created_test",
      metadata: {
        email: "alan.turing@northview.edu",
        organizationUnitId: "org_school_northview_elementary",
        roles: "teacher,curriculum_lead"
      }
    });
  });

  it("preserves existing audit entries after the invite evidence", () => {
    const baseSnapshot = snapshot();
    const previousAudit = auditEntry("data.export.requested", "data_export", "export_test");
    const result = runLocalTeacherSeatCreation({
      input: {
        name: "Grace Hopper",
        email: "grace@northview.edu",
        roles: ["teacher"]
      },
      snapshot: baseSnapshot,
      auditLog: [previousAudit],
      now,
      teacherId: "teacher_audit_test",
      createAuditLogEntry: auditEntry,
      recomputeSnapshot: recomputeApprovalQueue
    });

    expect(result.auditLog.map((entry) => entry.action)).toEqual([
      "teacher.invited",
      "data.export.requested"
    ]);
  });
});
