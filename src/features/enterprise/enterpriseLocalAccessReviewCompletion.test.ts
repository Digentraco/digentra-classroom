import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalAccessReviewCompletion } from "./enterpriseLocalAccessReviewCompletion";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AccessReview,
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-16T17:00:00.000Z";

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

function accessReview(overrides: Partial<AccessReview> = {}): AccessReview {
  return {
    id: "access_review_2026_06",
    tenantId: enterpriseSnapshot.tenant.id,
    status: "open",
    periodStart: "2026-06-01T00:00:00.000Z",
    periodEnd: "2026-06-16T00:00:00.000Z",
    reviewerId: enterpriseSnapshot.user.id,
    reviewerName: enterpriseSnapshot.user.name,
    reviewerRoles: enterpriseSnapshot.user.roles,
    createdAt: "2026-06-16T10:00:00.000Z",
    totalStaffAccounts: 8,
    totalStudentAccounts: 120,
    activeSessions: 4,
    privilegedAccounts: 2,
    deprovisionedAccounts: 1,
    findings: [
      {
        id: "finding_critical_admin",
        severity: "critical",
        userType: "role",
        issue: "Privileged access requires reviewer attestation.",
        recommendedAction: "Confirm business need or remove access.",
        status: "open"
      },
      {
        id: "finding_stale_session",
        severity: "warning",
        userType: "session",
        issue: "A stale session is still active.",
        recommendedAction: "Expire the stale session.",
        status: "open"
      }
    ],
    ...overrides
  };
}

describe("enterprise local access review completion", () => {
  it("completes reviews after critical findings are resolved and records audit evidence", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.accessReviews = [accessReview()];

    const result = runLocalAccessReviewCompletion({
      input: {
        id: "access_review_2026_06",
        completionNote: "  Reviewed privileged access and accepted remaining warning.  ",
        resolvedFindingIds: ["finding_critical_admin"]
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.review).toMatchObject({
      id: "access_review_2026_06",
      status: "completed",
      completedAt: now,
      completionNote: "Reviewed privileged access and accepted remaining warning.",
      resolvedFindingCount: 1
    });
    expect(result.review.findings).toEqual([
      expect.objectContaining({
        id: "finding_critical_admin",
        status: "resolved"
      }),
      expect.objectContaining({
        id: "finding_stale_session",
        status: "open"
      })
    ]);
    expect(result.snapshot.accessReviews[0]).toEqual(result.review);
    expect(result.auditLog[0]).toMatchObject({
      action: "access.review.completed",
      entityType: "enterprise",
      entityId: "access_review_2026_06",
      metadata: {
        completionNote: "Reviewed privileged access and accepted remaining warning.",
        findingCount: 2,
        resolvedFindingCount: 1,
        openFindingCount: 1
      }
    });
  });

  it("blocks completion while critical findings remain open", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.accessReviews = [accessReview()];

    expect(() =>
      runLocalAccessReviewCompletion({
        input: {
          id: "access_review_2026_06",
          completionNote: "Reviewed access.",
          resolvedFindingIds: []
        },
        snapshot: baseSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Critical access review findings must be resolved before completion.");
  });

  it("rejects missing, already completed, or blank-note reviews", () => {
    expect(() =>
      runLocalAccessReviewCompletion({
        input: {
          id: "missing_review",
          completionNote: "Reviewed access."
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);

    const completedSnapshot = snapshot();
    completedSnapshot.accessReviews = [accessReview({ status: "completed" })];

    expect(() =>
      runLocalAccessReviewCompletion({
        input: {
          id: "access_review_2026_06",
          completionNote: "Reviewed access."
        },
        snapshot: completedSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Access review is already completed.");

    const blankNoteSnapshot = snapshot();
    blankNoteSnapshot.accessReviews = [accessReview()];

    expect(() =>
      runLocalAccessReviewCompletion({
        input: {
          id: "access_review_2026_06",
          completionNote: "   ",
          resolvedFindingIds: ["finding_critical_admin"]
        },
        snapshot: blankNoteSnapshot,
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Completion note is required.");
  });
});
