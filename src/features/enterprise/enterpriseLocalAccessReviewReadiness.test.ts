import { describe, expect, it, vi } from "vitest";
import { runLocalAccessReviewReadinessHardening } from "./enterpriseLocalAccessReviewReadiness";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AccessReview,
  AccessReviewResult,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket
} from "./types";

function cloneSnapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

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
    totalStaffAccounts: 8,
    totalStudentAccounts: 80,
    activeSessions: 3,
    privilegedAccounts: 2,
    deprovisionedAccounts: 1,
    findings: [
      {
        id: "finding_privileged_access",
        issue: "Privileged access requires review.",
        recommendedAction: "Confirm access is still needed.",
        severity: "critical",
        status: "open",
        userType: "owner"
      }
    ],
    ...overrides
  };
}

function packets() {
  return {
    procurementReadiness: {
      requiredActions: []
    } as unknown as EnterpriseProcurementReadinessPacket,
    trustEvidence: {
      controls: []
    } as unknown as EnterpriseTrustEvidencePacket
  };
}

describe("enterprise local access review readiness runner", () => {
  it("returns an existing completed review without creating or completing work", async () => {
    const completedReview = accessReview({
      id: "access_review_completed",
      status: "completed"
    });
    const snapshot = {
      ...cloneSnapshot(),
      accessReviews: [completedReview]
    };
    const createAccessReview = vi.fn<() => Promise<AccessReviewResult>>();
    const completeAccessReview = vi.fn<() => Promise<AccessReviewResult>>();
    const { procurementReadiness, trustEvidence } = packets();

    const result = await runLocalAccessReviewReadinessHardening({
      actorName: "Reviewer Unit",
      buildProcurementReadiness: () => procurementReadiness,
      buildTrustEvidence: () => trustEvidence,
      completeAccessReview,
      createAccessReview,
      snapshot
    });

    expect(result).toMatchObject({
      createdReview: false,
      completedReview: false,
      review: {
        id: "access_review_completed"
      }
    });
    expect(result.procurementReadiness).toBe(procurementReadiness);
    expect(result.trustEvidence).toBe(trustEvidence);
    expect(createAccessReview).not.toHaveBeenCalled();
    expect(completeAccessReview).not.toHaveBeenCalled();
  });

  it("creates a review when none is open and completes it with all finding ids", async () => {
    const openReview = accessReview({
      id: "access_review_created"
    });
    const completedReview = {
      ...openReview,
      status: "completed" as const,
      completionNote: "Procurement review done."
    };
    const completedSnapshot = {
      ...cloneSnapshot(),
      accessReviews: [completedReview]
    };
    const createAccessReview = vi.fn(async () => ({
      review: openReview,
      snapshot: {
        ...cloneSnapshot(),
        accessReviews: [openReview]
      }
    }));
    const completeAccessReview = vi.fn(async () => ({
      review: completedReview,
      snapshot: completedSnapshot
    }));
    const { procurementReadiness, trustEvidence } = packets();

    const result = await runLocalAccessReviewReadinessHardening({
      actorName: "Reviewer Unit",
      buildProcurementReadiness: () => procurementReadiness,
      buildTrustEvidence: () => trustEvidence,
      completeAccessReview,
      createAccessReview,
      input: {
        completionNote: " Procurement review done. ",
        periodEnd: "2026-06-15T00:00:00.000Z",
        periodStart: "2026-03-15T00:00:00.000Z"
      },
      snapshot: {
        ...cloneSnapshot(),
        accessReviews: []
      }
    });

    expect(createAccessReview).toHaveBeenCalledWith({
      periodEnd: "2026-06-15T00:00:00.000Z",
      periodStart: "2026-03-15T00:00:00.000Z"
    });
    expect(completeAccessReview).toHaveBeenCalledWith({
      completionNote: "Procurement review done.",
      id: "access_review_created",
      resolvedFindingIds: ["finding_privileged_access"]
    });
    expect(result).toMatchObject({
      createdReview: true,
      completedReview: true,
      review: {
        id: "access_review_created",
        status: "completed"
      }
    });
    expect(result.snapshot).toBe(completedSnapshot);
  });
});
