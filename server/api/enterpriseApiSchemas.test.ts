import { describe, expect, it } from "vitest";
import type { ZodError } from "zod";
import {
  createReportExportSchema,
  createSsoSessionSchema,
  hardenAiSafetyReadinessSchema,
  reviewStudentSubmissionSchema,
  runIdentityProviderDirectorySyncSchema,
  runRosterImportSchema,
  updateEnterpriseIncidentSchema,
  updateLaunchWorkOrderSchema,
  updateRolePermissionsSchema,
  upsertSsoClaimMappingSchema
} from "./enterpriseApiSchemas";

function expectUnrecognizedKey(
  parsed: { error?: ZodError; success: boolean },
  key: string
): void {
  expect(parsed.success).toBe(false);

  if (parsed.success || !parsed.error) {
    return;
  }

  expect(parsed.error.issues).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        code: "unrecognized_keys",
        keys: expect.arrayContaining([key])
      })
    ])
  );
}

describe("enterprise API schema boundary contracts", () => {
  it("keeps base, extended, and session schemas strict at runtime", () => {
    expectUnrecognizedKey(
      createReportExportSchema.safeParse({
        format: "json",
        reportType: "usage_summary",
        tenantId: "tenant_other"
      }),
      "tenantId"
    );

    expectUnrecognizedKey(
      createSsoSessionSchema.safeParse({
        email: "teacher@school.example",
        rawClaims: {
          id_token: "raw-id-token"
        }
      }),
      "rawClaims"
    );

    expect(
      createReportExportSchema.safeParse({
        format: "csv",
        periodEnd: "2026-06-30T00:00:00.000Z",
        periodStart: "2026-06-01T00:00:00.000Z",
        reportType: "audit_activity"
      })
    ).toEqual(
      expect.objectContaining({
        data: {
          format: "csv",
          periodEnd: "2026-06-30T00:00:00.000Z",
          periodStart: "2026-06-01T00:00:00.000Z",
          reportType: "audit_activity"
        },
        success: true
      })
    );
  });

  it("rejects unknown top-level mutation fields instead of silently stripping them", () => {
    const parsed = updateRolePermissionsSchema.safeParse({
      permissions: ["enterprise.read"],
      tenantId: "tenant_other"
    });

    expectUnrecognizedKey(parsed, "tenantId");
  });

  it("rejects unknown nested IdP user fields before directory sync writes", () => {
    const parsed = runIdentityProviderDirectorySyncSchema.safeParse({
      mode: "dry_run",
      providerName: "Google Workspace",
      users: [
        {
          email: "teacher@school.example",
          isAdmin: true,
          status: "active"
        }
      ]
    });

    expectUnrecognizedKey(parsed, "isAdmin");
  });

  it("keeps valid IdP sync payloads accepted after strict boundary hardening", () => {
    const parsed = runIdentityProviderDirectorySyncSchema.safeParse({
      mode: "dry_run",
      providerName: "Google Workspace",
      users: [
        {
          email: "teacher@school.example",
          groups: ["teachers"],
          status: "active"
        }
      ]
    });

    expect(parsed.success).toBe(true);
  });

  it("rejects unknown nested roster import row fields", () => {
    const parsed = runRosterImportSchema.safeParse({
      mode: "dry_run",
      source: "manual",
      teachers: [
        {
          email: "teacher@school.example",
          name: "Teacher One",
          roles: ["teacher"],
          tenantId: "tenant_other"
        }
      ]
    });

    expectUnrecognizedKey(parsed, "tenantId");
  });

  it("rejects unknown nested rubric score fields in review payloads", () => {
    const parsed = reviewStudentSubmissionSchema.safeParse({
      feedback: "Clear work with a small correction.",
      maxScore: 100,
      returnToStudent: true,
      rubricScores: [
        {
          criterionId: "criterion_1",
          feedback: "Good evidence.",
          maxScore: 10,
          score: 8
        }
      ],
      score: 90
    });

    expectUnrecognizedKey(parsed, "maxScore");
  });

  it("rejects unsafe SSO claim mapping role assignments at the API boundary", () => {
    for (const assignedRoles of [
      ["owner"],
      ["teacher", "teacher"],
      ["student"]
    ]) {
      const parsed = upsertSsoClaimMappingSchema.safeParse({
        assignedRoles,
        matchType: "group",
        matchValue: "District Admins",
        status: "enabled"
      });

      expect(parsed.success).toBe(false);
    }

    expect(
      upsertSsoClaimMappingSchema.safeParse({
        allowStudentAccess: true,
        assignedRoles: ["student"],
        matchType: "group",
        matchValue: "Students",
        status: "enabled"
      }).success
    ).toBe(true);
  });

  it("rejects blank AI safety review notes while allowing no-op evidence payloads", () => {
    expect(hardenAiSafetyReadinessSchema.safeParse({}).success).toBe(true);

    expect(
      hardenAiSafetyReadinessSchema.safeParse({
        reviewNote: " Reviewed by district AI safety owner. "
      })
    ).toEqual(
      expect.objectContaining({
        data: { reviewNote: "Reviewed by district AI safety owner." },
        success: true
      })
    );

    expect(hardenAiSafetyReadinessSchema.safeParse({ reviewNote: "   " }).success).toBe(false);
  });

  it("rejects no-op incident updates at the API boundary", () => {
    expect(updateEnterpriseIncidentSchema.safeParse({ id: "incident_unit" }).success).toBe(false);
    expect(
      updateEnterpriseIncidentSchema.safeParse({
        id: "incident_unit",
        note: "Reviewed without changing the incident."
      }).success
    ).toBe(false);
    expect(
      updateEnterpriseIncidentSchema.safeParse({
        evidence: "Bridge log attached.",
        id: "incident_unit",
        runbookStepId: "step_ack"
      }).success
    ).toBe(false);
    expect(
      updateEnterpriseIncidentSchema.safeParse({
        id: "incident_unit",
        runbookStepId: "step_ack",
        runbookStepStatus: "completed"
      }).success
    ).toBe(true);
  });

  it("rejects no-op launch work-order updates at the API boundary", () => {
    expect(updateLaunchWorkOrderSchema.safeParse({}).success).toBe(false);
    expect(
      updateLaunchWorkOrderSchema.safeParse({
        note: "Reviewed without changing the work order."
      }).success
    ).toBe(false);
    expect(
      updateLaunchWorkOrderSchema.safeParse({
        ownerName: "Named but no user id"
      }).success
    ).toBe(false);
    expect(
      updateLaunchWorkOrderSchema.safeParse({
        dueAt: " 2026-07-01T00:00:00.000Z ",
        note: "Due date confirmed."
      })
    ).toEqual(
      expect.objectContaining({
        data: {
          dueAt: "2026-07-01T00:00:00.000Z",
          note: "Due date confirmed."
        },
        success: true
      })
    );
  });
});
