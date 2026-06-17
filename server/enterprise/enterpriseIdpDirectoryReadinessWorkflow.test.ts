import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseIdpDirectoryReadinessSummary,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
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
  calls: RunIdentityProviderDirectorySyncInput[];
  state: EnterpriseStateFile;
  dryRunStatus?: IdentityProviderDirectorySyncRun["status"];
}): IdpDirectoryReadinessDependencies<IdpDirectoryReadinessActor> {
  return {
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
    runIdentityProviderDirectorySync: async (request) => {
      input.calls.push(request);
      const status =
        request.mode === "dry_run" ? input.dryRunStatus ?? "completed" : "completed";
      const run = syncRun(request, status);

      input.state = {
        ...input.state,
        snapshot: {
          ...input.state.snapshot,
          idpDirectorySyncRuns: [run, ...input.state.snapshot.idpDirectorySyncRuns]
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
});
