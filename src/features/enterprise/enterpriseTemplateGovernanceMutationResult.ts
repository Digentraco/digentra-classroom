import type {
  AdminNotification,
  ApprovalRequest,
  EnterpriseSnapshot,
  ReviewTask,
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

  return {
    ...previousSnapshot,
    templates: previousSnapshot.templates.map((template) =>
      template.id === result.template?.id ? result.template : template
    )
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
