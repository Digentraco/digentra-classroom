import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildDatabaseReadinessCheck,
  buildRuntimeDatabaseReadinessEvidence,
  evaluateRuntimeDatabaseReadinessEvidence,
  type RuntimeDatabaseReadinessEvidence
} from "./databaseReadiness";
import { closePostgresPool, getPostgresPoolTelemetry } from "./pool";

function healthyEvidence(): RuntimeDatabaseReadinessEvidence {
  return {
    migrations: {
      appliedCount: 18,
      dirtyCount: 0,
      expectedCount: 18,
      latestAppliedAt: "2026-06-18T00:00:00.000Z",
      pendingCount: 0
    },
    rls: {
      forceRlsTables: 24,
      missingForceRlsTables: [],
      missingPolicyTables: [],
      missingRlsTables: [],
      policyTables: 24,
      rlsEnabledTables: 24,
      tenantScopedTables: 24
    },
    runtime: {
      applicationName: "digentra-classroom-api",
      databaseName: "digentra_classroom",
      idleInTransactionSessionTimeout: "60s",
      lockTimeout: "5s",
      statementTimeout: "30s",
      userName: "digentra_app"
    }
  };
}

describe("database readiness", () => {
  afterEach(async () => {
    vi.unstubAllEnvs();
    await closePostgresPool();
  });

  it("skips database readiness when the runtime is not configured for Postgres", async () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "file");

    await expect(buildDatabaseReadinessCheck()).resolves.toMatchObject({
      name: "database",
      required: false,
      status: "skip"
    });
    expect(getPostgresPoolTelemetry()).toMatchObject({
      configured: false,
      initialized: false,
      status: "not_configured"
    });
  });

  it("fails readiness when the Postgres backend is selected without DATABASE_URL", async () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    await expect(buildDatabaseReadinessCheck()).resolves.toMatchObject({
      details: {
        message: "DATABASE_URL is required when PostgreSQL enterprise state or production runtime is active."
      },
      name: "database",
      required: true,
      status: "fail"
    });
  });

  it("fails readiness when production runtime is active without DATABASE_URL", async () => {
    vi.stubEnv("DATABASE_URL", "");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "file");
    vi.stubEnv("NODE_ENV", "production");

    await expect(buildDatabaseReadinessCheck()).resolves.toMatchObject({
      name: "database",
      required: true,
      status: "fail"
    });
  });

  it("passes runtime evidence when migrations, tenant RLS, and timeout posture are healthy", () => {
    expect(evaluateRuntimeDatabaseReadinessEvidence(healthyEvidence())).toEqual([]);
  });

  it("normalizes empty PostgreSQL aggregate strings before evaluating tenant RLS gaps", async () => {
    const client = {
      query: vi
        .fn()
        .mockResolvedValueOnce({
          rows: [
            {
              applicationName: "digentra-classroom-api",
              databaseName: "digentra_classroom",
              idleInTransactionSessionTimeout: "60s",
              lockTimeout: "5s",
              statementTimeout: "30s",
              userName: "digentra_app"
            }
          ]
        })
        .mockResolvedValueOnce({
          rows: [
            {
              appliedCount: "103",
              dirtyCount: "0",
              latestAppliedAt: "2026-06-23T00:00:00.000Z"
            }
          ]
        })
        .mockResolvedValueOnce({
          rows: [
            {
              forceRlsTables: "24",
              missingForceRlsTables: "{}",
              missingPolicyTables: "[]",
              missingRlsTables: [],
              policyTables: "24",
              rlsEnabledTables: "24",
              tenantScopedTables: "24"
            }
          ]
        })
    };

    const evidence = await buildRuntimeDatabaseReadinessEvidence(client, 103);

    expect(evidence.rls).toMatchObject({
      missingForceRlsTables: [],
      missingPolicyTables: [],
      missingRlsTables: []
    });
    expect(evaluateRuntimeDatabaseReadinessEvidence(evidence)).toEqual([]);
  });

  it("fails closed when runtime evidence shows migration drift, disabled timeouts, or tenant RLS gaps", () => {
    const evidence = healthyEvidence();
    evidence.runtime.statementTimeout = "0";
    evidence.runtime.lockTimeout = "0";
    evidence.runtime.idleInTransactionSessionTimeout = "0";
    evidence.migrations.appliedCount = 17;
    evidence.migrations.dirtyCount = 1;
    evidence.migrations.pendingCount = 1;
    evidence.rls.missingRlsTables = ["enterprise_assignments"];
    evidence.rls.missingForceRlsTables = ["enterprise_audit_log"];
    evidence.rls.missingPolicyTables = ["enterprise_users"];

    expect(evaluateRuntimeDatabaseReadinessEvidence(evidence)).toEqual(
      expect.arrayContaining([
        "statement-timeout-disabled",
        "lock-timeout-disabled",
        "idle-in-transaction-timeout-disabled",
        "pending-applied-migrations",
        "dirty-migration-history",
        "tenant-table-rls-disabled",
        "tenant-table-force-rls-missing",
        "tenant-table-policy-missing"
      ])
    );
  });

  it("fails closed when no tenant-scoped tables are observable in the runtime schema", () => {
    const evidence = healthyEvidence();
    evidence.rls.tenantScopedTables = 0;
    evidence.rls.rlsEnabledTables = 0;
    evidence.rls.forceRlsTables = 0;
    evidence.rls.policyTables = 0;

    expect(evaluateRuntimeDatabaseReadinessEvidence(evidence)).toContain(
      "missing-tenant-scoped-tables"
    );
  });
});
