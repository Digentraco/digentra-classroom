import {
  evaluateLocalSsoClaims,
  normalizeLocalDomain
} from "./enterpriseLocalSsoClaims";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  EvaluateSsoClaimsInput,
  SsoClaimsEvaluation,
  UpdateSsoInput
} from "./types";

export interface RunLocalSsoUpdateInput {
  input: UpdateSsoInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalSsoUpdateResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export interface RunLocalSsoClaimsEvaluationInput {
  input: EvaluateSsoClaimsInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalSsoClaimsEvaluationResult {
  evaluation: SsoClaimsEvaluation;
  auditLog: AuditLogEntry[];
}

export function runLocalSsoUpdate({
  input,
  snapshot,
  auditLog,
  createAuditLogEntry
}: RunLocalSsoUpdateInput): RunLocalSsoUpdateResult {
  return {
    snapshot: {
      ...snapshot,
      sso: input
    },
    auditLog: [
      createAuditLogEntry("sso.updated", "enterprise", "sso", {
        provider: input.provider,
        status: input.status,
        enforcedForStaff: input.enforcedForStaff,
        enforcedForStudents: input.enforcedForStudents
      }),
      ...auditLog
    ]
  };
}

export function runLocalSsoClaimsEvaluation({
  input,
  snapshot,
  auditLog,
  createAuditLogEntry
}: RunLocalSsoClaimsEvaluationInput): RunLocalSsoClaimsEvaluationResult {
  const evaluation = evaluateLocalSsoClaims(snapshot, input);
  const emailDomain = normalizeLocalDomain(evaluation.email.split("@")[1]) ?? "unknown";

  return {
    evaluation,
    auditLog: [
      createAuditLogEntry(
        "sso.claims.evaluated",
        "sso_claim_mapping",
        evaluation.matchedMappingIds[0] ?? "unmatched",
        {
          emailDomain,
          allowed: evaluation.allowed,
          matchedMappingCount: evaluation.matchedMappingIds.length,
          assignedRoles: evaluation.assignedRoles.join(","),
          blockReason: evaluation.blockReason ?? null
        }
      ),
      ...auditLog
    ]
  };
}
