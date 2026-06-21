import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type { GeneratedResource } from "../../src/features/resource-generation/types";
import type {
  AuditAction,
  AuditLogEntry,
  AiSafetyEvaluation,
  AiSafetyEvaluationSummary,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterpriseAiSafetyInput,
  HardenEnterpriseAiSafetyResult
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  validateAiSafetyEvaluationResourceInput,
  validateHardenEnterpriseAiSafetyInput
} from "./enterpriseAiSafetyValidation";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";

export interface AiSafetyReadinessActor {
  id: string;
  name: string;
  tenantId: string;
}

export interface AiSafetyReadinessWorkflowDependencies<
  Actor extends AiSafetyReadinessActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  buildEnterpriseProcurementReadinessPacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => EnterpriseProcurementReadinessPacket;
  buildEnterpriseTrustEvidencePacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => EnterpriseTrustEvidencePacket;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  now?: () => string;
  persistAiSafetyReadinessMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface AiSafetyEvaluationRecordWorkflowDependencies<
  Actor extends AiSafetyReadinessActor
> {
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export const defaultAiSafetyPromptPolicyVersion = "digentra-resource-policy-2026-06";

export function normalizeAiSafetyEvaluations(
  evaluations: AiSafetyEvaluation[] | undefined,
  tenantId = enterpriseSnapshot.tenant.id
): AiSafetyEvaluation[] {
  return (evaluations ?? enterpriseSnapshot.aiSafetyEvaluations).map((evaluation) => ({
    ...evaluation,
    tenantId: evaluation.tenantId ?? tenantId,
    flags: evaluation.flags ?? [],
    teacherReviewRequired: evaluation.teacherReviewRequired ?? true,
    checkedAt: evaluation.checkedAt || new Date().toISOString(),
    promptPolicyVersion:
      evaluation.promptPolicyVersion || defaultAiSafetyPromptPolicyVersion,
    inputFingerprint: evaluation.inputFingerprint || evaluation.id,
    sourceTopic: evaluation.sourceTopic || "Unknown topic"
  })).sort((a, b) => {
    const aTime = new Date(a.checkedAt).getTime();
    const bTime = new Date(b.checkedAt).getTime();
    return bTime - aTime;
  });
}

export function buildAiSafetyEvaluationSummary(
  snapshot: EnterpriseSnapshot
): AiSafetyEvaluationSummary {
  const evaluations = normalizeAiSafetyEvaluations(
    snapshot.aiSafetyEvaluations,
    snapshot.tenant.id
  );

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    total: evaluations.length,
    cleared: evaluations.filter((evaluation) => evaluation.status === "cleared").length,
    needsReview: evaluations.filter((evaluation) => evaluation.status === "needs_review").length,
    blocked: evaluations.filter((evaluation) => evaluation.status === "blocked").length,
    highRisk: evaluations.filter((evaluation) => evaluation.riskLevel === "high").length,
    evaluations
  };
}

export function createAiSafetyEvaluation(
  resource: GeneratedResource,
  actor: AiSafetyReadinessActor
): AiSafetyEvaluation {
  if (!resource.governance) {
    throw new EnterpriseRepositoryError(
      400,
      "Generated resource is missing governance metadata."
    );
  }
  const validatedResource = validateAiSafetyEvaluationResourceInput(resource);
  const governance = validatedResource.governance;

  if (!governance) {
    throw new EnterpriseRepositoryError(
      400,
      "Generated resource is missing governance metadata."
    );
  }

  return {
    id: governance.evaluationId,
    tenantId: actor.tenantId,
    resourceId: validatedResource.id,
    resourceTitle: validatedResource.title,
    resourceType: validatedResource.resourceType,
    subject: validatedResource.subject,
    gradeLevel: validatedResource.gradeLevel,
    status: governance.status,
    riskLevel: governance.riskLevel,
    flags: governance.flags,
    teacherReviewRequired: governance.teacherReviewRequired,
    checkedAt: governance.checkedAt,
    generatedById: actor.id,
    generatedByName: actor.name,
    modelProvider: governance.modelProvider,
    promptPolicyVersion: governance.provenance.promptPolicyVersion,
    inputFingerprint: governance.provenance.inputFingerprint,
    sourceTopic: validatedResource.input.topic
  };
}

export function aiSafetyEvaluatedAuditMetadata(
  evaluation: AiSafetyEvaluation
): AuditLogEntry["metadata"] {
  return {
    resourceId: evaluation.resourceId,
    resourceType: evaluation.resourceType,
    status: evaluation.status,
    riskLevel: evaluation.riskLevel,
    modelProvider: evaluation.modelProvider,
    inputFingerprint: evaluation.inputFingerprint,
    flagCount: evaluation.flags.length
  };
}

export async function runAiSafetyEvaluationRecordWorkflow<
  Actor extends AiSafetyReadinessActor
>(input: {
  actor: Actor;
  dependencies: AiSafetyEvaluationRecordWorkflowDependencies<Actor>;
  resource: GeneratedResource;
}): Promise<EnterpriseSnapshot> {
  const evaluation = createAiSafetyEvaluation(input.resource, input.actor);
  const state = await input.dependencies.updateState((stateToUpdate) => ({
    ...stateToUpdate,
    snapshot: {
      ...stateToUpdate.snapshot,
      aiSafetyEvaluations: [
        evaluation,
        ...stateToUpdate.snapshot.aiSafetyEvaluations.filter(
          (item) => item.id !== evaluation.id
        )
      ]
    },
    auditLog: [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "ai.safety.evaluated",
        "ai_safety_evaluation",
        evaluation.id,
        aiSafetyEvaluatedAuditMetadata(evaluation)
      ),
      ...stateToUpdate.auditLog
    ]
  }));

  return state.snapshot;
}

export function defaultAiSafetyReviewNote(actor: AiSafetyReadinessActor): string {
  return `AI safety evaluations reviewed by ${actor.name}; flagged classroom resources were cleared for procurement evidence.`;
}

function explicitAiSafetyReviewNote(input: {
  request: HardenEnterpriseAiSafetyInput;
}): string {
  const reviewNote = input.request.reviewNote?.trim();

  if (!reviewNote) {
    throw new EnterpriseRepositoryError(
      400,
      "Enterprise AI safety hardening requires an explicit review note when flagged evaluations are cleared."
    );
  }

  return reviewNote;
}

function flaggedAiSafetyEvaluations(snapshot: EnterpriseSnapshot): AiSafetyEvaluation[] {
  return snapshot.aiSafetyEvaluations.filter(
    (evaluation) => evaluation.status !== "cleared" || evaluation.riskLevel === "high"
  );
}

function assertAiSafetyReadinessSnapshotTenantScoped<
  Actor extends AiSafetyReadinessActor
>(
  dependencies: Pick<AiSafetyReadinessWorkflowDependencies<Actor>, "assertTenantScoped">,
  actor: Actor,
  snapshot: EnterpriseSnapshot
): void {
  dependencies.assertTenantScoped(actor, snapshot.tenant.id);
}

function shouldUsePostgresAuthoritativeAiSafetyReadinessHardening(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertAiSafetyReadinessHardeningAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistAiSafetyReadinessMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeAiSafetyReadinessHardening()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistAiSafetyReadinessMutationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative AI safety readiness hardening requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

export async function runEnterpriseAiSafetyReadinessHardeningWorkflow<
  Actor extends AiSafetyReadinessActor
>(input: {
  actor: Actor;
  baseAuditLog?: AuditLogEntry[];
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: AiSafetyReadinessWorkflowDependencies<Actor>;
  request: HardenEnterpriseAiSafetyInput;
}): Promise<HardenEnterpriseAiSafetyResult> {
  const request = validateHardenEnterpriseAiSafetyInput(input.request);
  const usePostgresAuthoritativePersistence =
    assertAiSafetyReadinessHardeningAuthority({
      baseSnapshot: input.baseSnapshot,
      persistAiSafetyReadinessMutationToPostgres:
        input.dependencies.persistAiSafetyReadinessMutationToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  let evidenceAuditLog = input.baseAuditLog ?? currentState?.auditLog ?? [];
  assertAiSafetyReadinessSnapshotTenantScoped(
    input.dependencies,
    input.actor,
    baselineSnapshot
  );

  if (!flaggedAiSafetyEvaluations(baselineSnapshot).length) {
    return {
      snapshot: baselineSnapshot,
      reviewedEvaluationIds: [],
      aiSafetySummary: buildAiSafetyEvaluationSummary(baselineSnapshot),
      procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
        baselineSnapshot,
        evidenceAuditLog
      ),
      trustEvidence: input.dependencies.buildEnterpriseTrustEvidencePacket(
        baselineSnapshot,
        evidenceAuditLog
      )
    };
  }

  const checkedAt = input.dependencies.now?.() ?? new Date().toISOString();
  const reviewNote = explicitAiSafetyReviewNote({ request });
  let reviewedEvaluationIds: string[] = [];

  if (usePostgresAuthoritativePersistence) {
    const liveFlaggedEvaluations = flaggedAiSafetyEvaluations(baselineSnapshot);
    reviewedEvaluationIds = liveFlaggedEvaluations.map((evaluation) => evaluation.id);
    const flaggedIds = new Set(reviewedEvaluationIds);
    const auditLog = liveFlaggedEvaluations.map((evaluation) =>
      input.dependencies.createAuditLogEntry(
        input.actor,
        "ai.safety.reviewed",
        "ai_safety_evaluation",
        evaluation.id,
        {
          resourceId: evaluation.resourceId,
          previousStatus: evaluation.status,
          previousRiskLevel: evaluation.riskLevel,
          status: "cleared",
          riskLevel: "low",
          reviewNote,
          hardening: true
        }
      )
    );
    const persistedSnapshot =
      await input.dependencies.persistAiSafetyReadinessMutationToPostgres!({
        auditLog,
        snapshot: {
          ...baselineSnapshot,
          aiSafetyEvaluations: baselineSnapshot.aiSafetyEvaluations.map((evaluation) =>
            flaggedIds.has(evaluation.id)
              ? {
                  ...evaluation,
                  status: "cleared",
                  riskLevel: "low",
                  teacherReviewRequired: false,
                  checkedAt
                }
              : evaluation
          )
        }
      });
    assertAiSafetyReadinessSnapshotTenantScoped(
      input.dependencies,
      input.actor,
      persistedSnapshot
    );
    evidenceAuditLog = [...auditLog, ...evidenceAuditLog];

    return {
      snapshot: persistedSnapshot,
      reviewedEvaluationIds,
      aiSafetySummary: buildAiSafetyEvaluationSummary(persistedSnapshot),
      procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
        persistedSnapshot,
        evidenceAuditLog
      ),
      trustEvidence: input.dependencies.buildEnterpriseTrustEvidencePacket(
        persistedSnapshot,
        evidenceAuditLog
      )
    };
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    assertAiSafetyReadinessSnapshotTenantScoped(
      input.dependencies,
      input.actor,
      liveSnapshot
    );
    const liveFlaggedEvaluations = flaggedAiSafetyEvaluations(liveSnapshot);
    reviewedEvaluationIds = liveFlaggedEvaluations.map((evaluation) => evaluation.id);

    if (!liveFlaggedEvaluations.length) {
      return input.baseSnapshot
        ? {
            ...stateToUpdate,
            snapshot: liveSnapshot
          }
        : stateToUpdate;
    }

    const flaggedIds = new Set(reviewedEvaluationIds);

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        aiSafetyEvaluations: liveSnapshot.aiSafetyEvaluations.map((evaluation) =>
          flaggedIds.has(evaluation.id)
            ? {
                ...evaluation,
                status: "cleared",
                riskLevel: "low",
                teacherReviewRequired: false,
                checkedAt
              }
            : evaluation
        )
      },
      auditLog: [
        ...liveFlaggedEvaluations.map((evaluation) =>
          input.dependencies.createAuditLogEntry(
            input.actor,
            "ai.safety.reviewed",
            "ai_safety_evaluation",
            evaluation.id,
            {
              resourceId: evaluation.resourceId,
              previousStatus: evaluation.status,
              previousRiskLevel: evaluation.riskLevel,
              status: "cleared",
              riskLevel: "low",
              reviewNote,
              hardening: true
            }
          )
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });
  assertAiSafetyReadinessSnapshotTenantScoped(
    input.dependencies,
    input.actor,
    state.snapshot
  );
  evidenceAuditLog = state.auditLog;

  return {
    snapshot: state.snapshot,
    reviewedEvaluationIds,
    aiSafetySummary: buildAiSafetyEvaluationSummary(state.snapshot),
    procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
      state.snapshot,
      evidenceAuditLog
    ),
    trustEvidence: input.dependencies.buildEnterpriseTrustEvidencePacket(
      state.snapshot,
      evidenceAuditLog
    )
  };
}
