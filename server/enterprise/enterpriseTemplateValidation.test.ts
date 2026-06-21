import { describe, expect, it } from "vitest";
import {
  validateCreateTemplateVersionInput,
  validatePublishTemplateInput,
  validateRollbackTemplateVersionInput,
  validateTemplateAssignmentPipelineInput,
  validateUpdateTemplateGovernanceInput,
  validateUseTemplateInput
} from "./enterpriseTemplateValidation";

describe("enterprise template validation", () => {
  it("accepts canonical publication, usage, and governance inputs", () => {
    expect(
      validatePublishTemplateInput({
        approvalId: " approval_unit ",
        gradeBand: " Grade 4-5 ",
        organizationUnitId: " school_unit ",
        title: " Water Cycle Template ",
        visibility: "school"
      })
    ).toEqual({
      approvalId: "approval_unit",
      gradeBand: "Grade 4-5",
      organizationUnitId: "school_unit",
      title: "Water Cycle Template",
      visibility: "school"
    });

    expect(
      validateUseTemplateInput({
        id: " template_unit ",
        useContext: "assignment"
      })
    ).toEqual({
      id: "template_unit",
      useContext: "assignment"
    });

    expect(
      validateUpdateTemplateGovernanceInput({
        governanceNote: " District reviewed ",
        governanceStatus: "needs_review",
        id: " template_unit ",
        lifecycleStatus: "needs_review",
        organizationUnitId: " school_unit ",
        reviewDueAt: " 2026-06-30T00:00:00.000Z ",
        tags: [" science ", " grade-4 "],
        visibility: "district"
      })
    ).toEqual({
      governanceNote: "District reviewed",
      governanceStatus: "needs_review",
      id: "template_unit",
      lifecycleStatus: "needs_review",
      organizationUnitId: "school_unit",
      reviewDueAt: "2026-06-30T00:00:00.000Z",
      tags: ["science", "grade-4"],
      visibility: "district"
    });
  });

  it("accepts canonical version, rollback, and assignment inputs", () => {
    expect(
      validateCreateTemplateVersionInput({
        changeSummary: " Added district pacing guidance ",
        governanceNote: " Needs curriculum lead review ",
        id: " template_unit ",
        reviewDueAt: " 2026-07-01T00:00:00.000Z ",
        tags: [" pacing ", " science "],
        title: " Water Cycle Template v2 "
      })
    ).toEqual({
      changeSummary: "Added district pacing guidance",
      governanceNote: "Needs curriculum lead review",
      id: "template_unit",
      reviewDueAt: "2026-07-01T00:00:00.000Z",
      tags: ["pacing", "science"],
      title: "Water Cycle Template v2"
    });

    expect(
      validateRollbackTemplateVersionInput({
        id: " template_unit ",
        rollbackNote: " Restore reviewed classroom-safe version ",
        versionId: " template_unit_v1 "
      })
    ).toEqual({
      id: "template_unit",
      rollbackNote: "Restore reviewed classroom-safe version",
      versionId: "template_unit_v1"
    });

    expect(
      validateTemplateAssignmentPipelineInput({
        attachRubric: true,
        classroomId: " classroom_unit ",
        dueAt: " 2026-07-05T00:00:00.000Z ",
        lmsIntegrationId: " canvas_unit ",
        publishImmediately: true,
        syncToLms: true,
        templateId: " template_unit ",
        title: " Water cycle assignment "
      })
    ).toEqual({
      attachRubric: true,
      classroomId: "classroom_unit",
      dueAt: "2026-07-05T00:00:00.000Z",
      lmsIntegrationId: "canvas_unit",
      publishImmediately: true,
      syncToLms: true,
      templateId: "template_unit",
      title: "Water cycle assignment"
    });
  });

  it("rejects malformed publication, usage, and governance inputs before template work", () => {
    const malformedAttempts: readonly (readonly [() => unknown, string])[] = [
      [
        () =>
          validatePublishTemplateInput({
            approvalId: "approval_unit",
            gradeBand: "Grade 4-5",
            tenantId: "tenant_spoof",
            title: "Water Cycle Template",
            visibility: "school"
          }),
        "Enterprise template publication input is invalid"
      ],
      [
        () =>
          validatePublishTemplateInput({
            approvalId: "approval/unit",
            gradeBand: "Grade 4-5",
            title: "Water Cycle Template",
            visibility: "school"
          }),
        "Enterprise template publication input is invalid"
      ],
      [
        () =>
          validatePublishTemplateInput({
            approvalId: "approval_unit",
            gradeBand: "Grade 4-5",
            title: "Bad\u0000Template",
            visibility: "school"
          }),
        "Enterprise template publication input is invalid"
      ],
      [
        () =>
          validateUseTemplateInput({
            id: "template_unit",
            useContext: "delete"
          }),
        "Enterprise template usage input is invalid"
      ],
      [
        () => validateUpdateTemplateGovernanceInput({ id: "template_unit" }),
        "Enterprise template governance input is invalid"
      ],
      [
        () =>
          validateUpdateTemplateGovernanceInput({
            governanceNote: "  ",
            id: "template_unit"
          }),
        "Enterprise template governance input is invalid"
      ],
      [
        () =>
          validateUpdateTemplateGovernanceInput({
            governanceNote: "Bad\u0007note",
            governanceStatus: "needs_review",
            id: "template_unit"
          }),
        "Enterprise template governance input is invalid"
      ],
      [
        () =>
          validateUpdateTemplateGovernanceInput({
            id: "template_unit",
            tags: [""]
          }),
        "Enterprise template governance input is invalid"
      ],
      [
        () =>
          validateUpdateTemplateGovernanceInput({
            id: "template_unit",
            reviewDueAt: "not-a-date"
          }),
        "Enterprise template governance input is invalid"
      ]
    ];

    for (const [attempt, message] of malformedAttempts) {
      expect(attempt).toThrow(message);
    }
  });

  it("rejects malformed version, rollback, and assignment inputs", () => {
    const malformedAttempts: readonly (readonly [() => unknown, string])[] = [
      [
        () =>
          validateCreateTemplateVersionInput({
            changeSummary: "",
            id: "template_unit"
          }),
        "Enterprise template version creation input is invalid"
      ],
      [
        () =>
          validateCreateTemplateVersionInput({
            changeSummary: "Bad\u0000summary",
            id: "template_unit"
          }),
        "Enterprise template version creation input is invalid"
      ],
      [
        () =>
          validateCreateTemplateVersionInput({
            changeSummary: "Reviewed update",
            id: "template_unit",
            tags: Array.from({ length: 25 }, (_, index) => `tag-${index}`)
          }),
        "Enterprise template version creation input is invalid"
      ],
      [
        () =>
          validateRollbackTemplateVersionInput({
            id: "template_unit",
            versionId: "template/unit/v1"
          }),
        "Enterprise template rollback input is invalid"
      ],
      [
        () =>
          validateTemplateAssignmentPipelineInput({
            attachRubric: true,
            classroomId: "classroom_unit",
            dueAt: "2026-07-05T00:00:00.000Z",
            lmsIntegrationId: "canvas_unit",
            syncToLms: false,
            templateId: "template_unit"
          }),
        "Enterprise template assignment input is invalid"
      ],
      [
        () =>
          validateTemplateAssignmentPipelineInput({
            attachRubric: true,
            classroomId: "classroom_unit",
            dueAt: "not-a-date",
            templateId: "template_unit"
          }),
        "Enterprise template assignment input is invalid"
      ],
      [
        () =>
          validateTemplateAssignmentPipelineInput({
            attachRubric: "yes",
            classroomId: "classroom_unit",
            dueAt: "2026-07-05T00:00:00.000Z",
            templateId: "template_unit"
          }),
        "Enterprise template assignment input is invalid"
      ],
      [
        () =>
          validateTemplateAssignmentPipelineInput({
            attachRubric: true,
            classroomId: "classroom/unit",
            dueAt: "2026-07-05T00:00:00.000Z",
            templateId: "template_unit"
          }),
        "Enterprise template assignment input is invalid"
      ]
    ];

    for (const [attempt, message] of malformedAttempts) {
      expect(attempt).toThrow(message);
    }
  });
});
