import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseIdpDirectoryReadinessSummary,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  HardenEnterpriseIdpDirectoryInput,
  IdpDirectoryUserRow,
  IdentityProviderDirectorySyncRun,
  RunIdentityProviderDirectorySyncInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  runIdpDirectoryReadinessHardeningWorkflow,
  type IdpDirectoryReadinessActor,
  type IdpDirectoryReadinessDependencies
} from "./enterpriseIdpDirectoryReadinessWorkflow";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function testSnapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    ...overrides
  };
}

function actor(): IdpDirectoryReadinessActor {
  return {
    id: "admin_unit",
    tenantId: enterpriseSnapshot.tenant.id,
    name: "Admin Unit"
  };
}

function forbiddenTenantError(): Error & { status: number } {
  return Object.assign(new Error("Tenant scope mismatch"), { status: 403 });
}

function assertTenantScopedForTest(
  _actor: IdpDirectoryReadinessActor,
  tenantId?: string
): void {
  if (tenantId !== enterpriseSnapshot.tenant.id) {
    throw forbiddenTenantError();
  }
}

function syncRun(
  request: RunIdentityProviderDirectorySyncInput,
  status: IdentityProviderDirectorySyncRun["status"]
): IdentityProviderDirectorySyncRun {
  return {
    id: `idp_sync_${request.mode}`,
    tenantId: enterpriseSnapshot.tenant.id,
    providerName: request.providerName,
    mode: request.mode,
    trigger: request.trigger,
    status,
    summary: {
      usersSeen: request.users.length,
      staffToCreate: request.mode === "apply" ? 1 : 0,
      staffToUpdate: 0,
      staffToDeprovision: 0,
      sessionsToRevoke: 0,
      skipped: 0,
      warnings: 0,
      errors: status === "blocked" ? 1 : 0
    },
    issues: [],
    requestedById: "admin_unit",
    requestedByName: "Admin Unit",
    createdAt: "2026-06-15T12:00:00.000Z",
    appliedAt: request.mode === "apply" ? "2026-06-15T12:01:00.000Z" : undefined
  };
}

function dependencies(input: {
  assertTenantScoped?: IdpDirectoryReadinessDependencies<IdpDirectoryReadinessActor>["assertTenantScoped"];
  baseSnapshots?: (EnterpriseSnapshot | undefined)[];
  calls: RunIdentityProviderDirectorySyncInput[];
  state: EnterpriseStateFile;
  dryRunStatus?: IdentityProviderDirectorySyncRun["status"];
}): IdpDirectoryReadinessDependencies<IdpDirectoryReadinessActor> {
  return {
    assertTenantScoped: input.assertTenantScoped ?? assertTenantScopedForTest,
    buildEnterpriseIdpDirectoryReadinessSummary: (snapshot): EnterpriseIdpDirectoryReadinessSummary =>
      ({
        tenantId: snapshot.tenant.id,
        status: snapshot.idpDirectorySyncRuns[0]?.status === "blocked" ? "blocked" : "ready"
      }) as EnterpriseIdpDirectoryReadinessSummary,
    buildEnterpriseProcurementReadinessPacket: (): EnterpriseProcurementReadinessPacket =>
      ({ requiredActions: [] }) as unknown as EnterpriseProcurementReadinessPacket,
    defaultIdpDirectoryHardeningUsers: (_snapshot, request) => [
      {
        email: `directory.admin@${request.staffEmailDomain ?? "northview.edu"}`,
        name: "Directory Admin",
        status: "active",
        groups: [request.adminGroup ?? "admins"]
      }
    ],
    identityProviderDirectoryAdapterFromName: (providerName) =>
      providerName.toLowerCase().includes("okta") ? "okta_scim" : "generic_scim",
    loadState: async () => input.state,
    runIdentityProviderDirectorySync: async (request, _actor, baseSnapshot) => {
      input.calls.push(request);
      input.baseSnapshots?.push(baseSnapshot);
      const status =
        request.mode === "dry_run" ? input.dryRunStatus ?? "completed" : "completed";
      const run = syncRun(request, status);
      const sourceSnapshot = baseSnapshot ?? input.state.snapshot;

      input.state = {
        ...input.state,
        snapshot: {
          ...sourceSnapshot,
          idpDirectorySyncRuns: [run, ...sourceSnapshot.idpDirectorySyncRuns]
        }
      };

      return {
        snapshot: input.state.snapshot,
        syncRun: run
      };
    }
  };
}

describe("enterprise IdP directory readiness workflow", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects malformed IdP directory readiness input before state access", async () => {
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => ({
      auditLog: [],
      schemaVersion: 1,
      snapshot: testSnapshot({ idpDirectorySyncRuns: [] }),
      updatedAt: "2026-06-15T12:00:00.000Z"
    }));
    const assertTenantScoped = vi.fn(assertTenantScopedForTest);
    const buildEnterpriseIdpDirectoryReadinessSummary = vi.fn(
      (): EnterpriseIdpDirectoryReadinessSummary =>
        ({ status: "ready" }) as unknown as EnterpriseIdpDirectoryReadinessSummary
    );
    const buildEnterpriseProcurementReadinessPacket = vi.fn(
      (): EnterpriseProcurementReadinessPacket =>
        ({ requiredActions: [] }) as unknown as EnterpriseProcurementReadinessPacket
    );
    const defaultIdpDirectoryHardeningUsers = vi.fn(() => []);
    const identityProviderDirectoryAdapterFromName = vi.fn(() => "generic_scim" as const);
    const runIdentityProviderDirectorySync = vi.fn(
      async (
        request: RunIdentityProviderDirectorySyncInput
      ): Promise<{ snapshot: EnterpriseSnapshot; syncRun: IdentityProviderDirectorySyncRun }> => ({
        snapshot: testSnapshot({ idpDirectorySyncRuns: [syncRun(request, "completed")] }),
        syncRun: syncRun(request, "completed")
      })
    );

    await expect(
      runIdpDirectoryReadinessHardeningWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped,
          buildEnterpriseIdpDirectoryReadinessSummary,
          buildEnterpriseProcurementReadinessPacket,
          defaultIdpDirectoryHardeningUsers,
          identityProviderDirectoryAdapterFromName,
          loadState,
          runIdentityProviderDirectorySync
        },
        request: {
          adapter: "ldap_bind",
          providerName: "Okta\u0000Workforce",
          staffEmailDomain: "unsafe domain",
          tenantId: "tenant_escape"
        } as unknown as HardenEnterpriseIdpDirectoryInput
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise IdP directory readiness input is invalid"),
      status: 400
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(defaultIdpDirectoryHardeningUsers).not.toHaveBeenCalled();
    expect(identityProviderDirectoryAdapterFromName).not.toHaveBeenCalled();
    expect(runIdentityProviderDirectorySync).not.toHaveBeenCalled();
    expect(buildEnterpriseIdpDirectoryReadinessSummary).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant IdP directory readiness base snapshots before state access", async () => {
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => ({
      auditLog: [],
      schemaVersion: 1,
      snapshot: testSnapshot({ idpDirectorySyncRuns: [] }),
      updatedAt: "2026-06-15T12:00:00.000Z"
    }));
    const assertTenantScoped = vi.fn(assertTenantScopedForTest);
    const buildEnterpriseIdpDirectoryReadinessSummary = vi.fn(
      (): EnterpriseIdpDirectoryReadinessSummary =>
        ({ status: "ready" }) as unknown as EnterpriseIdpDirectoryReadinessSummary
    );
    const buildEnterpriseProcurementReadinessPacket = vi.fn(
      (): EnterpriseProcurementReadinessPacket =>
        ({ requiredActions: [] }) as unknown as EnterpriseProcurementReadinessPacket
    );
    const defaultIdpDirectoryHardeningUsers = vi.fn(() => []);
    const identityProviderDirectoryAdapterFromName = vi.fn(() => "generic_scim" as const);
    const runIdentityProviderDirectorySync = vi.fn();
    const crossTenantSnapshot = testSnapshot({
      tenant: {
        ...enterpriseSnapshot.tenant,
        id: "tenant_escape"
      }
    });

    await expect(
      runIdpDirectoryReadinessHardeningWorkflow({
        actor: actor(),
        baseSnapshot: crossTenantSnapshot,
        dependencies: {
          assertTenantScoped,
          buildEnterpriseIdpDirectoryReadinessSummary,
          buildEnterpriseProcurementReadinessPacket,
          defaultIdpDirectoryHardeningUsers,
          identityProviderDirectoryAdapterFromName,
          loadState,
          runIdentityProviderDirectorySync
        },
        request: {
          providerName: "Okta Workforce",
          staffEmailDomain: "school.example"
        }
      })
    ).rejects.toMatchObject({
      status: 403
    });

    expect(assertTenantScoped).toHaveBeenCalledWith(actor(), "tenant_escape");
    expect(loadState).not.toHaveBeenCalled();
    expect(defaultIdpDirectoryHardeningUsers).not.toHaveBeenCalled();
    expect(identityProviderDirectoryAdapterFromName).not.toHaveBeenCalled();
    expect(runIdentityProviderDirectorySync).not.toHaveBeenCalled();
    expect(buildEnterpriseIdpDirectoryReadinessSummary).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant IdP directory sync snapshots before apply or evidence", async () => {
    const baseState: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: testSnapshot({ idpDirectorySyncRuns: [] }),
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    const loadState = vi.fn(async (): Promise<EnterpriseStateFile> => baseState);
    const assertTenantScoped = vi.fn(assertTenantScopedForTest);
    const buildEnterpriseIdpDirectoryReadinessSummary = vi.fn(
      (): EnterpriseIdpDirectoryReadinessSummary =>
        ({ status: "ready" }) as unknown as EnterpriseIdpDirectoryReadinessSummary
    );
    const buildEnterpriseProcurementReadinessPacket = vi.fn(
      (): EnterpriseProcurementReadinessPacket =>
        ({ requiredActions: [] }) as unknown as EnterpriseProcurementReadinessPacket
    );
    const defaultIdpDirectoryHardeningUsers = vi.fn(
      (): IdpDirectoryUserRow[] => [
        {
          email: "directory.admin@school.example",
          groups: ["admins"],
          name: "Directory Admin",
          status: "active"
        }
      ]
    );
    const identityProviderDirectoryAdapterFromName = vi.fn(() => "okta_scim" as const);
    const crossTenantSnapshot = testSnapshot({
      idpDirectorySyncRuns: [],
      tenant: {
        ...enterpriseSnapshot.tenant,
        id: "tenant_escape"
      }
    });
    const runIdentityProviderDirectorySync = vi.fn(
      async (
        request: RunIdentityProviderDirectorySyncInput
      ): Promise<{ snapshot: EnterpriseSnapshot; syncRun: IdentityProviderDirectorySyncRun }> => ({
        snapshot: crossTenantSnapshot,
        syncRun: syncRun(request, "completed")
      })
    );

    await expect(
      runIdpDirectoryReadinessHardeningWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped,
          buildEnterpriseIdpDirectoryReadinessSummary,
          buildEnterpriseProcurementReadinessPacket,
          defaultIdpDirectoryHardeningUsers,
          identityProviderDirectoryAdapterFromName,
          loadState,
          runIdentityProviderDirectorySync
        },
        request: {
          providerName: "Okta Workforce",
          staffEmailDomain: "school.example"
        }
      })
    ).rejects.toMatchObject({
      status: 403
    });

    expect(loadState).toHaveBeenCalledTimes(1);
    expect(runIdentityProviderDirectorySync).toHaveBeenCalledTimes(1);
    expect(runIdentityProviderDirectorySync.mock.calls[0]?.[0].mode).toBe("dry_run");
    expect(assertTenantScoped).toHaveBeenCalledWith(actor(), "tenant_escape");
    expect(buildEnterpriseIdpDirectoryReadinessSummary).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant IdP directory latest state before procurement evidence", async () => {
    const firstState: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: testSnapshot({ idpDirectorySyncRuns: [] }),
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    const crossTenantState: EnterpriseStateFile = {
      ...firstState,
      snapshot: testSnapshot({
        idpDirectorySyncRuns: [],
        tenant: {
          ...enterpriseSnapshot.tenant,
          id: "tenant_escape"
        }
      })
    };
    const loadState = vi
      .fn(async (): Promise<EnterpriseStateFile> => firstState)
      .mockResolvedValueOnce(firstState)
      .mockResolvedValueOnce(crossTenantState);
    const assertTenantScoped = vi.fn(assertTenantScopedForTest);
    const buildEnterpriseIdpDirectoryReadinessSummary = vi.fn(
      (): EnterpriseIdpDirectoryReadinessSummary =>
        ({ status: "ready" }) as unknown as EnterpriseIdpDirectoryReadinessSummary
    );
    const buildEnterpriseProcurementReadinessPacket = vi.fn(
      (): EnterpriseProcurementReadinessPacket =>
        ({ requiredActions: [] }) as unknown as EnterpriseProcurementReadinessPacket
    );
    const defaultIdpDirectoryHardeningUsers = vi.fn(
      (): IdpDirectoryUserRow[] => [
        {
          email: "directory.admin@school.example",
          groups: ["admins"],
          name: "Directory Admin",
          status: "active"
        }
      ]
    );
    const identityProviderDirectoryAdapterFromName = vi.fn(() => "okta_scim" as const);
    const runIdentityProviderDirectorySync = vi.fn(
      async (
        request: RunIdentityProviderDirectorySyncInput,
        _actor: IdpDirectoryReadinessActor,
        baseSnapshot?: EnterpriseSnapshot
      ): Promise<{ snapshot: EnterpriseSnapshot; syncRun: IdentityProviderDirectorySyncRun }> => {
        const run = syncRun(request, "completed");

        return {
          snapshot: {
            ...(baseSnapshot ?? firstState.snapshot),
            idpDirectorySyncRuns: [
              run,
              ...(baseSnapshot ?? firstState.snapshot).idpDirectorySyncRuns
            ]
          },
          syncRun: run
        };
      }
    );

    await expect(
      runIdpDirectoryReadinessHardeningWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped,
          buildEnterpriseIdpDirectoryReadinessSummary,
          buildEnterpriseProcurementReadinessPacket,
          defaultIdpDirectoryHardeningUsers,
          identityProviderDirectoryAdapterFromName,
          loadState,
          runIdentityProviderDirectorySync
        },
        request: {
          providerName: "Okta Workforce",
          staffEmailDomain: "school.example"
        }
      })
    ).rejects.toMatchObject({
      status: 403
    });

    expect(loadState).toHaveBeenCalledTimes(2);
    expect(runIdentityProviderDirectorySync).toHaveBeenCalledTimes(2);
    expect(runIdentityProviderDirectorySync.mock.calls.map((call) => call[0].mode)).toEqual([
      "dry_run",
      "apply"
    ]);
    expect(assertTenantScoped).toHaveBeenCalledWith(actor(), "tenant_escape");
    expect(buildEnterpriseIdpDirectoryReadinessSummary).not.toHaveBeenCalled();
    expect(buildEnterpriseProcurementReadinessPacket).not.toHaveBeenCalled();
  });

  it("runs dry-run and apply when reconciliation completes", async () => {
    const calls: RunIdentityProviderDirectorySyncInput[] = [];
    const state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: testSnapshot({ idpDirectorySyncRuns: [] }),
      updatedAt: "2026-06-15T12:00:00.000Z"
    };

    const result = await runIdpDirectoryReadinessHardeningWorkflow({
      actor: actor(),
      dependencies: dependencies({ calls, state }),
      request: {
        providerName: "Okta Workforce",
        staffEmailDomain: "school.example"
      }
    });

    expect(calls.map((call) => call.mode)).toEqual(["dry_run", "apply"]);
    expect(calls.every((call) => call.adapter === "okta_scim")).toBe(true);
    expect(result.dryRun.status).toBe("completed");
    expect(result.applyRun?.status).toBe("completed");
    expect(result.snapshot.idpDirectorySyncRuns[0]).toMatchObject({
      mode: "apply",
      providerName: "Okta Workforce"
    });
  });

  it("does not apply when dry-run is blocked", async () => {
    const calls: RunIdentityProviderDirectorySyncInput[] = [];
    const state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: testSnapshot({ idpDirectorySyncRuns: [] }),
      updatedAt: "2026-06-15T12:00:00.000Z"
    };

    const result = await runIdpDirectoryReadinessHardeningWorkflow({
      actor: actor(),
      dependencies: dependencies({ calls, dryRunStatus: "blocked", state }),
      request: {}
    });

    expect(calls.map((call) => call.mode)).toEqual(["dry_run"]);
    expect(result.dryRun.status).toBe("blocked");
    expect(result.applyRun).toBeUndefined();
  });

  it("passes the authoritative base snapshot through dry-run and apply", async () => {
    const calls: RunIdentityProviderDirectorySyncInput[] = [];
    const baseSnapshots: (EnterpriseSnapshot | undefined)[] = [];
    const state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: testSnapshot({
        idpDirectorySyncRuns: [],
        sso: {
          ...enterpriseSnapshot.sso,
          provider: "SAML"
        }
      }),
      updatedAt: "2026-06-15T12:00:00.000Z"
    };
    const baseSnapshot = testSnapshot({
      idpDirectorySyncRuns: [],
      sso: {
        ...enterpriseSnapshot.sso,
        provider: "Microsoft Entra ID"
      }
    });

    const result = await runIdpDirectoryReadinessHardeningWorkflow({
      actor: actor(),
      baseSnapshot,
      dependencies: dependencies({ baseSnapshots, calls, state }),
      request: {
        staffEmailDomain: "school.example"
      }
    });

    expect(calls.map((call) => call.providerName)).toEqual([
      "Microsoft Entra ID SCIM",
      "Microsoft Entra ID SCIM"
    ]);
    expect(baseSnapshots[0]?.sso.provider).toBe("Microsoft Entra ID");
    expect(baseSnapshots[1]?.idpDirectorySyncRuns[0]?.mode).toBe("dry_run");
    expect(result.snapshot.sso.provider).toBe("Microsoft Entra ID");
    expect(result.snapshot.idpDirectorySyncRuns[0]).toMatchObject({
      mode: "apply"
    });
  });

  it("hardens production IdP directory readiness through PostgreSQL child snapshots without file reloads", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const calls: RunIdentityProviderDirectorySyncInput[] = [];
    const baseAuditLog = [
      {
        action: "idp.directory_sync.run",
        actorId: "admin_unit",
        actorName: "Admin Unit",
        actorRoles: ["owner"],
        createdAt: "2026-06-15T12:00:00.000Z",
        entityId: "idp_sync_existing",
        entityType: "idp_directory_sync",
        id: "audit_existing_idp",
        tenantId: enterpriseSnapshot.tenant.id
      }
    ] as EnterpriseStateFile["auditLog"];
    const baseSnapshot = testSnapshot({ idpDirectorySyncRuns: [] });
    const loadState = vi.fn(async () => {
      throw new Error("Production IdP directory readiness must not load JSON state.");
    });
    const buildEnterpriseProcurementReadinessPacket = vi.fn((snapshot, auditLog) => {
      expect(snapshot.tenant.id).toBe(baseSnapshot.tenant.id);
      expect(auditLog).toBe(baseAuditLog);
      return ({ requiredActions: [] }) as unknown as EnterpriseProcurementReadinessPacket;
    });

    const result = await runIdpDirectoryReadinessHardeningWorkflow({
      actor: actor(),
      baseAuditLog,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: assertTenantScopedForTest,
        buildEnterpriseIdpDirectoryReadinessSummary: (snapshot): EnterpriseIdpDirectoryReadinessSummary =>
          ({
            tenantId: snapshot.tenant.id,
            status: "ready"
          }) as EnterpriseIdpDirectoryReadinessSummary,
        buildEnterpriseProcurementReadinessPacket,
        defaultIdpDirectoryHardeningUsers: (_snapshot, request) => [
          {
            email: `directory.admin@${request.staffEmailDomain ?? "northview.edu"}`,
            groups: [request.adminGroup ?? "admins"],
            name: "Directory Admin",
            status: "active"
          }
        ],
        identityProviderDirectoryAdapterFromName: () => "okta_scim",
        loadState,
        runIdentityProviderDirectorySync: async (request, _actor, syncBaseSnapshot) => {
          calls.push(request);
          const run = syncRun(request, "completed");
          const sourceSnapshot = syncBaseSnapshot ?? baseSnapshot;

          return {
            snapshot: {
              ...sourceSnapshot,
              idpDirectorySyncRuns: [run, ...sourceSnapshot.idpDirectorySyncRuns]
            },
            syncRun: run
          };
        }
      },
      request: {
        providerName: "Okta Workforce",
        staffEmailDomain: "school.example"
      }
    });

    expect(calls.map((call) => call.mode)).toEqual(["dry_run", "apply"]);
    expect(result.snapshot.idpDirectorySyncRuns[0]).toMatchObject({
      mode: "apply",
      providerName: "Okta Workforce"
    });
    expect(result.procurementReadiness).toEqual({ requiredActions: [] });
    expect(loadState).not.toHaveBeenCalled();
  });

  it("requires PostgreSQL authority before production IdP directory readiness state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const loadState = vi.fn(async () => {
      throw new Error("Production IdP directory readiness must not load JSON state.");
    });
    const runIdentityProviderDirectorySync = vi.fn();

    await expect(
      runIdpDirectoryReadinessHardeningWorkflow({
        actor: actor(),
        dependencies: {
          assertTenantScoped: vi.fn(),
          buildEnterpriseIdpDirectoryReadinessSummary: vi.fn(),
          buildEnterpriseProcurementReadinessPacket: vi.fn(),
          defaultIdpDirectoryHardeningUsers: vi.fn(),
          identityProviderDirectoryAdapterFromName: vi.fn(),
          loadState,
          runIdentityProviderDirectorySync
        },
        request: {
          providerName: "Okta Workforce",
          staffEmailDomain: "school.example"
        }
      })
    ).rejects.toMatchObject({
      status: 503,
      message:
        "PostgreSQL-authoritative IdP directory readiness hardening requires a PostgreSQL-backed base snapshot."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(runIdentityProviderDirectorySync).not.toHaveBeenCalled();
  });
});
