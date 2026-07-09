import { describe, expect, it, vi } from "vitest";
import {
  createLaunchWorkOrderWriteModel,
  type LaunchOperationsPolicy,
  type LaunchWorkOrder,
  type LaunchWorkOrderQueueSummary,
  type LaunchWorkOrderRow,
  type LaunchWorkOrderWriteModelDependencies,
  type WorkerAdminNotification,
  type WorkerLaunchWorkOrderUpdateInput,
  type WorkerLaunchWorkOrderTargetOwner,
  type WorkerOrganizationUnit,
  type WorkerOperationalRecordWrite,
  type WorkerPolicyViolation,
  type WorkerSessionAuthority,
  type UsageOperationalRecordRow
} from "./launchWorkOrderWriteModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
};

class TestAuthorizationError extends Error {
  constructor(
    public readonly status: 400 | 401 | 403 | 404 | 409 | 503,
    public readonly code: string
  ) {
    super(code);
    this.name = "TestAuthorizationError";
  }
}

const now = new Date("2026-07-09T12:00:00.000Z");
const tenantExternalKey = "tenant_northview";
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const organizationUnitUuid = "22222222-2222-2222-2222-222222222222";
const userExternalKey = "admin_001";
const launchWorkOrderForUpdateSql = "launch_work_order_for_update";
const launchWorkOrderOrganizationUnitsSql = "launch_work_order_organization_units";
const launchWorkOrderSlaReviewForUpdateSql = "launch_work_order_sla_review_for_update";
const launchOperationsPolicyReadModelSql = "launch_operations_policy_read_model";
const launchWorkOrderTargetOwnerForUpdateSql = "launch_work_order_target_owner_for_update";
const policyViolationForStatusForUpdateSql = "policy_violation_for_status_for_update";

function authority(overrides: Partial<WorkerSessionAuthority> = {}): WorkerSessionAuthority {
  return {
    expiresAt: "2026-07-09T13:00:00.000Z",
    externalKey: "session_001",
    organizationUnitId: "school_001",
    organizationUnitName: "Northview High",
    roles: ["implementation_admin"],
    userExternalKey,
    userName: "Ada Lovelace",
    userUuid: "33333333-3333-3333-3333-333333333333",
    ...overrides
  };
}

function request() {
  return new Request("https://api.digentra.example/api/enterprise/launch-work-orders", {
    headers: {
      authorization: "Bearer session"
    }
  });
}

function policy(overrides: Partial<LaunchOperationsPolicy> = {}): LaunchOperationsPolicy {
  return {
    autoReviewEnabled: true,
    dueSoonHours: 24,
    escalateOverdueHours: 48,
    notifyOnDueSoon: true,
    notifyOnOverdue: true,
    ...overrides
  };
}

function organizationUnits(): WorkerOrganizationUnit[] {
  return [
    {
      id: "district_001",
      name: "Northview District",
      status: "active",
      type: "district"
    },
    {
      id: "school_001",
      name: "Northview High",
      parentId: "district_001",
      status: "active",
      type: "school"
    },
    {
      id: "school_002",
      name: "Southview Middle",
      parentId: "district_001",
      status: "active",
      type: "school"
    }
  ];
}

function workOrder(overrides: Partial<LaunchWorkOrder> = {}): LaunchWorkOrder {
  return {
    category: "unit_activation",
    createdAt: "2026-07-08T12:00:00.000Z",
    description: "Finish launch checklist.",
    dueAt: "2026-07-09T18:00:00.000Z",
    id: "work_order_001",
    organizationUnitId: "school_001",
    organizationUnitName: "Northview High",
    priority: "high",
    status: "open",
    tenantId: tenantExternalKey,
    title: "Launch checklist",
    updatedAt: "2026-07-08T12:00:00.000Z",
    ...overrides
  };
}

function workOrderRow(
  input: LaunchWorkOrder = workOrder()
): LaunchWorkOrderRow & { organization_unit_uuid?: string | null } {
  return {
    external_key: input.id,
    organization_unit_external_key: input.organizationUnitId,
    organization_unit_name: input.organizationUnitName,
    organization_unit_uuid: organizationUnitUuid,
    payload: input,
    status: input.status,
    title: input.title,
    updated_at: input.updatedAt ?? null
  };
}

function policyViolation(overrides: Partial<WorkerPolicyViolation> = {}): WorkerPolicyViolation {
  return {
    action: "remediate_launch_evidence",
    actorId: "policy_engine",
    actorName: "Policy Engine",
    createdAt: "2026-07-08T00:00:00.000Z",
    decisionId: "decision_001",
    entityId: "work_order_001",
    entityType: "launch_work_order",
    id: "policy_violation_001",
    reasons: ["Missing launch evidence."],
    severity: "high",
    status: "open",
    tenantId: tenantExternalKey,
    ...overrides
  };
}

function policyViolationRow(
  input: WorkerPolicyViolation = policyViolation()
): UsageOperationalRecordRow {
  return {
    external_key: input.id,
    payload: input,
    payload_integrity_version: "canonical-json-sha256-v1",
    payload_sha256: "digest",
    record_type: "policy_violation"
  };
}

type FakeClientOptions = {
  policy?: LaunchOperationsPolicy;
  policyViolationRow?: UsageOperationalRecordRow | null;
  targetOwnerRow?: Record<string, unknown> | null;
  workOrderRow?: (LaunchWorkOrderRow & { organization_unit_uuid?: string | null }) | null;
  workOrderRows?: (LaunchWorkOrderRow & { organization_unit_uuid?: string | null })[];
};

function createFakeClient(options: FakeClientOptions = {}) {
  const queries: QueryCall[] = [];

  return {
    queries,
    async connect() {
      return undefined;
    },
    async end() {
      return undefined;
    },
    async query(text: string, values?: readonly unknown[]): Promise<PostgresQueryResult> {
      queries.push({ text, values });

      if (text === "BEGIN" || text === "COMMIT" || text === "ROLLBACK") {
        return { rows: [] };
      }

      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        return { rows: [] };
      }

      if (text === launchWorkOrderOrganizationUnitsSql) {
        return { rows: organizationUnits() };
      }

      if (text === launchWorkOrderForUpdateSql) {
        return { rows: options.workOrderRow === null ? [] : [options.workOrderRow ?? workOrderRow()] };
      }

      if (text === launchOperationsPolicyReadModelSql) {
        return { rows: [{ payload: options.policy ?? policy() }] };
      }

      if (text === launchWorkOrderSlaReviewForUpdateSql) {
        return {
          rows: options.workOrderRows ?? [
            workOrderRow(workOrder({
              dueAt: "2026-07-09T18:00:00.000Z",
              id: "work_order_due_soon",
              slaStatus: "on_track",
              title: "Due soon launch task"
            }))
          ]
        };
      }

      if (text === launchWorkOrderTargetOwnerForUpdateSql) {
        return {
          rows:
            options.targetOwnerRow === null
              ? []
              : [
                  options.targetOwnerRow ?? {
                    organization_unit_external_key: "school_001",
                    user_external_key: values?.[1] ?? "admin_002",
                    user_name: "Grace Hopper",
                    user_status: "active"
                  }
                ]
        };
      }

      if (text === policyViolationForStatusForUpdateSql) {
        return {
          rows:
            options.policyViolationRow === null
              ? []
              : [options.policyViolationRow ?? policyViolationRow()]
        };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  } satisfies PostgresClientLike & { queries: QueryCall[] };
}

function queueFromWorkOrders(input: {
  authority: WorkerSessionAuthority;
  nowMs?: number;
  organizationUnits: WorkerOrganizationUnit[];
  policy: LaunchOperationsPolicy;
  tenantExternalKey: string;
  workOrders: LaunchWorkOrder[];
}): LaunchWorkOrderQueueSummary {
  const activeWorkOrders = input.workOrders.filter((entry) => entry.status !== "completed");

  return {
    assignedToMe: activeWorkOrders.filter((entry) => entry.ownerUserId === input.authority.userExternalKey).length,
    averageHoursOpen: 0,
    blocked: input.workOrders.filter((entry) => entry.status === "blocked").length,
    breached: activeWorkOrders.filter((entry) => entry.slaStatus === "breached").length,
    canManageAll: true,
    completed: input.workOrders.filter((entry) => entry.status === "completed").length,
    dueSoon: activeWorkOrders.filter((entry) => entry.slaStatus === "due_soon").length,
    generatedAt: now.toISOString(),
    inProgress: input.workOrders.filter((entry) => entry.status === "in_progress").length,
    maxEscalationLevel: Math.max(0, ...input.workOrders.map((entry) => entry.escalationLevel ?? 0)),
    open: input.workOrders.filter((entry) => entry.status === "open").length,
    overdue: activeWorkOrders.filter((entry) => entry.slaStatus === "overdue").length,
    slaReviewRecommended: activeWorkOrders.some((entry) =>
      ["due_soon", "overdue", "breached"].includes(entry.slaStatus ?? "on_track")
    ),
    tenantId: input.tenantExternalKey,
    total: input.workOrders.length,
    unassigned: activeWorkOrders.filter((entry) => !entry.ownerUserId).length,
    urgent: activeWorkOrders.filter((entry) => entry.priority === "urgent").length,
    visibleScope: "tenant",
    workOrders: input.workOrders
  };
}

function recordWrite(input: {
  externalKey: string;
  payload: Record<string, unknown>;
  recordType: string;
  status?: string;
  title?: string;
}): WorkerOperationalRecordWrite {
  return {
    externalKey: input.externalKey,
    orderIndex: 0,
    payload: input.payload,
    recordType: input.recordType,
    status: input.status,
    title: input.title
  };
}

function applyLaunchWorkOrderUpdate(input: {
  authority: WorkerSessionAuthority;
  escalationNotification?: WorkerAdminNotification;
  now: string;
  requestBody: WorkerLaunchWorkOrderUpdateInput;
  targetOwner?: WorkerLaunchWorkOrderTargetOwner;
  workOrder: LaunchWorkOrder;
}): LaunchWorkOrder {
  return {
    ...input.workOrder,
    dueAt: input.requestBody.dueAt ?? input.workOrder.dueAt,
    escalationLevel: input.escalationNotification
      ? (input.workOrder.escalationLevel ?? 0) + 1
      : input.workOrder.escalationLevel,
    ownerName: input.targetOwner?.name ?? input.requestBody.ownerName ?? input.workOrder.ownerName,
    ownerUserId: input.targetOwner?.id ?? input.requestBody.ownerUserId ?? input.workOrder.ownerUserId,
    priority: input.requestBody.priority ?? input.workOrder.priority,
    status: input.requestBody.status ?? input.workOrder.status,
    updatedAt: input.now
  };
}

function createHarness(
  overrides: Partial<LaunchWorkOrderWriteModelDependencies<TestConfig>> = {}
) {
  const appendAuditLogEntry = vi.fn(async () => undefined);
  const authorizeWorkerSessionForRoute = vi.fn(async () => authority());
  const upsertOperationalRecord = vi.fn(async () => undefined);
  const tenantExternalKeyToUuid = vi.fn(async () => tenantUuid);
  const resolveLaunchWorkOrderOrganizationUnitUuid = vi.fn(async () => organizationUnitUuid);

  const dependencies: LaunchWorkOrderWriteModelDependencies<TestConfig> = {
    adminNotificationRecordWrite: vi.fn(({ notification, occurredAt }) =>
      recordWrite({
        externalKey: notification.id,
        payload: { ...notification, occurredAt },
        recordType: "admin_notification",
        status: notification.status,
        title: notification.title
      })
    ),
    appendAuditLogEntry,
    applyLaunchWorkOrderUpdate: vi.fn(applyLaunchWorkOrderUpdate),
    authorizeWorkerSessionForRoute,
    buildLaunchWorkOrderQueueSummary: vi.fn(queueFromWorkOrders),
    canManageAllLaunchWorkOrdersForAuthority: vi.fn(() => true),
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    isLaunchWorkOrderVisibleToAuthority: vi.fn(() => true),
    launchOperationsPolicyFromRow: vi.fn((row) =>
      (row?.payload as LaunchOperationsPolicy | undefined) ?? policy()
    ),
    launchOperationsPolicyReadModelSql,
    launchWorkOrderForUpdateSql,
    launchWorkOrderFromRow: vi.fn((row, tenantId) => ({
      ...(row.payload as LaunchWorkOrder),
      tenantId
    })),
    launchWorkOrderOrganizationUnitsSql,
    launchWorkOrderRecordWrite: vi.fn(({ occurredAt, workOrder: entry }) =>
      recordWrite({
        externalKey: entry.id,
        payload: { ...entry, occurredAt },
        recordType: "launch_work_order",
        status: entry.status,
        title: entry.title
      })
    ),
    launchWorkOrderRowFromQueryRow: vi.fn((row) => row as LaunchWorkOrderRow),
    launchWorkOrderSlaReviewForUpdateSql,
    launchWorkOrderTargetOwnerForUpdateSql,
    launchWorkOrderUpdatedAuditMetadata: vi.fn(({ requestBody, targetOwner }) => ({
      ownerChanged: Boolean(targetOwner),
      status: requestBody.status ?? null
    })),
    organizationUnitFromRow: vi.fn((row) => row as WorkerOrganizationUnit),
    policyViolationForStatusForUpdateSql,
    policyViolationFromRow: vi.fn(async (row) => row.payload as WorkerPolicyViolation),
    policyViolationRecordWrite: vi.fn(({ occurredAt, violation }) =>
      recordWrite({
        externalKey: violation.id,
        payload: { ...violation, occurredAt },
        recordType: "policy_violation",
        status: violation.status,
        title: "Policy violation"
      })
    ),
    requiredSessionProof: vi.fn(() => "session_proof"),
    resolveLaunchWorkOrderOrganizationUnitUuid,
    serviceName: "digentra-classroom-api",
    tenantExternalKeyToUuid,
    upsertOperationalRecord,
    ...overrides
  };

  return {
    appendAuditLogEntry,
    authorizeWorkerSessionForRoute,
    dependencies,
    model: createLaunchWorkOrderWriteModel(dependencies),
    resolveLaunchWorkOrderOrganizationUnitUuid,
    tenantExternalKeyToUuid,
    upsertOperationalRecord
  };
}

function baseInput(client: PostgresClientLike) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://example.internal/digentra",
    createPostgresClient: vi.fn(() => client),
    now,
    request: request(),
    requestId: "req_launch_work_order",
    tenantExternalKey
  };
}

describe("launchWorkOrderWriteModel", () => {
  it("updates launch work orders with tenant RLS first, implementation.manage, notification write, and audit", async () => {
    const client = createFakeClient();
    const harness = createHarness();

    const result = await harness.model.updateLaunchWorkOrderInPostgres({
      ...baseInput(client),
      requestBody: {
        note: "Blocked on SIS launch owner.",
        priority: "urgent",
        status: "blocked"
      },
      workOrderId: "work_order_001"
    });

    expect(result.status).toBe("blocked");
    expect(client.queries.slice(0, 2).map((query) => query.text)).toEqual([
      "BEGIN",
      "SELECT set_config('app.tenant_id', $1, true)"
    ]);
    expect(harness.tenantExternalKeyToUuid).toHaveBeenCalledWith(
      "enterprise_tenant",
      tenantExternalKey
    );
    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "implementation.manage", tenantUuid })
    );
    expect(harness.upsertOperationalRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationUnitUuid,
        record: expect.objectContaining({ recordType: "launch_work_order" })
      })
    );
    expect(harness.upsertOperationalRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        record: expect.objectContaining({ recordType: "admin_notification" })
      })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "launch.work_order.updated" })
    );
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
  });

  it("rolls back launch work-order updates before writes when object scope is denied", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      isLaunchWorkOrderVisibleToAuthority: vi.fn(() => false)
    });

    await expect(
      harness.model.updateLaunchWorkOrderInPostgres({
        ...baseInput(client),
        requestBody: { status: "blocked" },
        workOrderId: "work_order_001"
      })
    ).rejects.toMatchObject({
      code: "launch_work_order_scope_denied",
      status: 403
    });

    expect(harness.upsertOperationalRecord).not.toHaveBeenCalled();
    expect(harness.appendAuditLogEntry).not.toHaveBeenCalled();
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("resolves linked policy violations only after completion evidence is provided", async () => {
    const client = createFakeClient({
      workOrderRow: workOrderRow(
        workOrder({
          sourcePolicyViolationId: "policy_violation_001"
        })
      )
    });
    const harness = createHarness();

    const result = await harness.model.updateLaunchWorkOrderInPostgres({
      ...baseInput(client),
      requestBody: {
        note: "Evidence attached and reviewed.",
        status: "completed"
      },
      workOrderId: "work_order_001"
    });

    expect(result.status).toBe("completed");
    expect(harness.upsertOperationalRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        record: expect.objectContaining({
          payload: expect.objectContaining({ status: "resolved" }),
          recordType: "policy_violation"
        })
      })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "policy.violation.resolved" })
    );
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
  });

  it("rejects owner reassignment when the target owner cannot cover the work-order organization unit", async () => {
    const client = createFakeClient({
      targetOwnerRow: {
        organization_unit_external_key: "school_002",
        user_external_key: "admin_002",
        user_name: "Grace Hopper",
        user_status: "active"
      }
    });
    const harness = createHarness();

    await expect(
      harness.model.updateLaunchWorkOrderInPostgres({
        ...baseInput(client),
        requestBody: {
          ownerUserId: "admin_002"
        },
        workOrderId: "work_order_001"
      })
    ).rejects.toMatchObject({
      code: "launch_work_order_owner_scope_mismatch",
      status: 409
    });

    expect(harness.upsertOperationalRecord).not.toHaveBeenCalled();
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("reviews SLA state, persists changed work orders, writes notifications, and audits the review", async () => {
    const dueSoonWorkOrder = workOrder({
      dueAt: "2026-07-09T18:00:00.000Z",
      id: "work_order_due_soon",
      slaStatus: "on_track",
      title: "Due soon launch task"
    });
    const completedWorkOrder = workOrder({
      id: "work_order_completed",
      status: "completed",
      title: "Completed launch task"
    });
    const client = createFakeClient({
      workOrderRows: [workOrderRow(dueSoonWorkOrder), workOrderRow(completedWorkOrder)]
    });
    const harness = createHarness();

    const result = await harness.model.reviewLaunchWorkOrderSlaInPostgres({
      ...baseInput(client),
      requestBody: {
        note: "SLA sweep"
      }
    });

    expect(result.eventsCreated).toBe(1);
    expect(result.notificationsCreated).toBe(1);
    expect(result.queue.dueSoon).toBe(1);
    expect(harness.upsertOperationalRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationUnitUuid,
        record: expect.objectContaining({
          payload: expect.objectContaining({ slaStatus: "due_soon" }),
          recordType: "launch_work_order"
        })
      })
    );
    expect(harness.upsertOperationalRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        record: expect.objectContaining({ recordType: "admin_notification" })
      })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "launch.work_order.sla_reviewed" })
    );
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
  });

  it("skips scheduled SLA monitor review when auto review is disabled while still writing a digest and audit", async () => {
    const client = createFakeClient({
      policy: policy({ autoReviewEnabled: false })
    });
    const harness = createHarness();

    const result = await harness.model.runLaunchSlaMonitorInPostgres({
      ...baseInput(client),
      requestBody: {
        trigger: "scheduled"
      }
    });

    expect(result.digest.status).toBe("skipped");
    expect(result.digest.workOrderIds).toEqual([]);
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(1);
    expect(harness.upsertOperationalRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        record: expect.objectContaining({
          payload: expect.objectContaining({ status: "skipped" }),
          recordType: "launch_sla_digest"
        })
      })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "launch.sla_monitor.run" })
    );
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
  });

  it("runs manual SLA monitor review, persists escalations, notification, digest, and both audit events", async () => {
    const breachedWorkOrder = workOrder({
      dueAt: "2026-07-06T12:00:00.000Z",
      id: "work_order_breached",
      slaStatus: "overdue",
      title: "Breached launch task"
    });
    const client = createFakeClient({
      workOrderRows: [workOrderRow(breachedWorkOrder)]
    });
    const harness = createHarness();

    const result = await harness.model.runLaunchSlaMonitorInPostgres({
      ...baseInput(client),
      requestBody: {
        note: "Launch SLA monitor reviewed work orders.",
        trigger: "manual"
      }
    });

    expect(result.digest.status).toBe("completed");
    expect(result.digest.escalated).toBe(1);
    expect(result.digest.eventsCreated).toBe(1);
    expect(result.digest.notificationsCreated).toBe(1);
    expect(result.digest.workOrderIds).toEqual(["work_order_breached"]);
    expect(harness.upsertOperationalRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        record: expect.objectContaining({
          payload: expect.objectContaining({ slaStatus: "breached" }),
          recordType: "launch_work_order"
        })
      })
    );
    expect(harness.upsertOperationalRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        record: expect.objectContaining({ recordType: "launch_sla_digest" })
      })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "launch.work_order.sla_reviewed" })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "launch.sla_monitor.run" })
    );
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
  });
});
