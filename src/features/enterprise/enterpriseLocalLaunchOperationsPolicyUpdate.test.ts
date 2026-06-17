import { describe, expect, it } from "vitest";
import { runLocalLaunchOperationsPolicyUpdate } from "./enterpriseLocalLaunchOperationsPolicyUpdate";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-18T05:00:00.000Z";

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

describe("enterprise local launch operations policy update", () => {
  it("normalizes policy limits and records audit evidence", () => {
    const result = runLocalLaunchOperationsPolicyUpdate({
      input: {
        dueSoonHours: 0,
        escalateOverdueHours: 900,
        autoReviewEnabled: true,
        notifyOnDueSoon: false,
        notifyOnOverdue: true
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.snapshot.launchOperationsPolicy).toMatchObject({
      dueSoonHours: 1,
      escalateOverdueHours: 720,
      autoReviewEnabled: true,
      notifyOnDueSoon: false,
      notifyOnOverdue: true,
      updatedAt: now
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "launch.operations_policy.updated",
      entityType: "enterprise",
      entityId: "launch-operations-policy",
      metadata: {
        dueSoonHours: 1,
        escalateOverdueHours: 720,
        autoReviewEnabled: true,
        notifyOnDueSoon: false,
        notifyOnOverdue: true
      }
    });
  });

  it("preserves existing audit entries after policy update evidence", () => {
    const previousAudit = auditEntry("data.export.requested", "data_export", "export_test");
    const result = runLocalLaunchOperationsPolicyUpdate({
      input: {
        dueSoonHours: 24,
        escalateOverdueHours: 72,
        autoReviewEnabled: false,
        notifyOnDueSoon: true,
        notifyOnOverdue: true
      },
      snapshot: snapshot(),
      auditLog: [previousAudit],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.auditLog.map((entry) => entry.action)).toEqual([
      "launch.operations_policy.updated",
      "data.export.requested"
    ]);
  });
});
