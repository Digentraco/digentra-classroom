import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import { runLocalTenantPlanUpdate } from "./enterpriseLocalTenantPlanUpdate";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-17T10:00:00.000Z";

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

describe("enterprise local tenant plan update", () => {
  it("updates billing plan, normalized billing email, limits, renewal date, and audit evidence", () => {
    const result = runLocalTenantPlanUpdate({
      input: {
        plan: "enterprise",
        billingStatus: "active",
        billingEmail: "  Billing@District.EDU ",
        seatLimit: 500,
        studentLimit: 5000,
        renewalAt: "2027-06-17T00:00:00.000Z"
      },
      snapshot: snapshot(),
      auditLog: [],
      createAuditLogEntry: auditEntry
    });

    expect(result.snapshot.tenant).toMatchObject({
      plan: "enterprise",
      billingStatus: "active",
      billingEmail: "billing@district.edu",
      seatLimit: 500,
      studentLimit: 5000,
      renewalAt: "2027-06-17T00:00:00.000Z"
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "billing.plan.updated",
      entityType: "billing",
      entityId: "tenant-plan",
      metadata: {
        plan: "enterprise",
        billingStatus: "active",
        seatLimit: 500,
        studentLimit: 5000,
        renewalAt: "2027-06-17T00:00:00.000Z"
      }
    });
  });

  it("rejects seat and student limits below current usage", () => {
    const usage = recomputeApprovalQueue(snapshot()).planUsage;

    expect(() =>
      runLocalTenantPlanUpdate({
        input: {
          plan: "school",
          billingStatus: "active",
          seatLimit: Math.max(0, usage.teacherSeatsUsed - 1),
          studentLimit: 5000,
          renewalAt: "2027-06-17T00:00:00.000Z"
        },
        snapshot: snapshot(),
        auditLog: [],
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);

    expect(() =>
      runLocalTenantPlanUpdate({
        input: {
          plan: "school",
          billingStatus: "active",
          seatLimit: 500,
          studentLimit: Math.max(0, usage.studentsUsed - 1),
          renewalAt: "2027-06-17T00:00:00.000Z"
        },
        snapshot: snapshot(),
        auditLog: [],
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
  });
});
