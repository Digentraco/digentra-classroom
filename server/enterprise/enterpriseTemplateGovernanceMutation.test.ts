import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  TemplateLibraryItem
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyTemplateGovernanceStatePatch,
  buildTemplateGovernanceUpdatePlan,
  runTemplateGovernanceUpdateWorkflow
} from "./enterpriseTemplateGovernanceMutation";

const NOW = "2026-06-15T12:00:00.000Z";

function template(overrides: Partial<TemplateLibraryItem> = {}): TemplateLibraryItem {
  return {
    id: "template_unit",
    tenantId: "tenant_unit",
    title: "Water Cycle Worksheet",
    version: 2,
    resourceType: "worksheet",
    subject: "science",
    gradeBand: "Grade 4",
    visibility: "school",
    lifecycleStatus: "published",
    governanceStatus: "school_safe",
    organizationUnitId: "school_unit",
    organizationUnitName: "Northview School",
    approved: true,
    usageCount: 0,
    tags: ["science"],
    ...overrides
  };
}

function snapshotWithTemplate(sourceTemplate = template()): EnterpriseSnapshot {
  return {
    organizationUnits: [
      {
        id: "school_unit",
        tenantId: "tenant_unit",
        name: "Northview School"
      },
      {
        id: "district_unit",
        tenantId: "tenant_unit",
        name: "Northview District"
      }
    ],
    templates: [sourceTemplate]
  } as unknown as EnterpriseSnapshot;
}

const dependencies = {
  isTenantWideTemplateRole: (actor: { roles: string[] }) =>
    actor.roles.some((role) => ["owner", "school_admin", "curriculum_lead"].includes(role)),
  organizationUnitNameFor: (snapshot: EnterpriseSnapshot, organizationUnitId?: string) =>
    snapshot.organizationUnits.find((unit) => unit.id === organizationUnitId)?.name,
  resolveOrganizationUnitId: (_snapshot: EnterpriseSnapshot, organizationUnitId?: string) =>
    organizationUnitId,
  resolveScopedOrganizationUnitId: (
    _snapshot: EnterpriseSnapshot,
    actor: { organizationUnitId?: string },
    organizationUnitId?: string
  ) => organizationUnitId ?? actor.organizationUnitId
};

describe("enterprise template governance mutation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("builds a scoped governance update plan and applies the state patch", () => {
    const sourceTemplate = template();
    const sourceSnapshot = snapshotWithTemplate(sourceTemplate);
    const plan = buildTemplateGovernanceUpdatePlan({
      actor: {
        name: "Curriculum Lead",
        organizationUnitId: "school_unit",
        roles: ["curriculum_lead"]
      },
      dependencies,
      now: NOW,
      request: {
        id: sourceTemplate.id,
        governanceNote: "  District reviewed.  ",
        governanceStatus: "needs_review",
        tags: [" science ", "", "water cycle"],
        visibility: "school"
      },
      snapshot: sourceSnapshot,
      template: sourceTemplate
    });
    const auditEntry: AuditLogEntry = {
      id: "audit_template_governance",
      actorId: "admin_unit",
      actorName: "Curriculum Lead",
      actorRoles: ["curriculum_lead"],
      action: "template.governance.updated",
      entityType: "template",
      entityId: sourceTemplate.id,
      createdAt: NOW,
      metadata: plan.auditMetadata
    };
    const patched = applyTemplateGovernanceStatePatch({
      auditEntry,
      plan,
      request: { id: sourceTemplate.id },
      state: {
        schemaVersion: 1,
        updatedAt: NOW,
        snapshot: sourceSnapshot,
        auditLog: []
      }
    });

    expect(plan.template).toMatchObject({
      governanceNote: "District reviewed.",
      governanceStatus: "needs_review",
      organizationUnitId: "school_unit",
      organizationUnitName: "Northview School",
      tags: ["science", "water cycle"],
      version: 3
    });
    expect(plan.auditMetadata).toMatchObject({
      governanceStatus: "needs_review",
      organizationUnitId: "school_unit",
      version: 3,
      visibility: "school"
    });
    expect(patched.snapshot.templates[0]).toEqual(plan.template);
    expect(patched.auditLog[0]).toEqual(auditEntry);
  });

  it("blocks district visibility promotion for non tenant-wide roles", () => {
    expect(() =>
      buildTemplateGovernanceUpdatePlan({
        actor: {
          name: "Teacher Unit",
          organizationUnitId: "school_unit",
          roles: ["teacher"]
        },
        dependencies,
        now: NOW,
        request: {
          id: "template_unit",
          visibility: "district"
        },
        snapshot: snapshotWithTemplate(),
        template: template()
      })
    ).toThrow("Only tenant or curriculum leaders can promote district-wide templates.");
  });

  it("rebuilds governance updates from the live template during workflow writes", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshotWithTemplate(template({ version: 2 })),
      updatedAt: NOW
    };
    let firstWrite = true;

    const result = await runTemplateGovernanceUpdateWorkflow({
      actor: {
        id: "admin_unit",
        name: "Curriculum Lead",
        organizationUnitId: "school_unit",
        roles: ["curriculum_lead"],
        tenantId: "tenant_unit"
      },
      dependencies: {
        ...dependencies,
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
          actorRoles: actor.roles,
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
                templates: [
                  {
                    ...state.snapshot.templates[0],
                    version: 9
                  }
                ]
              }
            };
          }

          state = mutator(state);
          return state;
        }
      },
      request: {
        id: "template_unit",
        governanceStatus: "needs_review",
        governanceNote: "  Live review. "
      }
    });

    expect(result.templates[0]).toMatchObject({
      governanceNote: "Live review.",
      governanceStatus: "needs_review",
      version: 10
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "template.governance.updated",
      metadata: {
        governanceStatus: "needs_review",
        updatedAt: NOW,
        version: 10
      }
    });
  });

  it("rejects malformed template governance input before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid template governance input");
    });
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid template governance input");
    });
    const assertTenantScoped = vi.fn();

    await expect(
      runTemplateGovernanceUpdateWorkflow({
        actor: {
          id: "admin_unit",
          name: "Curriculum Lead",
          organizationUnitId: "school_unit",
          roles: ["curriculum_lead"],
          tenantId: "tenant_unit"
        },
        dependencies: {
          ...dependencies,
          assertTenantScoped,
          createAuditLogEntry: () => {
            throw new Error("audit should not run for invalid template governance input");
          },
          loadState,
          updateState
        },
        request: {
          governanceNote: "Unsafe\x00note",
          governanceStatus: "globally_safe",
          id: "template with spaces",
          unexpectedClientField: true
        } as never
      })
    ).rejects.toThrow("Enterprise template governance input is invalid");

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertTenantScoped).not.toHaveBeenCalled();
  });

  it("updates governance from the authoritative snapshot when file state is stale", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshotWithTemplate(
        template({
          governanceStatus: "blocked",
          tags: ["stale-file"],
          version: 2
        })
      ),
      updatedAt: NOW
    };
    const authoritativeTemplate = template({
      governanceStatus: "school_safe",
      tags: ["authoritative"],
      version: 9
    });
    const baseSnapshot = {
      ...state.snapshot,
      templates: [authoritativeTemplate]
    } as EnterpriseSnapshot;

    const result = await runTemplateGovernanceUpdateWorkflow({
      actor: {
        id: "admin_unit",
        name: "Curriculum Lead",
        organizationUnitId: "school_unit",
        roles: ["curriculum_lead"],
        tenantId: "tenant_unit"
      },
      baseSnapshot,
      dependencies: {
        ...dependencies,
        assertTenantScoped: () => undefined,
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
          actorRoles: actor.roles,
          createdAt: NOW,
          entityId,
          entityType,
          id: `audit_${action}_${entityId ?? "none"}`,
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
        id: authoritativeTemplate.id,
        governanceNote: "  Authoritative review.  ",
        governanceStatus: "needs_review"
      }
    });

    expect(result.templates[0]).toMatchObject({
      governanceNote: "Authoritative review.",
      governanceStatus: "needs_review",
      tags: ["authoritative"],
      version: 10
    });
    expect(state.snapshot.templates[0]).toMatchObject({
      governanceStatus: "needs_review",
      tags: ["authoritative"],
      version: 10
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "template.governance.updated",
      metadata: {
        governanceStatus: "needs_review",
        updatedAt: NOW,
        version: 10
      }
    });
  });
});
