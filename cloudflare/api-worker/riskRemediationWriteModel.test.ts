import { describe, expect, it, vi } from "vitest";
import {
  createRiskRemediationWriteModel,
  type RiskRemediationWriteModelDependencies,
  type UsageOperationalRecordRow,
  type WorkerAdminNotification,
  type WorkerCreateRiskRemediationPlanInput,
  type WorkerOperationalRecordWrite,
  type WorkerRiskItem,
  type WorkerRiskRegister,
  type WorkerSessionAuthority
} from "./riskRemediationWriteModel";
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
const nowIso = now.toISOString();
const tenantExternalKey = "tenant_northview";
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const launchOperationsPolicyReadModelSql = "launch_operations_policy_read_model";
const riskRegisterOperationalReadModelSql = "risk_register_operational_read_model";
const aiSafetyEvaluationsReadModelSql = "ai_safety_evaluations_read_model";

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

function request() {
  return new Request("https://api.digentra.example/api/enterprise/risk-register/remediation-plan", {
    headers: {
      authorization: "Bearer session"
    },
    method: "POST"
  });
}

function riskItem(overrides: Partial<WorkerRiskItem> = {}): WorkerRiskItem {
  return {
    category: "security",
    detectedAt: "2026-07-09T11:00:00.000Z",
    entityId: "security_policy",
    entityType: "security_policy",
    id: "risk_security_policy",
    message: "Security policy requires remediation.",
    ownerRole: "school_admin",
    recommendedAction: "Assign a security owner and record remediation evidence.",
    severity: "critical",
    status: "open",
    title: "Security policy remediation",
    ...overrides
  };
}

function riskRegister(items: WorkerRiskItem[] = [riskItem()]): WorkerRiskRegister {
  return {
    critical: items.filter((item) => item.severity === "critical").length,
    generatedAt: nowIso,
    info: items.filter((item) => item.severity === "info").length,
    items,
    open: items.filter((item) => item.status === "open").length,
    resolved: items.filter((item) => item.status === "resolved").length,
    tenantId: tenantExternalKey,
    topRisks: items.slice(0, 5),
    total: items.length,
    warning: items.filter((item) => item.severity === "warning").length,
    watch: items.filter((item) => item.status === "watch").length
  };
}

function activeNotification(
  overrides: Partial<WorkerAdminNotification> = {}
): WorkerAdminNotification {
  return {
    category: "security",
    createdAt: "2026-07-09T10:00:00.000Z",
    entityId: "security_policy",
    entityType: "enterprise",
    id: "notification_existing_security_policy",
    message: "Existing owner notification.",
    severity: "critical",
    status: "unread",
    tenantId: tenantExternalKey,
    title: "Risk remediation: Security policy remediation",
    ...overrides
  };
}

function recordWrite(input: {
  externalKey: string;
  payload: Record<string, unknown>;
  recordType: string;
  status?: string | null;
  title?: string | null;
}): WorkerOperationalRecordWrite {
  return {
    externalKey: input.externalKey,
    occurredAt: nowIso,
    orderIndex: 0,
    payload: input.payload,
    recordType: input.recordType,
    status: input.status ?? null,
    title: input.title ?? null
  };
}

type FakeClientOptions = {
  activeNotificationRows?: UsageOperationalRecordRow[];
  emptyTenantProfile?: boolean;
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

      if (text.includes("FROM enterprise_tenants") && text.includes("FOR UPDATE")) {
        return {
          rows: options.emptyTenantProfile
            ? []
            : [{
                billing_status: "active",
                external_key: tenantExternalKey,
                name: "Northview District",
                settings: {}
              }]
        };
      }

      if (text === launchOperationsPolicyReadModelSql) {
        return { rows: [{ payload: { autoReviewEnabled: true } }] };
      }

      if (text === riskRegisterOperationalReadModelSql) {
        return { rows: [] };
      }

      if (text === aiSafetyEvaluationsReadModelSql) {
        return { rows: [] };
      }

      if (text.includes("record_type = 'admin_notification'") && text.includes("FOR UPDATE")) {
        return { rows: options.activeNotificationRows ?? [] };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  };

  return client;
}

function createHarness(
  overrides: Partial<RiskRemediationWriteModelDependencies<TestConfig>> = {}
) {
  const buildRiskRegister = vi.fn(async () => riskRegister());
  const dependencies: RiskRemediationWriteModelDependencies<TestConfig> = {
    adminNotificationFromOperationalRow: vi.fn(async () => activeNotification()),
    aiSafetyEvaluationFromRow: vi.fn(),
    aiSafetyEvaluationRowFromQueryRow: vi.fn((row) => row),
    aiSafetyEvaluationsReadModelSql,
    appendAuditLogEntry: vi.fn(async () => undefined),
    authorizeWorkerSessionForRoute: vi.fn(async () => authority()),
    buildRiskRegister,
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    launchOperationsPolicyFromRow: vi.fn(() => ({ autoReviewEnabled: true })),
    launchOperationsPolicyReadModelSql,
    requiredSessionProof: vi.fn(() => "session_proof"),
    riskRegisterOperationalReadModelSql,
    riskRegisterOperationalRecordTypes: ["service_health_check", "enterprise_incident"],
    riskRegisterTenantProfileFromRow: vi.fn(() => ({
      billingStatus: "active",
      id: tenantExternalKey,
      name: "Northview District"
    })),
    riskRegisterVerifiedOperationalRows: vi.fn(async () => []),
    serviceName: "digentra-classroom-api",
    sha256Hex: vi.fn(async () => "abcdef1234567890abcdef1234567890abcdef1234567890"),
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid),
    upsertOperationalRecord: vi.fn(async () => undefined),
    workerAdminNotificationRecordWrite: vi.fn(({ notification }) =>
      recordWrite({
        externalKey: notification.id,
        payload: notification,
        recordType: "admin_notification",
        status: notification.status,
        title: notification.title
      })
    ),
    ...overrides
  };

  return {
    dependencies,
    model: createRiskRemediationWriteModel(dependencies)
  };
}

function baseInput(client: PostgresClientLike) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://hyperdrive.internal/digentra_classroom",
    createPostgresClient: vi.fn(() => client),
    generatedAt: now,
    request: request(),
    requestBody: {
      note: "Create an enterprise remediation plan."
    } satisfies WorkerCreateRiskRemediationPlanInput,
    requestId: "req_risk_remediation_plan",
    tenantExternalKey
  };
}

describe("riskRemediationWriteModel", () => {
  it("creates a risk remediation plan with tenant RLS first, implementation.manage, notification writes, and audit", async () => {
    const client = createFakeClient();
    const harness = createHarness();

    const result = await harness.model.createRiskRemediationPlanInPostgres(baseInput(client));

    expect(result.plan.selectedRiskCount).toBe(1);
    expect(result.notifications).toEqual([
      expect.objectContaining({
        id: "notification_risk_abcdef1234567890abcdef1234567890",
        title: "Risk remediation: Security policy remediation"
      })
    ]);
    expect(client.queries.map((query) => query.text)).toEqual([
      "BEGIN",
      "SELECT set_config('app.tenant_id', $1, true)",
      expect.stringContaining("FROM enterprise_tenants"),
      launchOperationsPolicyReadModelSql,
      riskRegisterOperationalReadModelSql,
      aiSafetyEvaluationsReadModelSql,
      expect.stringContaining("record_type = 'admin_notification'"),
      "COMMIT"
    ]);
    expect(harness.dependencies.requiredSessionProof).toHaveBeenCalledWith(expect.any(Request));
    expect(harness.dependencies.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({
        permission: "implementation.manage",
        sessionProof: "session_proof",
        tenantExternalKey,
        tenantUuid
      })
    );
    expect(harness.dependencies.upsertOperationalRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        record: expect.objectContaining({
          recordType: "admin_notification",
          title: "Risk remediation: Security policy remediation"
        })
      })
    );
    expect(harness.dependencies.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "risk.remediation_plan.created",
        entityId: tenantExternalKey,
        entityType: "enterprise",
        metadata: expect.objectContaining({
          notificationsCreated: 1,
          notifyOwners: true,
          selectedRiskCount: 1
        })
      })
    );
  });

  it("does not create owner notifications when notifyOwners is false", async () => {
    const client = createFakeClient();
    const harness = createHarness();

    const result = await harness.model.createRiskRemediationPlanInPostgres({
      ...baseInput(client),
      requestBody: {
        notifyOwners: false,
        note: "Track remediation without notifications."
      }
    });

    expect(result.notifications).toEqual([]);
    expect(result.plan.notificationsCreated).toBe(0);
    expect(harness.dependencies.upsertOperationalRecord).not.toHaveBeenCalled();
    expect(harness.dependencies.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({
          notifyOwners: false,
          selectedRiskCount: 1
        })
      })
    );
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
  });

  it("dedupes active owner notifications and links the existing notification into the plan", async () => {
    const activeRows = [{
      external_key: "notification_existing_security_policy",
      payload: activeNotification(),
      record_type: "admin_notification",
      status: "unread",
      title: "Risk remediation: Security policy remediation"
    }] satisfies UsageOperationalRecordRow[];
    const client = createFakeClient({ activeNotificationRows: activeRows });
    const harness = createHarness();

    const result = await harness.model.createRiskRemediationPlanInPostgres(baseInput(client));

    expect(result.notifications).toEqual([]);
    expect(result.plan.actions[0]).toEqual(
      expect.objectContaining({
        notificationId: "notification_existing_security_policy",
        riskId: "risk_security_policy"
      })
    );
    expect(harness.dependencies.upsertOperationalRecord).not.toHaveBeenCalled();
  });

  it("selects explicitly requested risk ids before writing notifications", async () => {
    const requested = riskItem({
      id: "risk_backup_rpo",
      recommendedAction: "Run a restore drill and attach evidence.",
      title: "Backup RPO remediation"
    });
    const ignored = riskItem({
      id: "risk_security_policy",
      recommendedAction: "Assign a security owner.",
      title: "Security policy remediation"
    });
    const buildRiskRegister = vi.fn(async () => riskRegister([requested, ignored]));
    const client = createFakeClient();
    const harness = createHarness({ buildRiskRegister });

    const result = await harness.model.createRiskRemediationPlanInPostgres({
      ...baseInput(client),
      requestBody: {
        riskIds: ["risk_backup_rpo"]
      }
    });

    expect(result.plan.actions.map((action) => action.riskId)).toEqual(["risk_backup_rpo"]);
    expect(harness.dependencies.workerAdminNotificationRecordWrite).toHaveBeenCalledWith(
      expect.objectContaining({
        notification: expect.objectContaining({
          title: "Risk remediation: Backup RPO remediation"
        })
      })
    );
  });

  it("rolls back before side effects when the tenant profile is missing", async () => {
    const client = createFakeClient({ emptyTenantProfile: true });
    const harness = createHarness();

    await expect(
      harness.model.createRiskRemediationPlanInPostgres(baseInput(client))
    ).rejects.toMatchObject({
      code: "tenant_not_found",
      status: 404
    });
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(harness.dependencies.upsertOperationalRecord).not.toHaveBeenCalled();
    expect(harness.dependencies.appendAuditLogEntry).not.toHaveBeenCalled();
  });
});
