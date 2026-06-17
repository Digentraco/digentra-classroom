import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  TemplateLibraryItem
} from "../../src/features/enterprise/types";
import { isTemplateVisibleToActor } from "./enterpriseSnapshotScope";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applyTemplateUsage,
  runTemplateUsageWorkflow,
  templateUsedAuditMetadata,
  type TemplateUsageActor
} from "./enterpriseTemplateUsageMutation";

const now = "2026-06-15T12:00:00.000Z";

function template(overrides: Partial<TemplateLibraryItem> = {}): TemplateLibraryItem {
  return {
    approved: true,
    gradeBand: "Grade 4",
    governanceStatus: "school_safe",
    id: "template_unit",
    lifecycleStatus: "published",
    organizationUnitId: "school_unit",
    organizationUnitName: "Northview School",
    resourceType: "worksheet",
    subject: "science",
    tags: ["science"],
    tenantId: "tenant_unit",
    title: "Water Cycle Worksheet",
    usageCount: 2,
    version: 1,
    visibility: "school",
    ...overrides
  };
}

function snapshot(sourceTemplate = template()): EnterpriseSnapshot {
  return {
    organizationUnits: [
      {
        id: "school_unit",
        name: "Northview School",
        tenantId: "tenant_unit"
      },
      {
        id: "other_unit",
        name: "Other School",
        tenantId: "tenant_unit"
      }
    ],
    templates: [sourceTemplate],
    tenant: {
      id: "tenant_unit"
    }
  } as EnterpriseSnapshot;
}

function actor(): TemplateUsageActor {
  return {
    id: "teacher_unit",
    name: "Teacher Unit",
    organizationUnitId: "school_unit",
    roles: ["teacher"],
    tenantId: "tenant_unit"
  };
}

function auditEntry(
  auditActor: TemplateUsageActor,
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    action,
    actorId: auditActor.id,
    actorName: auditActor.name,
    actorRoles: auditActor.roles,
    createdAt: now,
    entityId,
    entityType,
    id: `audit_${action}_${entityId ?? "none"}`,
    metadata,
    tenantId: auditActor.tenantId
  };
}

describe("enterprise template usage mutation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("applies usage counters and audit metadata", () => {
    const sourceTemplate = template();
    const used = applyTemplateUsage(sourceTemplate, {
      actorName: "Teacher Unit",
      now
    });

    expect(used).toMatchObject({
      lastUsedAt: now,
      lastUsedByName: "Teacher Unit",
      usageCount: 3
    });
    expect(
      templateUsedAuditMetadata({
        request: {
          id: "template_unit",
          useContext: "assignment"
        },
        template: sourceTemplate
      })
    ).toEqual({
      organizationUnitId: "school_unit",
      useContext: "assignment",
      visibility: "school"
    });
  });

  it("records template usage through injected enterprise dependencies", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };

    const result = await runTemplateUsageWorkflow({
      actor: actor(),
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry: auditEntry,
        isTemplateVisibleToActor,
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        id: "template_unit",
        useContext: "resource_creation"
      }
    });

    expect(result.templates[0]).toMatchObject({
      id: "template_unit",
      lastUsedAt: now,
      lastUsedByName: "Teacher Unit",
      usageCount: 3
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "template.used",
      entityId: "template_unit",
      entityType: "template",
      metadata: {
        organizationUnitId: "school_unit",
        useContext: "resource_creation",
        visibility: "school"
      }
    });
  });

  it("rejects usage when the live template becomes blocked", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    let firstWrite = true;

    await expect(
      runTemplateUsageWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry: auditEntry,
          isTemplateVisibleToActor,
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
                      governanceStatus: "blocked"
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
          useContext: "preview"
        }
      })
    ).rejects.toThrow("Template is not available for use.");

    expect(state.snapshot.templates[0]).toMatchObject({
      governanceStatus: "blocked",
      usageCount: 2
    });
    expect(state.auditLog).toHaveLength(0);
  });

  it("rejects usage when live template visibility no longer includes the actor", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot(),
      updatedAt: now
    };
    let firstWrite = true;

    await expect(
      runTemplateUsageWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry: auditEntry,
          isTemplateVisibleToActor,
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
                      organizationUnitId: "other_unit",
                      organizationUnitName: "Other School"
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
          useContext: "export"
        }
      })
    ).rejects.toThrow("Template is not visible to this actor.");

    expect(state.snapshot.templates[0]).toMatchObject({
      organizationUnitId: "other_unit",
      usageCount: 2
    });
    expect(state.auditLog).toHaveLength(0);
  });
});
