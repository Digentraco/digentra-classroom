import { describe, expect, it, vi } from "vitest";
import {
  createQueueReadModel,
  type QueueReadModelDependencies
} from "./queueReadModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
};

type TestAuthority = {
  organizationUnitId?: string;
  userId: string;
};

const tenantExternalKey = "tenant_northview";
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const connectionString = "postgres://user:secret@db.example/digentra";
const now = new Date("2026-07-09T12:00:00.000Z");

function request() {
  return new Request("https://api.digentra.example/api/enterprise/queues", {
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

  if (text.includes("enterprise_organization_units unit")) {
    return "organization_units";
  }

  if (text.includes("SELECT settings") && text.includes("FROM enterprise_tenants")) {
    return "launch_policy";
  }

  if (text.includes("record_type = 'launch_work_order'")) {
    return "launch_work_orders";
  }

  if (text.includes("record_type = 'lms_sync_run'")) {
    return "lms_sync_queue";
  }

  if (text.includes("record_type = 'enterprise_incident'")) {
    return "incident_queue";
  }

  if (text.includes("record_type = 'review_task'")) {
    return "review_tasks";
  }

  return "unknown";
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
  const dependencies: QueueReadModelDependencies<TestConfig, TestAuthority> = {
    authorizeWorkerSessionForRoute: vi.fn(async ({ permission }) => {
      events.push(`authorize:${permission}`);
      return {
        organizationUnitId: "district_001",
        userId: "user_admin"
      };
    }),
    buildEnterpriseIncidentQueueSummary: vi.fn((incidents, tenantId) => ({
      incidents,
      queue: "incident",
      tenantId
    })),
    buildLaunchWorkOrderQueueSummary: vi.fn((input) => ({
      input,
      queue: "launch_work_order"
    })),
    buildLmsSyncQueueSummary: vi.fn((runs, tenantId) => ({
      queue: "lms_sync",
      runs,
      tenantId
    })),
    buildReviewTaskQueueSummary: vi.fn((tasks, tenantId) => ({
      queue: "review_task",
      tasks,
      tenantId
    })),
    enterpriseIncidentFromRow: vi.fn((row, tenantId) => ({ incident: row, tenantId })),
    enterpriseIncidentRowFromQueryRow: vi.fn((row) => ({ incidentRow: row })),
    launchOperationsPolicyFromRow: vi.fn((row) => ({ policy: row })),
    launchOperationsPolicyReadModelSql: "SELECT settings\nFROM enterprise_tenants",
    launchWorkOrderFromRow: vi.fn((row, tenantId) => ({ tenantId, workOrder: row })),
    launchWorkOrderOrganizationUnitsSql:
      "SELECT unit.external_key FROM enterprise_organization_units unit",
    launchWorkOrderRowFromQueryRow: vi.fn((row) => ({ workOrderRow: row })),
    lmsSyncRunFromRow: vi.fn((row, tenantId) => ({ lmsRun: row, tenantId })),
    lmsSyncRunRowFromQueryRow: vi.fn((row) => ({ lmsRow: row })),
    requiredSessionProof: vi.fn(() => "session-proof"),
    reviewTaskFromRow: vi.fn((row, tenantId) => ({ reviewTask: row, tenantId })),
    reviewTaskRowFromQueryRow: vi.fn((row) => ({ reviewTaskRow: row })),
    serviceName: "digentra-classroom-api",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid),
    workerOrganizationUnitFromRow: vi.fn((row) => ({ organizationUnit: row }))
  };

  const model = createQueueReadModel(dependencies);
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

describe("queueReadModel", () => {
  it("reads LMS sync queue with tenant RLS before assignment.lms_sync authorization", async () => {
    const { client, dependencies, events, input, model } = createModel({
      rows: {
        lms_sync_queue: [{ external_key: "lms_run_001", payload: { id: "lms_run_001" } }]
      }
    });

    await expect(model.readLmsSyncQueueFromPostgres(input)).resolves.toMatchObject({
      queue: "lms_sync",
      tenantId: tenantExternalKey
    });

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:assignment.lms_sync",
      "query:lms_sync_queue",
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
        permission: "assignment.lms_sync",
        sessionProof: "session-proof",
        tenantExternalKey,
        tenantUuid
      })
    );
    expect(client.queries.find((call) => queryKind(call.text) === "lms_sync_queue")?.values).toEqual([
      tenantUuid
    ]);
    expect(dependencies.lmsSyncRunRowFromQueryRow).toHaveBeenCalledWith(
      expect.objectContaining({ external_key: "lms_run_001" })
    );
    expect(dependencies.lmsSyncRunFromRow).toHaveBeenCalledWith(
      { lmsRow: expect.objectContaining({ external_key: "lms_run_001" }) },
      tenantExternalKey
    );
    expect(dependencies.buildLmsSyncQueueSummary).toHaveBeenCalledWith(
      [{ lmsRun: { lmsRow: expect.objectContaining({ external_key: "lms_run_001" }) }, tenantId: tenantExternalKey }],
      tenantExternalKey
    );
  });

  it("reads launch work-order queue with implementation.manage authority and launch projections", async () => {
    const { client, dependencies, events, input, model } = createModel({
      rows: {
        launch_policy: [{ settings: { launchOperationsPolicy: { notifyOnOverdue: true } } }],
        launch_work_orders: [{ external_key: "work_order_001" }],
        organization_units: [{ external_key: "district_001" }]
      }
    });

    await expect(model.readLaunchWorkOrderQueueFromPostgres(input)).resolves.toMatchObject({
      queue: "launch_work_order"
    });

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:implementation.manage",
      "query:organization_units",
      "query:launch_policy",
      "query:launch_work_orders",
      "query:COMMIT",
      "end"
    ]);
    expect(dependencies.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "implementation.manage" })
    );
    expect(client.queries.map((call) => queryKind(call.text))).toEqual([
      "BEGIN",
      "set_config",
      "organization_units",
      "launch_policy",
      "launch_work_orders",
      "COMMIT"
    ]);
    expect(client.queries.filter((call) => queryKind(call.text) !== "BEGIN" && queryKind(call.text) !== "COMMIT").map((call) => call.values)).toEqual([
      [tenantUuid],
      [tenantUuid],
      [tenantUuid],
      [tenantUuid]
    ]);
    expect(dependencies.buildLaunchWorkOrderQueueSummary).toHaveBeenCalledWith({
      authority: {
        organizationUnitId: "district_001",
        userId: "user_admin"
      },
      organizationUnits: [{ organizationUnit: { external_key: "district_001" } }],
      policy: {
        policy: {
          settings: {
            launchOperationsPolicy: {
              notifyOnOverdue: true
            }
          }
        }
      },
      tenantExternalKey,
      workOrders: [
        {
          tenantId: tenantExternalKey,
          workOrder: { workOrderRow: { external_key: "work_order_001" } }
        }
      ]
    });
  });

  it("reads incident queue with implementation.manage and incident projections", async () => {
    const { client, dependencies, events, input, model } = createModel({
      rows: {
        incident_queue: [{ external_key: "incident_001" }]
      }
    });

    await expect(model.readEnterpriseIncidentQueueFromPostgres(input)).resolves.toMatchObject({
      queue: "incident",
      tenantId: tenantExternalKey
    });

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:implementation.manage",
      "query:incident_queue",
      "query:COMMIT",
      "end"
    ]);
    expect(dependencies.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "implementation.manage" })
    );
    expect(client.queries.find((call) => queryKind(call.text) === "incident_queue")?.values).toEqual([
      tenantUuid
    ]);
    expect(dependencies.buildEnterpriseIncidentQueueSummary).toHaveBeenCalledWith(
      [
        {
          incident: { incidentRow: { external_key: "incident_001" } },
          tenantId: tenantExternalKey
        }
      ],
      tenantExternalKey
    );
  });

  it("reads review task queue with approval.review and review projections", async () => {
    const { client, dependencies, events, input, model } = createModel({
      rows: {
        review_tasks: [{ external_key: "review_task_001" }]
      }
    });

    await expect(model.readReviewTaskQueueFromPostgres(input)).resolves.toMatchObject({
      queue: "review_task",
      tenantId: tenantExternalKey
    });

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:approval.review",
      "query:review_tasks",
      "query:COMMIT",
      "end"
    ]);
    expect(dependencies.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "approval.review" })
    );
    expect(client.queries.find((call) => queryKind(call.text) === "review_tasks")?.values).toEqual([
      tenantUuid
    ]);
    expect(dependencies.buildReviewTaskQueueSummary).toHaveBeenCalledWith(
      [
        {
          reviewTask: { reviewTaskRow: { external_key: "review_task_001" } },
          tenantId: tenantExternalKey
        }
      ],
      tenantExternalKey
    );
  });

  it("rolls back database failures without logging the connection string", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { client, input, model } = createModel({
      failOnKind: "launch_work_orders",
      failRollback: true,
      rows: {
        launch_policy: [{ settings: {} }],
        organization_units: [{ external_key: "district_001" }]
      }
    });

    await expect(model.readLaunchWorkOrderQueueFromPostgres(input)).rejects.toThrow(
      "simulated failure"
    );

    expect(client.queries.map((call) => queryKind(call.text))).toContain("ROLLBACK");
    expect(errorSpy.mock.calls.flat().join("\n")).toContain(
      "launch_work_order_queue_read_model_rollback_failed"
    );
    expect(errorSpy.mock.calls.flat().join("\n")).not.toContain(connectionString);
    errorSpy.mockRestore();
  });
});
