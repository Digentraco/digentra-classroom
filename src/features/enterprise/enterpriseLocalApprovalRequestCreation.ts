import {
  createLocalReviewTaskArtifacts,
  recomputeApprovalQueue
} from "./enterpriseLocalLaunchReadiness";
import {
  ApprovalRequest,
  AuditLogEntry,
  CreateApprovalRequestInput,
  EnterpriseSnapshot
} from "./types";

export interface RunLocalApprovalRequestCreationInput {
  input: CreateApprovalRequestInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  approvalId?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalApprovalRequestCreationResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  approval: ApprovalRequest;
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

export function runLocalApprovalRequestCreation({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  approvalId = `local_approval_${Date.now()}`,
  createAuditLogEntry
}: RunLocalApprovalRequestCreationInput): RunLocalApprovalRequestCreationResult {
  const organizationUnitId = input.organizationUnitId ?? defaultLocalOrganizationUnitId(snapshot);
  const approval: ApprovalRequest = {
    id: approvalId,
    tenantId: snapshot.tenant.id,
    requestType: input.requestType ?? "resource",
    title: input.title.trim(),
    requesterId: snapshot.user.id,
    requesterName: snapshot.user.name,
    resourceType: input.resourceType,
    subject: input.subject,
    status: "pending",
    submittedAt: now,
    organizationUnitId,
    organizationUnitName: localOrganizationUnitName(snapshot, organizationUnitId),
    riskFlags: input.riskFlags.length
      ? input.riskFlags
      : ["Teacher submitted for curriculum review"],
    resource: input.resource,
    reviewerNote: input.reviewerNote?.trim() || undefined,
    templateId: input.templateId,
    templateTitle: input.templateTitle,
    templateVersion: input.templateVersion,
    templateVersionId: input.templateVersionId
  };
  const reviewTaskArtifacts = createLocalReviewTaskArtifacts(approval, snapshot.tenant.id);
  const nextSnapshot = recomputeApprovalQueue({
    ...snapshot,
    approvals: [approval, ...snapshot.approvals],
    reviewTasks: [reviewTaskArtifacts.task, ...snapshot.reviewTasks],
    adminNotifications: [
      reviewTaskArtifacts.notification,
      ...snapshot.adminNotifications
    ]
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("review.task.created", "review_task", reviewTaskArtifacts.task.id, {
        approvalId: approval.id,
        requestType: approval.requestType ?? "resource",
        dueAt: reviewTaskArtifacts.task.dueAt,
        priority: reviewTaskArtifacts.task.priority
      }),
      createAuditLogEntry("approval.submitted", "approval", approval.id, {
        resourceId: input.resource.id,
        resourceType: input.resourceType,
        subject: input.subject,
        organizationUnitId: organizationUnitId || null,
        requestType: approval.requestType ?? "resource",
        templateId: input.templateId || null,
        templateVersion: input.templateVersion ?? null,
        templateVersionId: input.templateVersionId || null
      }),
      ...auditLog
    ],
    approval
  };
}
