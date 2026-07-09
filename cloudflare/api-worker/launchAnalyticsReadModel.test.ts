import { describe, expect, it, vi } from "vitest";
import {
  createLaunchAnalyticsReadModel,
  type LaunchAnalyticsReadModelDependencies
} from "./launchAnalyticsReadModel";
import type { QueryResultRow } from "pg";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
};

type TestAuthority = {
  userId: string;
};

const tenantExternalKey = "tenant_northview";
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const connectionString = "postgres://user:secret@db.example/digentra";
const now = new Date("2026-07-09T14:00:00.000Z");
const generatedAt = new Date("2026-07-09T14:05:00.000Z");

function request() {
  return new Request("https://api.digentra.example/api/enterprise/analytics", {
    headers: {
      authorization: "Bearer session"
    }
  });
}

const sql = {
  aiSafetyEvaluationsReadModelSql: "ai_safety_evaluations_read_model",
  analyticsReadModelSql: "analytics_read_model",
  auditLogIntegrityReadModelSql: "audit_log_integrity_read_model",
  districtLaunchClassroomsSql: "district_launch_classrooms",
  districtLaunchOrganizationUnitsSql: "district_launch_organization_units",
  implementationReadinessReadModelSql: "implementation_readiness_read_model",
  launchEvidenceTenantProfileSql: "launch_evidence_tenant_profile",
  launchOperationsPolicyReadModelSql: "launch_operations_policy_read_model",
  launchWorkOrderQueueReadModelSql: "launch_work_order_queue_read_model",
  progressAnalyticsAssignmentsReadModelSql: "progress_analytics_assignments_read_model",
  renewalEvidenceCustomerSuccessPlanSql: "renewal_evidence_customer_success_plan",
  reviewTaskQueueReadModelSql: "review_task_queue_read_model",
  riskRegisterOperationalReadModelSql: "risk_register_operational_read_model",
  riskRegisterTenantProfileSql: "risk_register_tenant_profile",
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
  const dependencies: LaunchAnalyticsReadModelDependencies<TestConfig, TestAuthority> = {
    ...sql,
    aiSafetyEvaluationFromRow: vi.fn((row, tenantId) => ({
      evaluation: row,
      tenantId
    })),
    aiSafetyEvaluationRowFromQueryRow: vi.fn((row) => ({
      aiSafetyRow: row
    })),
    analyticsFromRow: vi.fn(async (row) => ({
      analytics: row
    })),
    analyticsRowFromQueryRow: vi.fn((row) => ({
      analyticsRow: row
    })),
    auditLogEntriesFromRows: vi.fn((rows: QueryResultRow[], tenantId: string) =>
      rows.map((row) => ({
        auditLog: row,
        tenantId
      }))
    ),
    authorizeWorkerSessionForRoute: vi.fn(async ({ permission }) => {
      events.push(`authorize:${permission}`);
      return { userId: "user_admin" };
    }),
    buildAuditIntegrityReportFromRows: vi.fn(async (rows, tenantId) => ({
      auditIntegrityRows: rows,
      tenantId
    })),
    buildWorkerDistrictLaunchConsole: vi.fn((input) => ({
      consoleInput: input
    })),
    buildWorkerLaunchEvidencePacket: vi.fn((input) => ({
      launchEvidenceInput: input
    })),
    buildWorkerPolicyRemediationEvidence: vi.fn((policyViolations, launchWorkOrders) => ({
      launchWorkOrders,
      policyViolations
    })),
    buildWorkerRenewalEvidencePacket: vi.fn((input) => ({
      renewalInput: input
    })),
    buildWorkerRiskRegister: vi.fn(async (input) => ({
      riskRegisterInput: input
    })),
    customerSuccessPlanFromRow: vi.fn(async (row, tenantId) => ({
      customerSuccessPlan: row,
      tenantId
    })),
    districtLaunchAssignmentFromRow: vi.fn((row, classroomOrganizationUnitById) => ({
      assignment: row,
      organizationUnitId: classroomOrganizationUnitById.get(String(row.classroom_external_key))
    })),
    districtLaunchClassroomFromRow: vi.fn((row) => ({
      id: String(row.external_key),
      organizationUnitId: String(row.organization_unit_external_key)
    })),
    districtLaunchUnitFromRow: vi.fn((row) => ({
      unit: row
    })),
    implementationReadinessFromRow: vi.fn(async (row) => ({
      readiness: row ?? null
    })),
    implementationReadinessRowFromQueryRow: vi.fn((row) => ({
      readinessRow: row
    })),
    launchEvidenceOperationalRecordTypes: ["launch_gate", "policy_violation"],
    launchEvidenceTenantProfileFromRow: vi.fn((row, tenantId) => ({
      tenantId,
      tenantProfile: row
    })),
    launchOperationsPolicyFromRow: vi.fn((row) => ({
      launchPolicy: row ?? null
    })),
    launchWorkOrderFromRow: vi.fn((row, tenantId) => ({
      tenantId,
      workOrder: row
    })),
    launchWorkOrderRowFromQueryRow: vi.fn((row) => ({
      workOrderRow: row
    })),
    planUsageFromRow: vi.fn(async (row, tenantId) => ({
      planUsage: row,
      tenantId
    })),
    policyViolationFromRow: vi.fn(async (row, tenantId) => ({
      policyViolation: row,
      tenantId
    })),
    renewalEvidenceOperationalRecordTypes: ["policy_violation", "renewal_signal"],
    requiredSessionProof: vi.fn(() => "session-proof"),
    reviewTaskFromRow: vi.fn((row, tenantId) => ({
      reviewTask: row,
      tenantId
    })),
    reviewTaskRowFromQueryRow: vi.fn((row) => ({
      reviewTaskRow: row
    })),
    riskRegisterTenantProfileFromRow: vi.fn((row, tenantId) => ({
      riskTenantProfile: row,
      tenantId
    })),
    riskRegisterVerifiedOperationalRows: vi.fn(async (rows: QueryResultRow[], tenantId: string) =>
      rows.map((row) => ({
        ...row,
        record_type: typeof row.record_type === "string" ? row.record_type : null,
        tenantId
      }))
    ),
    serviceName: "digentra-classroom-api",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid),
    usageOperationalRecordRowFromQueryRow: vi.fn((row, recordType) => ({
      ...row,
      record_type: row.record_type ?? recordType
    })),
    usageReportFromRows: vi.fn(async (input) => ({
      usageReportInput: input
    }))
  };

  const model = createLaunchAnalyticsReadModel(dependencies);
  const input = {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString,
    createPostgresClient: vi.fn(() => client),
    now,
    request: request(),
    tenantExternalKey
  };

  return { client, dependencies, events, input, model };
}

describe("launchAnalyticsReadModel", () => {
  it("reads analytics with tenant RLS before analytics.read authorization", async () => {
    const { client, dependencies, events, input, model } = createModel({
      rows: {
        analyticsReadModelSql: [{ external_key: "analytics_latest" }]
      }
    });

    await expect(model.readAnalyticsFromPostgres(input)).resolves.toEqual({
      analytics: {
        analyticsRow: {
          external_key: "analytics_latest"
        }
      }
    });

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:analytics.read",
      "query:analyticsReadModelSql",
      "query:COMMIT",
      "end"
    ]);
    expect(client.queries[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [tenantUuid]
    });
    expect(dependencies.requiredSessionProof).toHaveBeenCalledWith(input.request);
    expect(dependencies.tenantExternalKeyToUuid).toHaveBeenCalledWith(
      "enterprise_tenant",
      tenantExternalKey
    );
    expect(dependencies.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        permission: "analytics.read",
        sessionProof: "session-proof",
        tenantExternalKey,
        tenantUuid
      })
    );
  });

  it("fails closed when the analytics snapshot is missing", async () => {
    const { events, input, model } = createModel();

    await expect(model.readAnalyticsFromPostgres(input)).rejects.toThrow(
      "analytics_read_model_missing"
    );

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:analytics.read",
      "query:analyticsReadModelSql",
      "query:ROLLBACK",
      "end"
    ]);
  });

  it("builds launch evidence after implementation.manage authorization", async () => {
    const { client, dependencies, events, input, model } = createModel({
      rows: {
        aiSafetyEvaluationsReadModelSql: [{ id: "ai_eval_001" }],
        auditLogIntegrityReadModelSql: [{ id: "audit_001" }],
        implementationReadinessReadModelSql: [{ external_key: "readiness" }],
        launchEvidenceTenantProfileSql: [{ external_key: tenantExternalKey }],
        launchOperationsPolicyReadModelSql: [{ external_key: "launch_policy" }],
        launchWorkOrderQueueReadModelSql: [{ external_key: "launch_work_order" }],
        riskRegisterOperationalReadModelSql: [{ external_key: "policy_violation" }]
      }
    });

    await expect(
      model.readLaunchEvidenceFromPostgres({
        ...input,
        generatedAt
      })
    ).resolves.toEqual({
      launchEvidenceInput: expect.objectContaining({
        generatedAt: generatedAt.toISOString(),
        tenantExternalKey
      })
    });

    expect(dependencies.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "implementation.manage" })
    );
    expect(events).toContain("authorize:implementation.manage");
    expect(
      client.queries.find((call) => queryKind(call.text) === "riskRegisterOperationalReadModelSql")
        ?.values
    ).toEqual([tenantUuid, ["launch_gate", "policy_violation"]]);
    expect(dependencies.buildWorkerLaunchEvidencePacket).toHaveBeenCalledWith(
      expect.objectContaining({
        aiSafetyEvaluations: [
          {
            evaluation: {
              aiSafetyRow: { id: "ai_eval_001" }
            },
            tenantId: tenantExternalKey
          }
        ],
        launchWorkOrders: [
          {
            tenantId: tenantExternalKey,
            workOrder: {
              workOrderRow: { external_key: "launch_work_order" }
            }
          }
        ],
        readiness: {
          readiness: {
            readinessRow: { external_key: "readiness" }
          }
        }
      })
    );
  });

  it("maps district launch assignments through classroom organization-unit ownership", async () => {
    const { dependencies, input, model } = createModel({
      rows: {
        aiSafetyEvaluationsReadModelSql: [{ id: "ai_eval_001" }],
        districtLaunchClassroomsSql: [
          {
            external_key: "classroom_001",
            organization_unit_external_key: "school_001"
          }
        ],
        districtLaunchOrganizationUnitsSql: [{ external_key: "school_001" }],
        implementationReadinessReadModelSql: [{ external_key: "readiness" }],
        launchEvidenceTenantProfileSql: [{ external_key: tenantExternalKey }],
        progressAnalyticsAssignmentsReadModelSql: [
          {
            classroom_external_key: "classroom_001",
            external_key: "assignment_001"
          }
        ],
        reviewTaskQueueReadModelSql: [{ external_key: "review_task_001" }],
        usageReportPlanUsageSql: [{ external_key: "plan_usage" }]
      }
    });

    await expect(
      model.readDistrictLaunchConsoleFromPostgres({
        ...input,
        generatedAt
      })
    ).resolves.toEqual({
      consoleInput: expect.objectContaining({
        generatedAt: generatedAt.toISOString(),
        tenantExternalKey
      })
    });

    expect(dependencies.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "implementation.manage" })
    );
    expect(dependencies.buildWorkerDistrictLaunchConsole).toHaveBeenCalledWith(
      expect.objectContaining({
        assignments: [
          {
            assignment: {
              classroom_external_key: "classroom_001",
              external_key: "assignment_001"
            },
            organizationUnitId: "school_001"
          }
        ],
        planUsage: {
          planUsage: {
            external_key: "plan_usage",
            record_type: "plan_usage_snapshot"
          },
          tenantId: tenantExternalKey
        }
      })
    );
  });

  it("builds renewal evidence with report-export authorization and period-bounded usage queries", async () => {
    const { client, dependencies, input, model } = createModel({
      rows: {
        aiSafetyEvaluationsReadModelSql: [{ id: "ai_eval_001" }],
        analyticsReadModelSql: [{ external_key: "analytics_latest" }],
        auditLogIntegrityReadModelSql: [{ id: "audit_001" }],
        implementationReadinessReadModelSql: [{ external_key: "readiness" }],
        launchOperationsPolicyReadModelSql: [{ external_key: "launch_policy" }],
        launchWorkOrderQueueReadModelSql: [{ external_key: "launch_work_order" }],
        renewalEvidenceCustomerSuccessPlanSql: [{ external_key: "customer_success_plan" }],
        riskRegisterOperationalReadModelSql: [
          {
            external_key: "policy_violation",
            record_type: "policy_violation"
          }
        ],
        riskRegisterTenantProfileSql: [{ external_key: tenantExternalKey }],
        usageReportAuditActionActivitySql: [{ action: "resource.generate" }],
        usageReportAuditCountSql: [{ count: "2" }],
        usageReportAuditRoleActivitySql: [{ role: "admin" }],
        usageReportBlockedPlanEventsCountSql: [{ count: "1" }],
        usageReportOpenPolicyViolationsCountSql: [{ count: "1" }],
        usageReportPlanUsageSql: [{ external_key: "plan_usage" }],
        usageReportRecentAuditSql: [{ external_key: "audit_recent" }],
        usageReportRecentPlanLimitEventsSql: [{ external_key: "plan_limit" }],
        usageReportRecentPolicyViolationsSql: [{ external_key: "policy_recent" }]
      }
    });

    await expect(
      model.readRenewalEvidenceFromPostgres({
        ...input,
        generatedAt,
        periodEnd: "2026-07-31",
        periodStart: "2026-07-01"
      })
    ).resolves.toEqual({
      renewalInput: expect.objectContaining({
        generatedAt: generatedAt.toISOString(),
        tenantExternalKey
      })
    });

    expect(dependencies.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "reports.export" })
    );
    expect(
      client.queries.find((call) => queryKind(call.text) === "usageReportAuditCountSql")?.values
    ).toEqual([tenantUuid, "2026-07-01", "2026-07-31"]);
    expect(
      client.queries.find((call) => queryKind(call.text) === "riskRegisterOperationalReadModelSql")
        ?.values
    ).toEqual([tenantUuid, ["policy_violation", "renewal_signal"]]);
    expect(dependencies.usageReportFromRows).toHaveBeenCalledWith(
      expect.objectContaining({
        analyticsRow: { external_key: "analytics_latest" },
        periodEnd: "2026-07-31",
        periodStart: "2026-07-01",
        tenantExternalKey
      })
    );
    expect(dependencies.buildWorkerRenewalEvidencePacket).toHaveBeenCalledWith(
      expect.objectContaining({
        customerSuccessPlan: {
          customerSuccessPlan: {
            external_key: "customer_success_plan",
            record_type: "customer_success_plan"
          },
          tenantId: tenantExternalKey
        },
        policyRemediationEvidence: {
          launchWorkOrders: [
            {
              tenantId: tenantExternalKey,
              workOrder: { external_key: "launch_work_order" }
            }
          ],
          policyViolations: [
            {
              policyViolation: expect.objectContaining({
                external_key: "policy_violation",
                record_type: "policy_violation"
              }),
              tenantId: tenantExternalKey
            }
          ]
        }
      })
    );
  });

  it("redacts rollback failures while preserving the underlying read error", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { events, input, model } = createModel({
      failOnKind: "renewalEvidenceCustomerSuccessPlanSql",
      failRollback: true,
      rows: {
        analyticsReadModelSql: [{ external_key: "analytics_latest" }],
        implementationReadinessReadModelSql: [{ external_key: "readiness" }],
        launchOperationsPolicyReadModelSql: [{ external_key: "launch_policy" }],
        riskRegisterTenantProfileSql: [{ external_key: tenantExternalKey }],
        usageReportPlanUsageSql: [{ external_key: "plan_usage" }]
      }
    });

    await expect(
      model.readRenewalEvidenceFromPostgres({
        ...input,
        generatedAt,
        periodEnd: "2026-07-31",
        periodStart: "2026-07-01"
      })
    ).rejects.toThrow(connectionString);

    expect(events).toContain("query:ROLLBACK");
    expect(consoleError).toHaveBeenCalledWith(
      JSON.stringify({
        error: "renewal_evidence_read_model_rollback_failed",
        errorType: "Error",
        service: "digentra-classroom-api"
      })
    );
    expect(consoleError.mock.calls.flat().join("\n")).not.toContain("secret@db.example");
    consoleError.mockRestore();
  });
});
