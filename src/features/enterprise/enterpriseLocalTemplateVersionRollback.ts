import { EnterpriseApiError } from "./enterpriseApiErrors";
import { buildLocalTemplateLineageReport } from "./enterpriseLocalTemplateLineage";
import { captureLocalTemplateVersion } from "./enterpriseLocalTemplateVersions";
import {
  localTemplateVersionId,
  normalizeLocalAssignmentRubric,
  withEnterpriseSnapshotDefaults
} from "./enterpriseLocalSnapshotDefaults";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  RollbackTemplateVersionInput,
  TemplateVersionMutationResult
} from "./types";

export interface RunLocalTemplateVersionRollbackInput {
  input: RollbackTemplateVersionInput;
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

export interface RunLocalTemplateVersionRollbackResult extends TemplateVersionMutationResult {
  auditLog: AuditLogEntry[];
}

export function runLocalTemplateVersionRollback({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalTemplateVersionRollbackInput): RunLocalTemplateVersionRollbackResult {
  const template = snapshot.templates.find((item) => item.id === input.id);

  if (!template) {
    throw new EnterpriseApiError("Template was not found.");
  }

  const rollbackTarget = template.versionHistory?.find((version) => version.id === input.versionId);

  if (!rollbackTarget) {
    throw new EnterpriseApiError("Template version was not found.");
  }

  const previousVersion = captureLocalTemplateVersion(template, {
    now,
    changeSummary: template.changeSummary ?? `Snapshot before rollback from version ${template.version}.`,
    id: template.currentVersionId ?? localTemplateVersionId(template.id, template.version),
    version: template.version,
    tenantId: snapshot.tenant.id,
    createdById: snapshot.user.id,
    createdByName: snapshot.user.name
  });
  const nextVersion = Math.max(
    template.version,
    ...((template.versionHistory ?? []).map((version) => version.version))
  ) + 1;
  const targetStandardIds = Array.from(
    new Set(rollbackTarget.standardIds ?? rollbackTarget.rubric?.standardIds ?? [])
  );
  const nextTemplate = {
    ...template,
    title: rollbackTarget.title,
    version: nextVersion,
    currentVersionId: localTemplateVersionId(template.id, nextVersion),
    resourceType: rollbackTarget.resourceType,
    subject: rollbackTarget.subject,
    gradeBand: rollbackTarget.gradeBand,
    visibility: rollbackTarget.visibility,
    lifecycleStatus: rollbackTarget.lifecycleStatus,
    governanceStatus: rollbackTarget.governanceStatus,
    approved: rollbackTarget.approved,
    sourceApprovalId: rollbackTarget.sourceApprovalId,
    sourceApprovalStatus: rollbackTarget.sourceApprovalStatus,
    sourceResourceId: rollbackTarget.sourceResourceId,
    sourceResourceTitle: rollbackTarget.sourceResourceTitle,
    organizationUnitId: rollbackTarget.organizationUnitId,
    organizationUnitName: rollbackTarget.organizationUnitName,
    tags: rollbackTarget.tags,
    governanceNote:
      input.rollbackNote?.trim() ||
      `Rolled back to version ${rollbackTarget.version}.`,
    reviewDueAt: rollbackTarget.reviewDueAt,
    provenanceSummary: rollbackTarget.provenanceSummary,
    resource: rollbackTarget.resource ? JSON.parse(JSON.stringify(rollbackTarget.resource)) : undefined,
    standardIds: targetStandardIds,
    rubric: normalizeLocalAssignmentRubric(
      rollbackTarget.rubric ? JSON.parse(JSON.stringify(rollbackTarget.rubric)) : undefined,
      template.id,
      template.tenantId ?? snapshot.tenant.id,
      targetStandardIds
    ),
    changeSummary:
      input.rollbackNote?.trim() ||
      `Rollback restored version ${rollbackTarget.version}.`,
    versionCreatedAt: now,
    versionCreatedById: snapshot.user.id,
    versionCreatedByName: snapshot.user.name,
    rollbackOfVersionId: rollbackTarget.id,
    versionHistory: [
      previousVersion,
      ...(template.versionHistory ?? [])
    ]
      .filter((version, index, versions) =>
        versions.findIndex((candidate) => candidate.id === version.id) === index
      )
      .sort((a, b) => b.version - a.version)
  };
  const nextSnapshot = withEnterpriseSnapshotDefaults({
    ...snapshot,
    templates: snapshot.templates.map((item) =>
      item.id === template.id ? nextTemplate : item
    )
  });
  const nextAuditLog = [
    createAuditLogEntry("template.version.rollback", "template", template.id, {
      fromVersion: template.version,
      toVersion: nextVersion,
      rollbackTargetVersion: rollbackTarget.version,
      rollbackTargetVersionId: rollbackTarget.id,
      previousVersionId: previousVersion.id
    }),
    ...auditLog
  ];
  const savedTemplate = nextSnapshot.templates.find((item) => item.id === template.id) ?? nextTemplate;

  return {
    snapshot: nextSnapshot,
    auditLog: nextAuditLog,
    template: savedTemplate,
    lineage: buildLocalTemplateLineageReport({
      snapshot: nextSnapshot,
      auditLog: nextAuditLog,
      template: savedTemplate,
      actor: {
        createdById: snapshot.user.id,
        createdByName: snapshot.user.name
      }
    })
  };
}
