import { describe, expect, it, vi } from "vitest";
import type { QueryResultRow } from "pg";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";
import {
  createReportReadModel,
  generatedResourcesReadModelSql
} from "./reportReadModel";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
};

const tenantExternalKey = "tenant_northview";
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const connectionString = "postgres://user:secret@db.example/digentra";
const now = new Date("2026-07-09T19:00:00.000Z");
const periodStart = "2026-06-01T00:00:00.000Z";
const periodEnd = "2026-06-30T23:59:59.999Z";

const sql = {
  analyticsReadModelSql: "analytics_read_model",
  generatedResourcesReadModelSql,
  usageReportAuditActionActivitySql: "usage_report_audit_action_activity",
  usageReportAuditCountSql: "usage_report_audit_count",
  usageReportAuditRoleActivitySql: "usage_report_audit_role_activity",
  usageReportBlockedPlanEventsCountSql: "usage_report_blocked_plan_events_count",
  usageReportOpenPolicyViolationsCountSql: "usage_report_open_policy_violations_count",
  usageReportPlanUsageSql: "usage_report_plan_usage",
  usageReportRecentAuditSql: "usage_report_recent_audit",
  usageReportRecentPlanLimitEventsSql: "usage_report_recent_plan_limit_events",
  usageReportRecentPolicyViolationsSql: "usage_report_recent_policy_violations"
};

function request(path = "/api/enterprise/reports/usage") {
  return new Request(`https://api.digentra.example${path}`, {
    headers: {
      authorization: "Bearer session"
    }
  });
}

function queryKind(text: string): string {
  if (text === "BEGIN" || text === "COMMIT" || text === "ROLLBACK") {
    return text;
  }

  if (text === "SELECT set_config('app.tenant_id', $1, true)") {
    return "set_config";
  }

  return Object.entries(sql).find(([, value]) => value === text)?.[0] ?? "unknown";
}

type FakeClientOptions = {
  failOnKind?: string;
  failRollback?: boolean;
  rows?: Partial<Record<string, PostgresQueryResult["rows"]>>;
};

function createFakeClient(events: string[], options: FakeClientOptions = {}) {
  const queries: QueryCall[] = [];
  const client: PostgresClientLike & { queries: QueryCall[] } = {
    queries,
    async connect() {
      events.push("connect");
    },
    async end() {
      events.push("end");
    },
    async query(text: string, values?: readonly unknown[]): Promise<PostgresQueryResult> {
      const kind = queryKind(text);
      events.push(`query:${kind}`);
      queries.push({ text, values });

      if (kind === "ROLLBACK" && options.failRollback) {
        throw new Error(`rollback failure for ${connectionString}`);
      }

      if (kind === options.failOnKind) {
        throw new Error(`simulated failure for ${connectionString}`);
      }

      if (kind === "BEGIN" || kind === "COMMIT" || kind === "ROLLBACK" || kind === "set_config") {
        return { rows: [] };
      }

      return { rows: options.rows?.[kind] ?? [] };
    }
  };

  return client;
}

function createModel(options: FakeClientOptions = {}) {
  const events: string[] = [];
  const client = createFakeClient(events, options);
  const dependencies = {
    ...sql,
    authorizeWorkerSessionForRoute: vi.fn(async ({ permission }: { permission: string }) => {
      events.push(`authorize:${permission}`);
      return { externalKey: "session_admin" };
    }),
    generatedResourceFromRow: vi.fn((row: QueryResultRow, tenantId: string) => ({
      resource: row,
      tenantId
    })),
    requiredSessionProof: vi.fn(() => "session-proof"),
    serviceName: "digentra-classroom-api",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid),
    usageReportFromRows: vi.fn(async (input: unknown) => ({
      usageReportInput: input
    }))
  };
  const model = createReportReadModel(dependencies);
  const baseInput = {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" } satisfies TestConfig,
    connectionString,
    createPostgresClient: vi.fn(() => client),
    now,
    request: request(),
    tenantExternalKey
  };

  return { client, dependencies, events, model, baseInput };
}

describe("reportReadModel", () => {
  it("reads generated resources with tenant RLS before resource.generate authorization", async () => {
    const { client, dependencies, events, model, baseInput } = createModel({
      rows: {
        generatedResourcesReadModelSql: [
          { external_key: "resource_1" },
          { external_key: "resource_2" }
        ]
      }
    });

    await expect(
      model.readGeneratedResourcesFromPostgres({
        ...baseInput,
        limit: 12,
        request: request("/api/enterprise/resources/generated?limit=12")
      })
    ).resolves.toEqual([
      { resource: { external_key: "resource_1" }, tenantId: tenantExternalKey },
      { resource: { external_key: "resource_2" }, tenantId: tenantExternalKey }
    ]);

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:resource.generate",
      "query:generatedResourcesReadModelSql",
      "query:COMMIT",
      "end"
    ]);
    expect(
      client.queries.find((query) => query.text === generatedResourcesReadModelSql)?.values
    ).toEqual([tenantUuid, 12]);
    expect(dependencies.generatedResourceFromRow).toHaveBeenCalledTimes(2);
  });

  it("reads usage reports with period-bounded SQL after analytics.read authorization", async () => {
    const { client, dependencies, events, model, baseInput } = createModel({
      rows: {
        analyticsReadModelSql: [{ external_key: "analytics_latest" }],
        usageReportAuditActionActivitySql: [{ label: "resource.generate", count: 3 }],
        usageReportAuditCountSql: [{ audit_events: 5 }],
        usageReportAuditRoleActivitySql: [{ label: "district_admin", count: 5 }],
        usageReportBlockedPlanEventsCountSql: [{ blocked_plan_events: 1 }],
        usageReportOpenPolicyViolationsCountSql: [{ open_policy_violations: 2 }],
        usageReportPlanUsageSql: [{ external_key: "plan_usage" }],
        usageReportRecentAuditSql: [{ external_key: "audit_1" }],
        usageReportRecentPlanLimitEventsSql: [{ external_key: "limit_1" }],
        usageReportRecentPolicyViolationsSql: [{ external_key: "policy_1" }]
      }
    });

    await model.readUsageReportFromPostgres({
      ...baseInput,
      periodEnd,
      periodStart
    });

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:analytics.read",
      "query:analyticsReadModelSql",
      "query:usageReportPlanUsageSql",
      "query:usageReportAuditCountSql",
      "query:usageReportAuditActionActivitySql",
      "query:usageReportAuditRoleActivitySql",
      "query:usageReportRecentAuditSql",
      "query:usageReportBlockedPlanEventsCountSql",
      "query:usageReportRecentPlanLimitEventsSql",
      "query:usageReportOpenPolicyViolationsCountSql",
      "query:usageReportRecentPolicyViolationsSql",
      "query:COMMIT",
      "end"
    ]);
    const periodValues = [tenantUuid, periodStart, periodEnd];
    expect(
      client.queries.find((query) => query.text === sql.usageReportAuditCountSql)?.values
    ).toEqual(periodValues);
    expect(dependencies.usageReportFromRows).toHaveBeenCalledWith({
      actionActivityRows: [{ label: "resource.generate", count: 3 }],
      analyticsRow: { external_key: "analytics_latest" },
      auditCountRow: { audit_events: 5 },
      blockedPlanEventsCountRow: { blocked_plan_events: 1 },
      openPolicyViolationsCountRow: { open_policy_violations: 2 },
      periodEnd,
      periodStart,
      planLimitRows: [{ external_key: "limit_1" }],
      planUsageRow: { external_key: "plan_usage" },
      policyViolationRows: [{ external_key: "policy_1" }],
      recentAuditRows: [{ external_key: "audit_1" }],
      roleActivityRows: [{ label: "district_admin", count: 5 }],
      tenantExternalKey
    });
  });

  it("rolls back before report SQL when authorization fails", async () => {
    const { dependencies, events, model, baseInput } = createModel();
    dependencies.authorizeWorkerSessionForRoute.mockRejectedValueOnce(
      Object.assign(new Error("forbidden"), { code: "permission_denied", status: 403 })
    );

    await expect(
      model.readGeneratedResourcesFromPostgres({ ...baseInput, limit: 10 })
    ).rejects.toMatchObject({ code: "permission_denied", status: 403 });

    expect(events).toContain("query:ROLLBACK");
    expect(events).not.toContain("query:generatedResourcesReadModelSql");
  });

  it("redacts rollback failures while preserving the underlying usage error", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { events, model, baseInput } = createModel({
      failOnKind: "usageReportRecentAuditSql",
      failRollback: true
    });

    try {
      await expect(
        model.readUsageReportFromPostgres({
          ...baseInput,
          periodEnd,
          periodStart
        })
      ).rejects.toThrow(connectionString);

      expect(events).toContain("query:ROLLBACK");
      expect(events.at(-1)).toBe("end");
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "usage_report_read_model_rollback_failed",
          errorType: "Error",
          service: "digentra-classroom-api"
        })
      );
      expect(consoleError.mock.calls.flat().join(" ")).not.toContain(connectionString);
    } finally {
      consoleError.mockRestore();
    }
  });
});
