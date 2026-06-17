import type {
  ApprovalRequest,
  AssignmentRubric,
  OrganizationUnit,
  TemplateLibraryItem,
  TemplateVersionSnapshot
} from "../../src/features/enterprise/types";

type NormalizeAssignmentRubric = (
  rubric: AssignmentRubric | undefined,
  assignmentId: string,
  tenantId: string,
  fallbackStandardIds: string[]
) => AssignmentRubric | undefined;

type TemplateVersionIdFactory = (templateId: string, version: number) => string;

export interface NormalizeTemplateLibraryInput {
  approvals?: ApprovalRequest[];
  fallbackOrganizationUnitId?: string;
  normalizeAssignmentRubric: NormalizeAssignmentRubric;
  organizationUnits: OrganizationUnit[];
  seedTemplates: TemplateLibraryItem[];
  templateVersionId: TemplateVersionIdFactory;
  templates?: TemplateLibraryItem[];
  tenantId: string;
}

export function normalizeTemplateVersionHistory(
  history: TemplateVersionSnapshot[] | undefined,
  templateId: string,
  tenantId: string,
  normalizeAssignmentRubric: NormalizeAssignmentRubric
): TemplateVersionSnapshot[] {
  return (history ?? [])
    .map((version) => {
      const standardIds = Array.from(
        new Set(version.standardIds ?? version.rubric?.standardIds ?? [])
      );

      return {
        ...version,
        tenantId: version.tenantId ?? tenantId,
        templateId,
        tags: version.tags ?? [],
        standardIds,
        rubric: normalizeAssignmentRubric(version.rubric, templateId, tenantId, standardIds),
        approvalStatus: version.approvalStatus,
        changeSummary: version.changeSummary?.trim() || `Version ${version.version} snapshot.`,
        createdAt: version.createdAt || new Date().toISOString()
      };
    })
    .sort((a, b) => b.version - a.version);
}

export function normalizeTemplateLibrary(input: NormalizeTemplateLibraryInput): TemplateLibraryItem[] {
  const templates = input.templates ?? input.seedTemplates;

  return templates.map((template) => {
    const seedTemplate = input.seedTemplates.find((item) => item.id === template.id);
    const templateWithSeed = seedTemplateForTemplate(template, seedTemplate);
    const templateTenantId = templateWithSeed.tenantId ?? input.tenantId;
    const templateVersion = templateWithSeed.version ?? 1;
    const organizationUnitId = resolveTemplateOrganizationUnitId(
      templateWithSeed,
      input.organizationUnits,
      input.fallbackOrganizationUnitId
    );
    const standardIds = Array.from(
      new Set(templateWithSeed.standardIds ?? templateWithSeed.rubric?.standardIds ?? [])
    );
    const currentVersionId =
      templateWithSeed.currentVersionId ??
      input.templateVersionId(templateWithSeed.id, templateVersion);

    return {
      ...templateWithSeed,
      tenantId: templateTenantId,
      version: templateVersion,
      lifecycleStatus:
        templateWithSeed.lifecycleStatus ?? (templateWithSeed.approved ? "published" : "needs_review"),
      governanceStatus:
        templateWithSeed.governanceStatus ?? (templateWithSeed.approved ? "school_safe" : "needs_review"),
      organizationUnitId,
      organizationUnitName:
        templateWithSeed.organizationUnitName ??
        organizationUnitNameFor(input.organizationUnits, organizationUnitId),
      sourceApprovalStatus:
        templateWithSeed.sourceApprovalStatus ??
        input.approvals?.find((approval) => approval.id === templateWithSeed.sourceApprovalId)?.status,
      sourceResourceId: templateWithSeed.sourceResourceId ?? templateWithSeed.resource?.id,
      sourceResourceTitle: templateWithSeed.sourceResourceTitle ?? templateWithSeed.resource?.title,
      standardIds,
      rubric: input.normalizeAssignmentRubric(
        templateWithSeed.rubric,
        templateWithSeed.id,
        templateTenantId,
        standardIds
      ),
      currentVersionId,
      versionHistory: normalizeTemplateVersionHistory(
        templateWithSeed.versionHistory,
        templateWithSeed.id,
        templateTenantId,
        input.normalizeAssignmentRubric
      ),
      changeSummary: templateWithSeed.changeSummary,
      versionCreatedAt: templateWithSeed.versionCreatedAt ?? templateWithSeed.createdAt,
      versionCreatedById: templateWithSeed.versionCreatedById ?? templateWithSeed.createdById,
      versionCreatedByName: templateWithSeed.versionCreatedByName ?? templateWithSeed.createdByName,
      currentVersionApprovalStatus:
        templateWithSeed.currentVersionApprovalStatus ??
        (templateWithSeed.approved ? "approved" : "pending"),
      approvedVersionId:
        templateWithSeed.approvedVersionId ??
        (templateWithSeed.approved ? currentVersionId : undefined),
      approvedVersion:
        templateWithSeed.approvedVersion ??
        (templateWithSeed.approved ? templateVersion : undefined),
      usageCount: templateWithSeed.usageCount ?? 0,
      tags: templateWithSeed.tags ?? [],
      provenanceSummary:
        templateWithSeed.provenanceSummary ??
        (templateWithSeed.sourceApprovalId
          ? `Published from approval ${templateWithSeed.sourceApprovalId}.`
          : "Seeded enterprise template."),
      reviewDueAt:
        templateWithSeed.reviewDueAt ??
        new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString()
    };
  });
}

function seedTemplateForTemplate(
  template: TemplateLibraryItem,
  seedTemplate: TemplateLibraryItem | undefined
): TemplateLibraryItem {
  if (seedTemplate && !template.resource) {
    return {
      ...template,
      title: seedTemplate.title,
      resourceType: seedTemplate.resourceType,
      subject: seedTemplate.subject,
      gradeBand: seedTemplate.gradeBand,
      tags: seedTemplate.tags,
      governanceNote: seedTemplate.governanceNote,
      provenanceSummary: seedTemplate.provenanceSummary,
      sourceResourceId: seedTemplate.sourceResourceId,
      sourceResourceTitle: seedTemplate.sourceResourceTitle,
      resource: seedTemplate.resource,
      standardIds: seedTemplate.standardIds,
      rubric: seedTemplate.rubric,
      versionHistory: seedTemplate.versionHistory,
      currentVersionId: seedTemplate.currentVersionId,
      currentVersionApprovalId: seedTemplate.currentVersionApprovalId,
      currentVersionApprovalStatus: seedTemplate.currentVersionApprovalStatus,
      approvedVersionId: seedTemplate.approvedVersionId,
      approvedVersion: seedTemplate.approvedVersion,
      changeSummary: seedTemplate.changeSummary,
      versionCreatedAt: seedTemplate.versionCreatedAt,
      versionCreatedById: seedTemplate.versionCreatedById,
      versionCreatedByName: seedTemplate.versionCreatedByName
    };
  }

  return {
    ...template,
    resource: template.resource ?? seedTemplate?.resource,
    standardIds: template.standardIds ?? seedTemplate?.standardIds,
    rubric: template.rubric ?? seedTemplate?.rubric,
    versionHistory: template.versionHistory ?? seedTemplate?.versionHistory,
    currentVersionId: template.currentVersionId ?? seedTemplate?.currentVersionId,
    currentVersionApprovalId:
      template.currentVersionApprovalId ?? seedTemplate?.currentVersionApprovalId,
    currentVersionApprovalStatus:
      template.currentVersionApprovalStatus ?? seedTemplate?.currentVersionApprovalStatus,
    approvedVersionId: template.approvedVersionId ?? seedTemplate?.approvedVersionId,
    approvedVersion: template.approvedVersion ?? seedTemplate?.approvedVersion,
    changeSummary: template.changeSummary ?? seedTemplate?.changeSummary,
    versionCreatedAt: template.versionCreatedAt ?? seedTemplate?.versionCreatedAt,
    versionCreatedById: template.versionCreatedById ?? seedTemplate?.versionCreatedById,
    versionCreatedByName: template.versionCreatedByName ?? seedTemplate?.versionCreatedByName
  };
}

function resolveTemplateOrganizationUnitId(
  template: TemplateLibraryItem,
  organizationUnits: OrganizationUnit[],
  fallbackOrganizationUnitId: string | undefined
): string | undefined {
  if (template.organizationUnitId) {
    return template.organizationUnitId;
  }

  if (template.visibility === "district") {
    return organizationUnits.find((unit) => unit.type === "district" && unit.status !== "archived")
      ?.id;
  }

  return fallbackOrganizationUnitId;
}

function organizationUnitNameFor(
  organizationUnits: OrganizationUnit[],
  organizationUnitId: string | undefined
): string | undefined {
  return organizationUnitId
    ? organizationUnits.find((unit) => unit.id === organizationUnitId)?.name
    : undefined;
}
