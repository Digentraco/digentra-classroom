import { describe, expect, it, vi } from "vitest";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  buildSsoConfiguration,
  runSsoConfigurationUpdateWorkflow,
  ssoConfigurationUpdatedAuditMetadata
} from "./enterpriseSsoConfigurationMutation";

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
      sso: {
        provider: "Google Workspace",
        status: "not_connected",
        enforcedForStaff: false,
        enforcedForStudents: false
      },
      tenant: {
        id: tenantId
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

describe("enterprise SSO configuration mutation", () => {
  it("builds SSO configuration and audit metadata", () => {
    const configuration = buildSsoConfiguration({
      provider: "Microsoft Entra ID",
      status: "connected",
      enforcedForStaff: true,
      enforcedForStudents: false
    });

    expect(configuration).toEqual({
      provider: "Microsoft Entra ID",
      status: "connected",
      enforcedForStaff: true,
      enforcedForStudents: false
    });
    expect(ssoConfigurationUpdatedAuditMetadata(configuration)).toEqual({
      provider: "Microsoft Entra ID",
      status: "connected",
      enforcedForStaff: true,
      enforcedForStudents: false
    });
  });

  it("updates SSO configuration with audit evidence", async () => {
    let state = stateFile();

    const result = await runSsoConfigurationUpdateWorkflow({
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
        provider: "SAML",
        status: "connected",
        enforcedForStaff: true,
        enforcedForStudents: true
      }
    });

    expect(result.sso).toEqual({
      provider: "SAML",
      status: "connected",
      enforcedForStaff: true,
      enforcedForStudents: true
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "sso.updated",
      entityId: "sso",
      metadata: {
        provider: "SAML",
        status: "connected",
        enforcedForStaff: true,
        enforcedForStudents: true
      }
    });
  });

  it("updates SSO configuration from the authoritative base snapshot when file state is stale", async () => {
    let state = stateFile("other_tenant");
    const baseSnapshot = {
      ...state.snapshot,
      tenant: { id: "tenant_unit" }
    } as EnterpriseSnapshot;

    const result = await runSsoConfigurationUpdateWorkflow({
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
        provider: "SAML",
        status: "connected",
        enforcedForStaff: true,
        enforcedForStudents: true
      }
    });

    expect(result.tenant.id).toBe("tenant_unit");
    expect(result.sso).toEqual({
      provider: "SAML",
      status: "connected",
      enforcedForStaff: true,
      enforcedForStudents: true
    });
  });

  it("rejects SSO configuration updates outside tenant scope", async () => {
    let state = stateFile("other_tenant");
    const createAudit = vi.fn(createAuditLogEntry);

    await expect(
      runSsoConfigurationUpdateWorkflow({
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
        request: {
          provider: "Google Workspace",
          status: "connected",
          enforcedForStaff: true,
          enforcedForStudents: false
        }
      })
    ).rejects.toThrow("Tenant mismatch");
    expect(createAudit).not.toHaveBeenCalled();
  });
});
