import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createEnterpriseAssignmentFromTemplate,
  publishEnterpriseTemplate
} from "./enterpriseApiTemplates";
import { resetLocalEnterpriseState } from "./enterpriseApiLocalState";
import { enterpriseSnapshot } from "./mockEnterpriseData";

const mocks = vi.hoisted(() => ({
  enterpriseFetch: vi.fn(),
  enterpriseHeaders: vi.fn(() => ({
    "x-digentra-test": "enterprise"
  }))
}));

vi.mock("@/config/appConfig", () => ({
  API_BASE_URL: "https://api.digentra.example"
}));

vi.mock("./enterpriseApiRuntime", () => ({
  enterpriseFetch: mocks.enterpriseFetch,
  enterpriseHeaders: mocks.enterpriseHeaders
}));

describe("enterprise template API mutations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetLocalEnterpriseState(enterpriseSnapshot);
  });

  it("hydrates snapshot-less Worker template assignment responses for frontend and mobile state", async () => {
    const previousSnapshot = structuredClone(enterpriseSnapshot);
    const existingTemplate = previousSnapshot.templates[0];
    const assignment = {
      ...previousSnapshot.assignments[0],
      id: "assign_worker_api_template_assignment",
      classroomId: previousSnapshot.classrooms[0].id,
      deliveryReadiness: {
        approvalReady: true,
        blockers: [],
        dueDateReady: true,
        lmsReady: true,
        recommendedActions: [],
        resourceReady: true,
        status: "delivered" as const,
        studentVisible: true,
        warnings: []
      },
      deliveryStatus: "delivered" as const,
      dueAt: "2026-07-20T09:00:00.000Z",
      lmsSyncStatus: "synced" as const,
      sourceTemplateId: existingTemplate.id,
      sourceTemplateVersion: existingTemplate.version,
      sourceTemplateVersionId: existingTemplate.currentVersionId,
      status: "assigned" as const,
      studentVisible: true,
      title: "Worker API template assignment"
    };
    const template = {
      ...existingTemplate,
      lastAssignedAt: "2026-06-28T06:45:00.000Z",
      lastAssignedByName: previousSnapshot.user.name,
      lastAssignedClassroomId: assignment.classroomId,
      usageCount: existingTemplate.usageCount + 1
    };

    mocks.enterpriseFetch.mockResolvedValueOnce(
      Response.json({
        result: {
          assignment,
          blockers: [],
          status: "created",
          template,
          warnings: []
        },
        success: true
      })
    );

    const result = await createEnterpriseAssignmentFromTemplate({
      attachRubric: true,
      classroomId: assignment.classroomId,
      dueAt: assignment.dueAt,
      lmsIntegrationId: assignment.lmsIntegrationId,
      publishImmediately: true,
      syncToLms: true,
      templateId: existingTemplate.id,
      title: assignment.title
    });

    expect(mocks.enterpriseFetch).toHaveBeenCalledWith(
      `https://api.digentra.example/api/enterprise/templates/${encodeURIComponent(existingTemplate.id)}/assign`,
      expect.objectContaining({
        headers: {
          "x-digentra-test": "enterprise"
        },
        method: "POST"
      })
    );
    expect(JSON.parse(String(mocks.enterpriseFetch.mock.calls[0]?.[1]?.body))).toMatchObject({
      attachRubric: true,
      classroomId: assignment.classroomId,
      dueAt: assignment.dueAt,
      publishImmediately: true,
      syncToLms: true,
      title: assignment.title
    });
    expect(result.assignment).toEqual(assignment);
    expect(result.template).toEqual(template);
    expect(result.snapshot.assignments[0]).toEqual(assignment);
    expect(result.snapshot.templates.find((candidate) => candidate.id === template.id)).toEqual(template);
  });

  it("hydrates snapshot-less Worker template publish responses for frontend and mobile state", async () => {
    const previousSnapshot = structuredClone(enterpriseSnapshot);
    const existingTemplate = previousSnapshot.templates[0];
    const template = {
      ...existingTemplate,
      approved: true,
      approvedVersion: 1,
      approvedVersionId: "template_worker_publish_v1",
      currentVersionApprovalId: "approval_template_publish_001",
      currentVersionApprovalStatus: "approved" as const,
      currentVersionId: "template_worker_publish_v1",
      id: "template_worker_publish",
      sourceApprovalId: "approval_template_publish_001",
      title: "Worker API published template",
      usageCount: 0,
      version: 1
    };

    mocks.enterpriseFetch.mockResolvedValueOnce(
      Response.json({
        result: {
          template
        },
        success: true
      })
    );

    const result = await publishEnterpriseTemplate({
      approvalId: "approval_template_publish_001",
      gradeBand: template.gradeBand,
      organizationUnitId: template.organizationUnitId,
      title: template.title,
      visibility: template.visibility
    });

    expect(mocks.enterpriseFetch).toHaveBeenCalledWith(
      "https://api.digentra.example/api/enterprise/templates",
      expect.objectContaining({
        headers: {
          "x-digentra-test": "enterprise"
        },
        method: "POST"
      })
    );
    expect(JSON.parse(String(mocks.enterpriseFetch.mock.calls[0]?.[1]?.body))).toEqual({
      approvalId: "approval_template_publish_001",
      gradeBand: template.gradeBand,
      organizationUnitId: template.organizationUnitId,
      title: template.title,
      visibility: template.visibility
    });
    expect(result.templates[0]).toEqual(template);
    expect(result.templates.find((candidate) => candidate.id === existingTemplate.id)).toEqual(existingTemplate);
  });
});
