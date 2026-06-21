import { describe, expect, it } from "vitest";
import {
  validateCreateCurriculumStandardInput,
  validateCreateRiskRemediationPlanInput,
  validateEnterpriseOperationsActor,
  validateUpdateAdminNotificationInput,
  validateUpdateCurriculumStandardInput,
  validateUpdateCustomerSuccessMilestoneInput,
  validateUpdateImplementationChecklistItemInput,
  validateUpdateRosterImportIssueInput
} from "./enterpriseOperationsValidation";

describe("enterprise operations validation", () => {
  it("accepts canonical actor and curriculum-standard inputs", () => {
    expect(
      validateEnterpriseOperationsActor({
        id: " owner_unit ",
        name: " Launch Owner ",
        tenantId: " tenant_unit "
      })
    ).toEqual({
      id: "owner_unit",
      name: "Launch Owner",
      tenantId: "tenant_unit"
    });

    expect(
      validateCreateCurriculumStandardInput({
        code: " SCI-4-01 ",
        description: " Explain water-cycle energy transfer. ",
        gradeBand: " Grade 4 ",
        strand: " Earth systems ",
        subject: "science"
      })
    ).toEqual({
      code: "SCI-4-01",
      description: "Explain water-cycle energy transfer.",
      gradeBand: "Grade 4",
      strand: "Earth systems",
      subject: "science"
    });

    expect(
      validateUpdateCurriculumStandardInput({
        code: " SCI-4-01 ",
        description: " Explain water-cycle energy transfer. ",
        gradeBand: " Grade 4 ",
        id: " standard_unit ",
        subject: "science"
      })
    ).toEqual({
      code: "SCI-4-01",
      description: "Explain water-cycle energy transfer.",
      gradeBand: "Grade 4",
      id: "standard_unit",
      subject: "science"
    });
  });

  it("accepts canonical operational status and risk-remediation inputs", () => {
    expect(
      validateUpdateCustomerSuccessMilestoneInput({
        id: " milestone_unit ",
        note: " District onboarding completed ",
        status: "completed"
      })
    ).toEqual({
      id: "milestone_unit",
      note: "District onboarding completed",
      status: "completed"
    });

    expect(
      validateUpdateImplementationChecklistItemInput({
        blockerNote: " Waiting for SIS owner ",
        id: " checklist_unit ",
        status: "blocked"
      })
    ).toEqual({
      blockerNote: "Waiting for SIS owner",
      id: "checklist_unit",
      status: "blocked"
    });

    expect(
      validateUpdateRosterImportIssueInput({
        id: " issue_unit ",
        resolutionNote: " Duplicate roster row ignored ",
        status: "ignored"
      })
    ).toEqual({
      id: "issue_unit",
      resolutionNote: "Duplicate roster row ignored",
      status: "ignored"
    });

    expect(
      validateUpdateAdminNotificationInput({
        id: " notification_unit ",
        status: "resolved"
      })
    ).toEqual({
      id: "notification_unit",
      status: "resolved"
    });

    expect(
      validateCreateRiskRemediationPlanInput({
        includeWatchItems: true,
        note: " Prioritize launch blockers ",
        notifyOwners: true,
        riskIds: [" risk_critical ", " risk_watch "]
      })
    ).toEqual({
      includeWatchItems: true,
      note: "Prioritize launch blockers",
      notifyOwners: true,
      riskIds: ["risk_critical", "risk_watch"]
    });
  });

  it("rejects malformed actors and curriculum-standard inputs before operations work", () => {
    const malformedAttempts: readonly (readonly [() => unknown, string])[] = [
      [
        () =>
          validateEnterpriseOperationsActor({
            id: "owner_unit",
            name: "Launch Owner",
            role: "owner",
            tenantId: "tenant_unit"
          }),
        "Enterprise operations actor is invalid"
      ],
      [
        () =>
          validateEnterpriseOperationsActor({
            id: "owner/unit",
            name: "Launch Owner",
            tenantId: "tenant_unit"
          }),
        "Enterprise operations actor is invalid"
      ],
      [
        () =>
          validateEnterpriseOperationsActor({
            id: "owner_unit",
            name: "Bad\u0000Owner",
            tenantId: "tenant_unit"
          }),
        "Enterprise operations actor is invalid"
      ],
      [
        () =>
          validateCreateCurriculumStandardInput({
            code: "SCI/4/01",
            description: "Explain water-cycle energy transfer.",
            gradeBand: "Grade 4",
            subject: "science"
          }),
        "Enterprise curriculum standard input is invalid"
      ],
      [
        () =>
          validateCreateCurriculumStandardInput({
            code: "SCI-4-01",
            description: "Bad\u0007description",
            gradeBand: "Grade 4",
            subject: "science"
          }),
        "Enterprise curriculum standard input is invalid"
      ],
      [
        () =>
          validateUpdateCurriculumStandardInput({
            code: "SCI-4-01",
            description: "Explain water-cycle energy transfer.",
            gradeBand: "Grade 4",
            id: "standard_unit",
            subject: "science",
            tenantId: "tenant_spoof"
          }),
        "Enterprise curriculum standard update input is invalid"
      ]
    ];

    for (const [attempt, message] of malformedAttempts) {
      expect(attempt).toThrow(message);
    }
  });

  it("rejects malformed operational status and risk-remediation inputs", () => {
    const malformedAttempts: readonly (readonly [() => unknown, string])[] = [
      [
        () =>
          validateUpdateCustomerSuccessMilestoneInput({
            id: "milestone_unit",
            note: "Bad\u0000note",
            status: "blocked"
          }),
        "Enterprise customer success milestone input is invalid"
      ],
      [
        () =>
          validateUpdateImplementationChecklistItemInput({
            id: "checklist_unit",
            status: "skipped"
          }),
        "Enterprise implementation checklist input is invalid"
      ],
      [
        () =>
          validateUpdateRosterImportIssueInput({
            id: "issue_unit",
            status: "open"
          }),
        "Enterprise roster import issue input is invalid"
      ],
      [
        () =>
          validateUpdateAdminNotificationInput({
            id: "notification_unit",
            status: "unread"
          }),
        "Enterprise admin notification input is invalid"
      ],
      [
        () =>
          validateCreateRiskRemediationPlanInput({
            riskIds: ["risk_unit", "risk_unit"]
          }),
        "Enterprise risk remediation plan input is invalid"
      ],
      [
        () =>
          validateCreateRiskRemediationPlanInput({
            notifyOwners: "yes",
            riskIds: ["risk_unit"]
          }),
        "Enterprise risk remediation plan input is invalid"
      ],
      [
        () =>
          validateCreateRiskRemediationPlanInput({
            note: "Bad\u0007note",
            riskIds: ["risk_unit"]
          }),
        "Enterprise risk remediation plan input is invalid"
      ],
      [
        () =>
          validateCreateRiskRemediationPlanInput({
            riskIds: Array.from({ length: 101 }, (_, index) => `risk_${index}`)
          }),
        "Enterprise risk remediation plan input is invalid"
      ],
      [
        () =>
          validateCreateRiskRemediationPlanInput({
            riskIds: ["risk/unit"]
          }),
        "Enterprise risk remediation plan input is invalid"
      ]
    ];

    for (const [attempt, message] of malformedAttempts) {
      expect(attempt).toThrow(message);
    }
  });
});
