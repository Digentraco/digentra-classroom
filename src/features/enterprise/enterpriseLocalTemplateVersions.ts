import {
  localTemplateVersionId,
  normalizeLocalAssignmentRubric
} from "./enterpriseLocalSnapshotDefaults";
import type { EnterpriseSnapshot, TemplateVersionSnapshot } from "./types";

export interface CaptureLocalTemplateVersionInput {
  now: string;
  changeSummary: string;
  tenantId: string;
  createdById: string;
  createdByName: string;
  id?: string;
  version?: number;
  rollbackOfVersionId?: string;
}

export function captureLocalTemplateVersion(
  template: EnterpriseSnapshot["templates"][number],
  input: CaptureLocalTemplateVersionInput
): TemplateVersionSnapshot {
  const version = input.version ?? template.version;
  const standardIds = Array.from(new Set(template.standardIds ?? template.rubric?.standardIds ?? []));

  return {
    id: input.id ?? template.currentVersionId ?? localTemplateVersionId(template.id, version),
    tenantId: template.tenantId ?? input.tenantId,
    templateId: template.id,
    version,
    title: template.title,
    resourceType: template.resourceType,
    subject: template.subject,
    gradeBand: template.gradeBand,
    visibility: template.visibility,
    lifecycleStatus: template.lifecycleStatus,
    governanceStatus: template.governanceStatus,
    approved: template.approved,
    sourceApprovalId: template.sourceApprovalId,
    sourceApprovalStatus: template.sourceApprovalStatus,
    approvalId: template.currentVersionApprovalId,
    approvalStatus: template.currentVersionApprovalStatus,
    sourceResourceId: template.sourceResourceId,
    sourceResourceTitle: template.sourceResourceTitle,
    organizationUnitId: template.organizationUnitId,
    organizationUnitName: template.organizationUnitName,
    tags: template.tags ?? [],
    governanceNote: template.governanceNote,
    reviewDueAt: template.reviewDueAt,
    provenanceSummary: template.provenanceSummary,
    resource: template.resource ? JSON.parse(JSON.stringify(template.resource)) : undefined,
    standardIds,
    rubric: normalizeLocalAssignmentRubric(
      template.rubric ? JSON.parse(JSON.stringify(template.rubric)) : undefined,
      template.id,
      template.tenantId ?? input.tenantId,
      standardIds
    ),
    changeSummary: input.changeSummary.trim(),
    createdAt: input.now,
    createdById: input.createdById,
    createdByName: input.createdByName,
    rollbackOfVersionId: input.rollbackOfVersionId
  };
}
