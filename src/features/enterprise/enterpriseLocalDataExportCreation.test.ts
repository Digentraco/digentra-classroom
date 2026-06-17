import { describe, expect, it } from "vitest";
import { runLocalDataExportCreation } from "./enterpriseLocalDataExportCreation";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-17T20:00:00.000Z";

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

describe("enterprise local data export creation", () => {
  it("creates a completed student export with deterministic download evidence", () => {
    const baseSnapshot = snapshot();
    const result = runLocalDataExportCreation({
      input: {
        scope: "students",
        format: "csv",
        organizationUnitId: "org_school_northview_elementary"
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      exportId: "export_test",
      downloadId: "download_test",
      createAuditLogEntry
    });

    expect(result.dataExport).toMatchObject({
      id: "export_test",
      tenantId: baseSnapshot.tenant.id,
      scope: "students",
      format: "csv",
      status: "completed",
      recordCount: baseSnapshot.students.length,
      downloadUrl: "digentra://exports/download_test.csv",
      organizationUnitId: "org_school_northview_elementary",
      createdAt: now,
      completedAt: now
    });
    expect(result.snapshot.dataExports[0]).toBe(result.dataExport);
  });

  it("uses assignment count for non-student export scopes and preserves audit ordering", () => {
    const baseSnapshot = snapshot();
    const previousAudit = createAuditLogEntry("tenant.health.reviewed", "enterprise", baseSnapshot.tenant.id);
    const result = runLocalDataExportCreation({
      input: {
        scope: "audit",
        format: "json"
      },
      snapshot: baseSnapshot,
      auditLog: [previousAudit],
      now,
      exportId: "export_audit_test",
      downloadId: "download_audit_test",
      createAuditLogEntry
    });

    expect(result.dataExport.recordCount).toBe(baseSnapshot.assignments.length);
    expect(result.auditLog.map((entry) => entry.action)).toEqual([
      "data.export.completed",
      "data.export.requested",
      "tenant.health.reviewed"
    ]);
    expect(result.auditLog[0].entityId).toBe("export_audit_test");
    expect(result.snapshot.dataExports).toHaveLength(baseSnapshot.dataExports.length + 1);
  });
});
