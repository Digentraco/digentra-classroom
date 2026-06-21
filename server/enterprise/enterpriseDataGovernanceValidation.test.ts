import { describe, expect, it } from "vitest";
import {
  validateCreateDataExportRequestInput,
  validateCreateDataSubjectRequestInput,
  validateHardenEnterpriseDataGovernanceInput,
  validateRunDataRetentionInput,
  validateUpdateDataSubjectRequestInput
} from "./enterpriseDataGovernanceValidation";

describe("enterprise data governance validation", () => {
  it("accepts canonical export, retention, subject-request, and readiness inputs", () => {
    expect(
      validateCreateDataExportRequestInput({
        format: "csv",
        organizationUnitId: " school_unit ",
        scope: "students"
      })
    ).toEqual({
      format: "csv",
      organizationUnitId: "school_unit",
      scope: "students"
    });

    expect(validateRunDataRetentionInput({ mode: "dry_run" })).toEqual({
      mode: "dry_run"
    });

    expect(
      validateCreateDataSubjectRequestInput({
        reason: " Parent requested a FERPA export. ",
        requesterName: " Parent Reviewer ",
        requestType: "export",
        studentId: " student_unit "
      })
    ).toEqual({
      reason: "Parent requested a FERPA export.",
      requesterName: "Parent Reviewer",
      requestType: "export",
      studentId: "student_unit"
    });

    expect(
      validateUpdateDataSubjectRequestInput({
        id: " dsr_unit ",
        status: "fulfilled"
      })
    ).toEqual({
      id: "dsr_unit",
      status: "fulfilled"
    });

    expect(
      validateHardenEnterpriseDataGovernanceInput({
        subjectRequestStatus: "rejected"
      })
    ).toEqual({
      subjectRequestStatus: "rejected"
    });
  });

  it("rejects malformed export and retention requests before data-governance work", () => {
    const malformedAttempts: readonly (readonly [() => unknown, string])[] = [
      [
        () =>
          validateCreateDataExportRequestInput({
            format: "json",
            scope: "audit",
            studentId: "student_unit"
          }),
        "Enterprise data export request input is invalid"
      ],
      [
        () =>
          validateCreateDataExportRequestInput({
            format: "json",
            organizationUnitId: "school_unit",
            scope: "resources"
          }),
        "Enterprise data export request input is invalid"
      ],
      [
        () =>
          validateCreateDataExportRequestInput({
            format: "json",
            organizationUnitId: "school_unit",
            scope: "students",
            studentId: "student_unit"
          }),
        "Enterprise data export request input is invalid"
      ],
      [
        () =>
          validateCreateDataExportRequestInput({
            format: "pdf",
            scope: "tenant"
          }),
        "Enterprise data export request input is invalid"
      ],
      [
        () =>
          validateCreateDataExportRequestInput({
            format: "json",
            scope: "tenant",
            tenantId: "tenant_spoof"
          }),
        "Enterprise data export request input is invalid"
      ],
      [
        () => validateRunDataRetentionInput({ mode: "delete" }),
        "Enterprise data retention request input is invalid"
      ]
    ];

    for (const [attempt, message] of malformedAttempts) {
      expect(attempt).toThrow(message);
    }
  });

  it("rejects malformed data-subject and readiness requests", () => {
    const malformedAttempts: readonly (readonly [() => unknown, string])[] = [
      [
        () =>
          validateCreateDataSubjectRequestInput({
            requesterName: "Parent Reviewer",
            requestType: "export",
            studentId: "student/unit"
          }),
        "Enterprise data subject request creation input is invalid"
      ],
      [
        () =>
          validateCreateDataSubjectRequestInput({
            requesterName: "Bad\u0007Parent",
            requestType: "export",
            studentId: "student_unit"
          }),
        "Enterprise data subject request creation input is invalid"
      ],
      [
        () =>
          validateCreateDataSubjectRequestInput({
            requestType: "delete_now",
            requesterName: "Parent Reviewer",
            studentId: "student_unit"
          }),
        "Enterprise data subject request creation input is invalid"
      ],
      [
        () =>
          validateUpdateDataSubjectRequestInput({
            id: "dsr/unit",
            status: "fulfilled"
          }),
        "Enterprise data subject request status input is invalid"
      ],
      [
        () =>
          validateUpdateDataSubjectRequestInput({
            id: "dsr_unit",
            resolvedByName: "Injected Resolver",
            status: "fulfilled"
          }),
        "Enterprise data subject request status input is invalid"
      ],
      [
        () =>
          validateUpdateDataSubjectRequestInput({
            id: "dsr_unit",
            status: "deleted"
          }),
        "Enterprise data subject request status input is invalid"
      ],
      [
        () => validateHardenEnterpriseDataGovernanceInput({}),
        "Enterprise data governance readiness input is invalid"
      ],
      [
        () =>
          validateHardenEnterpriseDataGovernanceInput({
            subjectRequestStatus: "open"
          }),
        "Enterprise data governance readiness input is invalid"
      ],
      [
        () =>
          validateHardenEnterpriseDataGovernanceInput({
            subjectRequestStatus: "fulfilled",
            tenantId: "tenant_spoof"
          }),
        "Enterprise data governance readiness input is invalid"
      ]
    ];

    for (const [attempt, message] of malformedAttempts) {
      expect(attempt).toThrow(message);
    }
  });
});
