import { describe, expect, it } from "vitest";
import { runLocalAccessReviewCreation } from "./enterpriseLocalAccessReviewCreation";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-18T08:00:00.000Z";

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

describe("enterprise local access review creation", () => {
  it("creates an access review with findings, notification, and audit metadata", () => {
    const result = runLocalAccessReviewCreation({
      input: {
        periodStart: "2026-03-01T00:00:00.000Z",
        periodEnd: "2026-06-01T00:00:00.000Z"
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      reviewId: "access_review_test",
      notificationId: "notification_access_review_test",
      createAuditLogEntry: auditEntry
    });
    const criticalFindings = result.review.findings.filter((finding) => finding.severity === "critical").length;

    expect(result.review).toMatchObject({
      id: "access_review_test",
      tenantId: enterpriseSnapshot.tenant.id,
      status: "open",
      periodStart: "2026-03-01T00:00:00.000Z",
      periodEnd: "2026-06-01T00:00:00.000Z",
      reviewerId: enterpriseSnapshot.user.id,
      reviewerName: enterpriseSnapshot.user.name,
      createdAt: now,
      totalStaffAccounts: 1 + enterpriseSnapshot.teachers.length,
      totalStudentAccounts: enterpriseSnapshot.students.length
    });
    expect(result.review.findings.length).toBeGreaterThan(0);
    expect(result.snapshot.accessReviews[0]).toEqual(result.review);
    expect(result.snapshot.adminNotifications[0]).toMatchObject({
      id: "notification_access_review_test",
      category: "security",
      severity: criticalFindings ? "critical" : "warning",
      entityId: "access_review_test"
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "access.review.created",
      entityType: "enterprise",
      entityId: "access_review_test",
      metadata: {
        findingCount: result.review.findings.length,
        criticalFindings,
        activeSessions: result.review.activeSessions,
        privilegedAccounts: result.review.privilegedAccounts,
        notificationId: "notification_access_review_test"
      }
    });
  });

  it("uses a 90-day default review period and preserves prior audit entries", () => {
    const previousAudit = auditEntry("workspace.mode.updated", "workspace", enterpriseSnapshot.user.id);
    const result = runLocalAccessReviewCreation({
      snapshot: snapshot(),
      auditLog: [previousAudit],
      now,
      reviewId: "access_review_default_period",
      notificationId: "notification_default_period",
      createAuditLogEntry: auditEntry
    });

    expect(result.review.periodEnd).toBe(now);
    expect(result.review.periodStart).toBe("2026-03-20T08:00:00.000Z");
    expect(result.auditLog.map((entry) => entry.action)).toEqual([
      "access.review.created",
      "workspace.mode.updated"
    ]);
  });
});
