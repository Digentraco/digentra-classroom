import { describe, expect, it, vi } from "vitest";
import {
  createCustomerComplianceWriteModel,
  type CustomerComplianceWriteModelDependencies,
  type LaunchWorkOrder,
  type WorkerCompliancePolicyRule,
  type WorkerCustomerSuccessPlan,
  type WorkerAdminNotification,
  type WorkerOrganizationUnit,
  type WorkerPolicyViolation,
  type WorkerSessionAuthority,
  type WorkerTenantHealthScore
} from "./customerComplianceWriteModel";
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
    public readonly status: 400 | 401 | 403 | 404 | 409 | 429 | 503,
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
const tenantHealthForUpdateSql = "tenant_health_for_update";
const customerSuccessPlanForUpdateSql = "customer_success_plan_for_update";
const compliancePolicyRuleForUpdateSql = "compliance_policy_rule_for_update";
const compliancePolicyOrganizationUnitCountSql = "compliance_policy_organization_unit_count";
const policyViolationForStatusForUpdateSql = "policy_violation_for_status_for_update";
const policyViolationsForWorkOrdersForUpdateSql = "policy_violations_for_work_orders_for_update";
const launchWorkOrderOrganizationUnitsSql = "launch_work_order_organization_units";
const launchOperationsPolicyReadModelSql = "launch_operations_policy_read_model";
const launchWorkOrderSlaReviewForUpdateSql = "launch_work_order_sla_review_for_update";

function authority(overrides: Partial<WorkerSessionAuthority> = {}): WorkerSessionAuthority {
  return {
    expiresAt: "2026-07-09T13:00:00.000Z",
    externalKey: "session_001",
    organizationUnitId: "district_001",
    organizationUnitName: "Northview District",
    roles: ["owner"],
    userExternalKey: "admin_001",
    userName: "Ada Lovelace",
    userUuid: "33333333-3333-3333-3333-333333333333",
    ...overrides
  };
}

function request(path = "/api/enterprise/customer-compliance") {
  return new Request(`https://api.digentra.example${path}`, {
    headers: {
      authorization: "Bearer session"
    }
  });
}

function tenantHealth(overrides: Partial<WorkerTenantHealthScore> = {}): WorkerTenantHealthScore {
  return {
    daysToRenewal: 90,
    generatedAt: "2026-07-09T11:00:00.000Z",
    recommendedActions: ["Review launch blockers"],
    renewalAt: "2026-10-09T00:00:00.000Z",
    score: 52,
    signals: [
      {
        id: "signal_policy",
        label: "Policy remediation",
        message: "Open policy work remains.",
        status: "risk"
      }
    ],
    status: "at_risk",
    tenantId: tenantExternalKey,
    ...overrides
  };
}

function customerSuccessPlan(
  overrides: Partial<WorkerCustomerSuccessPlan> = {}
): WorkerCustomerSuccessPlan {
  return {
    goals: ["Launch district-wide"],
    lifecycleStage: "implementation",
    milestones: [
      {
        dueAt: "2026-07-31T00:00:00.000Z",
        id: "milestone_001",
        ownerRole: "school_admin",
        status: "in_progress",
        title: "Complete launch training"
      }
    ],
    ownerName: "Ada Lovelace",
    tenantId: tenantExternalKey,
    updatedAt: "2026-07-09T11:00:00.000Z",
    ...overrides
  };
}

function compliancePolicyRule(
  overrides: Partial<WorkerCompliancePolicyRule> = {}
): WorkerCompliancePolicyRule {
  return {
    action: "resource.share",
    approvalStatus: "pending_approval",
    description: "Requires approval before sharing student data.",
    effect: "require_approval",
    id: "policy_rule_001",
    name: "Student data sharing",
    organizationUnitIds: ["district_001"],
    severity: "critical",
    status: "enabled",
    tenantId: tenantExternalKey,
    updatedAt: "2026-07-09T11:00:00.000Z",
    version: 1,
    versionHistory: [],
    ...overrides
  };
}

function policyViolation(overrides: Partial<WorkerPolicyViolation> = {}): WorkerPolicyViolation {
  return {
    action: "resource.share",
    actorId: "teacher_001",
    actorName: "Grace Hopper",
    createdAt: "2026-07-09T11:00:00.000Z",
    decisionId: "decision_001",
    entityId: "resource_001",
    entityType: "resource",
    id: "violation_001",
    reasons: ["Policy requires manual review"],
    severity: "warning",
    status: "open",
    tenantId: tenantExternalKey,
    ...overrides
  };
}

function organizationUnit(overrides: Partial<WorkerOrganizationUnit> = {}): WorkerOrganizationUnit {
  return {
    id: "district_001",
    name: "Northview District",
    status: "active",
    type: "district",
    ...overrides
  };
}

function workOrder(overrides: Partial<LaunchWorkOrder> = {}): LaunchWorkOrder {
  return {
    category: "policy_remediation",
    createdAt: now.toISOString(),
    description: "Remediate policy violation.",
    dueAt: "2026-07-16T12:00:00.000Z",
    id: "work_order_001",
    organizationUnitId: "district_001",
    organizationUnitName: "Northview District",
    priority: "high",
    sourcePolicyViolationId: "violation_001",
    status: "open",
    tenantId: tenantExternalKey,
    title: "Resolve policy violation",
    ...overrides
  };
}

function recordWrite(input: {
  externalKey: string;
  payload: Record<string, unknown>;
  recordType: string;
  status?: string | null;
  title?: string | null;
}) {
  return {
    externalKey: input.externalKey,
    occurredAt: now.toISOString(),
    orderIndex: 0,
    payload: input.payload,
    recordType: input.recordType,
    status: input.status ?? null,
    title: input.title ?? null
  };
}

type FakeClientOptions = {
  emptyCompliancePolicyRule?: boolean;
  emptyCustomerSuccessPlan?: boolean;
  emptyPolicyViolation?: boolean;
  emptyTenantHealth?: boolean;
  existingWorkOrders?: LaunchWorkOrder[];
  matchingOrganizationUnitCount?: number;
  policyViolations?: WorkerPolicyViolation[];
};

function createFakeClient(options: FakeClientOptions = {}) {
  const queries: QueryCall[] = [];

  const client: PostgresClientLike & { queries: QueryCall[] } = {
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

      if (text === tenantHealthForUpdateSql) {
        return {
          rows: options.emptyTenantHealth
            ? []
            : [{ external_key: "tenant_health", payload: tenantHealth() }]
        };
      }

      if (text === customerSuccessPlanForUpdateSql) {
        return {
          rows: options.emptyCustomerSuccessPlan
            ? []
            : [{
                external_key: "customer_success_plan",
                payload: customerSuccessPlan(),
                status: "enabled",
                title: "Customer success plan"
              }]
        };
      }

      if (text === compliancePolicyRuleForUpdateSql) {
        return {
          rows: options.emptyCompliancePolicyRule
            ? []
            : [{
                external_key: "policy_rule_001",
                payload: compliancePolicyRule(),
                severity: "critical",
                status: "enabled",
                title: "Student data sharing"
              }]
        };
      }

      if (text === compliancePolicyOrganizationUnitCountSql) {
        return { rows: [{ matching_count: options.matchingOrganizationUnitCount ?? 1 }] };
      }

      if (text === policyViolationForStatusForUpdateSql) {
        return {
          rows: options.emptyPolicyViolation
            ? []
            : [{
                external_key: "violation_001",
                payload: policyViolation(),
                severity: "warning",
                status: "open",
                title: "Policy violation"
              }]
        };
      }

      if (text === launchWorkOrderOrganizationUnitsSql) {
        return { rows: [organizationUnit()] };
      }

      if (text === launchOperationsPolicyReadModelSql) {
        return { rows: [{ payload: { autoReviewEnabled: true } }] };
      }

      if (text === policyViolationsForWorkOrdersForUpdateSql) {
        return {
          rows: (options.policyViolations ?? [policyViolation()]).map((entry) => ({
            external_key: entry.id,
            payload: entry,
            severity: entry.severity,
            status: entry.status,
            title: "Policy violation"
          }))
        };
      }

      if (text === launchWorkOrderSlaReviewForUpdateSql) {
        return {
          rows: (options.existingWorkOrders ?? []).map((entry) => ({
            external_key: entry.id,
            payload: entry
          }))
        };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  };

  return client;
}

function createHarness(
  overrides: Partial<CustomerComplianceWriteModelDependencies<TestConfig>> = {}
) {
  const appendAuditLogEntry = vi.fn(async () => undefined);
  const authorizeWorkerSessionForRoute = vi.fn(async () => authority());
  const tenantExternalKeyToUuid = vi.fn(async () => tenantUuid);
  const upsertOperationalRecord = vi.fn(async () => undefined);
  const resolveLaunchWorkOrderOrganizationUnitUuid = vi.fn(async () => organizationUnitUuid);

  const dependencies: CustomerComplianceWriteModelDependencies<TestConfig> = {
    appendAuditLogEntry,
    applyCompliancePolicyRuleLifecycleUpdate: vi.fn(({ request }) =>
      compliancePolicyRule({
        approvalStatus: request.approvalStatus,
        changeSummary: request.changeSummary,
        effect: request.effect,
        organizationUnitIds: request.organizationUnitIds,
        severity: request.severity,
        status: request.status,
        updatedAt: now.toISOString(),
        version: 2
      })
    ),
    applyWorkerCustomerSuccessMilestoneUpdate: vi.fn(({ milestone, request: inputRequest }) => ({
      ...milestone,
      completedAt: inputRequest.status === "completed" ? now.toISOString() : milestone.completedAt,
      note: inputRequest.note,
      status: inputRequest.status,
      updatedAt: now.toISOString()
    })),
    applyWorkerPolicyViolationStatusUpdate: vi.fn(({ actorName, request: inputRequest, violation }) => ({
      ...violation,
      acknowledgedAt: inputRequest.status === "acknowledged" ? now.toISOString() : violation.acknowledgedAt,
      acknowledgedBy: inputRequest.status === "acknowledged" ? actorName : violation.acknowledgedBy,
      resolutionNote: inputRequest.resolutionNote,
      resolvedAt: inputRequest.status === "resolved" ? now.toISOString() : violation.resolvedAt,
      resolvedBy: inputRequest.status === "resolved" ? actorName : violation.resolvedBy,
      status: inputRequest.status
    })),
    applyWorkerTenantHealthReview: vi.fn(({ actorName, tenantHealth: inputHealth }) => ({
      ...inputHealth,
      reviewedAt: now.toISOString(),
      reviewedByName: actorName
    })),
    authorizeWorkerSessionForRoute,
    buildLaunchWorkOrderQueueSummary: vi.fn(({ workOrders }) => ({
      assignedToMe: 0,
      averageHoursOpen: 1,
      blocked: 0,
      breached: 0,
      canManageAll: true,
      completed: 0,
      dueSoon: 0,
      generatedAt: now.toISOString(),
      inProgress: 0,
      maxEscalationLevel: 0,
      open: workOrders.length,
      overdue: 0,
      slaReviewRecommended: false,
      tenantId: tenantExternalKey,
      total: workOrders.length,
      unassigned: workOrders.length,
      urgent: 0
    })),
    buildWorkerPolicyViolationWorkOrder: vi.fn(() => workOrder()),
    canManageAllLaunchWorkOrdersForAuthority: vi.fn(() => true),
    compliancePolicyOrganizationUnitCountSql,
    compliancePolicyRuleForUpdateSql,
    compliancePolicyRuleFromRow: vi.fn(async ({ row }) => row.payload as WorkerCompliancePolicyRule),
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    customerSuccessMilestoneRecordWrite: vi.fn(({ plan }) =>
      recordWrite({
        externalKey: "customer_success_plan",
        payload: plan,
        recordType: "customer_success_plan",
        status: "active",
        title: "Customer success plan"
      })
    ),
    customerSuccessMilestoneUpdatedAuditMetadata: vi.fn(() => ({
      status: "completed"
    })),
    customerSuccessPlanForUpdateSql,
    customerSuccessPlanFromRowForUpdate: vi.fn(async (row) => row.payload as WorkerCustomerSuccessPlan),
    findCompliancePolicyRollbackVersion: vi.fn(() => undefined),
    launchOperationsPolicyFromRow: vi.fn(() => ({ autoReviewEnabled: true })),
    launchOperationsPolicyReadModelSql,
    launchWorkOrderFromRow: vi.fn((row) => row.payload as LaunchWorkOrder),
    launchWorkOrderOrganizationUnitsSql,
    launchWorkOrderRowFromQueryRow: vi.fn((row) => row),
    launchWorkOrderSlaReviewForUpdateSql,
    policyViolationForStatusForUpdateSql,
    policyViolationFromRow: vi.fn(async (row) => row.payload as WorkerPolicyViolation),
    policyViolationRecordWrite: vi.fn(({ violation }) =>
      recordWrite({
        externalKey: violation.id,
        payload: violation,
        recordType: "policy_violation",
        status: violation.status,
        title: "Policy violation"
      })
    ),
    policyViolationStatusAuditAction: vi.fn((input) => `policy.violation.${input.status}`),
    policyViolationStatusAuditMetadata: vi.fn(() => ({
      status: "acknowledged"
    })),
    policyViolationsForWorkOrdersForUpdateSql,
    policyViolationWorkOrderCreatedAuditMetadata: vi.fn(() => ({
      source: "policy_violation"
    })),
    policyViolationWorkOrdersCreatedAuditMetadata: vi.fn(() => ({
      created: 1
    })),
    requiredSessionProof: vi.fn(() => "session_proof"),
    resolveLaunchWorkOrderOrganizationUnitUuid,
    selectWorkerPolicyViolationsForWorkOrders: vi.fn(({ violations }) => ({
      skippedViolationIds: [],
      violationsToCreate: violations
    })),
    serviceName: "digentra-classroom-api",
    tenantExternalKeyToUuid,
    tenantHealthForUpdateSql,
    tenantHealthFromRowForUpdate: vi.fn(async (row) => row.payload as WorkerTenantHealthScore),
    tenantHealthRecordWrite: vi.fn(({ tenantHealth: inputHealth }) =>
      recordWrite({
        externalKey: "tenant_health",
        payload: inputHealth as Record<string, unknown>,
        recordType: "tenant_health",
        status: inputHealth.status,
        title: "Tenant health"
      })
    ),
    tenantHealthReviewAuditMetadata: vi.fn(() => ({
      status: "at_risk"
    })),
    upsertOperationalRecord,
    workerAdminNotificationRecordWrite: vi.fn(({ notification }) =>
      recordWrite({
        externalKey: notification.id,
        payload: notification as unknown as Record<string, unknown>,
        recordType: "admin_notification",
        status: notification.status,
        title: notification.title
      })
    ),
    workerLaunchWorkOrderRecordWrite: vi.fn(({ workOrder: entry }) =>
      recordWrite({
        externalKey: entry.id,
        payload: entry,
        recordType: "launch_work_order",
        status: entry.status,
        title: entry.title
      })
    ),
    workerOrganizationUnitFromRow: vi.fn((row) => row as WorkerOrganizationUnit),
    workerPolicyViolationWorkOrderNotification: vi.fn((): WorkerAdminNotification => ({
      category: "policy",
      createdAt: now.toISOString(),
      entityId: "work_order_001",
      entityType: "launch_work_order",
      id: "notification_policy_work_order_001",
      message: "Policy work order created.",
      severity: "warning",
      status: "unread",
      tenantId: tenantExternalKey,
      title: "Policy remediation work order"
    })),
    workerTenantHealthReviewNotification: vi.fn(async (): Promise<WorkerAdminNotification> => ({
      category: "customer_success",
      createdAt: now.toISOString(),
      entityId: tenantExternalKey,
      entityType: "tenant_health",
      id: "notification_tenant_health_001",
      message: "Tenant health needs attention.",
      severity: "warning",
      status: "unread",
      tenantId: tenantExternalKey,
      title: "Customer health needs attention"
    })),
    ...overrides
  };

  return {
    appendAuditLogEntry,
    authorizeWorkerSessionForRoute,
    dependencies,
    model: createCustomerComplianceWriteModel(dependencies),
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
    requestId: "req_customer_compliance",
    tenantExternalKey
  };
}

describe("customerComplianceWriteModel", () => {
  it("reviews tenant health with tenant RLS first, implementation.manage, notification write, and audit", async () => {
    const client = createFakeClient();
    const harness = createHarness();

    const result = await harness.model.reviewTenantHealthInPostgres(baseInput(client));

    expect(result.tenantHealth.reviewedByName).toBe("Ada Lovelace");
    expect(client.queries.slice(0, 2).map((query) => query.text)).toEqual([
      "BEGIN",
      "SELECT set_config('app.tenant_id', $1, true)"
    ]);
    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "implementation.manage", tenantUuid })
    );
    expect(harness.upsertOperationalRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        record: expect.objectContaining({ recordType: "tenant_health" })
      })
    );
    expect(harness.upsertOperationalRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        record: expect.objectContaining({ recordType: "admin_notification" })
      })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "tenant.health.reviewed" })
    );
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
  });

  it("rolls back tenant health review when the tenant health record is missing", async () => {
    const client = createFakeClient({ emptyTenantHealth: true });
    const harness = createHarness();

    await expect(harness.model.reviewTenantHealthInPostgres(baseInput(client))).rejects.toMatchObject({
      code: "tenant_health_not_found",
      status: 404
    });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(harness.upsertOperationalRecord).not.toHaveBeenCalled();
  });

  it("updates customer success milestones with tenant RLS, implementation.manage, record write, and audit", async () => {
    const client = createFakeClient();
    const harness = createHarness();

    const result = await harness.model.updateCustomerSuccessMilestoneInPostgres({
      ...baseInput(client),
      milestoneId: "milestone_001",
      requestBody: {
        id: "milestone_001",
        note: "Training completed.",
        status: "completed"
      }
    });

    expect(result.milestone.status).toBe("completed");
    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "implementation.manage", tenantUuid })
    );
    expect(harness.upsertOperationalRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        record: expect.objectContaining({ recordType: "customer_success_plan" })
      })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "success.milestone.updated" })
    );
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
  });

  it("rolls back customer success milestone updates when the plan is missing", async () => {
    const client = createFakeClient({ emptyCustomerSuccessPlan: true });
    const harness = createHarness();

    await expect(
      harness.model.updateCustomerSuccessMilestoneInPostgres({
        ...baseInput(client),
        milestoneId: "milestone_001",
        requestBody: {
          id: "milestone_001",
          status: "completed"
        }
      })
    ).rejects.toMatchObject({
      code: "customer_success_plan_not_found",
      status: 404
    });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(harness.upsertOperationalRecord).not.toHaveBeenCalled();
  });

  it("updates compliance policy rules with security.manage, OU scope check, record write, and audit", async () => {
    const client = createFakeClient();
    const harness = createHarness();

    const result = await harness.model.updateCompliancePolicyRuleInPostgres({
      ...baseInput(client),
      policyRuleId: "policy_rule_001",
      requestBody: {
        approvalStatus: "approved",
        changeSummary: "Narrowed to district launch.",
        effect: "require_approval",
        id: "policy_rule_001",
        organizationUnitIds: ["district_001"],
        severity: "critical",
        status: "enabled"
      }
    });

    expect(result.version).toBe(2);
    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage", tenantUuid })
    );
    expect(client.queries.map((query) => query.text)).toContain(compliancePolicyOrganizationUnitCountSql);
    expect(harness.upsertOperationalRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        record: expect.objectContaining({ recordType: "compliance_policy" })
      })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "policy.rule.updated" })
    );
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
  });

  it("rolls back compliance policy updates when the policy rule is missing", async () => {
    const client = createFakeClient({ emptyCompliancePolicyRule: true });
    const harness = createHarness();

    await expect(
      harness.model.updateCompliancePolicyRuleInPostgres({
        ...baseInput(client),
        policyRuleId: "policy_rule_001",
        requestBody: {
          effect: "require_approval",
          id: "policy_rule_001",
          severity: "critical",
          status: "enabled"
        }
      })
    ).rejects.toMatchObject({
      code: "compliance_policy_rule_not_found",
      status: 404
    });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(harness.upsertOperationalRecord).not.toHaveBeenCalled();
  });

  it("updates policy violation status with security.manage, authority guard, record write, and audit", async () => {
    const client = createFakeClient();
    const harness = createHarness();

    const result = await harness.model.updatePolicyViolationStatusInPostgres({
      ...baseInput(client),
      policyViolationId: "violation_001",
      requestBody: {
        status: "acknowledged"
      }
    });

    expect(result.status).toBe("acknowledged");
    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage", tenantUuid })
    );
    expect(harness.upsertOperationalRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        record: expect.objectContaining({ recordType: "policy_violation" })
      })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "policy.violation.acknowledged" })
    );
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
  });

  it("rolls back policy violation status updates when the violation is missing", async () => {
    const client = createFakeClient({ emptyPolicyViolation: true });
    const harness = createHarness();

    await expect(
      harness.model.updatePolicyViolationStatusInPostgres({
        ...baseInput(client),
        policyViolationId: "violation_001",
        requestBody: {
          status: "acknowledged"
        }
      })
    ).rejects.toMatchObject({
      code: "policy_violation_not_found",
      status: 404
    });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(harness.upsertOperationalRecord).not.toHaveBeenCalled();
  });

  it("creates policy violation work orders with security.manage, all-work-order scope, writes, notifications, and audit", async () => {
    const client = createFakeClient();
    const harness = createHarness();

    const result = await harness.model.createPolicyViolationWorkOrdersInPostgres({
      ...baseInput(client),
      requestBody: {
        note: "Create remediation work order.",
        violationIds: ["violation_001"]
      }
    });

    expect(result.workOrders).toHaveLength(1);
    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage", tenantUuid })
    );
    expect(harness.resolveLaunchWorkOrderOrganizationUnitUuid).toHaveBeenCalledWith(
      expect.objectContaining({ organizationUnitId: "district_001", tenantUuid })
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
      expect.objectContaining({ action: "policy.violation.work_orders.created" })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "launch.work_order.created" })
    );
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
  });

  it("rolls back policy violation work order creation before side effects when scope is denied", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      canManageAllLaunchWorkOrdersForAuthority: vi.fn(() => false)
    });

    await expect(
      harness.model.createPolicyViolationWorkOrdersInPostgres({
        ...baseInput(client),
        requestBody: {
          violationIds: ["violation_001"]
        }
      })
    ).rejects.toMatchObject({
      code: "policy_violation_work_order_scope_denied",
      status: 403
    });
    expect(client.queries.map((query) => query.text)).toEqual([
      "BEGIN",
      "SELECT set_config('app.tenant_id', $1, true)",
      "ROLLBACK"
    ]);
    expect(harness.upsertOperationalRecord).not.toHaveBeenCalled();
    expect(harness.appendAuditLogEntry).not.toHaveBeenCalled();
  });
});
