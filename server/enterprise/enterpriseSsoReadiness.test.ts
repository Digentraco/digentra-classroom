import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  SsoClaimMapping
} from "../../src/features/enterprise/types";
import {
  applyEnterpriseSsoReadinessHardening,
  buildEnterpriseSsoReadinessSummary,
  findSsoReadinessOrganizationUnit,
  runEnterpriseSsoReadinessHardeningWorkflow,
  ssoReadinessMappingNeedsUpdate
} from "./enterpriseSsoReadiness";
import { buildEnterpriseProcurementReadinessPacket } from "./enterpriseEvidenceBuilders";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function snapshotFixture(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    ...overrides
  };
}

function auditEntry(
  id: string,
  overrides: Partial<AuditLogEntry> = {}
): AuditLogEntry {
  return {
    id,
    tenantId: enterpriseSnapshot.tenant.id,
    requestId: id,
    actorId: "user_001",
    actorName: "Unit Test Admin",
    actorRoles: ["owner"],
    action: "session.created",
    entityType: "session",
    entityId: `session_${id}`,
    createdAt: "2026-06-14T00:00:00.000Z",
    ...overrides
  };
}

function mapping(overrides: Partial<SsoClaimMapping> = {}): SsoClaimMapping {
  return {
    id: "sso_map_unit",
    tenantId: enterpriseSnapshot.tenant.id,
    status: "enabled",
    matchType: "email_domain",
    matchValue: "northview.edu",
    assignedRoles: ["teacher"],
    organizationUnitId: enterpriseSnapshot.organizationUnits[0]?.id,
    organizationUnitName: enterpriseSnapshot.organizationUnits[0]?.name,
    allowStudentAccess: false,
    createdAt: "2026-06-14T00:00:00.000Z",
    updatedAt: "2026-06-14T00:00:00.000Z",
    updatedByName: "Unit Test Admin",
    ...overrides
  };
}

describe("enterprise SSO readiness", () => {
  it("blocks readiness when staff SSO is enforced without a connected provider", () => {
    const summary = buildEnterpriseSsoReadinessSummary(
      snapshotFixture({
        sso: {
          ...enterpriseSnapshot.sso,
          enforcedForStaff: true,
          status: "not_connected"
        }
      }),
      []
    );

    expect(summary.status).toBe("blocked");
    expect(summary.recommendedActions).toContain("Connect the identity provider before procurement sign-off.");
  });

  it("reports ready when provider, staff mapping, admin mapping, and SSO smoke evidence exist", () => {
    const summary = buildEnterpriseSsoReadinessSummary(
      snapshotFixture({
        sessions: [
          {
            id: "session_staff_active",
            tenantId: enterpriseSnapshot.tenant.id,
            userId: "user_001",
            userName: "Unit Test Admin",
            roles: ["school_admin"],
            deviceName: "Unit test browser",
            expiresAt: "2026-06-14T08:00:00.000Z",
            ipAddress: "127.0.0.1",
            lastSeenAt: "2026-06-14T00:30:00.000Z",
            status: "active",
            createdAt: "2026-06-14T00:00:00.000Z"
          }
        ],
        sso: {
          ...enterpriseSnapshot.sso,
          enforcedForStaff: true,
          status: "connected"
        },
        ssoClaimMappings: [
          mapping({ assignedRoles: ["teacher"] }),
          mapping({
            id: "sso_map_unit_admins",
            matchType: "group",
            claimKey: "groups",
            matchValue: "northview-admins",
            assignedRoles: ["school_admin", "teacher"]
          })
        ]
      }),
      [
        auditEntry("session_sso", {
          metadata: {
            source: "sso"
          }
        })
      ]
    );

    expect(summary.status).toBe("ready");
    expect(summary.staffMappings).toBe(2);
    expect(summary.adminMappings).toBe(1);
    expect(summary.activeStaffSessions).toBe(1);
    expect(summary.recommendedActions).toEqual([]);
  });

  it("counts blocked SSO audit evidence as an action item", () => {
    const summary = buildEnterpriseSsoReadinessSummary(
      snapshotFixture({
        sso: {
          ...enterpriseSnapshot.sso,
          enforcedForStaff: false,
          status: "connected"
        }
      }),
      [
        auditEntry("blocked_sso", {
          action: "session.blocked",
          metadata: {
            reason: "SSO claim did not map to a staff role."
          }
        })
      ]
    );

    expect(summary.status).toBe("needs_attention");
    expect(summary.blockedSessionAttempts).toBe(1);
    expect(summary.recommendedActions).toContain("Review blocked SSO/session attempts in the audit log.");
  });

  it("keeps SSO hardening mapping updates scoped to active organization units and missing roles", () => {
    const unit = findSsoReadinessOrganizationUnit(snapshotFixture());
    const existing = mapping({
      assignedRoles: ["school_admin", "teacher"],
      organizationUnitId: unit?.id
    });

    expect(unit?.status).toBe("active");
    expect(ssoReadinessMappingNeedsUpdate(existing, ["teacher"], unit)).toBe(false);
    expect(ssoReadinessMappingNeedsUpdate(existing, ["curriculum_lead"], unit)).toBe(true);
    expect(ssoReadinessMappingNeedsUpdate(undefined, ["teacher"], unit)).toBe(true);
  });

  it("applies SSO readiness hardening with deterministic mappings and audit payloads", () => {
    const snapshot = snapshotFixture({
      sso: {
        ...enterpriseSnapshot.sso,
        status: "not_connected"
      },
      ssoClaimMappings: []
    });
    const application = applyEnterpriseSsoReadinessHardening({
      actorName: "Unit Test Admin",
      now: "2026-06-15T12:00:00.000Z",
      request: {
        adminGroup: "district-admins",
        provider: "SAML",
        staffEmailDomain: "School.Example"
      },
      snapshot
    });

    expect(application.snapshot.sso).toMatchObject({
      enforcedForStaff: true,
      provider: "SAML",
      status: "connected"
    });
    expect(application.snapshot.ssoClaimMappings).toHaveLength(2);
    expect(application.snapshot.ssoClaimMappings.map((item) => item.id)).toEqual([
      "sso_map_admin_group_district_admins",
      "sso_map_staff_domain_school_example"
    ]);
    expect(application.mappingAuditPayloads).toHaveLength(2);
    expect(application.mappingAuditPayloads[0]).toMatchObject({
      metadata: {
        assignedRoles: "teacher",
        hardening: true,
        matchType: "email_domain"
      }
    });
    expect(application.ssoUpdatedMetadata).toEqual({
      enforcedForStaff: true,
      enforcedForStudents: snapshot.sso.enforcedForStudents,
      hardening: true,
      previousStatus: "not_connected",
      provider: "SAML",
      status: "connected"
    });
  });

  it("runs SSO readiness hardening workflow with state and audit records", async () => {
    let state: EnterpriseStateFile = {
      schemaVersion: 1,
      updatedAt: "2026-06-15T12:00:00.000Z",
      snapshot: snapshotFixture({
        sso: {
          ...enterpriseSnapshot.sso,
          status: "not_connected"
        },
        ssoClaimMappings: []
      }),
      auditLog: []
    };

    const result = await runEnterpriseSsoReadinessHardeningWorkflow({
      actor: {
        id: "user_001",
        name: "Unit Test Admin",
        requestId: "request_sso_workflow",
        roles: ["owner"],
        tenantId: enterpriseSnapshot.tenant.id
      },
      dependencies: {
        buildEnterpriseProcurementReadinessPacket,
        createAuditLogEntry: (actor, action, entityType, entityId, metadata) =>
          auditEntry(`audit_${action}_${entityId}`, {
            action,
            actorId: actor.id,
            actorName: actor.name,
            actorRoles: actor.roles,
            entityId,
            entityType,
            metadata,
            requestId: actor.requestId
          }),
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      now: () => "2026-06-15T12:00:00.000Z",
      request: {
        adminGroup: "district-admins",
        provider: "SAML",
        staffEmailDomain: "school.example"
      }
    });

    expect(result.snapshot.sso).toMatchObject({
      enforcedForStaff: true,
      provider: "SAML",
      status: "connected"
    });
    expect(result.ssoReadiness.status).toBe("ready");
    expect(result.procurementReadiness.tenantId).toBe(enterpriseSnapshot.tenant.id);
    expect(state.auditLog.map((entry) => entry.action)).toEqual([
      "sso.updated",
      "sso.claim_mapping.upserted",
      "sso.claim_mapping.upserted"
    ]);
  });

  it("runs SSO readiness hardening from the authoritative base snapshot when file state is stale", async () => {
    let state: EnterpriseStateFile = {
      schemaVersion: 1,
      updatedAt: "2026-06-15T12:00:00.000Z",
      snapshot: snapshotFixture({
        sso: {
          ...enterpriseSnapshot.sso,
          enforcedForStudents: false,
          status: "not_connected"
        },
        ssoClaimMappings: [],
        tenant: {
          ...enterpriseSnapshot.tenant,
          id: "tenant_stale_file"
        }
      }),
      auditLog: []
    };
    const baseSnapshot = snapshotFixture({
      sso: {
        ...enterpriseSnapshot.sso,
        enforcedForStudents: true,
        status: "not_connected"
      },
      ssoClaimMappings: [],
      tenant: {
        ...enterpriseSnapshot.tenant,
        id: "tenant_authoritative_postgres"
      }
    });

    const result = await runEnterpriseSsoReadinessHardeningWorkflow({
      actor: {
        id: "user_001",
        name: "Unit Test Admin",
        requestId: "request_sso_workflow",
        roles: ["owner"],
        tenantId: baseSnapshot.tenant.id
      },
      baseSnapshot,
      dependencies: {
        buildEnterpriseProcurementReadinessPacket,
        createAuditLogEntry: (actor, action, entityType, entityId, metadata) =>
          auditEntry(`audit_${action}_${entityId}`, {
            action,
            actorId: actor.id,
            actorName: actor.name,
            actorRoles: actor.roles,
            entityId,
            entityType,
            metadata,
            requestId: actor.requestId,
            tenantId: actor.tenantId
          }),
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      now: () => "2026-06-15T12:00:00.000Z",
      request: {
        adminGroup: "district-admins",
        provider: "SAML",
        staffEmailDomain: "school.example"
      }
    });

    expect(result.snapshot.tenant.id).toBe("tenant_authoritative_postgres");
    expect(result.snapshot.sso.enforcedForStudents).toBe(true);
    expect(result.snapshot.ssoClaimMappings.every((item) =>
      item.tenantId === "tenant_authoritative_postgres"
    )).toBe(true);
    expect(state.snapshot.tenant.id).toBe("tenant_authoritative_postgres");
    expect(result.procurementReadiness.tenantId).toBe("tenant_authoritative_postgres");
  });
});
