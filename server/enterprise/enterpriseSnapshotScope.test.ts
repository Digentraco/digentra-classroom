import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseSnapshot,
  IdentityProviderDirectorySyncJob,
  TemplateLibraryItem
} from "../../src/features/enterprise/types";
import {
  resolveScopedOrganizationUnitId,
  scopeEnterpriseSnapshotForActor,
  type EnterpriseSnapshotScopeActor
} from "./enterpriseSnapshotScope";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function testSnapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    ...overrides
  };
}

function template(overrides: Partial<TemplateLibraryItem>): TemplateLibraryItem {
  return {
    ...clone(enterpriseSnapshot.templates[0]),
    id: "template_scope_test",
    title: "Scope Test Template",
    ...overrides
  };
}

function idpJobWithSecret(): IdentityProviderDirectorySyncJob {
  return {
    id: "idp_job_secret",
    tenantId: enterpriseSnapshot.tenant.id,
    providerName: "Okta",
    adapter: "okta_scim",
    enabled: true,
    frequency: "daily",
    mode: "apply",
    status: "scheduled",
    deprovisionMissingUsers: false,
    webhookEnabled: true,
    webhookSecretConfigured: true,
    webhookSecretHash: "hashed-secret",
    webhookSecretPreview: "prev...tail",
    webhookSecret: "raw-secret-value",
    sampleUsers: [],
    updatedAt: "2026-06-15T12:00:00.000Z"
  };
}

describe("enterprise snapshot scoping", () => {
  it("limits student snapshots to student-visible classroom data", () => {
    const actor: EnterpriseSnapshotScopeActor = {
      id: "student_001",
      name: "Maya K.",
      roles: ["student"],
      organizationUnitId: "org_school_northview_elementary"
    };

    const scoped = scopeEnterpriseSnapshotForActor(testSnapshot(), actor);

    expect(scoped.students).toEqual([
      expect.objectContaining({
        id: "student_001",
        classroomId: "class_004"
      })
    ]);
    expect(scoped.assignments.every((assignment) => assignment.studentVisible)).toBe(true);
    expect(scoped.assignments.every((assignment) => assignment.classroomId === "class_004")).toBe(true);
    expect(scoped.studentSubmissions.every((submission) => submission.studentId === "student_001")).toBe(true);
    expect(scoped.idpDirectorySyncJobs).toEqual([]);
    expect(scoped.idpDirectoryEventQueue).toEqual([]);
    expect(scoped.enterpriseIncidents).toEqual([]);
    expect(scoped.templates).toEqual([]);
  });

  it("redacts staff snapshot secrets and keeps template visibility scoped", () => {
    const actor: EnterpriseSnapshotScopeActor = {
      id: "teacher_001",
      name: "Aylin Demir",
      roles: ["teacher"],
      organizationUnitId: "org_school_northview_elementary"
    };
    const snapshot = testSnapshot({
      idpDirectorySyncJobs: [idpJobWithSecret()],
      templates: [
        template({
          id: "template_same_school",
          visibility: "school",
          organizationUnitId: "org_school_northview_elementary"
        }),
        template({
          id: "template_sibling_school",
          visibility: "school",
          organizationUnitId: "org_school_northview_middle"
        }),
        template({
          id: "template_district",
          visibility: "district",
          organizationUnitId: "org_district_northview"
        }),
        template({
          id: "template_own_private",
          visibility: "private",
          createdById: "teacher_001",
          organizationUnitId: "org_school_northview_middle"
        }),
        template({
          id: "template_other_private",
          visibility: "private",
          createdById: "teacher_002",
          organizationUnitId: "org_school_northview_elementary"
        })
      ]
    });

    const scoped = scopeEnterpriseSnapshotForActor(snapshot, actor);
    const visibleTemplateIds = scoped.templates.map((item) => item.id);

    expect(scoped.idpDirectorySyncJobs[0]).toMatchObject({
      id: "idp_job_secret",
      webhookSecretConfigured: true,
      webhookSecretPreview: "prev...tail"
    });
    expect("webhookSecret" in scoped.idpDirectorySyncJobs[0]).toBe(false);
    expect(visibleTemplateIds).toEqual([
      "template_same_school",
      "template_district",
      "template_own_private"
    ]);
  });

  it("allows parent organization scope and rejects sibling organization scope", () => {
    const districtActor: EnterpriseSnapshotScopeActor = {
      id: "district_admin",
      name: "District Admin",
      roles: ["teacher"],
      organizationUnitId: "org_district_northview"
    };
    const schoolActor: EnterpriseSnapshotScopeActor = {
      id: "school_admin",
      name: "School Admin",
      roles: ["teacher"],
      organizationUnitId: "org_school_northview_elementary"
    };
    const snapshot = testSnapshot();

    expect(
      resolveScopedOrganizationUnitId(
        snapshot,
        districtActor,
        "org_school_northview_middle"
      )
    ).toBe("org_school_northview_middle");
    expect(() =>
      resolveScopedOrganizationUnitId(
        snapshot,
        schoolActor,
        "org_school_northview_middle"
      )
    ).toThrow("Actor cannot publish or submit resources for this organization scope.");
  });
});
