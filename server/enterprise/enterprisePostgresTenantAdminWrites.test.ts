import { describe, expect, it } from "vitest";
import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";
import { buildTenantAdminSettingsPatch } from "./enterprisePostgresTenantAdminWrites";

describe("buildTenantAdminSettingsPatch", () => {
  it("keeps tenant admin settings together for PostgreSQL mirroring", () => {
    const snapshot = {
      branding: {
        displayName: "Northview",
        footerNote: "For classroom use",
        primaryColor: "#123456"
      },
      exportPolicy: {
        allowTeacherPdfThemeOverride: false,
        defaultPaperSize: "letter",
        defaultPdfTheme: "clean",
        forceSchoolBranding: true,
        includeFooterNote: true,
        includeTeacherReviewNote: true,
        updatedAt: "2026-06-17T00:00:00.000Z"
      },
      launchOperationsPolicy: {
        autoReviewEnabled: true,
        dueSoonHours: 24,
        escalateOverdueHours: 48,
        notifyOnDueSoon: true,
        notifyOnOverdue: true
      },
      securityPolicy: {
        allowedEmailDomains: ["northview.edu"],
        auditLogRetentionDays: 2555,
        blockedPromptTerms: ["secret"],
        dataExportRequiresApproval: true,
        defaultTemplateVisibility: "school",
        maxSessionHours: 8,
        requireApprovalForHighRisk: true,
        requireSsoForAdmins: true,
        studentDataRegion: "us",
        updatedAt: "2026-06-17T00:00:00.000Z"
      },
      sso: {
        enforcedForStaff: true,
        enforcedForStudents: false,
        provider: "Google Workspace",
        status: "connected"
      },
      tenant: {
        billingEmail: "billing@northview.edu",
        billingStatus: "active",
        contractStartAt: "2026-01-01T00:00:00.000Z",
        dataRegion: "us",
        id: "tenant_northview",
        name: "Northview",
        plan: "enterprise",
        primaryDomain: "northview.edu",
        renewalAt: "2027-01-01T00:00:00.000Z",
        seatLimit: 50,
        status: "active",
        studentLimit: 1000
      }
    } as unknown as EnterpriseSnapshot;

    expect(buildTenantAdminSettingsPatch(snapshot)).toMatchObject({
      billingEmail: "billing@northview.edu",
      branding: snapshot.branding,
      exportPolicy: snapshot.exportPolicy,
      primaryDomain: "northview.edu",
      securityPolicy: snapshot.securityPolicy,
      seatLimit: 50,
      sso: snapshot.sso,
      studentLimit: 1000
    });
  });
});
