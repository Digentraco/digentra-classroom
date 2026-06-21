import { describe, expect, it } from "vitest";
import {
  validateUpdateLaunchOperationsPolicyInput,
  validateUpdateSchoolBrandingInput,
  validateUpdateTenantExportPolicyInput,
  validateUpdateTenantPlanInput,
  validateUpdateTenantSecurityInput,
  validateWorkspaceModeInput
} from "./enterpriseTenantSettingsValidation";

describe("enterprise tenant-settings validation", () => {
  it("accepts canonical tenant security policy updates and normalizes email domains", () => {
    expect(
      validateUpdateTenantSecurityInput({
        allowedEmailDomains: [" @SCHOOL.EXAMPLE ", "District.EXAMPLE"],
        allowStudentSelfAccess: false,
        dataRetentionDays: 365,
        defaultTemplateVisibility: "school",
        legalHoldEnabled: true,
        legalHoldReason: " Active investigation ",
        requireApprovalBeforeSharing: true
      })
    ).toEqual({
      allowedEmailDomains: ["school.example", "district.example"],
      allowStudentSelfAccess: false,
      dataRetentionDays: 365,
      defaultTemplateVisibility: "school",
      legalHoldEnabled: true,
      legalHoldReason: "Active investigation",
      requireApprovalBeforeSharing: true
    });
  });

  it("rejects spoofed, unsafe, and retention-breaking tenant security policy inputs", () => {
    for (const input of [
      {
        allowedEmailDomains: ["school.example"],
        allowStudentSelfAccess: false,
        dataRetentionDays: 365,
        defaultTemplateVisibility: "school",
        legalHoldEnabled: false,
        requireApprovalBeforeSharing: true,
        tenantId: "tenant_spoof"
      },
      {
        allowedEmailDomains: ["localhost"],
        allowStudentSelfAccess: false,
        dataRetentionDays: 365,
        defaultTemplateVisibility: "school",
        legalHoldEnabled: false,
        requireApprovalBeforeSharing: true
      },
      {
        allowedEmailDomains: ["school.example"],
        allowStudentSelfAccess: false,
        dataRetentionDays: 29,
        defaultTemplateVisibility: "school",
        legalHoldEnabled: false,
        requireApprovalBeforeSharing: true
      },
      {
        allowedEmailDomains: ["school.example"],
        allowStudentSelfAccess: false,
        dataRetentionDays: 365,
        defaultTemplateVisibility: "district",
        legalHoldEnabled: true,
        legalHoldReason: "",
        requireApprovalBeforeSharing: true
      },
      {
        allowedEmailDomains: ["school.example"],
        allowStudentSelfAccess: false,
        dataRetentionDays: 365,
        defaultTemplateVisibility: "district",
        legalHoldEnabled: true,
        legalHoldReason: "Bad\u0000reason",
        requireApprovalBeforeSharing: true
      }
    ]) {
      expect(() => validateUpdateTenantSecurityInput(input)).toThrow(
        "Enterprise tenant security policy input is invalid"
      );
    }
  });

  it("validates tenant plan and workspace mode updates with canonical billing identity", () => {
    expect(
      validateUpdateTenantPlanInput({
        billingEmail: " BILLING@SCHOOL.EXAMPLE ",
        billingStatus: "active",
        plan: "enterprise",
        renewalAt: "2027-06-21T00:00:00.000Z",
        seatLimit: 1200,
        studentLimit: 45000
      })
    ).toEqual({
      billingEmail: "billing@school.example",
      billingStatus: "active",
      plan: "enterprise",
      renewalAt: "2027-06-21T00:00:00.000Z",
      seatLimit: 1200,
      studentLimit: 45000
    });

    expect(validateWorkspaceModeInput(" school ")).toBe("school");

    for (const [attempt, message] of [
      [
        () =>
          validateUpdateTenantPlanInput({
            billingEmail: "billing@school.example",
            billingStatus: "active",
            plan: "enterprise",
            renewalAt: "not-a-date",
            seatLimit: 1200,
            studentLimit: 45000
          }),
        "Enterprise tenant plan input is invalid"
      ],
      [
        () =>
          validateUpdateTenantPlanInput({
            billingEmail: "billing@school.example",
            billingStatus: "active",
            plan: "enterprise",
            renewalAt: "2027-06-21T00:00:00.000Z",
            seatLimit: 0,
            studentLimit: 45000
          }),
        "Enterprise tenant plan input is invalid"
      ],
      [() => validateWorkspaceModeInput("district_admin"), "Enterprise workspace mode input is invalid"]
    ] as const) {
      expect(attempt).toThrow(message);
    }
  });

  it("validates branding and export policy updates before tenant setting mutation work", () => {
    expect(
      validateUpdateSchoolBrandingInput({
        accentColor: " #ABCDEF ",
        displayName: " Northview District ",
        footerNote: " Review before distribution. ",
        logoUrl: " https://cdn.school.example/logo.png ",
        primaryColor: " #123ABC ",
        secondaryColor: " #F8FAFC "
      })
    ).toEqual({
      accentColor: "#abcdef",
      displayName: "Northview District",
      footerNote: "Review before distribution.",
      logoUrl: "https://cdn.school.example/logo.png",
      primaryColor: "#123abc",
      secondaryColor: "#f8fafc"
    });

    expect(
      validateUpdateTenantExportPolicyInput({
        allowTeacherPdfThemeOverride: false,
        defaultPaperSize: "letter",
        defaultPdfTheme: "low_ink",
        forceSchoolBranding: true,
        includeFooterNote: true,
        includeTeacherReviewNote: true,
        watermarkLabel: " Internal Use "
      })
    ).toEqual({
      allowTeacherPdfThemeOverride: false,
      defaultPaperSize: "letter",
      defaultPdfTheme: "low_ink",
      forceSchoolBranding: true,
      includeFooterNote: true,
      includeTeacherReviewNote: true,
      watermarkLabel: "Internal Use"
    });

    for (const [attempt, message] of [
      [
        () =>
          validateUpdateSchoolBrandingInput({
            displayName: "Northview",
            footerNote: "Review before distribution.",
            primaryColor: "123abc"
          }),
        "Enterprise school branding input is invalid"
      ],
      [
        () =>
          validateUpdateSchoolBrandingInput({
            displayName: "Northview",
            footerNote: "Bad\u0007note",
            primaryColor: "#123abc"
          }),
        "Enterprise school branding input is invalid"
      ],
      [
        () =>
          validateUpdateTenantExportPolicyInput({
            allowTeacherPdfThemeOverride: true,
            defaultPaperSize: "legal",
            defaultPdfTheme: "low_ink",
            forceSchoolBranding: true,
            includeFooterNote: true,
            includeTeacherReviewNote: true
          }),
        "Enterprise tenant export policy input is invalid"
      ]
    ] as const) {
      expect(attempt).toThrow(message);
    }
  });

  it("validates launch operations policy bounds before operational writes", () => {
    expect(
      validateUpdateLaunchOperationsPolicyInput({
        autoReviewEnabled: true,
        dueSoonHours: 24,
        escalateOverdueHours: 72,
        notifyOnDueSoon: true,
        notifyOnOverdue: true
      })
    ).toEqual({
      autoReviewEnabled: true,
      dueSoonHours: 24,
      escalateOverdueHours: 72,
      notifyOnDueSoon: true,
      notifyOnOverdue: true
    });

    for (const input of [
      {
        autoReviewEnabled: true,
        dueSoonHours: 0,
        escalateOverdueHours: 72,
        notifyOnDueSoon: true,
        notifyOnOverdue: true
      },
      {
        autoReviewEnabled: true,
        dueSoonHours: 24,
        escalateOverdueHours: 721,
        notifyOnDueSoon: true,
        notifyOnOverdue: true
      },
      {
        autoReviewEnabled: true,
        dueSoonHours: 24,
        escalateOverdueHours: 72,
        notifyOnDueSoon: true,
        notifyOnOverdue: true,
        tenantId: "tenant_spoof"
      }
    ]) {
      expect(() => validateUpdateLaunchOperationsPolicyInput(input)).toThrow(
        "Enterprise launch operations policy input is invalid"
      );
    }
  });
});
