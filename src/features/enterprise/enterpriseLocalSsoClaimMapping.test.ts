import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalSsoClaimMappingUpsert } from "./enterpriseLocalSsoClaimMapping";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-16T20:00:00.000Z";

function snapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function auditEntry(
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    id: `audit_${action}_${entityId ?? "none"}`,
    tenantId: enterpriseSnapshot.tenant.id,
    actorId: enterpriseSnapshot.user.id,
    actorName: enterpriseSnapshot.user.name,
    actorRoles: enterpriseSnapshot.user.roles,
    action,
    entityType,
    entityId,
    createdAt: now,
    metadata
  };
}

describe("enterprise local SSO claim mapping upsert", () => {
  it("updates existing group mappings with normalized roles, org unit evidence, and audit metadata", () => {
    const baseSnapshot = snapshot();
    const existing = baseSnapshot.ssoClaimMappings.find(
      (mapping) => mapping.id === "sso_map_group_northview_admins"
    );

    const result = runLocalSsoClaimMappingUpsert({
      input: {
        id: "sso_map_group_northview_admins",
        status: "enabled",
        matchType: "group",
        matchValue: " northview-leads ",
        assignedRoles: ["school_admin", "teacher", "teacher"],
        organizationUnitId: "org_school_northview_middle"
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.mapping).toMatchObject({
      id: "sso_map_group_northview_admins",
      tenantId: enterpriseSnapshot.tenant.id,
      status: "enabled",
      matchType: "group",
      claimKey: "groups",
      matchValue: "northview-leads",
      assignedRoles: ["school_admin", "teacher"],
      organizationUnitId: "org_school_northview_middle",
      organizationUnitName: "Northview Middle School",
      allowStudentAccess: false,
      createdAt: existing?.createdAt,
      updatedAt: now,
      updatedByName: enterpriseSnapshot.user.name
    });
    expect(result.snapshot.ssoClaimMappings[0]).toEqual(result.mapping);
    expect(result.auditLog[0]).toMatchObject({
      action: "sso.claim_mapping.upserted",
      entityType: "sso_claim_mapping",
      entityId: "sso_map_group_northview_admins",
      metadata: {
        status: "enabled",
        matchType: "group",
        matchValue: "northview-leads",
        claimKey: "groups",
        roleCount: 2,
        assignedRoles: "school_admin,teacher",
        organizationUnitId: "org_school_northview_middle"
      }
    });
  });

  it("creates email-domain mappings with normalized domains and generated ids", () => {
    const result = runLocalSsoClaimMappingUpsert({
      input: {
        status: "enabled",
        matchType: "email_domain",
        matchValue: " @Middle.NorthView.EDU ",
        assignedRoles: ["teacher"],
        organizationUnitId: "org_school_northview_middle"
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      mappingId: "sso_map_middle_domain",
      createAuditLogEntry: auditEntry
    });

    expect(result.mapping).toMatchObject({
      id: "sso_map_middle_domain",
      matchType: "email_domain",
      claimKey: undefined,
      matchValue: "middle.northview.edu",
      assignedRoles: ["teacher"],
      createdAt: now,
      updatedAt: now
    });
  });

  it("rejects invalid organization units, blank matches, missing claim keys, and unsafe roles", () => {
    expect(() =>
      runLocalSsoClaimMappingUpsert({
        input: {
          status: "enabled",
          matchType: "email_domain",
          matchValue: "northview.edu",
          assignedRoles: ["teacher"],
          organizationUnitId: "missing_org"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("SSO mapping organization unit was not found.");

    expect(() =>
      runLocalSsoClaimMappingUpsert({
        input: {
          status: "enabled",
          matchType: "email_domain",
          matchValue: "   ",
          assignedRoles: ["teacher"]
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("SSO claim mapping match value is required.");

    expect(() =>
      runLocalSsoClaimMappingUpsert({
        input: {
          status: "enabled",
          matchType: "claim",
          matchValue: "department-admin",
          assignedRoles: ["teacher"]
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("A claim key is required for claim SSO mappings.");

    expect(() =>
      runLocalSsoClaimMappingUpsert({
        input: {
          status: "enabled",
          matchType: "group",
          matchValue: "students",
          assignedRoles: ["student"]
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
  });
});
