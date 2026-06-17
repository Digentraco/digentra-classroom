import { describe, expect, it } from "vitest";
import {
  evaluateDatabaseObservabilitySnapshot,
  type DatabaseObservabilitySnapshot
} from "./databaseObservabilitySnapshot";

const tenantScopedTables = ["enterprise_tenants", "enterprise_users"];

function validSnapshot(): DatabaseObservabilitySnapshot {
  return {
    activity: {
      activeConnections: 1,
      idleInTransactionConnections: 0,
      waitingOnLocks: 0
    },
    indexHealth: {
      indexCount: 12,
      invalidIndexCount: 0,
      invalidIndexNames: []
    },
    migrationHistory: {
      appliedCount: 9,
      dirtyCount: 0,
      latestAppliedAt: "2026-06-18T00:00:00.000Z"
    },
    rlsPolicyHealth: {
      enabledTenantTables: 2,
      policyCount: 2
    },
    runtimeSettings: {
      applicationName: "digentra-classroom-api",
      databaseName: "digentra_classroom",
      idleInTransactionSessionTimeout: "0",
      lockTimeout: "0",
      serverVersionNum: 160014,
      statementTimeout: "30s",
      userName: "digentra_app"
    },
    tableStats: tenantScopedTables.map((tableName) => ({
      estimatedDeadRows: 0,
      estimatedLiveRows: 10,
      indexScans: 4,
      lastAnalyze: null,
      lastVacuum: null,
      relationExists: true,
      sequentialScans: 1,
      tableName
    }))
  };
}

describe("database observability snapshot evaluation", () => {
  it("accepts a complete production database observability snapshot", () => {
    const evaluation = evaluateDatabaseObservabilitySnapshot(validSnapshot(), {
      expectedMigrationCount: 9,
      tenantScopedTables
    });

    expect(evaluation.failures).toEqual([]);
    expect(evaluation.missingTenantTableStats).toEqual([]);
  });

  it("flags migration, RLS, index, lock, timeout, and table-stat visibility regressions", () => {
    const snapshot = validSnapshot();
    snapshot.runtimeSettings.statementTimeout = "0";
    snapshot.migrationHistory.appliedCount = 8;
    snapshot.migrationHistory.dirtyCount = 1;
    snapshot.tableStats = snapshot.tableStats.filter(
      (table) => table.tableName !== "enterprise_users"
    );
    snapshot.rlsPolicyHealth.enabledTenantTables = 1;
    snapshot.rlsPolicyHealth.policyCount = 1;
    snapshot.indexHealth.invalidIndexCount = 1;
    snapshot.indexHealth.invalidIndexNames = ["enterprise_users_invalid_idx"];
    snapshot.activity.waitingOnLocks = 1;

    const evaluation = evaluateDatabaseObservabilitySnapshot(snapshot, {
      expectedMigrationCount: 9,
      tenantScopedTables
    });

    expect(evaluation.failures).toEqual(
      expect.arrayContaining([
        "statement-timeout-disabled",
        "missing-applied-migrations",
        "dirty-migration-history",
        "missing-tenant-table-stats",
        "missing-rls-observability",
        "missing-policy-observability",
        "invalid-indexes",
        "lock-waits-detected"
      ])
    );
    expect(evaluation.missingTenantTableStats).toEqual(["enterprise_users"]);
  });
});
