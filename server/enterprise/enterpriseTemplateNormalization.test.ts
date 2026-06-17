import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ApprovalRequest,
  AssignmentRubric,
  OrganizationUnit,
  TemplateLibraryItem,
  TemplateVersionSnapshot
} from "../../src/features/enterprise/types";
import type { GeneratedResource } from "../../src/features/resource-generation/types";
import {
  normalizeTemplateLibrary,
  normalizeTemplateVersionHistory
} from "./enterpriseTemplateNormalization";

const now = new Date("2026-06-15T09:00:00.000Z");

function resource(overrides: Partial<GeneratedResource> = {}): GeneratedResource {
  return {
    createdAt: now.toISOString(),
    gradeLevel: "Grade 4",
    id: "resource_unit",
    input: {
      colorMode: "black_white",
      detailLevel: "standard",
      difficulty: "easy",
      gradeLevel: "Grade 4",
      includeAnswerKey: true,
      questionCount: 10,
      resourceType: "worksheet",
      subject: "science",
      topic: "The water cycle",
      visualStyle: "clean"
    },
    questions: [],
    resourceType: "Worksheet",
    sections: [],
    subject: "Science",
    title: "The Water Cycle",
    vocabulary: [],
    ...overrides
  };
}

function organizationUnit(overrides: Partial<OrganizationUnit>): OrganizationUnit {
  return {
    adminUserIds: [],
    createdAt: "2026-06-01T00:00:00.000Z",
    gradeBands: ["Grade 4"],
    id: "school_unit",
    name: "Unit School",
    status: "implementation",
    studentLimit: 500,
    teacherSeatLimit: 30,
    tenantId: "tenant_unit",
    type: "school",
    ...overrides
  };
}

function rubric(overrides: Partial<AssignmentRubric> = {}): AssignmentRubric {
  return {
    assignmentId: "assignment_unit",
    createdAt: "2026-06-01T00:00:00.000Z",
    criteria: [
      {
        description: "Explains the concept clearly.",
        id: "crit_unit",
        label: "Explanation",
        maxScore: 4,
        standardIds: ["std_unit"]
      }
    ],
    id: "rubric_unit",
    standardIds: ["std_unit"],
    tenantId: "tenant_unit",
    title: "Unit Rubric",
    ...overrides
  };
}

function version(overrides: Partial<TemplateVersionSnapshot> = {}): TemplateVersionSnapshot {
  return {
    approved: true,
    changeSummary: "Published template version.",
    createdAt: "2026-06-01T00:00:00.000Z",
    gradeBand: "Grade 4",
    governanceStatus: "school_safe",
    id: "template_unit_v1",
    lifecycleStatus: "published",
    resourceType: "worksheet",
    subject: "science",
    tags: ["science"],
    templateId: "template_unit",
    tenantId: "tenant_unit",
    title: "Template Version",
    version: 1,
    visibility: "school",
    ...overrides
  };
}

function template(overrides: Partial<TemplateLibraryItem> = {}): TemplateLibraryItem {
  return {
    approved: false,
    governanceStatus: "needs_review",
    gradeBand: "Grade 4",
    id: "template_unit",
    lifecycleStatus: "needs_review",
    resourceType: "worksheet",
    subject: "science",
    tags: [],
    tenantId: "tenant_unit",
    title: "Unit Template",
    usageCount: 0,
    version: 1,
    visibility: "school",
    ...overrides
  };
}

function approval(overrides: Partial<ApprovalRequest> = {}): ApprovalRequest {
  return {
    id: "approval_unit",
    requesterName: "Teacher Reviewer",
    resourceType: "worksheet",
    riskFlags: [],
    status: "approved",
    subject: "science",
    submittedAt: "2026-06-12T00:00:00.000Z",
    tenantId: "tenant_unit",
    title: "Approval Unit",
    ...overrides
  };
}

function normalizeRubric(
  inputRubric: AssignmentRubric | undefined,
  assignmentId: string,
  tenantId: string,
  fallbackStandardIds: string[]
): AssignmentRubric | undefined {
  if (!inputRubric) {
    return undefined;
  }

  return {
    ...inputRubric,
    assignmentId,
    standardIds: Array.from(new Set([...inputRubric.standardIds, ...fallbackStandardIds])),
    tenantId: inputRubric.tenantId ?? tenantId
  };
}

const templateVersionId = (templateId: string, templateVersion: number): string =>
  `${templateId}_v${templateVersion}`;

describe("enterprise template normalization", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("backfills seed template fields and normalizes version history", () => {
    const seedTemplate = template({
      approved: true,
      approvedVersion: 3,
      approvedVersionId: "template_seed_v3",
      changeSummary: "Seeded release.",
      currentVersionApprovalStatus: "approved",
      currentVersionId: "template_seed_v3",
      governanceNote: "District approved.",
      id: "template_seed",
      provenanceSummary: "Seed provenance.",
      resource: resource({ id: "resource_seed", title: "Seed Resource" }),
      rubric: rubric({ id: "rubric_seed", standardIds: ["std_seed"] }),
      sourceResourceId: "resource_seed",
      sourceResourceTitle: "Seed Resource",
      standardIds: ["std_seed"],
      tags: ["science", "grade-4"],
      title: "Seeded Water Cycle",
      version: 3,
      versionCreatedAt: "2026-06-10T00:00:00.000Z",
      versionCreatedByName: "Curriculum Lead",
      versionHistory: [
        version({
          changeSummary: "   ",
          createdAt: "",
          id: "template_seed_v1",
          rubric: rubric({ id: "rubric_v1", standardIds: ["std_seed"] }),
          templateId: "old_template_id",
          version: 1
        }),
        version({
          changeSummary: "Current release.",
          id: "template_seed_v3",
          templateId: "template_seed",
          version: 3
        })
      ]
    });
    const staleTemplate = template({
      approved: true,
      id: "template_seed",
      resource: undefined,
      tags: ["local-draft"],
      title: "Local Placeholder",
      version: 3
    });

    const [normalized] = normalizeTemplateLibrary({
      fallbackOrganizationUnitId: "school_unit",
      normalizeAssignmentRubric: normalizeRubric,
      organizationUnits: [organizationUnit({ id: "school_unit", name: "Unit School" })],
      seedTemplates: [seedTemplate],
      templateVersionId,
      templates: [staleTemplate],
      tenantId: "tenant_unit"
    });

    expect(normalized).toMatchObject({
      approvedVersion: 3,
      approvedVersionId: "template_seed_v3",
      currentVersionApprovalStatus: "approved",
      currentVersionId: "template_seed_v3",
      provenanceSummary: "Seed provenance.",
      resource: expect.objectContaining({ id: "resource_seed" }),
      tags: ["science", "grade-4"],
      title: "Seeded Water Cycle",
      versionCreatedByName: "Curriculum Lead"
    });
    expect(normalized.versionHistory?.map((item) => item.version)).toEqual([3, 1]);
    expect(normalized.versionHistory?.[1]).toMatchObject({
      changeSummary: "Version 1 snapshot.",
      createdAt: now.toISOString(),
      rubric: expect.objectContaining({
        assignmentId: "template_seed",
        standardIds: ["std_seed"]
      }),
      templateId: "template_seed"
    });
  });

  it("applies approval, organization unit, rubric, and published-version defaults", () => {
    const expectedReviewDueAt = new Date(
      now.getTime() + 180 * 24 * 60 * 60 * 1000
    ).toISOString();
    const units = [
      organizationUnit({
        id: "district_archived",
        name: "Archived District",
        status: "archived",
        type: "district"
      }),
      organizationUnit({
        id: "district_active",
        name: "Active District",
        type: "district"
      }),
      organizationUnit({
        id: "school_unit",
        name: "Fallback School",
        type: "school"
      })
    ];
    const districtTemplate = template({
      approved: true,
      currentVersionId: undefined,
      governanceStatus: undefined,
      id: "template_custom",
      lifecycleStatus: undefined,
      organizationUnitId: undefined,
      provenanceSummary: undefined,
      resource: resource({ id: "resource_custom", title: "Custom Resource" }),
      reviewDueAt: undefined,
      rubric: rubric({ standardIds: ["std_custom", "std_custom"], tenantId: undefined }),
      sourceApprovalId: "approval_custom",
      standardIds: undefined,
      tags: undefined,
      usageCount: undefined,
      version: 3,
      visibility: "district"
    });
    const schoolTemplate = template({
      id: "template_school",
      organizationUnitId: undefined,
      visibility: "school"
    });

    const normalized = normalizeTemplateLibrary({
      approvals: [approval({ id: "approval_custom", status: "approved" })],
      fallbackOrganizationUnitId: "school_unit",
      normalizeAssignmentRubric: normalizeRubric,
      organizationUnits: units,
      seedTemplates: [],
      templateVersionId,
      templates: [districtTemplate, schoolTemplate],
      tenantId: "tenant_unit"
    });
    const [normalizedDistrict, normalizedSchool] = normalized;

    expect(normalizedDistrict).toMatchObject({
      approvedVersion: 3,
      approvedVersionId: "template_custom_v3",
      currentVersionApprovalStatus: "approved",
      currentVersionId: "template_custom_v3",
      governanceStatus: "school_safe",
      lifecycleStatus: "published",
      organizationUnitId: "district_active",
      organizationUnitName: "Active District",
      provenanceSummary: "Published from approval approval_custom.",
      reviewDueAt: expectedReviewDueAt,
      sourceApprovalStatus: "approved",
      sourceResourceId: "resource_custom",
      sourceResourceTitle: "Custom Resource",
      standardIds: ["std_custom"],
      tags: [],
      usageCount: 0
    });
    expect(normalizedDistrict.rubric).toMatchObject({
      assignmentId: "template_custom",
      standardIds: ["std_custom"],
      tenantId: "tenant_unit"
    });
    expect(normalizedSchool).toMatchObject({
      organizationUnitId: "school_unit",
      organizationUnitName: "Fallback School"
    });
  });

  it("normalizes standalone template version history deterministically", () => {
    const normalized = normalizeTemplateVersionHistory(
      [
        version({ changeSummary: "   ", createdAt: "", id: "template_unit_v1", version: 1 }),
        version({ changeSummary: "Second release.", id: "template_unit_v2", version: 2 })
      ],
      "template_unit",
      "tenant_unit",
      normalizeRubric
    );

    expect(normalized.map((item) => item.version)).toEqual([2, 1]);
    expect(normalized[1]).toMatchObject({
      changeSummary: "Version 1 snapshot.",
      createdAt: now.toISOString(),
      standardIds: []
    });
  });
});
