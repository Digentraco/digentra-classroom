import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  AuditLogEntry,
  CurriculumStandard,
  EnterpriseSnapshot,
  UpdateCurriculumStandardInput
} from "./types";

export interface RunLocalCurriculumStandardUpdateInput {
  input: UpdateCurriculumStandardInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  normalizeSnapshot: (snapshot: EnterpriseSnapshot) => EnterpriseSnapshot;
}

export interface RunLocalCurriculumStandardUpdateResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  standard: CurriculumStandard;
}

export function runLocalCurriculumStandardUpdate({
  input,
  snapshot,
  auditLog,
  createAuditLogEntry,
  normalizeSnapshot
}: RunLocalCurriculumStandardUpdateInput): RunLocalCurriculumStandardUpdateResult {
  const existing = snapshot.curriculumStandards.find((standard) => standard.id === input.id);

  if (!existing) {
    throw new EnterpriseApiError("Curriculum standard was not found.");
  }

  const code = input.code.trim().toUpperCase();
  if (
    snapshot.curriculumStandards.some(
      (standard) => standard.id !== input.id && standard.code.toUpperCase() === code
    )
  ) {
    throw new EnterpriseApiError("Curriculum standard code already exists.");
  }

  const nextStandard: CurriculumStandard = {
    ...existing,
    code,
    subject: input.subject,
    gradeBand: input.gradeBand.trim(),
    strand: input.strand?.trim() || undefined,
    description: input.description.trim()
  };
  const nextSnapshot = normalizeSnapshot({
    ...snapshot,
    curriculumStandards: snapshot.curriculumStandards.map((standard) =>
      standard.id === input.id ? nextStandard : standard
    )
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("curriculum.standard.updated", "curriculum_standard", input.id, {
        code,
        subject: input.subject,
        gradeBand: input.gradeBand
      }),
      ...auditLog
    ],
    standard: nextStandard
  };
}
