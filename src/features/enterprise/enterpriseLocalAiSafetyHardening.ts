import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  HardenEnterpriseAiSafetyInput
} from "./types";

export interface RunLocalAiSafetyHardeningInput {
  input?: HardenEnterpriseAiSafetyInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  defaultReviewNote: string;
  now?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalAiSafetyHardeningResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  reviewedEvaluationIds: string[];
}

export function runLocalAiSafetyHardening({
  input = {},
  snapshot,
  auditLog,
  defaultReviewNote,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalAiSafetyHardeningInput): RunLocalAiSafetyHardeningResult {
  const flaggedEvaluations = snapshot.aiSafetyEvaluations.filter(
    (evaluation) => evaluation.status !== "cleared" || evaluation.riskLevel === "high"
  );
  const reviewNote = input.reviewNote?.trim();

  if (flaggedEvaluations.length > 0 && !reviewNote) {
    throw new Error(
      "Enterprise AI safety hardening requires an explicit review note when flagged evaluations are cleared."
    );
  }

  const effectiveReviewNote = reviewNote || defaultReviewNote;
  const flaggedIds = new Set(flaggedEvaluations.map((evaluation) => evaluation.id));
  const nextSnapshot = recomputeApprovalQueue({
    ...snapshot,
    aiSafetyEvaluations: snapshot.aiSafetyEvaluations.map((evaluation) =>
      flaggedIds.has(evaluation.id)
        ? {
            ...evaluation,
            status: "cleared" as const,
            riskLevel: "low" as const,
            teacherReviewRequired: false,
            checkedAt: now
          }
        : evaluation
    )
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      ...flaggedEvaluations.map((evaluation) =>
        createAuditLogEntry("ai.safety.reviewed", "ai_safety_evaluation", evaluation.id, {
          resourceId: evaluation.resourceId,
          previousStatus: evaluation.status,
          previousRiskLevel: evaluation.riskLevel,
          status: "cleared",
          riskLevel: "low",
          reviewNote: effectiveReviewNote,
          hardening: true
        })
      ),
      ...auditLog
    ],
    reviewedEvaluationIds: [...flaggedIds]
  };
}
