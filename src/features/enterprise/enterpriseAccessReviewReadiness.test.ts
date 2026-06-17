import { describe, expect, it } from "vitest";
import {
  accessReviewWasCreatedForReadiness,
  buildAccessReviewReadinessCompletionInput,
  buildAccessReviewReadinessCreationInput,
  defaultEnterpriseAccessReviewCompletionNote,
  selectCompletedAccessReview,
  selectOpenAccessReview
} from "./enterpriseAccessReviewReadiness";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type { AccessReview } from "./types";

function accessReview(overrides: Partial<AccessReview>): AccessReview {
  return {
    id: "access_review_unit",
    tenantId: enterpriseSnapshot.tenant.id,
    status: "open",
    periodStart: "2026-03-15T00:00:00.000Z",
    periodEnd: "2026-06-15T00:00:00.000Z",
    reviewerId: enterpriseSnapshot.user.id,
    reviewerName: enterpriseSnapshot.user.name,
    reviewerRoles: enterpriseSnapshot.user.roles,
    createdAt: "2026-06-15T00:00:00.000Z",
    totalStaffAccounts: 12,
    totalStudentAccounts: 120,
    activeSessions: 4,
    privilegedAccounts: 2,
    deprovisionedAccounts: 1,
    findings: [
      {
        id: "finding_owner_access",
        issue: "Owner access requires recertification.",
        recommendedAction: "Confirm owner access is still required.",
        severity: "critical",
        status: "open",
        userType: "owner"
      },
      {
        id: "finding_session_review",
        issue: "A long-running session requires review.",
        recommendedAction: "Revoke the stale session.",
        severity: "warning",
        status: "resolved",
        userType: "session"
      }
    ],
    ...overrides
  };
}

describe("enterprise access review readiness", () => {
  it("selects completed reviews before open review hardening work", () => {
    const completedReview = accessReview({
      id: "access_review_completed",
      status: "completed"
    });
    const openReview = accessReview({
      id: "access_review_open",
      status: "open"
    });

    expect(selectCompletedAccessReview([openReview, completedReview])).toBe(completedReview);
    expect(selectOpenAccessReview([completedReview, openReview])).toBe(openReview);
    expect(selectCompletedAccessReview([openReview])).toBeUndefined();
  });

  it("builds creation input without adding absent optional dates", () => {
    expect(buildAccessReviewReadinessCreationInput({})).toEqual({});
    expect(buildAccessReviewReadinessCreationInput({
      completionNote: "Already reviewed.",
      periodEnd: "2026-06-15T00:00:00.000Z",
      periodStart: "2026-03-15T00:00:00.000Z"
    })).toEqual({
      periodEnd: "2026-06-15T00:00:00.000Z",
      periodStart: "2026-03-15T00:00:00.000Z"
    });
  });

  it("normalizes completion notes and resolves all review findings", () => {
    const review = accessReview({
      id: "access_review_open"
    });

    expect(defaultEnterpriseAccessReviewCompletionNote("Reviewer Unit")).toBe(
      "Renewal access review completed by Reviewer Unit; privileged access, sessions, and open findings were reviewed for procurement evidence."
    );
    expect(buildAccessReviewReadinessCompletionInput({
      actorName: "Reviewer Unit",
      completionNote: "  Procurement recertification complete.  ",
      review
    })).toEqual({
      completionNote: "Procurement recertification complete.",
      id: "access_review_open",
      resolvedFindingIds: [
        "finding_owner_access",
        "finding_session_review"
      ]
    });
    expect(buildAccessReviewReadinessCompletionInput({
      actorName: "Reviewer Unit",
      review
    }).completionNote).toBe(defaultEnterpriseAccessReviewCompletionNote("Reviewer Unit"));
  });

  it("detects whether hardening created the review during this run", () => {
    const existingReview = accessReview({
      id: "access_review_existing"
    });
    const createdReview = accessReview({
      id: "access_review_created"
    });

    expect(accessReviewWasCreatedForReadiness({
      existingReviews: [existingReview],
      review: existingReview
    })).toBe(false);
    expect(accessReviewWasCreatedForReadiness({
      existingReviews: [existingReview],
      review: createdReview
    })).toBe(true);
  });
});
