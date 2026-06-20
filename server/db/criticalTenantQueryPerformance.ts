export const CRITICAL_TENANT_QUERY_INDEX_CONTRACTS = [
  {
    indexName: "enterprise_assignments_due_read_idx",
    migrationName: "010_assignment_due_read_index.sql",
    requiredWhereFragment: "WHERE deleted_at IS NULL",
    tableName: "enterprise_assignments"
  },
  {
    indexName: "enterprise_resources_history_source_idx",
    migrationName: "011_resource_history_source_index.sql",
    requiredWhereFragment: "WHERE deleted_at IS NULL",
    tableName: "enterprise_resources"
  },
  {
    indexName: "enterprise_operational_records_snapshot_order_idx",
    migrationName: "012_operational_record_snapshot_order_index.sql",
    requiredWhereFragment: "WHERE deleted_at IS NULL",
    tableName: "enterprise_operational_records"
  },
  {
    indexName: "enterprise_outbox_events_tenant_status_available_idx",
    migrationName: "056_outbox_events_tenant_status_index.sql",
    requiredWhereFragment: "WHERE tenant_id IS NOT NULL",
    tableName: "enterprise_outbox_events"
  },
  {
    indexName: "enterprise_webhook_events_tenant_status_received_idx",
    migrationName: "057_webhook_events_tenant_status_index.sql",
    requiredWhereFragment: "WHERE tenant_id IS NOT NULL",
    tableName: "enterprise_webhook_events"
  }
] as const;

export type CriticalTenantQueryName =
  | "assignment-due-list"
  | "generated-resource-history"
  | "data-governance-operational-records";

export interface CriticalTenantQueryPlanBudget {
  expectedIndexNames: readonly string[];
  maxActualTotalMs: number;
  name: CriticalTenantQueryName;
  targetTables: readonly string[];
}

export const CRITICAL_TENANT_QUERY_PLAN_BUDGETS = [
  {
    expectedIndexNames: ["enterprise_assignments_due_read_idx"],
    maxActualTotalMs: 75,
    name: "assignment-due-list",
    targetTables: ["enterprise_assignments"]
  },
  {
    expectedIndexNames: ["enterprise_resources_history_source_idx"],
    maxActualTotalMs: 75,
    name: "generated-resource-history",
    targetTables: ["enterprise_resources"]
  },
  {
    expectedIndexNames: ["enterprise_operational_records_snapshot_order_idx"],
    maxActualTotalMs: 100,
    name: "data-governance-operational-records",
    targetTables: ["enterprise_operational_records"]
  }
] as const satisfies readonly CriticalTenantQueryPlanBudget[];

export interface CriticalTenantQueryStaticEvaluation {
  failures: string[];
  missingIndexContracts: string[];
  missingMigrationFiles: string[];
}

export interface CriticalTenantQueryPlanEvaluation {
  actualTotalMs: number;
  expectedIndexNames: string[];
  failures: string[];
  indexNames: string[];
  nodeTypes: string[];
  planRows: number;
  queryName: CriticalTenantQueryName;
  relationNames: string[];
}

export interface CriticalTenantQueryPerformanceEvaluation {
  checkedQueries: number;
  failures: string[];
  invalidPlans: CriticalTenantQueryPlanEvaluation[];
}

interface MigrationContractInput {
  migrations: readonly {
    name: string;
    upSql: string;
  }[];
}

interface ExplainPlanRoot {
  Plan?: unknown;
  "Execution Time"?: number;
}

interface PlanNode {
  [key: string]: unknown;
  Plans?: PlanNode[];
}

export function evaluateCriticalTenantQueryIndexContract(
  input: MigrationContractInput
): CriticalTenantQueryStaticEvaluation {
  const migrationsByName = new Map(input.migrations.map((migration) => [
    migration.name,
    migration.upSql
  ]));
  const missingMigrationFiles = CRITICAL_TENANT_QUERY_INDEX_CONTRACTS
    .filter((contract) => !migrationsByName.has(contract.migrationName))
    .map((contract) => contract.migrationName);
  const missingIndexContracts = CRITICAL_TENANT_QUERY_INDEX_CONTRACTS
    .filter((contract) => {
      const migrationSql = migrationsByName.get(contract.migrationName) ?? "";

      return !migrationSql.includes(contract.indexName) ||
        !migrationSql.includes(contract.tableName) ||
        !/\bCREATE\s+INDEX\s+CONCURRENTLY\b/i.test(migrationSql) ||
        !migrationSql.toLowerCase().includes(contract.requiredWhereFragment.toLowerCase());
    })
    .map((contract) => contract.indexName);
  const failures = [
    missingMigrationFiles.length ? "missing-critical-query-index-migrations" : undefined,
    missingIndexContracts.length ? "missing-critical-query-index-contracts" : undefined
  ].filter((failure): failure is string => Boolean(failure));

  return {
    failures,
    missingIndexContracts,
    missingMigrationFiles
  };
}

export function evaluateCriticalTenantQueryPlans(
  plans: readonly {
    budget: CriticalTenantQueryPlanBudget;
    explain: unknown;
  }[]
): CriticalTenantQueryPerformanceEvaluation {
  const invalidPlans = plans.flatMap(({ budget, explain }) => {
    const evaluation = evaluateCriticalTenantQueryPlan(budget, explain);

    return evaluation.failures.length ? [evaluation] : [];
  });

  return {
    checkedQueries: plans.length,
    failures: invalidPlans.length ? ["critical-tenant-query-performance-regression"] : [],
    invalidPlans
  };
}

export function evaluateCriticalTenantQueryPlan(
  budget: CriticalTenantQueryPlanBudget,
  explain: unknown
): CriticalTenantQueryPlanEvaluation {
  const root = explainPlanRoot(explain);
  const rootPlan = asPlanNode(root?.Plan);
  const nodes = rootPlan ? collectPlanNodes(rootPlan) : [];
  const nodeTypes = uniqueStrings(nodes.map((node) => stringField(node, "Node Type")));
  const indexNames = uniqueStrings(nodes.map((node) => stringField(node, "Index Name")));
  const relationNames = uniqueStrings(nodes.map((node) => stringField(node, "Relation Name")));
  const targetSeqScanRelations = nodes
    .filter((node) => stringField(node, "Node Type") === "Seq Scan")
    .map((node) => stringField(node, "Relation Name"))
    .filter((relation): relation is string => {
      return typeof relation === "string" && budget.targetTables.includes(relation);
    });
  const missingIndexes = budget.expectedIndexNames.filter(
    (indexName) => !indexNames.includes(indexName)
  );
  const actualTotalMs = numberField(root ?? {}, "Execution Time");
  const planRows = numberField(rootPlan ?? {}, "Plan Rows");
  const failures = [
    rootPlan ? undefined : "missing-explain-plan",
    targetSeqScanRelations.length ? "target-table-sequential-scan" : undefined,
    missingIndexes.length ? "missing-expected-index" : undefined,
    Number.isFinite(actualTotalMs) && actualTotalMs <= budget.maxActualTotalMs
      ? undefined
      : "query-over-latency-budget"
  ].filter((failure): failure is string => Boolean(failure));

  return {
    actualTotalMs,
    expectedIndexNames: [...budget.expectedIndexNames],
    failures,
    indexNames,
    nodeTypes,
    planRows,
    queryName: budget.name,
    relationNames
  };
}

function explainPlanRoot(explain: unknown): ExplainPlanRoot | undefined {
  if (Array.isArray(explain)) {
    const first = explain[0];

    if (first && typeof first === "object") {
      return first as ExplainPlanRoot;
    }
  }

  return undefined;
}

function asPlanNode(value: unknown): PlanNode | undefined {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as PlanNode;
  }

  return undefined;
}

function collectPlanNodes(root: PlanNode): PlanNode[] {
  const children = Array.isArray(root.Plans)
    ? root.Plans.flatMap((node) => collectPlanNodes(node))
    : [];

  return [root, ...children];
}

function stringField(node: PlanNode, field: string): string | undefined {
  const value = node[field];

  return typeof value === "string" && value ? value : undefined;
}

function numberField(node: object, field: string): number {
  const value = (node as Record<string, unknown>)[field];

  return typeof value === "number" ? value : Number.NaN;
}

function uniqueStrings(values: (string | undefined)[]): string[] {
  return Array.from(new Set(values.filter((value): value is string => Boolean(value)))).sort();
}
