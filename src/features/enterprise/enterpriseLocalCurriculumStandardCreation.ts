import { EnterpriseApiError } from "./enterpriseApiErrors";
import type {
  AuditLogEntry,
  CreateCurriculumStandardInput,
  CurriculumStandard,
  EnterpriseSnapshot
} from "./types";

export interface RunLocalCurriculumStandardCreationInput {
  input: CreateCurriculumStandardInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  standardId?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  normalizeSnapshot: (snapshot: EnterpriseSnapshot) => EnterpriseSnapshot;
}

export interface RunLocalCurriculumStandardCreationResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  standard: CurriculumStandard;
}

export function runLocalCurriculumStandardCreation({
  input,
  snapshot,
  auditLog,
  standardId = `local_std_${Date.now()}`,
  createAuditLogEntry,
  normalizeSnapshot
}: RunLocalCurriculumStandardCreationInput): RunLocalCurriculumStandardCreationResult {
  const code = input.code.trim().toUpperCase();

  if (snapshot.curriculumStandards.some((standard) => standard.code.toUpperCase() === code)) {
    throw new EnterpriseApiError("Curriculum standard code already exists.");
  }

  const standard: CurriculumStandard = {
    id: standardId,
    tenantId: snapshot.tenant.id,
    code,
    subject: input.subject,
    gradeBand: input.gradeBand.trim(),
    strand: input.strand?.trim() || undefined,
    description: input.description.trim()
  };

  return {
    snapshot: normalizeSnapshot({
      ...snapshot,
      curriculumStandards: [standard, ...snapshot.curriculumStandards]
    }),
    auditLog: [
      createAuditLogEntry("curriculum.standard.created", "curriculum_standard", standard.id, {
        code: standard.code,
        subject: standard.subject,
        gradeBand: standard.gradeBand
      }),
      ...auditLog
    ],
    standard
  };
}
