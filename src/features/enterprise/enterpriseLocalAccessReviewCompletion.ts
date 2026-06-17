import { EnterpriseApiError } from "./enterpriseApiErrors";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import {
  AccessReview,
  AccessReviewResult,
  AuditLogEntry,
  CompleteAccessReviewInput,
  EnterpriseSnapshot
} from "./types";

export interface RunLocalAccessReviewCompletionInput {
  input: CompleteAccessReviewInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalAccessReviewCompletionResult extends AccessReviewResult {
  auditLog: AuditLogEntry[];
}

export function runLocalAccessReviewCompletion({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalAccessReviewCompletionInput): RunLocalAccessReviewCompletionResult {
  const review = snapshot.accessReviews.find((item) => item.id === input.id);
  const completionNote = input.completionNote.trim();

  if (!review) {
    throw new EnterpriseApiError("Access review was not found.");
  }

  if (review.status === "completed") {
    throw new EnterpriseApiError("Access review is already completed.");
  }

  if (!completionNote) {
    throw new EnterpriseApiError("Completion note is required.");
  }

  const resolvedFindingIds = new Set(input.resolvedFindingIds ?? []);
  const findings = review.findings.map((finding) =>
    resolvedFindingIds.has(finding.id)
      ? {
          ...finding,
          status: "resolved" as const
        }
      : finding
  );
  const openCriticalFindings = findings.filter(
    (finding) => finding.status === "open" && finding.severity === "critical"
  );

  if (openCriticalFindings.length) {
    throw new EnterpriseApiError("Critical access review findings must be resolved before completion.");
  }

  const completedReview: AccessReview = {
    ...review,
    status: "completed",
    completedAt: now,
    completionNote,
    findings,
    resolvedFindingCount: findings.filter((finding) => finding.status === "resolved").length
  };
  const nextSnapshot = recomputeApprovalQueue({
    ...snapshot,
    accessReviews: snapshot.accessReviews.map((item) =>
      item.id === review.id ? completedReview : item
    )
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("access.review.completed", "enterprise", review.id, {
        completionNote,
        findingCount: findings.length,
        resolvedFindingCount: completedReview.resolvedFindingCount ?? 0,
        openFindingCount: findings.filter((finding) => finding.status === "open").length
      }),
      ...auditLog
    ],
    review: completedReview
  };
}
