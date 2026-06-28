import type {
  EnterpriseSnapshot,
  TemplateLibraryItem
} from "./types";

export type EnterpriseTemplateGovernanceMutationWireResult = {
  snapshot?: EnterpriseSnapshot;
  template?: TemplateLibraryItem;
};

export type EnterpriseTemplateMutationWireResult =
  EnterpriseTemplateGovernanceMutationWireResult;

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
