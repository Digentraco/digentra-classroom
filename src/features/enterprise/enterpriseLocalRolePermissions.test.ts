import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalRolePermissionsUpdate } from "./enterpriseLocalRolePermissions";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-17T21:00:00.000Z";

function snapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function createAuditLogEntry(
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    id: `audit_${action}`,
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

describe("enterprise local role permissions", () => {
  it("updates role permissions with dedupe and audit evidence", () => {
    const baseSnapshot = snapshot();
    const result = runLocalRolePermissionsUpdate({
      input: {
        role: "teacher",
        permissions: ["resource.generate", "resource.generate", "assignment.create"]
      },
      snapshot: baseSnapshot,
      auditLog: [],
      createAuditLogEntry
    });
    const teacherPermissions = result.snapshot.rolePermissions.find((item) => item.role === "teacher");

    expect(teacherPermissions?.permissions).toEqual(["resource.generate", "assignment.create"]);
    expect(result.auditLog[0]).toMatchObject({
      action: "rbac.role_permissions.updated",
      entityType: "role",
      entityId: "teacher",
      metadata: {
        role: "teacher",
        permissions: "resource.generate,resource.generate,assignment.create"
      }
    });
  });

  it("rejects owner permission updates", () => {
    expect(() =>
      runLocalRolePermissionsUpdate({
        input: {
          role: "owner",
          permissions: ["enterprise.read"]
        },
        snapshot: snapshot(),
        auditLog: [],
        createAuditLogEntry
      })
    ).toThrow(new EnterpriseApiError("Owner permissions are locked."));
  });

  it("preserves existing audit log after the update entry", () => {
    const baseSnapshot = snapshot();
    const previousAudit = createAuditLogEntry("data.export.requested", "data_export", "export_test");
    const result = runLocalRolePermissionsUpdate({
      input: {
        role: "school_admin",
        permissions: ["audit.read"]
      },
      snapshot: baseSnapshot,
      auditLog: [previousAudit],
      createAuditLogEntry
    });

    expect(result.auditLog.map((entry) => entry.action)).toEqual([
      "rbac.role_permissions.updated",
      "data.export.requested"
    ]);
  });
});
