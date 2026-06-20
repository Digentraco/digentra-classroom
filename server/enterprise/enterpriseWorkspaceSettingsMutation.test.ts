import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  UpdateSchoolBrandingInput,
  WorkspaceMode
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
  name: "Admin Unit",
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
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("updates workspace mode with audit evidence", async () => {
    let state = stateFile();

    const result = await runWorkspaceModeUpdateWorkflow({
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
        loadState: vi.fn(async () => state),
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

  it("persists production workspace mode through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = {
      ...stateFile().snapshot,
      tenant: {
        id: "tenant_unit",
        name: "Tenant Unit"
      },
      user: {
        id: "admin_unit",
        mode: "teacher"
      }
    } as EnterpriseSnapshot;
    const loadState = vi.fn(async () => {
      throw new Error("Production workspace mode update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production workspace mode update must not update JSON state.");
    });
    const persistWorkspaceModeUpdateToPostgres = vi.fn(
      async ({ snapshot }) => snapshot
    );

    const result = await runWorkspaceModeUpdateWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toMatchObject(actor);
          expect(tenantId).toBe(actor.tenantId);
        },
        createAuditLogEntry,
        loadState,
        persistWorkspaceModeUpdateToPostgres,
        updateState
      },
      mode: "school"
    });

    expect(result.user.mode).toBe("school");
    expect(persistWorkspaceModeUpdateToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "workspace.mode.updated",
          entityId: actor.id,
          tenantId: actor.tenantId
        })
      ],
      snapshot: expect.objectContaining({
        tenant: expect.objectContaining({
          id: actor.tenantId
        }),
        user: expect.objectContaining({
          id: actor.id,
          mode: "school"
        })
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("persists production school branding through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = {
      ...stateFile().snapshot,
      branding: normalizeBranding({
        displayName: "Base Academy",
        primaryColor: "#445566"
      }),
      tenant: {
        id: "tenant_unit",
        name: "Tenant Unit"
      }
    } as EnterpriseSnapshot;
    const loadState = vi.fn(async () => {
      throw new Error("Production school branding update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production school branding update must not update JSON state.");
    });
    const persistSchoolBrandingUpdateToPostgres = vi.fn(
      async ({ snapshot }) => snapshot
    );

    const result = await runSchoolBrandingUpdateWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toMatchObject(actor);
          expect(tenantId).toBe(actor.tenantId);
        },
        createAuditLogEntry,
        loadState,
        persistSchoolBrandingUpdateToPostgres,
        updateState
      },
      request: {
        displayName: "  Northview Academy  ",
        footerNote: "  Review before distribution.  ",
        primaryColor: " #123ABC "
      }
    });

    expect(result.branding).toMatchObject({
      displayName: "Northview Academy",
      footerNote: "Review before distribution.",
      primaryColor: "#123abc"
    });
    expect(persistSchoolBrandingUpdateToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "branding.updated",
          entityId: "school-branding",
          tenantId: actor.tenantId,
          metadata: expect.objectContaining({
            displayName: "Northview Academy",
            primaryColor: "#123abc"
          })
        })
      ],
      snapshot: expect.objectContaining({
        branding: expect.objectContaining({
          displayName: "Northview Academy",
          primaryColor: "#123abc"
        }),
        tenant: expect.objectContaining({
          id: actor.tenantId
        })
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant persisted production workspace mode snapshots", async () => {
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
      throw new Error("Production workspace mode update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production workspace mode update must not update JSON state.");
    });
    const createAudit = vi.fn(createAuditLogEntry);
    const persistWorkspaceModeUpdateToPostgres = vi.fn(
      async ({ snapshot }: { auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot }) => ({
        ...snapshot,
        tenant: {
          ...snapshot.tenant,
          id: "tenant_escape"
        }
      })
    );

    await expect(
      runWorkspaceModeUpdateWorkflow({
        actor,
        baseSnapshot,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: createAudit,
          loadState,
          persistWorkspaceModeUpdateToPostgres,
          updateState
        },
        mode: "school"
      })
    ).rejects.toMatchObject({
      message: "Persisted workspace mode snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAudit).toHaveBeenCalledTimes(1);
    expect(persistWorkspaceModeUpdateToPostgres).toHaveBeenCalledTimes(1);
  });

  it("requires a PostgreSQL-backed base snapshot for production workspace mode updates", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production workspace mode update must not load JSON state.");
    });
    const updateState = vi.fn();

    await expect(
      runWorkspaceModeUpdateWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          persistWorkspaceModeUpdateToPostgres: vi.fn(),
          updateState
        },
        mode: "school"
      })
    ).rejects.toMatchObject({
      status: 503,
      message:
        "PostgreSQL-authoritative workspace mode update requires a PostgreSQL-backed base snapshot."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant persisted production school branding snapshots", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const baseSnapshot = {
      ...stateFile().snapshot,
      branding: normalizeBranding({
        displayName: "Base Academy",
        primaryColor: "#445566"
      }),
      tenant: {
        id: "tenant_unit",
        name: "Tenant Unit"
      }
    } as EnterpriseSnapshot;
    const loadState = vi.fn(async () => {
      throw new Error("Production school branding update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production school branding update must not update JSON state.");
    });
    const createAudit = vi.fn(createAuditLogEntry);
    const persistSchoolBrandingUpdateToPostgres = vi.fn(
      async ({ snapshot }: { auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot }) => ({
        ...snapshot,
        tenant: {
          ...snapshot.tenant,
          id: "tenant_escape"
        }
      })
    );

    await expect(
      runSchoolBrandingUpdateWorkflow({
        actor,
        baseSnapshot,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: createAudit,
          loadState,
          persistSchoolBrandingUpdateToPostgres,
          updateState
        },
        request: {
          displayName: "Northview Academy",
          footerNote: "Review before distribution.",
          primaryColor: "#123abc"
        }
      })
    ).rejects.toMatchObject({
      message: "Persisted school branding snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAudit).toHaveBeenCalledTimes(1);
    expect(persistSchoolBrandingUpdateToPostgres).toHaveBeenCalledTimes(1);
  });

  it("requires a PostgreSQL-backed base snapshot for production school branding updates", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production school branding update must not load JSON state.");
    });
    const updateState = vi.fn();

    await expect(
      runSchoolBrandingUpdateWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          persistSchoolBrandingUpdateToPostgres: vi.fn(),
          updateState
        },
        request: {
          displayName: "Northview Academy",
          footerNote: "Review before distribution.",
          primaryColor: "#123abc"
        }
      })
    ).rejects.toMatchObject({
      status: 503,
      message:
        "PostgreSQL-authoritative school branding update requires a PostgreSQL-backed base snapshot."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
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
        loadState: vi.fn(async () => state),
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
          loadState: async () => state,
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

  it("rejects malformed workspace mode input before mutation state access", async () => {
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async () => stateFile());
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid workspace mode input");
    });
    const createAudit = vi.fn(createAuditLogEntry);

    await expect(
      runWorkspaceModeUpdateWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry: createAudit,
          loadState,
          updateState
        },
        mode: "owner_console" as WorkspaceMode
      })
    ).rejects.toThrow("Enterprise workspace mode input is invalid");

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAudit).not.toHaveBeenCalled();
  });

  it("rejects malformed school branding input before mutation state access", async () => {
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async () => stateFile());
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid school branding input");
    });
    const createAudit = vi.fn(createAuditLogEntry);

    await expect(
      runSchoolBrandingUpdateWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry: createAudit,
          loadState,
          updateState
        },
        request: {
          displayName: "Northview\u0000Academy",
          footerNote: "Review before distribution.",
          logoUrl: "javascript:alert(1)",
          primaryColor: "#123abc",
          tenantId: "attacker_tenant"
        } as unknown as UpdateSchoolBrandingInput
      })
    ).rejects.toThrow("Enterprise school branding input is invalid");

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAudit).not.toHaveBeenCalled();
  });

  it("rejects malformed workspace settings actors before workspace state access", async () => {
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async () => stateFile());
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid workspace settings actor");
    });
    const createAudit = vi.fn(createAuditLogEntry);

    await expect(
      runWorkspaceModeUpdateWorkflow({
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
        mode: "school"
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise workspace settings actor is invalid"),
      status: 400
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAudit).not.toHaveBeenCalled();
  });

  it("rejects malformed workspace settings actors before branding state access", async () => {
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async () => stateFile());
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid branding actor");
    });
    const createAudit = vi.fn(createAuditLogEntry);

    await expect(
      runSchoolBrandingUpdateWorkflow({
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
          displayName: "Northview Academy",
          footerNote: "Review before distribution.",
          primaryColor: "#123abc"
        }
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise workspace settings actor is invalid"),
      status: 400
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAudit).not.toHaveBeenCalled();
  });

  it("rejects workspace updates outside tenant scope", async () => {
    let state = stateFile("other_tenant");
    const assertTenantScoped = vi.fn((scopedActor, tenantId) => {
      if (tenantId !== scopedActor.tenantId) {
        throw new Error("Tenant mismatch");
      }
    });
    const createAudit = vi.fn(createAuditLogEntry);

    await expect(
      runWorkspaceModeUpdateWorkflow({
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
        mode: "creator"
      })
    ).rejects.toMatchObject({
      message: "Workspace mode baseline snapshot is not scoped to the acting tenant.",
      status: 403
    });
    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(createAudit).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant workspace mode base snapshots before state access", async () => {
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
      runWorkspaceModeUpdateWorkflow({
        actor,
        baseSnapshot,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry: createAudit,
          loadState,
          updateState
        },
        mode: "school"
      })
    ).rejects.toMatchObject({
      message: "Workspace mode base snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAudit).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant branding base snapshots before state access", async () => {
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
      runSchoolBrandingUpdateWorkflow({
        actor,
        baseSnapshot,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry: createAudit,
          loadState,
          updateState
        },
        request: {
          displayName: "Northview Academy",
          footerNote: "Review before distribution.",
          primaryColor: "#123abc"
        }
      })
    ).rejects.toMatchObject({
      message: "School branding base snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAudit).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant workspace live state before audit or persistence", async () => {
    let state = stateFile();
    const liveState = stateFile("tenant_escape");
    const assertTenantScoped = vi.fn();
    const createAudit = vi.fn(createAuditLogEntry);

    await expect(
      runWorkspaceModeUpdateWorkflow({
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
        mode: "school"
      })
    ).rejects.toMatchObject({
      message: "Workspace mode live snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(assertTenantScoped).toHaveBeenCalledTimes(1);
    expect(assertTenantScoped).toHaveBeenNthCalledWith(1, expect.objectContaining(actor), "tenant_unit");
    expect(createAudit).not.toHaveBeenCalled();
    expect(liveState.snapshot.user.mode).toBe("teacher");
    expect(liveState.auditLog).toEqual([]);
  });

  it("rejects cross-tenant branding live state before audit or persistence", async () => {
    let state = stateFile();
    const liveState = stateFile("tenant_escape");
    const assertTenantScoped = vi.fn();
    const createAudit = vi.fn(createAuditLogEntry);

    await expect(
      runSchoolBrandingUpdateWorkflow({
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
          displayName: "Northview Academy",
          footerNote: "Review before distribution.",
          primaryColor: "#123abc"
        }
      })
    ).rejects.toMatchObject({
      message: "School branding live snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(assertTenantScoped).toHaveBeenCalledTimes(1);
    expect(assertTenantScoped).toHaveBeenNthCalledWith(1, expect.objectContaining(actor), "tenant_unit");
    expect(createAudit).not.toHaveBeenCalled();
    expect(liveState.snapshot.branding.displayName).not.toBe("Northview Academy");
    expect(liveState.auditLog).toEqual([]);
  });
});
