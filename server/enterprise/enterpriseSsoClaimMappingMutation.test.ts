import { describe, expect, it, vi } from "vitest";
import type {
  AuditLogEntry,
  EvaluateSsoClaimsInput,
  EnterpriseSnapshot,
  SsoClaimMapping,
  UpsertSsoClaimMappingInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applySsoClaimMappingStatePatch,
  buildSsoClaimMapping,
  resolveSsoClaimMappingOrganizationUnit,
  runSsoClaimsEvaluationWorkflow,
  runSsoClaimMappingUpsertWorkflow,
  ssoClaimsEvaluatedAuditMetadata,
  ssoClaimMappingUpsertedAuditMetadata
} from "./enterpriseSsoClaimMappingMutation";

const NOW = "2026-06-15T12:00:00.000Z";

function existingMapping(overrides: Partial<SsoClaimMapping> = {}): SsoClaimMapping {
  return {
    id: overrides.id ?? "sso_map_existing",
    tenantId: "tenant_unit",
    status: overrides.status ?? "enabled",
    matchType: overrides.matchType ?? "claim",
    claimKey: overrides.claimKey ?? "department",
    matchValue: overrides.matchValue ?? "science",
    assignedRoles: overrides.assignedRoles ?? ["teacher"],
    organizationUnitId: overrides.organizationUnitId,
    organizationUnitName: overrides.organizationUnitName,
    allowStudentAccess: overrides.allowStudentAccess,
    createdAt: overrides.createdAt ?? "2026-01-01T12:00:00.000Z",
    updatedAt: overrides.updatedAt ?? "2026-01-02T12:00:00.000Z",
    updatedByName: overrides.updatedByName ?? "Previous Admin"
  };
}

function snapshotWithMappings(mappings: SsoClaimMapping[] = []): EnterpriseSnapshot {
  return {
    tenant: {
      id: "tenant_unit"
    },
    organizationUnits: [
      {
        id: "unit_science",
        tenantId: "tenant_unit",
        name: "Science Campus"
      }
    ],
    securityPolicy: {
      allowedEmailDomains: []
    },
    ssoClaimMappings: mappings
  } as unknown as EnterpriseSnapshot;
}

function stateWithSnapshot(snapshot: EnterpriseSnapshot): EnterpriseStateFile {
  return {
    schemaVersion: 1,
    updatedAt: NOW,
    snapshot,
    auditLog: []
  };
}

describe("enterprise SSO claim mapping mutation", () => {
  it("builds group mappings with organization labels and audit metadata", () => {
    const snapshot = snapshotWithMappings();
    const organizationUnit = resolveSsoClaimMappingOrganizationUnit(snapshot, {
      status: "enabled",
      matchType: "group",
      matchValue: " Science Teachers ",
      assignedRoles: ["teacher", "curriculum_lead"],
      organizationUnitId: "unit_science"
    });
    const mapping = buildSsoClaimMapping({
      actor: { name: "Admin Unit" },
      input: {
        status: "enabled",
        matchType: "group",
        matchValue: " Science Teachers ",
        assignedRoles: ["teacher", "curriculum_lead"],
        organizationUnitId: "unit_science"
      },
      mappingIdFactory: () => "sso_map_unit",
      now: NOW,
      organizationUnit,
      snapshot
    });
    const patched = applySsoClaimMappingStatePatch(stateWithSnapshot(snapshot), mapping);

    expect(mapping).toMatchObject({
      id: "sso_map_unit",
      tenantId: "tenant_unit",
      claimKey: "groups",
      matchValue: "Science Teachers",
      organizationUnitId: "unit_science",
      organizationUnitName: "Science Campus",
      updatedByName: "Admin Unit"
    });
    expect(patched.snapshot.ssoClaimMappings[0]).toEqual(mapping);
    expect(ssoClaimMappingUpsertedAuditMetadata(mapping)).toMatchObject({
      matchType: "group",
      roleCount: 2,
      assignedRoles: "teacher,curriculum_lead",
      organizationUnitId: "unit_science"
    });
  });

  it("preserves existing ids and createdAt while normalizing email domains", () => {
    const snapshot = snapshotWithMappings([
      existingMapping({
        id: "sso_map_existing",
        createdAt: "2026-01-01T00:00:00.000Z"
      })
    ]);
    const mapping = buildSsoClaimMapping({
      actor: { name: "Security Admin" },
      input: {
        id: "sso_map_existing",
        status: "disabled",
        matchType: "email_domain",
        claimKey: "ignored",
        matchValue: " @Example.ORG ",
        assignedRoles: ["school_admin"]
      },
      mappingIdFactory: () => "should_not_be_used",
      now: NOW,
      snapshot
    });

    expect(mapping.id).toBe("sso_map_existing");
    expect(mapping.createdAt).toBe("2026-01-01T00:00:00.000Z");
    expect(mapping.updatedAt).toBe(NOW);
    expect(mapping.claimKey).toBeUndefined();
    expect(mapping.matchValue).toBe("example.org");
    expect(mapping.assignedRoles).toEqual(["school_admin"]);
  });

  it("rejects claim mappings without a claim key", () => {
    const snapshot = snapshotWithMappings();

    expect(() =>
      buildSsoClaimMapping({
        actor: { name: "Admin Unit" },
        input: {
          status: "enabled",
          matchType: "claim",
          matchValue: "math",
          assignedRoles: ["teacher"]
        },
        mappingIdFactory: () => "sso_map_unit",
        now: NOW,
        snapshot
      })
    ).toThrow("A claim key is required for claim SSO mappings.");
  });

  it("runs SSO claim mapping upserts against live organization state", async () => {
    let state = stateWithSnapshot(snapshotWithMappings());
    let firstWrite = true;

    const result = await runSsoClaimMappingUpsertWorkflow({
      actor: {
        id: "admin_unit",
        name: "Admin Unit",
        tenantId: "tenant_unit"
      },
      dependencies: {
        assertTenantScoped: (actor, tenantId) => {
          expect(tenantId).toBe(actor.tenantId);
        },
        createAuditLogEntry: (
          actor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: ["school_admin"],
          createdAt: NOW,
          entityId,
          entityType,
          id: `audit_${action}_${entityId ?? "none"}`,
          metadata,
          tenantId: actor.tenantId
        }),
        mappingIdFactory: () => "sso_map_workflow",
        updateState: async (mutator) => {
          if (firstWrite) {
            firstWrite = false;
            state = {
              ...state,
              snapshot: {
                ...state.snapshot,
                organizationUnits: state.snapshot.organizationUnits.map((unit) =>
                  unit.id === "unit_science"
                    ? { ...unit, name: "Live Science Campus" }
                    : unit
                )
              }
            };
          }

          state = mutator(state);
          return state;
        }
      },
      request: {
        status: "enabled",
        matchType: "group",
        matchValue: " Science Teachers ",
        assignedRoles: ["teacher"],
        organizationUnitId: "unit_science"
      }
    });

    expect(result.ssoClaimMappings[0]).toMatchObject({
      id: "sso_map_workflow",
      organizationUnitId: "unit_science",
      organizationUnitName: "Live Science Campus"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "sso.claim_mapping.upserted",
      metadata: {
        organizationUnitId: "unit_science",
        roleCount: 1
      }
    });
  });

  it("upserts SSO mappings from the authoritative base snapshot when file state is stale", async () => {
    const baseSnapshot = snapshotWithMappings();
    let state = stateWithSnapshot({
      ...snapshotWithMappings([
        existingMapping({
          id: "sso_map_stale",
          matchType: "group",
          matchValue: "Science Teachers"
        })
      ]),
      organizationUnits: [],
      tenant: {
        id: "tenant_stale"
      }
    } as unknown as EnterpriseSnapshot);

    const result = await runSsoClaimMappingUpsertWorkflow({
      actor: {
        id: "admin_unit",
        name: "Admin Unit",
        tenantId: "tenant_unit"
      },
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (actor, tenantId) => {
          expect(tenantId).toBe(actor.tenantId);
        },
        createAuditLogEntry: (
          actor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: ["school_admin"],
          createdAt: NOW,
          entityId,
          entityType,
          id: `audit_base_${action}_${entityId ?? "none"}`,
          metadata,
          tenantId: actor.tenantId
        }),
        mappingIdFactory: () => "sso_map_base",
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        status: "enabled",
        matchType: "group",
        matchValue: " Science Teachers ",
        assignedRoles: ["school_admin", "teacher"],
        organizationUnitId: "unit_science"
      }
    });

    expect(result.ssoClaimMappings[0]).toMatchObject({
      assignedRoles: ["school_admin", "teacher"],
      id: "sso_map_base",
      organizationUnitId: "unit_science",
      organizationUnitName: "Science Campus",
      tenantId: "tenant_unit"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "sso.claim_mapping.upserted",
      entityId: "sso_map_base"
    });
  });

  it("evaluates SSO claims against live mappings and records audit evidence", async () => {
    let state = stateWithSnapshot(
      snapshotWithMappings([
        existingMapping({
          id: "sso_map_live",
          matchValue: "science",
          organizationUnitId: "unit_science"
        })
      ])
    );
    let firstWrite = true;

    const result = await runSsoClaimsEvaluationWorkflow({
      actor: {
        id: "admin_unit",
        name: "Admin Unit",
        tenantId: "tenant_unit"
      },
      dependencies: {
        assertTenantScoped: (actor, tenantId) => {
          expect(tenantId).toBe(actor.tenantId);
        },
        createAuditLogEntry: (
          actor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: ["school_admin"],
          createdAt: NOW,
          entityId,
          entityType,
          id: `audit_${action}_${entityId ?? "none"}`,
          metadata,
          tenantId: actor.tenantId
        }),
        loadState: async () => state,
        updateState: async (mutator) => {
          if (firstWrite) {
            firstWrite = false;
            state = {
              ...state,
              snapshot: {
                ...state.snapshot,
                ssoClaimMappings: state.snapshot.ssoClaimMappings.map((mapping) =>
                  mapping.id === "sso_map_live"
                    ? { ...mapping, matchValue: "math" }
                    : mapping
                )
              }
            };
          }

          state = mutator(state);
          return state;
        }
      },
      request: {
        email: "Teacher@Northview.Example",
        claims: {
          department: "math"
        }
      }
    });

    expect(result).toMatchObject({
      allowed: true,
      assignedRoles: ["teacher"],
      email: "teacher@northview.example",
      matchedMappingIds: ["sso_map_live"],
      organizationUnitId: "unit_science",
      organizationUnitName: "Science Campus"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "sso.claims.evaluated",
      entityId: "sso_map_live",
      metadata: ssoClaimsEvaluatedAuditMetadata(result)
    });
  });

  it("evaluates SSO claims from the authoritative base snapshot when file state is stale", async () => {
    const baseSnapshot = snapshotWithMappings([
      existingMapping({
        id: "sso_map_base_eval",
        assignedRoles: ["school_admin", "teacher"],
        claimKey: "groups",
        matchType: "group",
        matchValue: "northview-admins",
        organizationUnitId: "unit_science"
      })
    ]);
    let state = stateWithSnapshot(snapshotWithMappings());

    const result = await runSsoClaimsEvaluationWorkflow({
      actor: {
        id: "admin_unit",
        name: "Admin Unit",
        tenantId: "tenant_unit"
      },
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (actor, tenantId) => {
          expect(tenantId).toBe(actor.tenantId);
        },
        createAuditLogEntry: (
          actor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: ["school_admin"],
          createdAt: NOW,
          entityId,
          entityType,
          id: `audit_base_${action}_${entityId ?? "none"}`,
          metadata,
          tenantId: actor.tenantId
        }),
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        email: "Teacher@Northview.Example",
        claims: {
          groups: ["northview-admins"]
        }
      }
    });

    expect(result).toMatchObject({
      allowed: true,
      assignedRoles: ["school_admin", "teacher"],
      matchedMappingIds: ["sso_map_base_eval"],
      organizationUnitId: "unit_science"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "sso.claims.evaluated",
      entityId: "sso_map_base_eval",
      metadata: ssoClaimsEvaluatedAuditMetadata(result)
    });
  });

  it("rejects malformed SSO claim mapping upserts before mutation state access", async () => {
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid SSO claim mapping input");
    });
    const createAuditLogEntry = vi.fn(
      (
        workflowActor: { id: string; name: string; tenantId: string },
        action: AuditLogEntry["action"],
        entityType: AuditLogEntry["entityType"],
        entityId?: string,
        metadata?: AuditLogEntry["metadata"]
      ): AuditLogEntry => ({
        action,
        actorId: workflowActor.id,
        actorName: workflowActor.name,
        actorRoles: ["school_admin"],
        createdAt: NOW,
        entityId,
        entityType,
        id: `audit_invalid_${action}_${entityId ?? "none"}`,
        metadata,
        tenantId: workflowActor.tenantId
      })
    );

    await expect(
      runSsoClaimMappingUpsertWorkflow({
        actor: {
          id: "admin_unit",
          name: "Admin Unit",
          tenantId: "tenant_unit"
        },
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry,
          updateState
        },
        request: {
          status: "enabled",
          matchType: "claim",
          claimKey: "department",
          matchValue: "science",
          assignedRoles: ["owner"],
          allowStudentAccess: false,
          privilegeEscalation: true
        } as unknown as UpsertSsoClaimMappingInput
      })
    ).rejects.toThrow("Enterprise SSO claim mapping input is invalid");

    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects oversized SSO claim evaluations before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid SSO claims input");
    });
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid SSO claims input");
    });
    const createAuditLogEntry = vi.fn(
      (
        workflowActor: { id: string; name: string; tenantId: string },
        action: AuditLogEntry["action"],
        entityType: AuditLogEntry["entityType"],
        entityId?: string,
        metadata?: AuditLogEntry["metadata"]
      ): AuditLogEntry => ({
        action,
        actorId: workflowActor.id,
        actorName: workflowActor.name,
        actorRoles: ["school_admin"],
        createdAt: NOW,
        entityId,
        entityType,
        id: `audit_invalid_${action}_${entityId ?? "none"}`,
        metadata,
        tenantId: workflowActor.tenantId
      })
    );

    await expect(
      runSsoClaimsEvaluationWorkflow({
        actor: {
          id: "admin_unit",
          name: "Admin Unit",
          tenantId: "tenant_unit"
        },
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: {
          email: "Teacher@Northview.Example",
          claims: Object.fromEntries(
            Array.from({ length: 51 }, (_, index) => [`claim_${index}`, "value"])
          ),
          privilegeEscalation: true
        } as unknown as EvaluateSsoClaimsInput
      })
    ).rejects.toThrow("Enterprise SSO claims evaluation input is invalid");

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });
});
