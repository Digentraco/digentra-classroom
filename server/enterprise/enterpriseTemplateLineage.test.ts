import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  Assignment,
  AuditLogEntry,
  ClassroomGroup,
  EnterpriseSnapshot,
  TeacherSeat,
  TemplateLibraryItem,
  TemplateVersionSnapshot
} from "../../src/features/enterprise/types";
import type { GeneratedResource } from "../../src/features/resource-generation/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  buildTemplateLineageReport,
  runTemplateLineageReportWorkflow
} from "./enterpriseTemplateLineage";

const now = new Date("2026-06-15T12:00:00.000Z");

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function resource(overrides: Partial<GeneratedResource> = {}): GeneratedResource {
  return {
    createdAt: "2026-06-12T09:00:00.000Z",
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
    title: "Water Cycle",
    vocabulary: [],
    ...overrides
  };
}

function teacher(overrides: Partial<TeacherSeat> = {}): TeacherSeat {
  return {
    email: "teacher@school.example",
    id: "teacher_unit",
    lastActiveAt: "2026-06-01T00:00:00.000Z",
    name: "Unit Teacher",
    organizationUnitId: "school_unit",
    resourcesCreated: 0,
    roles: ["teacher"],
    status: "active",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function classroom(overrides: Partial<ClassroomGroup> = {}): ClassroomGroup {
  return {
    gradeLevel: "Grade 4",
    id: "classroom_unit",
    name: "Grade 4 Science",
    studentCount: 24,
    subjectFocus: ["science"],
    teacherId: "teacher_unit",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function assignment(overrides: Partial<Assignment> = {}): Assignment {
  return {
    classroomId: "classroom_unit",
    deliveryReadiness: {
      approvalReady: true,
      blockers: [],
      dueDateReady: true,
      lmsReady: true,
      recommendedActions: [],
      resourceReady: true,
      status: "ready",
      studentVisible: true,
      warnings: []
    },
    deliveryStatus: "delivered",
    dueAt: "2026-06-20T00:00:00.000Z",
    id: "assignment_unit",
    resource: resource(),
    resourceType: "worksheet",
    status: "assigned",
    studentCompletionRate: 0,
    studentVisible: true,
    tenantId: "tenant_unit",
    title: "Water cycle worksheet",
    ...overrides
  };
}

function template(overrides: Partial<TemplateLibraryItem> = {}): TemplateLibraryItem {
  return {
    approved: true,
    currentVersionId: "template_unit_v2",
    governanceStatus: "school_safe",
    gradeBand: "Grade 4",
    id: "template_unit",
    lifecycleStatus: "published",
    resourceType: "worksheet",
    subject: "science",
    tags: ["science"],
    tenantId: "tenant_unit",
    title: "Water Cycle Template",
    usageCount: 2,
    version: 2,
    versionCreatedAt: "2026-06-13T00:00:00.000Z",
    visibility: "school",
    ...overrides
  };
}

function version(overrides: Partial<TemplateVersionSnapshot> = {}): TemplateVersionSnapshot {
  return {
    approved: true,
    changeSummary: "Initial version.",
    createdAt: "2026-06-10T00:00:00.000Z",
    gradeBand: "Grade 4",
    governanceStatus: "school_safe",
    id: "template_unit_v1",
    lifecycleStatus: "published",
    resourceType: "worksheet",
    subject: "science",
    tags: ["science"],
    templateId: "template_unit",
    tenantId: "tenant_unit",
    title: "Water Cycle Template",
    version: 1,
    visibility: "school",
    ...overrides
  };
}

function auditEntry(overrides: Partial<AuditLogEntry>): AuditLogEntry {
  return {
    action: "template.assignment.created",
    actorId: "teacher_unit",
    actorName: "Unit Teacher",
    actorRoles: ["teacher"],
    createdAt: "2026-06-14T08:00:00.000Z",
    entityId: "template_unit",
    entityType: "template",
    id: "audit_unit",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function snapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    assignments: [],
    classrooms: [classroom()],
    teachers: [teacher()],
    tenant: {
      ...enterpriseSnapshot.tenant,
      id: "tenant_unit"
    },
    ...overrides
  };
}

const templateVersionId = (templateId: string, templateVersion: number): string =>
  `${templateId}_v${templateVersion}`;

describe("enterprise template lineage", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("builds lineage from assignment fields and template assignment audit metadata", () => {
    const currentTemplate = template({
      versionHistory: [version()]
    });
    const report = buildTemplateLineageReport({
      auditLog: [
        auditEntry({
          createdAt: "2026-06-14T08:00:00.000Z",
          metadata: {
            assignmentId: "assignment_audit",
            templateVersion: 1,
            templateVersionId: "template_unit_v1"
          }
        }),
        auditEntry({
          createdAt: "2026-06-14T09:00:00.000Z",
          entityId: "other_template",
          id: "audit_other",
          metadata: {
            assignmentId: "assignment_other",
            templateVersion: 1,
            templateVersionId: "other_template_v1"
          }
        })
      ],
      captureTemplateVersion: (item, input) => ({
        ...version({
          changeSummary: input.changeSummary,
          createdAt: input.now,
          id: input.id,
          templateId: item.id,
          title: item.title,
          version: input.version
        })
      }),
      snapshot: snapshot({
        assignments: [
          assignment({
            id: "assignment_direct",
            sourceTemplateId: "template_unit",
            sourceTemplateVersion: 2,
            sourceTemplateVersionId: "template_unit_v2",
            title: "Direct lineage assignment"
          }),
          assignment({
            id: "assignment_audit",
            resource: resource({ createdAt: "2026-06-01T00:00:00.000Z" }),
            title: "Audit lineage assignment"
          }),
          assignment({
            id: "assignment_other",
            sourceTemplateId: "other_template",
            title: "Other template assignment"
          })
        ]
      }),
      template: currentTemplate,
      templateVersionId
    });

    expect(report).toMatchObject({
      generatedAt: now.toISOString(),
      latestAssignmentAt: "2026-06-14T08:00:00.000Z",
      rollbackAvailable: true,
      tenantId: "tenant_unit",
      totalAssignments: 2
    });
    expect(report.assignments.map((item) => item.assignmentId)).toEqual([
      "assignment_audit",
      "assignment_direct"
    ]);
    expect(report.assignments[0]).toMatchObject({
      classroomName: "Grade 4 Science",
      sourceTemplateVersion: 1,
      sourceTemplateVersionId: "template_unit_v1",
      teacherName: "Unit Teacher"
    });
    expect(report.assignments[1]).toMatchObject({
      sourceTemplateVersion: 2,
      sourceTemplateVersionId: "template_unit_v2"
    });
    expect(report.versions.map((item) => item.id)).toEqual([
      "template_unit_v2",
      "template_unit_v1"
    ]);
  });

  it("runs template lineage report workflow with tenant and visibility guards", async () => {
    const currentTemplate = template({
      versionHistory: [version()]
    });
    const state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({
        templates: [currentTemplate]
      }),
      updatedAt: now.toISOString()
    };

    const report = await runTemplateLineageReportWorkflow({
      actor: {
        id: "admin_unit",
        name: "Admin Unit",
        tenantId: "tenant_unit",
        roles: ["school_admin"]
      },
      dependencies: {
        assertTenantScoped: (actor, tenantId) => {
          expect(tenantId).toBe(actor.tenantId);
        },
        captureTemplateVersion: (item, input) => ({
          ...version({
            changeSummary: input.changeSummary,
            createdAt: input.now,
            id: input.id,
            templateId: item.id,
            title: item.title,
            version: input.version
          })
        }),
        isTemplateVisibleToActor: () => true,
        loadState: async () => state,
        templateVersionId
      },
      templateId: "template_unit"
    });

    expect(report).toMatchObject({
      template: expect.objectContaining({
        id: "template_unit"
      }),
      tenantId: "tenant_unit"
    });
  });

  it("rejects malformed template lineage ids before state access", async () => {
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => {
      throw new Error("Template lineage must not load state for malformed ids.");
    });

    await expect(
      runTemplateLineageReportWorkflow({
        actor: {
          id: "admin_unit",
          name: "Admin Unit",
          tenantId: "tenant_unit",
          roles: ["school_admin"]
        },
        dependencies: {
          assertTenantScoped: vi.fn(),
          captureTemplateVersion: vi.fn(),
          isTemplateVisibleToActor: vi.fn(),
          loadState,
          templateVersionId
        },
        templateId: "template_unit/../../tenant_escape"
      })
    ).rejects.toMatchObject({
      status: 400
    });

    expect(loadState).not.toHaveBeenCalled();
  });

  it("rejects invisible template lineage reports", async () => {
    const state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot({
        templates: [template()]
      }),
      updatedAt: now.toISOString()
    };

    await expect(
      runTemplateLineageReportWorkflow({
        actor: {
          id: "teacher_unit",
          name: "Teacher Unit",
          tenantId: "tenant_unit",
          roles: ["teacher"]
        },
        dependencies: {
          assertTenantScoped: (actor, tenantId) => {
            expect(tenantId).toBe(actor.tenantId);
          },
          captureTemplateVersion: (item, input) => ({
            ...version({
              changeSummary: input.changeSummary,
              createdAt: input.now,
              id: input.id,
              templateId: item.id,
              title: item.title,
              version: input.version
            })
          }),
          isTemplateVisibleToActor: () => false,
          loadState: async () => state,
          templateVersionId
        },
        templateId: "template_unit"
      })
    ).rejects.toThrow("Template is not visible to this actor.");
  });
});
