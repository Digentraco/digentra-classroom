import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createDistrictLaunchUnitActionPostgresWriteModel,
  type DistrictLaunchUnitActionPostgresWriteModelDependencies,
  type DistrictLaunchUnitActionInput,
  type DistrictLaunchWorkOrder,
  type DistrictLaunchWorkerOrganizationUnit,
  type DistrictLaunchWorkerSessionAuthority
} from "./districtLaunchUnitActionWriteModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";

type TestConfig = {
  sessionTokenAudience: string;
};

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

class TestAuthorizationError extends Error {
  constructor(
    public readonly status: 400 | 401 | 403 | 404 | 409 | 429 | 503,
    public readonly code: string
  ) {
    super(code);
    this.name = "TestAuthorizationError";
  }
}

const organizationUnitForUpdateSql = "SELECT organization unit FOR UPDATE";
const organizationUnitsSql = "SELECT launch work order organization units";
const statusUpdateSql = "UPDATE district launch unit status";
const now = new Date("2026-07-05T14:00:00.000Z");
const nowIso = now.toISOString();
const nowMs = now.getTime();

function authority(
  overrides: Partial<DistrictLaunchWorkerSessionAuthority> = {}
): DistrictLaunchWorkerSessionAuthority {
  return {
    externalKey: "session_admin",
    organizationUnitId: undefined,
    roles: ["owner"],
    userExternalKey: "user_admin",
    userName: "Ada Admin",
    userUuid: "user-uuid",
    ...overrides
  };
}

function organizationUnit(
  overrides: Partial<DistrictLaunchWorkerOrganizationUnit> = {}
): DistrictLaunchWorkerOrganizationUnit {
  return {
    id: "ou_pilot_school",
    name: "Pilot School",
    parentId: "ou_district",
    status: "implementation",
    type: "school",
    ...overrides
  };
}

function requestBody(
  overrides: Partial<DistrictLaunchUnitActionInput> = {}
): DistrictLaunchUnitActionInput {
  return {
    action: "activate_unit",
    note: "Ready for rollout",
    organizationUnitId: "ou_pilot_school",
    ...overrides
  };
}

function createFakePostgresClient(input: {
  events: string[];
  organizationUnits?: DistrictLaunchWorkerOrganizationUnit[];
  statusUpdateStatus?: string;
  unit?: DistrictLaunchWorkerOrganizationUnit;
}): PostgresClientLike & { queries: QueryCall[] } {
  const queries: QueryCall[] = [];

  return {
    async connect() {
      input.events.push("connect");
    },
    async end() {
      input.events.push("end");
    },
    async query(text: string, values?: readonly unknown[]): Promise<PostgresQueryResult> {
      queries.push({ text, values });

      if (text === "BEGIN" || text === "COMMIT" || text === "ROLLBACK") {
        input.events.push(text.toLowerCase());
        return { rows: [] };
      }

      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        input.events.push("set-tenant-guc");
        return { rows: [] };
      }

      if (text === organizationUnitForUpdateSql) {
        input.events.push("read-unit-for-update");
        return {
          rows: input.unit
            ? [
                {
                  ...input.unit,
                  external_key: input.unit.id,
                  organization_unit_uuid: "ou-uuid"
                }
              ]
            : []
        };
      }

      if (text === organizationUnitsSql) {
        input.events.push("read-organization-units");
        return {
          rows: (input.organizationUnits ?? [organizationUnit()]).map((unit) => ({
            ...unit,
            external_key: unit.id
          }))
        };
      }

      if (text === statusUpdateSql) {
        input.events.push("update-unit-status");
        return {
          rows: [
            {
              status: input.statusUpdateStatus ?? values?.[2]
            }
          ]
        };
      }

      throw new Error(`unexpected query: ${text}`);
    },
    queries
  };
}

function createHarness(
  overrides: Partial<DistrictLaunchUnitActionPostgresWriteModelDependencies<TestConfig>> & {
    organizationUnits?: DistrictLaunchWorkerOrganizationUnit[];
    statusUpdateStatus?: string;
    unit?: DistrictLaunchWorkerOrganizationUnit;
  } = {}
) {
  const events: string[] = [];
  const unit = overrides.unit === undefined ? organizationUnit() : overrides.unit;
  const client = createFakePostgresClient({
    events,
    organizationUnits: overrides.organizationUnits,
    statusUpdateStatus: overrides.statusUpdateStatus,
    unit
  });
  const dependencies: DistrictLaunchUnitActionPostgresWriteModelDependencies<TestConfig> = {
    adminNotificationRecordWrite: vi.fn((input) => ({
      externalKey: input.notification.id,
      occurredAt: input.occurredAt,
      orderIndex: 0,
      payload: input.notification,
      recordType: "admin_notification",
      status: input.notification.status
    })),
    appendAuditLogEntry: vi.fn(async (input) => {
      events.push(`audit:${input.action}`);
      return {
        action: input.action
      };
    }),
    authorizeWorkerSessionForRoute: vi.fn(async (input) => {
      events.push("authorize");
      expect(input.permission).toBe("implementation.manage");
      return authority();
    }),
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    launchWorkOrderRecordWrite: vi.fn((input) => ({
      externalKey: input.workOrder.id,
      occurredAt: input.occurredAt,
      orderIndex: 0,
      payload: input.workOrder,
      recordType: "launch_work_order",
      status: input.workOrder.status
    })),
    launchWorkOrderScopeIdsForAuthority: vi.fn(() => undefined),
    organizationUnitForUpdateSql,
    organizationUnitFromRow: vi.fn((row) =>
      organizationUnit({
        id: String(row.external_key),
        name: String(row.name),
        parentId: typeof row.parentId === "string" ? row.parentId : undefined,
        status: row.status as DistrictLaunchWorkerOrganizationUnit["status"],
        type: row.type as DistrictLaunchWorkerOrganizationUnit["type"]
      })
    ),
    organizationUnitsSql,
    resolveLaunchWorkOrderOrganizationUnitUuid: vi.fn(async (input) => {
      events.push("resolve-organization-unit-uuid");
      expect(input.existingOrganizationUnitUuid).toBe("ou-uuid");
      return "ou-uuid";
    }),
    requiredSessionProof: vi.fn(() => {
      events.push("session-proof");
      return "session-proof";
    }),
    serviceName: "digentra-classroom-api",
    statusUpdateSql,
    tenantExternalKeyToUuid: vi.fn(async (scope, externalKey) => {
      events.push(`uuid:${scope}:${externalKey}`);
      return scope === "enterprise_tenant" ? "tenant-uuid" : `${scope}-uuid`;
    }),
    timestampMs: vi.fn(() => nowMs),
    upsertOperationalRecord: vi.fn(async (input) => {
      events.push(`record:${input.record.recordType}`);
    }),
    ...overrides
  };

  const applyDistrictLaunchUnitAction = createDistrictLaunchUnitActionPostgresWriteModel(
    dependencies
  );

  return {
    applyDistrictLaunchUnitAction,
    client,
    dependencies,
    events
  };
}

async function runAction(
  harness: ReturnType<typeof createHarness>,
  body: DistrictLaunchUnitActionInput = requestBody()
): Promise<{ workOrder: DistrictLaunchWorkOrder }> {
  return harness.applyDistrictLaunchUnitAction({
    audience: "digentra-classroom-api",
    config: {
      sessionTokenAudience: "digentra-classroom-api"
    },
    connectionString: "postgres://hyperdrive.internal/digentra_classroom",
    createPostgresClient: vi.fn(() => harness.client),
    now,
    request: new Request("https://api.digentra.example/api/enterprise/district-launch-console/actions"),
    requestBody: body,
    requestId: "req_district_launch_action_write_model",
    tenantExternalKey: "tenant_northview"
  });
}

describe("district launch unit action write model", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("runs tenant-scoped auth before mutating an activated unit", async () => {
    vi.spyOn(globalThis.crypto, "randomUUID").mockReturnValue(
      "00000000-0000-4000-8000-000000000001"
    );
    const harness = createHarness();

    const result = await runAction(harness);

    expect(result.workOrder).toMatchObject({
      category: "unit_activation",
      completedAt: nowIso,
      dueAt: nowIso,
      id: `launch_work_order_activate_unit_${nowMs}_00000000`,
      organizationUnitId: "ou_pilot_school",
      ownerUserId: "user_admin",
      priority: "high",
      sourceAction: "activate_unit",
      status: "completed",
      tenantId: "tenant_northview"
    });
    expect(harness.events).toEqual([
      "session-proof",
      "uuid:enterprise_tenant:tenant_northview",
      "connect",
      "begin",
      "set-tenant-guc",
      "authorize",
      "read-unit-for-update",
      "read-organization-units",
      "update-unit-status",
      "resolve-organization-unit-uuid",
      "record:launch_work_order",
      "audit:district_launch.unit_action",
      "audit:launch.work_order.created",
      "commit",
      "end"
    ]);
    expect(harness.client.queries).toContainEqual({
      text: statusUpdateSql,
      values: ["tenant-uuid", "ou_pilot_school", "active", nowIso]
    });
    expect(harness.dependencies.upsertOperationalRecord).toHaveBeenCalledTimes(1);
    expect(harness.dependencies.appendAuditLogEntry).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        action: "district_launch.unit_action",
        entityId: "ou_pilot_school",
        entityType: "organization_unit",
        metadata: expect.objectContaining({
          action: "activate_unit",
          nextStatus: "active",
          previousStatus: "implementation"
        }),
        tenantUuid: "tenant-uuid"
      })
    );
  });

  it("creates capacity-plan notifications without changing organization unit status", async () => {
    vi.spyOn(globalThis.crypto, "randomUUID")
      .mockReturnValueOnce("11111111-0000-4000-8000-000000000001")
      .mockReturnValueOnce("22222222-0000-4000-8000-000000000002");
    const harness = createHarness();

    const result = await runAction(
      harness,
      requestBody({
        action: "create_capacity_plan",
        note: "Check seat capacity."
      })
    );

    expect(result.workOrder).toMatchObject({
      category: "capacity_plan",
      description: "Check seat capacity.",
      dueAt: new Date(nowMs + 48 * 60 * 60 * 1000).toISOString(),
      priority: "high",
      sourceAction: "create_capacity_plan",
      sourceNotificationId: `notification_capacity_${nowMs}_11111111`,
      status: "open"
    });
    expect(harness.client.queries.map((query) => query.text)).not.toContain(statusUpdateSql);
    expect(harness.dependencies.upsertOperationalRecord).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        organizationUnitUuid: "ou-uuid",
        record: expect.objectContaining({
          recordType: "launch_work_order"
        })
      })
    );
    expect(harness.dependencies.upsertOperationalRecord).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        record: expect.objectContaining({
          recordType: "admin_notification"
        })
      })
    );
    expect(harness.dependencies.appendAuditLogEntry).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        metadata: expect.objectContaining({
          action: "create_capacity_plan",
          nextStatus: "implementation",
          notificationId: `notification_capacity_${nowMs}_11111111`,
          workOrderId: `launch_work_order_create_capacity_plan_${nowMs}_22222222`
        })
      })
    );
  });

  it("fails closed when the requested organization unit is outside actor scope", async () => {
    const harness = createHarness({
      launchWorkOrderScopeIdsForAuthority: vi.fn(() => new Set(["ou_other_school"]))
    });

    await expect(runAction(harness)).rejects.toMatchObject({
      code: "district_launch_unit_scope_denied",
      status: 403
    });
    expect(harness.events).toContain("rollback");
    expect(harness.dependencies.upsertOperationalRecord).not.toHaveBeenCalled();
    expect(harness.dependencies.appendAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rolls back when status update evidence does not match the requested transition", async () => {
    const harness = createHarness({
      statusUpdateStatus: "paused"
    });

    await expect(runAction(harness)).rejects.toThrow("invalid_district_launch_unit_status_update");
    expect(harness.events).toContain("rollback");
    expect(harness.dependencies.upsertOperationalRecord).not.toHaveBeenCalled();
    expect(harness.dependencies.appendAuditLogEntry).not.toHaveBeenCalled();
  });
});
