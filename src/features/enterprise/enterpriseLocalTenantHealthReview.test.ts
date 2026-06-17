import { describe, expect, it } from "vitest";
import { runLocalTenantHealthReview } from "./enterpriseLocalTenantHealthReview";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-18T11:00:00.000Z";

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

describe("enterprise local tenant health review", () => {
  it("marks tenant health as reviewed and records renewal audit evidence", () => {
    const result = runLocalTenantHealthReview({
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.snapshot.tenantHealth).toMatchObject({
      reviewedAt: now,
      reviewedByName: enterpriseSnapshot.user.name
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "tenant.health.reviewed",
      entityType: "tenant_health",
      entityId: enterpriseSnapshot.tenant.id,
      metadata: {
        score: result.snapshot.tenantHealth.score,
        status: result.snapshot.tenantHealth.status,
        daysToRenewal: result.snapshot.tenantHealth.daysToRenewal
      }
    });
  });

  it("preserves previous audit entries after the health review evidence", () => {
    const previousAudit = auditEntry("workspace.mode.updated", "workspace", enterpriseSnapshot.user.id);
    const result = runLocalTenantHealthReview({
      snapshot: snapshot(),
      auditLog: [previousAudit],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.auditLog.map((entry) => entry.action)).toEqual([
      "tenant.health.reviewed",
      "workspace.mode.updated"
    ]);
  });
});
