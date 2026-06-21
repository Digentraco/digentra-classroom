import { describe, expect, it } from "vitest";
import type {
  GeneratedResource,
  ResourceInput
} from "../../src/features/resource-generation/types";
import {
  validateCreateApprovalRequestInput,
  validateUpdateApprovalStatusInput
} from "./enterpriseApprovalValidation";

function resourceInput(overrides: Partial<ResourceInput> = {}): ResourceInput {
  return {
    colorMode: "black_white",
    detailLevel: "standard",
    difficulty: "easy",
    gradeLevel: " Grade 4 ",
    includeAnswerKey: true,
    questionCount: 10,
    resourceType: "worksheet",
    subject: "science",
    topic: " The water cycle ",
    visualStyle: "clean",
    ...overrides
  };
}

function generatedResource(overrides: Partial<GeneratedResource> = {}): GeneratedResource {
  return {
    answerKey: [],
    createdAt: "2026-06-21T00:00:00.000Z",
    gradeLevel: " Grade 4 ",
    id: " resource_unit ",
    input: resourceInput(),
    questions: [],
    resourceType: " Worksheet ",
    sections: [
      {
        body: "Explain evaporation, condensation, and precipitation.",
        heading: "Investigation",
        items: ["Observe", "Explain"]
      }
    ],
    subject: " Science ",
    title: " Water Cycle ",
    vocabulary: [],
    ...overrides
  };
}

describe("enterprise approval validation", () => {
  it("accepts canonical resource approval and status inputs", () => {
    expect(
      validateCreateApprovalRequestInput({
        organizationUnitId: " org_unit ",
        requestType: "resource",
        resource: generatedResource(),
        resourceType: "worksheet",
        reviewerNote: " Review grade alignment ",
        riskFlags: [" copyright ", " ai_safety "],
        subject: "science",
        title: " Water cycle approval "
      })
    ).toMatchObject({
      organizationUnitId: "org_unit",
      requestType: "resource",
      resource: {
        createdAt: "2026-06-21T00:00:00.000Z",
        gradeLevel: "Grade 4",
        id: "resource_unit",
        input: {
          gradeLevel: "Grade 4",
          topic: "The water cycle"
        },
        resourceType: "Worksheet",
        subject: "Science",
        title: "Water Cycle"
      },
      resourceType: "worksheet",
      reviewerNote: "Review grade alignment",
      riskFlags: ["copyright", "ai_safety"],
      subject: "science",
      title: "Water cycle approval"
    });

    expect(
      validateUpdateApprovalStatusInput({
        approvalId: " approval_unit ",
        status: "changes_requested"
      })
    ).toEqual({
      approvalId: "approval_unit",
      status: "changes_requested"
    });
  });

  it("accepts template-version approval only when template fields are present", () => {
    expect(
      validateCreateApprovalRequestInput({
        requestType: "template_version",
        resource: generatedResource(),
        resourceType: "worksheet",
        subject: "science",
        templateId: " template_unit ",
        templateTitle: " Water Cycle Template ",
        templateVersion: 2,
        templateVersionId: " template_unit_v2 ",
        title: " Template version approval "
      })
    ).toMatchObject({
      requestType: "template_version",
      templateId: "template_unit",
      templateTitle: "Water Cycle Template",
      templateVersion: 2,
      templateVersionId: "template_unit_v2",
      title: "Template version approval"
    });
  });

  it("rejects malformed approval submission inputs before workflow work", () => {
    const malformedAttempts: readonly (readonly [() => unknown, string])[] = [
      [
        () =>
          validateCreateApprovalRequestInput({
            requestType: "resource",
            resource: generatedResource(),
            resourceType: "worksheet",
            subject: "science",
            tenantId: "tenant_spoof",
            title: "Water cycle approval"
          }),
        "Enterprise approval submission input is invalid"
      ],
      [
        () =>
          validateCreateApprovalRequestInput({
            organizationUnitId: "org/unit",
            requestType: "resource",
            resource: generatedResource(),
            resourceType: "worksheet",
            subject: "science",
            title: "Water cycle approval"
          }),
        "Enterprise approval submission input is invalid"
      ],
      [
        () =>
          validateCreateApprovalRequestInput({
            requestType: "resource",
            resource: {
              ...generatedResource(),
              tenantId: "tenant_spoof"
            },
            resourceType: "worksheet",
            subject: "science",
            title: "Water cycle approval"
          }),
        "Enterprise approval submission input is invalid"
      ],
      [
        () =>
          validateCreateApprovalRequestInput({
            requestType: "resource",
            resource: generatedResource({
              input: resourceInput({ topic: "Bad\u0000topic" })
            }),
            resourceType: "worksheet",
            subject: "science",
            title: "Water cycle approval"
          }),
        "Enterprise approval submission input is invalid"
      ],
      [
        () =>
          validateCreateApprovalRequestInput({
            requestType: "resource",
            resource: generatedResource({
              input: {
                ...resourceInput(),
                tenantId: "tenant_spoof"
              } as never
            }),
            resourceType: "worksheet",
            subject: "science",
            title: "Water cycle approval"
          }),
        "Enterprise approval submission input is invalid"
      ],
      [
        () =>
          validateCreateApprovalRequestInput({
            requestType: "resource",
            resource: generatedResource({
              createdAt: "not-a-date"
            }),
            resourceType: "worksheet",
            subject: "science",
            title: "Water cycle approval"
          }),
        "Enterprise approval submission input is invalid"
      ],
      [
        () =>
          validateCreateApprovalRequestInput({
            requestType: "template_version",
            resource: generatedResource(),
            resourceType: "worksheet",
            subject: "science",
            templateId: "template_unit",
            templateVersion: 2,
            title: "Template version approval"
          }),
        "Enterprise approval submission input is invalid"
      ],
      [
        () =>
          validateCreateApprovalRequestInput({
            requestType: "resource",
            resource: generatedResource(),
            resourceType: "worksheet",
            reviewerNote: "Bad\u0007note",
            subject: "science",
            title: "Water cycle approval"
          }),
        "Enterprise approval submission input is invalid"
      ]
    ];

    for (const [attempt, message] of malformedAttempts) {
      expect(attempt).toThrow(message);
    }
  });

  it("rejects malformed approval status inputs", () => {
    const malformedAttempts: readonly (readonly [() => unknown, string])[] = [
      [
        () =>
          validateUpdateApprovalStatusInput({
            approvalId: "approval/unit",
            status: "approved"
          }),
        "Enterprise approval status input is invalid"
      ],
      [
        () =>
          validateUpdateApprovalStatusInput({
            approvalId: "approval_unit",
            status: "deleted"
          }),
        "Enterprise approval status input is invalid"
      ],
      [
        () =>
          validateUpdateApprovalStatusInput({
            approvalId: "approval_unit",
            status: "approved",
            tenantId: "tenant_spoof"
          }),
        "Enterprise approval status input is invalid"
      ]
    ];

    for (const [attempt, message] of malformedAttempts) {
      expect(attempt).toThrow(message);
    }
  });
});
