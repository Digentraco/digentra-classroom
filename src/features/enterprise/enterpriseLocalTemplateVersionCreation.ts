import { EnterpriseApiError } from "./enterpriseApiErrors";
import { createLocalReviewTaskArtifacts } from "./enterpriseLocalLaunchReadiness";
import { buildLocalTemplateLineageReport } from "./enterpriseLocalTemplateLineage";
import { captureLocalTemplateVersion } from "./enterpriseLocalTemplateVersions";
import {
  localTemplateVersionId,
  withEnterpriseSnapshotDefaults
} from "./enterpriseLocalSnapshotDefaults";
import {
  AuditLogEntry,
  CreateTemplateVersionInput,
  EnterpriseSnapshot,
  TemplateVersionMutationResult
} from "./types";

export interface RunLocalTemplateVersionCreationInput {
  input: CreateTemplateVersionInput;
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

export interface RunLocalTemplateVersionCreationResult extends TemplateVersionMutationResult {
  auditLog: AuditLogEntry[];
}

export function runLocalTemplateVersionCreation({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalTemplateVersionCreationInput): RunLocalTemplateVersionCreationResult {
  const template = snapshot.templates.find((item) => item.id === input.id);

  if (!template) {
    throw new EnterpriseApiError("Template was not found.");
  }

  if (template.lifecycleStatus === "archived") {
    throw new EnterpriseApiError("Archived templates cannot receive new versions.");
  }

  const previousVersion = captureLocalTemplateVersion(template, {
    now,
    changeSummary: template.changeSummary ?? `Snapshot before version ${template.version + 1}.`,
    id: template.currentVersionId ?? localTemplateVersionId(template.id, template.version),
    version: template.version,
    tenantId: snapshot.tenant.id,
    createdById: snapshot.user.id,
    createdByName: snapshot.user.name
  });
  const nextVersion = template.version + 1;
  const currentVersionId = localTemplateVersionId(template.id, nextVersion);
  const approval = {
    id: `local_approval_tplver_${Date.now()}`,
    tenantId: snapshot.tenant.id,
    requestType: "template_version" as const,
    title: `${input.title?.trim() || template.title} v${nextVersion} Template Review`,
    requesterId: snapshot.user.id,
    requesterName: snapshot.user.name,
    resourceType: template.resourceType,
    subject: template.subject,
    status: "pending" as const,
    submittedAt: now,
    organizationUnitId: template.organizationUnitId,
    organizationUnitName: template.organizationUnitName,
    riskFlags: [
      "Template version requires curriculum governance review",
      ...(input.tags?.includes("rubric ready") || template.tags.includes("rubric ready")
        ? ["Rubric and standards alignment attached"]
        : [])
    ],
    resource: template.resource,
    reviewerNote:
      input.governanceNote?.trim() ||
      "Review this template version before it can be assigned again.",
    templateId: template.id,
    templateTitle: template.title,
    templateVersion: nextVersion,
    templateVersionId: currentVersionId
  };
  const reviewTaskArtifacts = createLocalReviewTaskArtifacts(approval, snapshot.tenant.id);
  const nextTemplate = {
    ...template,
    title: input.title?.trim() || template.title,
    version: nextVersion,
    currentVersionId,
    currentVersionApprovalId: approval.id,
    currentVersionApprovalStatus: "pending" as const,
    lifecycleStatus: "needs_review" as const,
    governanceStatus: "needs_review" as const,
    approved: false,
    governanceNote:
      input.governanceNote?.trim() ||
      "New template version is pending curriculum governance review.",
    tags: input.tags?.length ? input.tags.map((tag) => tag.trim()).filter(Boolean) : template.tags,
    reviewDueAt: input.reviewDueAt ?? template.reviewDueAt,
    changeSummary: input.changeSummary.trim(),
    versionCreatedAt: now,
    versionCreatedById: snapshot.user.id,
    versionCreatedByName: snapshot.user.name,
    rollbackOfVersionId: undefined,
    versionHistory: [
      previousVersion,
      ...(template.versionHistory ?? []).filter((version) => version.id !== previousVersion.id)
    ].sort((a, b) => b.version - a.version)
  };
  const nextSnapshot = withEnterpriseSnapshotDefaults({
    ...snapshot,
    approvals: [approval, ...snapshot.approvals],
    reviewTasks: [reviewTaskArtifacts.task, ...snapshot.reviewTasks],
    adminNotifications: [
      reviewTaskArtifacts.notification,
      ...snapshot.adminNotifications
    ],
    templates: snapshot.templates.map((item) => (item.id === template.id ? nextTemplate : item))
  });
  const nextAuditLog = [
    createAuditLogEntry("review.task.created", "review_task", reviewTaskArtifacts.task.id, {
      approvalId: approval.id,
      requestType: approval.requestType,
      dueAt: reviewTaskArtifacts.task.dueAt,
      priority: reviewTaskArtifacts.task.priority
    }),
    createAuditLogEntry("approval.submitted", "approval", approval.id, {
      requestType: approval.requestType,
      templateId: template.id,
      templateVersion: nextVersion,
      templateVersionId: currentVersionId,
      organizationUnitId: template.organizationUnitId || null
    }),
    createAuditLogEntry("template.version.created", "template", template.id, {
      fromVersion: template.version,
      toVersion: nextVersion,
      previousVersionId: previousVersion.id,
      currentVersionId: nextTemplate.currentVersionId,
      approvalId: approval.id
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
    }),
    approval
  };
}
