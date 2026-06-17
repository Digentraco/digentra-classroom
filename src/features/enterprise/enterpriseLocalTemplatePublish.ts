import { EnterpriseApiError } from "./enterpriseApiErrors";
import { localTemplateVersionId } from "./enterpriseLocalSnapshotDefaults";
import { evaluateOperationalPolicyGate } from "./policyGate";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  PublishTemplateInput
} from "./types";

export interface RunLocalTemplatePublishInput {
  input: PublishTemplateInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  templateId?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalTemplatePublishResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

function defaultLocalOrganizationUnitId(snapshot: EnterpriseSnapshot) {
  return (
    snapshot.organizationUnits.find((unit) => unit.type === "school" && unit.status !== "archived")
      ?.id ?? snapshot.organizationUnits[0]?.id
  );
}

function localOrganizationUnitName(snapshot: EnterpriseSnapshot, organizationUnitId?: string) {
  return organizationUnitId
    ? snapshot.organizationUnits.find((unit) => unit.id === organizationUnitId)?.name
    : undefined;
}

export function runLocalTemplatePublish({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  templateId = `local_template_${Date.now()}`,
  createAuditLogEntry
}: RunLocalTemplatePublishInput): RunLocalTemplatePublishResult {
  const approval = snapshot.approvals.find((item) => item.id === input.approvalId);

  if (!approval || approval.status !== "approved" || !approval.resource) {
    throw new EnterpriseApiError("Only approved resources with attachments can be published.");
  }

  const complianceGate = evaluateOperationalPolicyGate(snapshot, {
    label: "template publish",
    actions: ["template.publish"],
    entityType: "approval",
    entityId: approval.id
  });

  if (complianceGate.blocked) {
    throw new EnterpriseApiError(
      `${complianceGate.summary} Resolve or acknowledge policy violations before continuing.`
    );
  }

  const organizationUnitId =
    input.organizationUnitId ??
    approval.organizationUnitId ??
    (input.visibility === "district"
      ? snapshot.organizationUnits.find((unit) => unit.type === "district")?.id
      : defaultLocalOrganizationUnitId(snapshot));
  const reviewDueAt = new Date(new Date(now).getTime() + 180 * 24 * 60 * 60 * 1000).toISOString();

  const template = {
    id: templateId,
    tenantId: snapshot.tenant.id,
    title: input.title.trim(),
    version: 1,
    currentVersionId: localTemplateVersionId(templateId, 1),
    resourceType: approval.resourceType,
    subject: approval.subject,
    gradeBand: input.gradeBand.trim(),
    visibility: input.visibility,
    lifecycleStatus: "published" as const,
    governanceStatus: "school_safe" as const,
    organizationUnitId,
    organizationUnitName: localOrganizationUnitName(snapshot, organizationUnitId),
    approved: true,
    sourceApprovalId: approval.id,
    sourceApprovalStatus: approval.status,
    currentVersionApprovalId: approval.id,
    currentVersionApprovalStatus: approval.status,
    approvedVersionId: localTemplateVersionId(templateId, 1),
    approvedVersion: 1,
    sourceResourceId: approval.resource.id,
    sourceResourceTitle: approval.resource.title,
    usageCount: 0,
    tags: [approval.resourceType, approval.subject, input.gradeBand.trim()],
    provenanceSummary: `Approved through review workflow and published by ${snapshot.user.name}.`,
    reviewDueAt,
    resource: approval.resource,
    standardIds: [],
    versionHistory: [],
    changeSummary: "Initial approved template publication.",
    versionCreatedAt: now,
    versionCreatedById: snapshot.user.id,
    versionCreatedByName: snapshot.user.name,
    createdAt: now,
    createdById: snapshot.user.id,
    createdByName: snapshot.user.name
  };
  const nextSnapshot = {
    ...snapshot,
    templates: [template, ...snapshot.templates]
  };
  const nextAuditLog = [
    createAuditLogEntry("template.published", "template", template.id, {
      approvalId: approval.id,
      visibility: input.visibility,
      organizationUnitId: organizationUnitId || null,
      resourceId: approval.resource.id
    }),
    ...auditLog
  ];

  return {
    snapshot: nextSnapshot,
    auditLog: nextAuditLog
  };
}
