import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  UpdateTenantExportPolicyInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  normalizeExportPolicy,
  runTenantExportPolicyUpdateWorkflow,
  tenantExportPolicyUpdatedAuditMetadata
} from "./enterpriseTenantExportPolicyMutation";

const now = new Date("2026-06-15T12:00:00.000Z");

const actor = {
  id: "admin_unit",
  tenantId: "tenant_unit"
};

function stateFile(tenantId = "tenant_unit"): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot: {
      exportPolicy: normalizeExportPolicy(undefined),
      tenant: {
        id: tenantId
      }
    } as EnterpriseSnapshot,
    updatedAt: now.toISOString()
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
    createdAt: now.toISOString(),
    entityId,
    entityType,
    id: `audit_${action}`,
    metadata,
    tenantId: auditActor.tenantId
  };
}

describe("enterprise tenant export policy mutation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("normalizes export policy defaults and watermark labels", () => {
    const policy = normalizeExportPolicy({
      defaultPaperSize: "a4",
      watermarkLabel: "  District copy  "
    });

    expect(policy).toMatchObject({
      defaultPaperSize: "a4",
      watermarkLabel: "District copy"
    });
    expect(policy.defaultPdfTheme).toBeDefined();
  });

  it("updates tenant export policy with audit evidence", async () => {
    let state = stateFile();

    const result = await runTenantExportPolicyUpdateWorkflow({
      actor,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toBe(actor);
          expect(tenantId).toBe(actor.tenantId);
        },
        createAuditLogEntry,
        loadState: async () => state,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        allowTeacherPdfThemeOverride: false,
        defaultPaperSize: "a4",
        defaultPdfTheme: "low_ink",
        forceSchoolBranding: true,
        includeFooterNote: true,
        includeTeacherReviewNote: true,
        watermarkLabel: "  District copy  "
      }
    });

    expect(result.exportPolicy).toMatchObject({
      allowTeacherPdfThemeOverride: false,
      defaultPaperSize: "a4",
      defaultPdfTheme: "low_ink",
      forceSchoolBranding: true,
      watermarkLabel: "District copy",
      updatedAt: now.toISOString()
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "export.policy.updated",
      entityId: "tenant-export-policy",
      metadata: tenantExportPolicyUpdatedAuditMetadata(result.exportPolicy)
    });
  });

  it("updates tenant export policy from the authoritative base snapshot when file state is stale", async () => {
    let state = stateFile("other_tenant");
    const baseSnapshot = {
      ...state.snapshot,
      tenant: { id: "tenant_unit" }
    } as EnterpriseSnapshot;

    const result = await runTenantExportPolicyUpdateWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(tenantId).toBe(scopedActor.tenantId);
        },
        createAuditLogEntry,
        loadState: vi.fn(async () => state),
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        allowTeacherPdfThemeOverride: false,
        defaultPaperSize: "a4",
        defaultPdfTheme: "low_ink",
        forceSchoolBranding: true,
        includeFooterNote: true,
        includeTeacherReviewNote: true
      }
    });

    expect(result.tenant.id).toBe("tenant_unit");
    expect(result.exportPolicy).toMatchObject({
      defaultPaperSize: "a4",
      defaultPdfTheme: "low_ink",
      forceSchoolBranding: true
    });
  });

  it("persists production tenant export policy through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = {
      ...stateFile().snapshot,
      tenant: {
        id: "tenant_unit",
        name: "Tenant Unit"
      }
    } as EnterpriseSnapshot;
    const loadState = vi.fn(async () => {
      throw new Error("Production tenant export policy update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production tenant export policy update must not update JSON state.");
    });
    const persistTenantExportPolicyUpdateToPostgres = vi.fn(
      async ({ snapshot }) => snapshot
    );

    const result = await runTenantExportPolicyUpdateWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toBe(actor);
          expect(tenantId).toBe(actor.tenantId);
        },
        createAuditLogEntry,
        loadState,
        persistTenantExportPolicyUpdateToPostgres,
        updateState
      },
      request: {
        allowTeacherPdfThemeOverride: false,
        defaultPaperSize: "a4",
        defaultPdfTheme: "low_ink",
        forceSchoolBranding: true,
        includeFooterNote: true,
        includeTeacherReviewNote: true,
        watermarkLabel: "  District copy  "
      }
    });

    expect(result.exportPolicy).toMatchObject({
      allowTeacherPdfThemeOverride: false,
      defaultPaperSize: "a4",
      defaultPdfTheme: "low_ink",
      forceSchoolBranding: true,
      watermarkLabel: "District copy",
      updatedAt: now.toISOString()
    });
    expect(persistTenantExportPolicyUpdateToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "export.policy.updated",
          entityId: "tenant-export-policy",
          tenantId: actor.tenantId
        })
      ],
      snapshot: expect.objectContaining({
        exportPolicy: expect.objectContaining({
          defaultPaperSize: "a4",
          defaultPdfTheme: "low_ink",
          forceSchoolBranding: true
        }),
        tenant: expect.objectContaining({ id: actor.tenantId })
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("requires a PostgreSQL-backed base snapshot for production tenant export policy updates", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production tenant export policy update must not load JSON state.");
    });
    const updateState = vi.fn();

    await expect(
      runTenantExportPolicyUpdateWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          persistTenantExportPolicyUpdateToPostgres: vi.fn(),
          updateState
        },
        request: {
          allowTeacherPdfThemeOverride: false,
          defaultPaperSize: "a4",
          defaultPdfTheme: "low_ink",
          forceSchoolBranding: true,
          includeFooterNote: true,
          includeTeacherReviewNote: true
        }
      })
    ).rejects.toMatchObject({
      status: 503,
      message:
        "PostgreSQL-authoritative tenant export policy update requires a PostgreSQL-backed base snapshot."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects export policy updates outside tenant scope", async () => {
    let state = stateFile("other_tenant");
    const createAudit = vi.fn(createAuditLogEntry);

    await expect(
      runTenantExportPolicyUpdateWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: (scopedActor, tenantId) => {
            if (tenantId !== scopedActor.tenantId) {
              throw new Error("Tenant mismatch");
            }
          },
          createAuditLogEntry: createAudit,
          loadState: async () => state,
          updateState: async (mutator) => {
            state = mutator(state);
            return state;
          }
        },
        request: {
          allowTeacherPdfThemeOverride: true,
          defaultPaperSize: "letter",
          defaultPdfTheme: "clean",
          forceSchoolBranding: false,
          includeFooterNote: true,
          includeTeacherReviewNote: true
        }
      })
    ).rejects.toThrow("Tenant mismatch");
    expect(createAudit).not.toHaveBeenCalled();
  });

  it("rejects malformed export policy input before mutation state access", async () => {
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async () => stateFile());
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid export policy input");
    });
    const createAudit = vi.fn(createAuditLogEntry);

    await expect(
      runTenantExportPolicyUpdateWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry: createAudit,
          loadState,
          updateState
        },
        request: {
          allowTeacherPdfThemeOverride: true,
          defaultPaperSize: "tabloid",
          defaultPdfTheme: "clean",
          forceSchoolBranding: false,
          includeFooterNote: true,
          includeTeacherReviewNote: true,
          tenantId: "attacker_tenant",
          watermarkLabel: "District\u0000copy"
        } as unknown as UpdateTenantExportPolicyInput
      })
    ).rejects.toThrow("Enterprise tenant export policy input is invalid");

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAudit).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant tenant export policy base snapshots before state access", async () => {
    let state = stateFile();
    const assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant export policy baseline rejected");
    });
    const loadState = vi.fn(async () => state);
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
      state = mutator(state);
      return state;
    });
    const createAudit = vi.fn(createAuditLogEntry);
    const baseSnapshot = {
      ...state.snapshot,
      tenant: { id: "tenant_escape" }
    } as EnterpriseSnapshot;

    await expect(
      runTenantExportPolicyUpdateWorkflow({
        actor,
        baseSnapshot,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry: createAudit,
          loadState,
          updateState
        },
        request: {
          allowTeacherPdfThemeOverride: false,
          defaultPaperSize: "a4",
          defaultPdfTheme: "low_ink",
          forceSchoolBranding: true,
          includeFooterNote: true,
          includeTeacherReviewNote: true
        }
      })
    ).rejects.toThrow("cross-tenant export policy baseline rejected");

    expect(assertTenantScoped).toHaveBeenCalledWith(actor, "tenant_escape");
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAudit).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant tenant export policy live state before audit or persistence", async () => {
    let state = stateFile();
    const liveState = stateFile("tenant_escape");
    const assertTenantScoped = vi.fn((_scopedActor, tenantId) => {
      if (tenantId === "tenant_escape") {
        throw new Error("cross-tenant export policy live state rejected");
      }
    });
    const createAudit = vi.fn(createAuditLogEntry);

    await expect(
      runTenantExportPolicyUpdateWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry: createAudit,
          loadState: async () => state,
          updateState: async (mutator) => {
            state = mutator(liveState);
            return state;
          }
        },
        request: {
          allowTeacherPdfThemeOverride: false,
          defaultPaperSize: "a4",
          defaultPdfTheme: "low_ink",
          forceSchoolBranding: true,
          includeFooterNote: true,
          includeTeacherReviewNote: true
        }
      })
    ).rejects.toThrow("cross-tenant export policy live state rejected");

    expect(assertTenantScoped).toHaveBeenNthCalledWith(1, actor, "tenant_unit");
    expect(assertTenantScoped).toHaveBeenNthCalledWith(2, actor, "tenant_escape");
    expect(createAudit).not.toHaveBeenCalled();
    expect(liveState.snapshot.exportPolicy.defaultPdfTheme).toBe("clean");
    expect(liveState.auditLog).toEqual([]);
  });
});
