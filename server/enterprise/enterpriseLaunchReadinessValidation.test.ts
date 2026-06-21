import { describe, expect, it } from "vitest";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  validateActivateTenantLaunchInput,
  validateAdoptionReadinessWorkflowNote,
  validateHardenEnterpriseAdoptionReadinessInput,
  validateHardenEnterpriseLaunchApprovalInput,
  validateHardenEnterpriseLaunchReadinessInput,
  validateHardenEnterpriseRenewalReadinessInput,
  validateRenewalReadinessWorkflowNote,
  validateSignOffTenantLaunchInput
} from "./enterpriseLaunchReadinessValidation";

describe("enterprise launch readiness validation", () => {
  it("normalizes launch sign-off, activation, and hardening boundary inputs", () => {
    expect(
      validateSignOffTenantLaunchInput({
        acknowledgeCriticalRisks: true,
        acknowledgeWarnings: true,
        note: " District owner approved. "
      })
    ).toEqual({
      acknowledgeCriticalRisks: true,
      acknowledgeWarnings: true,
      note: "District owner approved."
    });

    expect(validateActivateTenantLaunchInput(undefined)).toEqual({});

    expect(
      validateHardenEnterpriseLaunchReadinessInput({
        activateBilling: false,
        note: " Evidence attached. "
      })
    ).toEqual({
      activateBilling: false,
      note: "Evidence attached."
    });

    expect(
      validateHardenEnterpriseLaunchApprovalInput({
        acknowledgeCriticalRisks: true,
        acknowledgeWarnings: true,
        activateBilling: true,
        note: " Approved for production. "
      })
    ).toEqual({
      acknowledgeCriticalRisks: true,
      acknowledgeWarnings: true,
      activateBilling: true,
      note: "Approved for production."
    });
  });

  it("normalizes adoption and renewal readiness hardening inputs", () => {
    expect(
      validateHardenEnterpriseAdoptionReadinessInput({
        completeTeacherEnablement: true,
        lmsIntegrationId: " lms_primary ",
        note: " Teachers enabled. ",
        publishAssignments: true,
        syncAssignmentsToLms: false
      })
    ).toEqual({
      completeTeacherEnablement: true,
      lmsIntegrationId: "lms_primary",
      note: "Teachers enabled.",
      publishAssignments: true,
      syncAssignmentsToLms: false
    });

    expect(
      validateHardenEnterpriseRenewalReadinessInput({
        completeOpenWorkOrders: false,
        exportFormat: "csv",
        lmsIntegrationId: " lms_primary ",
        note: " Renewal packet ready. "
      })
    ).toEqual({
      completeOpenWorkOrders: false,
      exportFormat: "csv",
      lmsIntegrationId: "lms_primary",
      note: "Renewal packet ready."
    });
  });

  it("rejects malformed launch readiness boundaries before workflow state access", () => {
    for (const [attempt, message] of [
      [
        () =>
          validateSignOffTenantLaunchInput({
            acknowledgeWarnings: true,
            tenantId: "tenant_spoof"
          }),
        "Enterprise launch sign-off input is invalid"
      ],
      [
        () =>
          validateHardenEnterpriseLaunchReadinessInput({
            activateBilling: true,
            note: "Unsafe\u0000note"
          }),
        "Enterprise launch readiness hardening input is invalid"
      ],
      [
        () =>
          validateHardenEnterpriseLaunchApprovalInput({
            acknowledgeCriticalRisks: "yes",
            acknowledgeWarnings: true
          }),
        "Enterprise launch approval hardening input is invalid"
      ],
      [
        () =>
          validateHardenEnterpriseAdoptionReadinessInput({
            lmsIntegrationId: "lms/id"
          }),
        "Enterprise adoption readiness hardening input is invalid"
      ],
      [
        () =>
          validateHardenEnterpriseRenewalReadinessInput({
            exportFormat: "xlsx"
          }),
        "Enterprise renewal readiness hardening input is invalid"
      ]
    ] as const) {
      expect(attempt).toThrow(EnterpriseRepositoryError);
      expect(attempt).toThrow(message);
    }
  });

  it("validates adoption and renewal workflow notes directly", () => {
    expect(validateAdoptionReadinessWorkflowNote(" Adoption complete. ")).toBe(
      "Adoption complete."
    );
    expect(validateRenewalReadinessWorkflowNote(" Renewal evidence ready. ")).toBe(
      "Renewal evidence ready."
    );

    for (const [attempt, message] of [
      [
        () => validateAdoptionReadinessWorkflowNote("Unsafe\u0000note"),
        "Enterprise adoption readiness note input is invalid"
      ],
      [
        () => validateRenewalReadinessWorkflowNote("x".repeat(801)),
        "Enterprise renewal readiness note input is invalid"
      ]
    ] as const) {
      expect(attempt).toThrow(EnterpriseRepositoryError);
      expect(attempt).toThrow(message);
    }
  });
});
