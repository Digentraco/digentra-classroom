import { describe, expect, it } from "vitest";
import {
  CRITICAL_TENANT_QUERY_INDEX_CONTRACTS,
  CRITICAL_TENANT_QUERY_PLAN_BUDGETS,
  evaluateCriticalTenantQueryIndexContract,
  evaluateCriticalTenantQueryPlan,
  evaluateCriticalTenantQueryPlans
} from "./criticalTenantQueryPerformance";

describe("critical tenant query performance contract", () => {
  it("accepts required concurrent partial-index migrations", () => {
    const evaluation = evaluateCriticalTenantQueryIndexContract({
      migrations: CRITICAL_TENANT_QUERY_INDEX_CONTRACTS.map((contract) => ({
        name: contract.migrationName,
        upSql: `
          CREATE INDEX CONCURRENTLY IF NOT EXISTS ${contract.indexName}
          ON ${contract.tableName} (tenant_id, created_at DESC)
          ${contract.requiredWhereFragment};
        `
      }))
    });

    expect(evaluation.failures).toEqual([]);
    expect(evaluation.missingIndexContracts).toEqual([]);
    expect(evaluation.missingMigrationFiles).toEqual([]);
  });

  it("flags missing performance indexes", () => {
    const evaluation = evaluateCriticalTenantQueryIndexContract({
      migrations: [
        {
          name: "010_assignment_due_read_index.sql",
          upSql: "CREATE INDEX enterprise_assignments_due_read_idx ON enterprise_assignments (tenant_id);"
        }
      ]
    });

    expect(evaluation.failures).toEqual(
      expect.arrayContaining([
        "missing-critical-query-index-migrations",
        "missing-critical-query-index-contracts"
      ])
    );
    expect(evaluation.missingMigrationFiles).toEqual([
      "011_resource_history_source_index.sql",
      "012_operational_record_snapshot_order_index.sql",
      "056_outbox_events_tenant_status_index.sql",
      "057_webhook_events_tenant_status_index.sql"
    ]);
    expect(evaluation.missingIndexContracts).toEqual([
      "enterprise_assignments_due_read_idx",
      "enterprise_resources_history_source_idx",
      "enterprise_operational_records_snapshot_order_idx",
      "enterprise_outbox_events_tenant_status_available_idx",
      "enterprise_webhook_events_tenant_status_received_idx"
    ]);
  });

  it("accepts indexed explain plans inside the latency budget", () => {
    const budget = CRITICAL_TENANT_QUERY_PLAN_BUDGETS[0];
    const evaluation = evaluateCriticalTenantQueryPlan(budget, [
      {
        "Execution Time": 4.2,
        Plan: {
          "Node Type": "Limit",
          "Plan Rows": 50,
          Plans: [
            {
              "Index Name": "enterprise_assignments_due_read_idx",
              "Node Type": "Index Scan",
              "Relation Name": "enterprise_assignments"
            }
          ]
        }
      }
    ]);

    expect(evaluation.failures).toEqual([]);
    expect(evaluation.indexNames).toContain("enterprise_assignments_due_read_idx");
    expect(evaluation.nodeTypes).toContain("Index Scan");
  });

  it("flags target table sequential scans, missing indexes, and slow query plans", () => {
    const budget = CRITICAL_TENANT_QUERY_PLAN_BUDGETS[1];
    const evaluation = evaluateCriticalTenantQueryPlans([
      {
        budget,
        explain: [
          {
            "Execution Time": 900,
            Plan: {
              "Node Type": "Limit",
              "Plan Rows": 50,
              Plans: [
                {
                  "Node Type": "Seq Scan",
                  "Relation Name": "enterprise_resources"
                }
              ]
            }
          }
        ]
      }
    ]);

    expect(evaluation.failures).toEqual([
      "critical-tenant-query-performance-regression"
    ]);
    expect(evaluation.invalidPlans[0]).toMatchObject({
      failures: expect.arrayContaining([
        "target-table-sequential-scan",
        "missing-expected-index",
        "query-over-latency-budget"
      ]),
      queryName: "generated-resource-history"
    });
  });
});
