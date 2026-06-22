import { describe, expect, it, vi } from "vitest";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

const mocks = vi.hoisted(() => {
  const snapshot = {
    tenant: {
      id: "tenant_postgres_authority"
    }
  };

  return {
    assertNoEnterprisePostgresMirrorFailures: vi.fn(async () => undefined),
    getPostgresEnterpriseAuditLog: vi.fn(async () => []),
    getPostgresEnterpriseSnapshot: vi.fn(async () => snapshot),
    loadState: vi.fn(async (): Promise<EnterpriseStateFile> => ({
      auditLog: [],
      schemaVersion: 1,
      snapshot: snapshot as EnterpriseStateFile["snapshot"],
      updatedAt: "2026-06-22T12:00:00.000Z"
    }))
  };
});

vi.mock("./enterprisePostgresMirrorDivergence", () => ({
  assertNoEnterprisePostgresMirrorFailures:
    mocks.assertNoEnterprisePostgresMirrorFailures
}));

vi.mock("./enterprisePostgresReadModels", () => ({
  getPostgresEnterpriseAuditLog: mocks.getPostgresEnterpriseAuditLog,
  getPostgresEnterpriseSnapshot: mocks.getPostgresEnterpriseSnapshot
}));

vi.mock("./enterpriseRepositoryKernel", () => ({
  loadState: mocks.loadState
}));

describe("loadPostgresAuthoritativeRepositoryState", () => {
  it("uses runtime tenant authority without loading JSON state", async () => {
    const { loadPostgresAuthoritativeRepositoryState } = await import(
      "./enterprisePostgresAuthoritativeState"
    );

    const state = await loadPostgresAuthoritativeRepositoryState({
      includeAuditLog: true,
      environment: {
        ENTERPRISE_RUNTIME_TENANT_ID: "tenant_runtime"
      }
    });

    expect(state.snapshot.tenant.id).toBe("tenant_postgres_authority");
    expect(mocks.loadState).not.toHaveBeenCalled();
    expect(mocks.getPostgresEnterpriseSnapshot).toHaveBeenCalledWith(undefined);
    expect(mocks.getPostgresEnterpriseAuditLog).toHaveBeenCalledWith(undefined);
  });
});
