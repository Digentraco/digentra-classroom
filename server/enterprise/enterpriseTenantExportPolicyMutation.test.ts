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
  name: "Admin Unit",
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
    actorName: auditActor.name,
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
          expect(scopedActor).toMatchObject(actor);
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
          expect(scopedActor).toMatchObject(actor);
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
    const assertTenantScoped = vi.fn();

    await expect(
      runTenantExportPolicyUpdateWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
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
    ).rejects.toMatchObject({
      message: "Tenant export policy baseline snapshot is not scoped to the acting tenant.",
      status: 403
    });
    expect(assertTenantScoped).not.toHaveBeenCalled();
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

  it("rejects malformed tenant export policy actors before state access", async () => {
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async () => stateFile());
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid export policy actor");
    });
    const createAudit = vi.fn(createAuditLogEntry);

    await expect(
      runTenantExportPolicyUpdateWorkflow({
        actor: {
          ...actor,
          name: "Admin\u0000Unit"
        },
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
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise tenant export policy actor is invalid"),
      status: 400
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAudit).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant tenant export policy base snapshots before state access", async () => {
    let state = stateFile();
    const assertTenantScoped = vi.fn();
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
    ).rejects.toMatchObject({
      message: "Tenant export policy base snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAudit).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant persisted production tenant export policy snapshots", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = {
      ...stateFile().snapshot,
      tenant: {
        id: "tenant_unit",
        name: "Tenant Unit"
      }
    } as EnterpriseSnapshot;
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async () => {
      throw new Error("Production tenant export policy update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production tenant export policy update must not update JSON state.");
    });
    const createAudit = vi.fn(createAuditLogEntry);
    const persistTenantExportPolicyUpdateToPostgres = vi.fn(async (input: {
      auditLog: AuditLogEntry[];
      snapshot: EnterpriseSnapshot;
    }): Promise<EnterpriseSnapshot> => ({
      ...input.snapshot,
      tenant: {
        ...input.snapshot.tenant,
        id: "tenant_escape"
      }
    }));

    await expect(
      runTenantExportPolicyUpdateWorkflow({
        actor,
        baseSnapshot,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry: createAudit,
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
          includeTeacherReviewNote: true
        }
      })
    ).rejects.toMatchObject({
      message: "Persisted tenant export policy snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAudit).toHaveBeenCalledTimes(1);
    expect(persistTenantExportPolicyUpdateToPostgres).toHaveBeenCalledTimes(1);
  });

  it("rejects cross-tenant tenant export policy live state before audit or persistence", async () => {
    let state = stateFile();
    const liveState = stateFile("tenant_escape");
    const assertTenantScoped = vi.fn();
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
    ).rejects.toMatchObject({
      message: "Tenant export policy live snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(assertTenantScoped).toHaveBeenCalledTimes(1);
    expect(assertTenantScoped).toHaveBeenNthCalledWith(1, expect.objectContaining(actor), "tenant_unit");
    expect(createAudit).not.toHaveBeenCalled();
    expect(liveState.snapshot.exportPolicy.defaultPdfTheme).toBe("clean");
    expect(liveState.auditLog).toEqual([]);
  });
});
