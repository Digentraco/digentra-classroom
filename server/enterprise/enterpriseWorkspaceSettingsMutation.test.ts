import { describe, expect, it, vi } from "vitest";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  brandingUpdatedAuditMetadata,
  normalizeBranding,
  runSchoolBrandingUpdateWorkflow,
  runWorkspaceModeUpdateWorkflow
} from "./enterpriseWorkspaceSettingsMutation";

const now = "2026-06-15T12:00:00.000Z";

const actor = {
  id: "admin_unit",
  tenantId: "tenant_unit"
};

function stateFile(tenantId = "tenant_unit"): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot: {
      branding: normalizeBranding(undefined),
      tenant: {
        id: tenantId
      },
      user: {
        id: "admin_unit",
        mode: "teacher"
      }
    } as EnterpriseSnapshot,
    updatedAt: now
  };
}

function createAuditLogEntry(
  auditActor: typeof actor,
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    action,
    actorId: auditActor.id,
    actorName: "Admin Unit",
    actorRoles: ["school_admin"],
    createdAt: now,
    entityId,
    entityType,
    id: `audit_${action}`,
    metadata,
    tenantId: auditActor.tenantId
  };
}

describe("enterprise workspace settings mutation", () => {
  it("updates workspace mode with audit evidence", async () => {
    let state = stateFile();

    const result = await runWorkspaceModeUpdateWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toBe(actor);
          expect(tenantId).toBe(actor.tenantId);
        },
        createAuditLogEntry,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      mode: "school"
    });

    expect(result.user.mode).toBe("school");
    expect(state.auditLog[0]).toMatchObject({
      action: "workspace.mode.updated",
      entityId: "admin_unit",
      metadata: {
        mode: "school",
        previousMode: "teacher",
        toMode: "school",
        tenantId: "tenant_unit",
        tenantName: null
      }
    });
  });

  it("normalizes school branding and writes audit metadata", async () => {
    let state = stateFile();

    const result = await runSchoolBrandingUpdateWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toBe(actor);
          expect(tenantId).toBe(actor.tenantId);
        },
        createAuditLogEntry,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        accentColor: " #ABCDEF ",
        displayName: "  Northview Academy  ",
        footerNote: "  Review before distribution.  ",
        logoUrl: " https://cdn.example/logo.png ",
        primaryColor: " #123ABC "
      }
    });

    expect(result.branding).toMatchObject({
      accentColor: "#abcdef",
      displayName: "Northview Academy",
      footerNote: "Review before distribution.",
      logoUrl: "https://cdn.example/logo.png",
      primaryColor: "#123abc"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "branding.updated",
      entityId: "school-branding",
      metadata: brandingUpdatedAuditMetadata(result.branding)
    });
  });

  it("updates workspace mode from the authoritative base snapshot when file state is stale", async () => {
    let state = stateFile("other_tenant");
    const baseSnapshot = {
      ...state.snapshot,
      tenant: { id: "tenant_unit" },
      user: {
        id: "admin_unit",
        mode: "creator"
      }
    } as EnterpriseSnapshot;

    const result = await runWorkspaceModeUpdateWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      mode: "school"
    });

    expect(result.tenant.id).toBe("tenant_unit");
    expect(result.user).toMatchObject({
      id: "admin_unit",
      mode: "school"
    });
  });

  it("updates branding from the authoritative base snapshot when file state is stale", async () => {
    let state = stateFile("other_tenant");
    const baseSnapshot = {
      ...state.snapshot,
      branding: normalizeBranding({ displayName: "Base Academy" }),
      tenant: { id: "tenant_unit" }
    } as EnterpriseSnapshot;

    const result = await runSchoolBrandingUpdateWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        displayName: "  Northview Academy  ",
        footerNote: "  Review before distribution.  ",
        primaryColor: " #123ABC "
      }
    });

    expect(result.tenant.id).toBe("tenant_unit");
    expect(result.branding).toMatchObject({
      displayName: "Northview Academy",
      primaryColor: "#123abc"
    });
  });

  it("rejects invalid brand colors before writing audit", async () => {
    let state = stateFile();
    const createAudit = vi.fn(createAuditLogEntry);

    await expect(
      runSchoolBrandingUpdateWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: () => undefined,
          createAuditLogEntry: createAudit,
          updateState: async (mutator) => {
            state = mutator(state);
            return state;
          }
        },
        request: {
          displayName: "Northview",
          footerNote: "Review.",
          primaryColor: "blue"
        }
      })
    ).rejects.toThrow("Brand colors must use #RRGGBB hex format.");
    expect(createAudit).not.toHaveBeenCalled();
  });

  it("rejects workspace updates outside tenant scope", async () => {
    let state = stateFile("other_tenant");
    const createAudit = vi.fn(createAuditLogEntry);

    await expect(
      runWorkspaceModeUpdateWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: (scopedActor, tenantId) => {
            if (tenantId !== scopedActor.tenantId) {
              throw new Error("Tenant mismatch");
            }
          },
          createAuditLogEntry: createAudit,
          updateState: async (mutator) => {
            state = mutator(state);
            return state;
          }
        },
        mode: "creator"
      })
    ).rejects.toThrow("Tenant mismatch");
    expect(createAudit).not.toHaveBeenCalled();
  });
});
