import type {
  AdminNotification,
  ApprovalRequest,
  Assignment,
  AssignmentDeliveryReadiness,
  EnterpriseSnapshot,
  ReviewTask,
  TemplateAssignmentPipelineResult,
  TemplateAssignmentPipelineStatus,
  TemplateLineageReport,
  TemplateLibraryItem,
  TemplateVersionMutationResult
} from "./types";

export type EnterpriseTemplateGovernanceMutationWireResult = {
  snapshot?: EnterpriseSnapshot;
  template?: TemplateLibraryItem;
};

export type EnterpriseTemplateMutationWireResult =
  EnterpriseTemplateGovernanceMutationWireResult;

export type EnterpriseTemplateVersionMutationWireResult = {
  adminNotification?: AdminNotification;
  approval?: ApprovalRequest;
  lineage?: TemplateLineageReport;
  reviewTask?: ReviewTask;
  snapshot?: EnterpriseSnapshot;
  template?: TemplateLibraryItem;
};

export type EnterpriseTemplateRollbackMutationWireResult = {
  lineage?: TemplateLineageReport;
  snapshot?: EnterpriseSnapshot;
  template?: TemplateLibraryItem;
};

export type EnterpriseTemplateAssignmentMutationWireResult = {
  assignment?: Assignment;
  blockers?: string[];
  snapshot?: EnterpriseSnapshot;
  status?: TemplateAssignmentPipelineStatus;
  template?: TemplateLibraryItem;
  warnings?: string[];
};

const templateGovernanceAllowedKeys = new Set([
  "approved",
  "approvedVersion",
  "approvedVersionId",
  "changeSummary",
  "createdAt",
  "createdById",
  "createdByName",
  "currentVersionApprovalId",
  "currentVersionApprovalStatus",
  "currentVersionId",
  "governanceNote",
  "governanceStatus",
  "gradeBand",
  "id",
  "lastAssignedAt",
  "lastAssignedByName",
  "lastAssignedClassroomId",
  "lastUsedAt",
  "lastUsedByName",
  "lifecycleStatus",
  "organizationUnitId",
  "organizationUnitName",
  "provenanceSummary",
  "resource",
  "resourceType",
  "reviewDueAt",
  "rollbackOfVersionId",
  "rubric",
  "sourceApprovalId",
  "sourceApprovalStatus",
  "sourceResourceId",
  "sourceResourceTitle",
  "standardIds",
  "subject",
  "tags",
  "tenantId",
  "title",
  "usageCount",
  "version",
  "versionCreatedAt",
  "versionCreatedById",
  "versionCreatedByName",
  "versionHistory",
  "visibility"
]);

const assignmentAllowedKeys = new Set([
  "approvalId",
  "approvalStatus",
  "averageScore",
  "classroomId",
  "closedAt",
  "deliveredAt",
  "deliveryNote",
  "deliveryReadiness",
  "deliveryStatus",
  "dueAt",
  "id",
  "lastReminderAt",
  "lmsExternalUrl",
  "lmsIntegrationId",
  "lmsName",
  "lmsSyncStatus",
  "lmsSyncedAt",
  "organizationUnitId",
  "policyDecisionId",
  "resource",
  "resourceType",
  "reviewedCount",
  "rubric",
  "sourceTemplateId",
  "sourceTemplateTitle",
  "sourceTemplateVersion",
  "sourceTemplateVersionId",
  "standardIds",
  "status",
  "studentCompletionRate",
  "studentVisible",
  "submittedCount",
  "tenantId",
  "title"
]);

const sensitiveTemplateResultKeyPattern =
  /(api|authorization|bearer|connection|cookie|credential|database|jwt|password|private|secret|session|signature|token|webhook)/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasSensitiveKey(value: unknown): boolean {
  if (!isRecord(value)) {
    return Array.isArray(value) && value.some((item) => hasSensitiveKey(item));
  }

  return Object.entries(value).some(([key, child]) =>
    sensitiveTemplateResultKeyPattern.test(key) || hasSensitiveKey(child)
  );
}

function isEnterpriseSnapshot(value: unknown): value is EnterpriseSnapshot {
  return (
    isRecord(value) &&
    Array.isArray(value.templates) &&
    isRecord(value.tenant) &&
    isRecord(value.user)
  );
}

function isTemplateLibraryItem(value: unknown): value is TemplateLibraryItem {
  if (!isRecord(value) || hasSensitiveKey(value)) {
    return false;
  }

  return (
    Object.keys(value).every((key) => templateGovernanceAllowedKeys.has(key)) &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.version === "number" &&
    typeof value.visibility === "string" &&
    typeof value.lifecycleStatus === "string" &&
    typeof value.governanceStatus === "string" &&
    typeof value.approved === "boolean" &&
    typeof value.usageCount === "number" &&
    Array.isArray(value.tags)
  );
}

function isApprovalRequest(value: unknown): value is ApprovalRequest {
  return (
    isRecord(value) &&
    !hasSensitiveKey(value) &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    value.requestType === "template_version" &&
    value.status === "pending" &&
    typeof value.requesterName === "string" &&
    typeof value.resourceType === "string" &&
    typeof value.subject === "string" &&
    typeof value.submittedAt === "string" &&
    Array.isArray(value.riskFlags)
  );
}

function isReviewTask(value: unknown): value is ReviewTask {
  return (
    isRecord(value) &&
    !hasSensitiveKey(value) &&
    typeof value.id === "string" &&
    typeof value.approvalId === "string" &&
    value.approvalRequestType === "template_version" &&
    value.taskType === "template_version_approval" &&
    value.status === "open" &&
    typeof value.title === "string" &&
    typeof value.dueAt === "string" &&
    typeof value.createdAt === "string" &&
    typeof value.slaHours === "number"
  );
}

function isAdminNotification(value: unknown): value is AdminNotification {
  return (
    isRecord(value) &&
    !hasSensitiveKey(value) &&
    typeof value.id === "string" &&
    value.category === "review_queue" &&
    value.status === "unread" &&
    typeof value.title === "string" &&
    typeof value.message === "string" &&
    typeof value.createdAt === "string"
  );
}

function isTemplateLineageReport(value: unknown): value is TemplateLineageReport {
  return (
    isRecord(value) &&
    !hasSensitiveKey(value) &&
    typeof value.tenantId === "string" &&
    typeof value.generatedAt === "string" &&
    isTemplateLibraryItem(value.template) &&
    Array.isArray(value.versions) &&
    Array.isArray(value.assignments) &&
    typeof value.totalAssignments === "number" &&
    typeof value.rollbackAvailable === "boolean"
  );
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function isTemplateAssignmentPipelineStatus(
  value: unknown
): value is TemplateAssignmentPipelineStatus {
  return value === "created" || value === "needs_review" || value === "blocked";
}

function isAssignmentDeliveryStatus(value: unknown): value is Assignment["deliveryStatus"] {
  return (
    value === "not_ready" ||
    value === "ready" ||
    value === "delivered" ||
    value === "closed" ||
    value === "blocked"
  );
}

function isAssignmentStatus(value: unknown): value is Assignment["status"] {
  return (
    value === "draft" ||
    value === "assigned" ||
    value === "in_progress" ||
    value === "submitted" ||
    value === "reviewed" ||
    value === "closed"
  );
}

function isAssignmentDeliveryReadiness(
  value: unknown
): value is AssignmentDeliveryReadiness {
  return (
    isRecord(value) &&
    !hasSensitiveKey(value) &&
    isAssignmentDeliveryStatus(value.status) &&
    typeof value.studentVisible === "boolean" &&
    typeof value.resourceReady === "boolean" &&
    typeof value.approvalReady === "boolean" &&
    typeof value.lmsReady === "boolean" &&
    typeof value.dueDateReady === "boolean" &&
    isStringArray(value.blockers) &&
    isStringArray(value.warnings) &&
    isStringArray(value.recommendedActions)
  );
}

function isAssignment(value: unknown): value is Assignment {
  if (!isRecord(value) || hasSensitiveKey(value)) {
    return false;
  }

  return (
    Object.keys(value).every((key) => assignmentAllowedKeys.has(key)) &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.classroomId === "string" &&
    typeof value.resourceType === "string" &&
    typeof value.dueAt === "string" &&
    isAssignmentStatus(value.status) &&
    isAssignmentDeliveryStatus(value.deliveryStatus) &&
    typeof value.studentVisible === "boolean" &&
    isAssignmentDeliveryReadiness(value.deliveryReadiness) &&
    typeof value.studentCompletionRate === "number" &&
    Number.isFinite(value.studentCompletionRate) &&
    (value.standardIds === undefined || isStringArray(value.standardIds))
  );
}

export function hydrateEnterpriseTemplateMutationResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseTemplateMutationWireResult
): EnterpriseSnapshot {
  if (isEnterpriseSnapshot(result.snapshot)) {
    return result.snapshot;
  }

  if (!isTemplateLibraryItem(result.template)) {
    throw new Error("Invalid enterprise template governance mutation result.");
  }

  const templateExists = previousSnapshot.templates.some((template) =>
    template.id === result.template?.id
  );

  return {
    ...previousSnapshot,
    templates: templateExists
      ? previousSnapshot.templates.map((template) =>
          template.id === result.template?.id ? result.template : template
        )
      : [result.template, ...previousSnapshot.templates]
  };
}

export function hydrateEnterpriseTemplateAssignmentMutationResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseTemplateAssignmentMutationWireResult
): TemplateAssignmentPipelineResult {
  if (
    isEnterpriseSnapshot(result.snapshot) &&
    isAssignment(result.assignment) &&
    isTemplateLibraryItem(result.template) &&
    isTemplateAssignmentPipelineStatus(result.status) &&
    isStringArray(result.blockers) &&
    isStringArray(result.warnings)
  ) {
    return {
      snapshot: result.snapshot,
      assignment: result.assignment,
      template: result.template,
      status: result.status,
      blockers: result.blockers,
      warnings: result.warnings
    };
  }

  if (
    !isAssignment(result.assignment) ||
    !isTemplateLibraryItem(result.template) ||
    !isTemplateAssignmentPipelineStatus(result.status) ||
    !isStringArray(result.blockers) ||
    !isStringArray(result.warnings)
  ) {
    throw new Error("Invalid enterprise template assignment mutation result.");
  }

  const snapshotWithTemplate = hydrateEnterpriseTemplateMutationResult(previousSnapshot, {
    template: result.template
  });
  const snapshot = {
    ...snapshotWithTemplate,
    assignments: [
      result.assignment,
      ...snapshotWithTemplate.assignments.filter(
        (assignment) => assignment.id !== result.assignment?.id
      )
    ]
  };

  return {
    snapshot,
    assignment: result.assignment,
    template: result.template,
    status: result.status,
    blockers: result.blockers,
    warnings: result.warnings
  };
}

export const hydrateEnterpriseTemplateGovernanceMutationResult =
  hydrateEnterpriseTemplateMutationResult;

export function hydrateEnterpriseTemplateVersionMutationResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseTemplateVersionMutationWireResult
): TemplateVersionMutationResult {
  if (
    isEnterpriseSnapshot(result.snapshot) &&
    isTemplateLibraryItem(result.template) &&
    isTemplateLineageReport(result.lineage)
  ) {
    return {
      snapshot: result.snapshot,
      template: result.template,
      lineage: result.lineage,
      ...(isApprovalRequest(result.approval) ? { approval: result.approval } : {})
    };
  }

  if (
    !isTemplateLibraryItem(result.template) ||
    !isApprovalRequest(result.approval) ||
    !isReviewTask(result.reviewTask) ||
    !isAdminNotification(result.adminNotification) ||
    !isTemplateLineageReport(result.lineage)
  ) {
    throw new Error("Invalid enterprise template version mutation result.");
  }

  const snapshotWithTemplate = hydrateEnterpriseTemplateMutationResult(previousSnapshot, {
    template: result.template
  });
  const snapshot = {
    ...snapshotWithTemplate,
    adminNotifications: [
      result.adminNotification,
      ...snapshotWithTemplate.adminNotifications.filter(
        (notification) => notification.id !== result.adminNotification?.id
      )
    ],
    approvals: [
      result.approval,
      ...snapshotWithTemplate.approvals.filter(
        (approval) => approval.id !== result.approval?.id
      )
    ],
    reviewTasks: [
      result.reviewTask,
      ...snapshotWithTemplate.reviewTasks.filter(
        (task) => task.id !== result.reviewTask?.id
      )
    ]
  };

  return {
    snapshot,
    template: result.template,
    lineage: {
      ...result.lineage,
      template: result.template
    },
    approval: result.approval
  };
}

export function hydrateEnterpriseTemplateRollbackMutationResult(
  previousSnapshot: EnterpriseSnapshot,
  result: EnterpriseTemplateRollbackMutationWireResult
): TemplateVersionMutationResult {
  if (
    isEnterpriseSnapshot(result.snapshot) &&
    isTemplateLibraryItem(result.template) &&
    isTemplateLineageReport(result.lineage)
  ) {
    return {
      snapshot: result.snapshot,
      template: result.template,
      lineage: result.lineage
    };
  }

  if (!isTemplateLibraryItem(result.template) || !isTemplateLineageReport(result.lineage)) {
    throw new Error("Invalid enterprise template rollback mutation result.");
  }

  const snapshot = hydrateEnterpriseTemplateMutationResult(previousSnapshot, {
    template: result.template
  });

  return {
    snapshot,
    template: result.template,
    lineage: {
      ...result.lineage,
      template: result.template
    }
  };
}
