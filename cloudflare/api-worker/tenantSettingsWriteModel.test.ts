import { describe, expect, it, vi } from "vitest";
import {
  createTenantSettingsWriteModel,
  type LaunchOperationsPolicy,
  type SchoolBranding,
  type TenantSecurityPolicy,
  type TenantSettingsWriteModelDependencies,
  type WorkerOrganizationUnitUpdateInput,
  type WorkerTenantExportPolicy,
  type WorkerTenantPlanUpdate,
  type WorkerTenantPlanUpdateInput,
  type WorkerTenantSecurityPolicyInput,
  type WorkerWorkspaceMode
} from "./tenantSettingsWriteModel";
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
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const organizationUnitUuid = "22222222-2222-2222-2222-222222222222";
const tenantExternalKey = "tenant_northview";
const userExternalKey = "teacher_001";
const tenantPlanForUpdateSql = "tenant_plan_for_update";
const tenantPlanUsageSql = "tenant_plan_usage";
const tenantPlanUpdateSql = "tenant_plan_update";
const tenantSecurityPolicyForUpdateSql = "tenant_security_policy_for_update";
const tenantSecurityPolicyUpdateSql = "tenant_security_policy_update";
const organizationUnitForUpdateSql = "organization_unit_for_update";

function authority() {
  return {
    expiresAt: now.toISOString(),
    externalKey: "session_001",
    organizationUnitId: "org_existing",
    organizationUnitName: "Northview",
    roles: ["owner"],
    userExternalKey,
    userName: "Ada Lovelace",
    userUuid: "33333333-3333-3333-3333-333333333333"
  };
}

function request() {
  return new Request("https://api.digentra.example/api/enterprise/settings", {
    headers: {
      authorization: "Bearer session"
    }
  });
}

function tenantPlanInput(overrides: Partial<WorkerTenantPlanUpdateInput> = {}): WorkerTenantPlanUpdateInput {
  return {
    billingEmail: "billing@northview.edu",
    billingStatus: "active",
    plan: "district",
    renewalAt: "2027-07-01T00:00:00.000Z",
    seatLimit: 5000,
    studentLimit: 120000,
    ...overrides
  };
}

function organizationUnitInput(
  overrides: Partial<WorkerOrganizationUnitUpdateInput> = {}
): WorkerOrganizationUnitUpdateInput {
  return {
    adminUserIds: ["admin_001"],
    domain: "northview.edu",
    gradeBands: ["6-8", "9-12"],
    name: "Northview High",
    parentId: "district_001",
    status: "active",
    studentLimit: 3000,
    teacherSeatLimit: 150,
    type: "school",
    ...overrides
  };
}

function tenantSecurityInput(
  overrides: Partial<WorkerTenantSecurityPolicyInput> = {}
): WorkerTenantSecurityPolicyInput {
  return {
    allowStudentSelfAccess: false,
    allowedEmailDomains: ["Northview.edu"],
    dataRetentionDays: 730,
    defaultTemplateVisibility: "school",
    legalHoldEnabled: true,
    legalHoldReason: "Annual audit",
    requireApprovalBeforeSharing: true,
    ...overrides
  };
}

function organizationUnitRow(overrides: Record<string, unknown> = {}) {
  return {
    created_at: now.toISOString(),
    domain: "northview.edu",
    external_key: "org_001",
    grade_bands: ["6-8", "9-12"],
    name: "Northview High",
    organization_unit_uuid: organizationUnitUuid,
    settings: {
      adminUserIds: ["admin_001"],
      studentLimit: 3000,
      teacherSeatLimit: 150
    },
    status: "active",
    type: "school",
    updated_at: now.toISOString(),
    ...overrides
  };
}

type FakeClientOptions = {
  emptyBrandingUpdate?: boolean;
  emptyTenantPlan?: boolean;
  organizationUsage?: Record<string, unknown>;
  throwOnOrgUpdate?: boolean;
  workspaceTenantExternalKey?: string;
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

      if (text === "BEGIN" || text === "BEGIN ISOLATION LEVEL SERIALIZABLE" || text === "COMMIT" || text === "ROLLBACK") {
        return { rows: [] };
      }

      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        return { rows: [] };
      }

      if (text === tenantPlanForUpdateSql) {
        return { rows: options.emptyTenantPlan ? [] : [{ external_key: tenantExternalKey }] };
      }

      if (text === tenantPlanUsageSql) {
        return { rows: [{ students_used: 2000, teacher_seats_used: 100 }] };
      }

      if (text === tenantPlanUpdateSql) {
        return { rows: [{ external_key: tenantExternalKey, plan: "district" }] };
      }

      if (text === tenantSecurityPolicyForUpdateSql) {
        return { rows: [{ settings: { securityPolicy: { legalHoldEnabled: false } } }] };
      }

      if (text === tenantSecurityPolicyUpdateSql) {
        return { rows: [{ settings: { securityPolicy: values?.[1] } }] };
      }

      if (text === organizationUnitForUpdateSql) {
        return { rows: [organizationUnitRow()] };
      }

      if (text.includes("SELECT external_key") && text.includes("FROM enterprise_organization_units") && text.includes("FOR UPDATE")) {
        return { rows: [] };
      }

      if (text.includes("SELECT id::text AS organization_unit_uuid") && text.includes("external_key, type, status")) {
        return {
          rows: [{
            external_key: "district_001",
            organization_unit_uuid: organizationUnitUuid,
            status: "active",
            type: "district"
          }]
        };
      }

      if (text.includes("matching_admin_users")) {
        return { rows: [{ matching_admin_users: 1 }] };
      }

      if (text.includes("INSERT INTO enterprise_organization_units")) {
        return { rows: [organizationUnitRow({ external_key: values?.[3] })] };
      }

      if (text.includes("WITH teacher_emails")) {
        return { rows: [options.organizationUsage ?? { students_used: 2000, teacher_seats_used: 100 }] };
      }

      if (text.includes("UPDATE enterprise_organization_units")) {
        if (options.throwOnOrgUpdate) {
          throw new Error("org_update_failed");
        }

        return { rows: [organizationUnitRow({ external_key: values?.[1] })] };
      }

      if (text.includes("'branding'")) {
        return { rows: options.emptyBrandingUpdate ? [] : [{ settings: { branding: values?.[1] } }] };
      }

      if (text.includes("FROM enterprise_users users") && text.includes("FOR UPDATE OF users")) {
        return {
          rows: [{
            metadata: { mode: "teacher" },
            tenant_external_key: options.workspaceTenantExternalKey ?? tenantExternalKey,
            tenant_name: "Northview",
            user_external_key: userExternalKey
          }]
        };
      }

      if (text.includes("api-worker.workspace-mode")) {
        return { rows: [{ metadata: { mode: values?.[2] } }] };
      }

      if (text.includes("'exportPolicy'")) {
        return { rows: [{ settings: { exportPolicy: values?.[1] } }] };
      }

      if (text.includes("'launchOperationsPolicy'")) {
        return { rows: [{ settings: { launchOperationsPolicy: values?.[1] } }] };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  } satisfies PostgresClientLike & { queries: QueryCall[] };
}

function createHarness(overrides: Partial<TenantSettingsWriteModelDependencies<TestConfig>> = {}) {
  const appendAuditLogEntry = vi.fn(async () => undefined);
  const authorizeWorkerSessionForRoute = vi.fn(async () => authority());
  const tenantPlanFromRow = vi.fn((): WorkerTenantPlanUpdate => ({
    billingEmail: "billing@northview.edu",
    billingStatus: "active",
    plan: "district",
    renewalAt: "2027-07-01T00:00:00.000Z",
    seatLimit: 5000,
    studentLimit: 120000,
    updatedAt: now.toISOString()
  }));
  const tenantSecurityPolicyFromRow = vi.fn((row: Record<string, unknown> | undefined): TenantSecurityPolicy => {
    const policy = (row?.settings as { securityPolicy?: TenantSecurityPolicy } | undefined)?.securityPolicy;

    return policy ?? {
      allowStudentSelfAccess: false,
      allowedEmailDomains: ["northview.edu"],
      dataRetentionDays: 730,
      defaultTemplateVisibility: "school",
      legalHoldEnabled: false,
      requireApprovalBeforeSharing: true
    };
  });
  const schoolBrandingFromRow = vi.fn((row: Record<string, unknown> | undefined): SchoolBranding => ({
    displayName: ((row?.settings as { branding?: { displayName?: string } } | undefined)?.branding?.displayName) ?? "Northview",
    footerNote: "Review before distribution.",
    primaryColor: "#167c7a"
  }));
  const tenantExportPolicyFromRow = vi.fn((row: Record<string, unknown> | undefined): WorkerTenantExportPolicy => {
    const policy = (row?.settings as { exportPolicy?: WorkerTenantExportPolicy } | undefined)?.exportPolicy;

    return policy ?? {
      allowTeacherPdfThemeOverride: false,
      defaultPaperSize: "letter",
      defaultPdfTheme: "clean",
      forceSchoolBranding: true,
      includeFooterNote: true,
      includeTeacherReviewNote: true
    };
  });
  const launchOperationsPolicyFromRow = vi.fn((row: Record<string, unknown> | undefined): LaunchOperationsPolicy => {
    const policy = (row?.settings as { launchOperationsPolicy?: LaunchOperationsPolicy } | undefined)?.launchOperationsPolicy;

    return policy ?? {
      autoReviewEnabled: true,
      dueSoonHours: 24,
      escalateOverdueHours: 48,
      notifyOnDueSoon: true,
      notifyOnOverdue: true
    };
  });

  const dependencies: TenantSettingsWriteModelDependencies<TestConfig> = {
    appendAuditLogEntry,
    assertTenantPlanCapacity: vi.fn(() => undefined),
    authorizeWorkerSessionForRoute,
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    launchOperationsPolicyFromRow,
    normalizeEmailDomains: vi.fn((domains: readonly string[]) =>
      domains.map((domain: string) => domain.trim().toLowerCase())
    ),
    optionalWorkspaceModeFromValue: vi.fn((value): WorkerWorkspaceMode | undefined =>
      typeof value === "string" ? value as WorkerWorkspaceMode : undefined
    ),
    requiredSessionProof: vi.fn(() => "session_proof"),
    schoolBrandingFromRow,
    serviceName: "digentra-classroom-api",
    tenantExportPolicyFromRow,
    tenantExternalKeyToUuid: vi.fn(async (scope, externalKey) =>
      scope === "enterprise_organization_unit"
        ? `uuid_${externalKey}`
        : tenantUuid
    ),
    tenantPlanForUpdateSql,
    tenantPlanFromRow,
    tenantPlanUpdatedAuditMetadata: vi.fn(() => ({ plan: "district" })),
    tenantPlanUpdateSql,
    tenantPlanUsageFromRow: vi.fn(() => ({ studentsUsed: 2000, teacherSeatsUsed: 100 })),
    tenantPlanUsageSql,
    tenantSecurityPolicyForUpdateSql,
    tenantSecurityPolicyFromRow,
    tenantSecurityPolicyUpdatedAuditMetadata: vi.fn((policy) => ({
      legalHoldEnabled: policy.legalHoldEnabled
    })),
    tenantSecurityPolicyUpdateSql,
    workerOrganizationUnitForUpdateSql: organizationUnitForUpdateSql,
    workspaceModeFromValue: vi.fn((value): WorkerWorkspaceMode => value as WorkerWorkspaceMode),
    ...overrides
  };

  return {
    appendAuditLogEntry,
    authorizeWorkerSessionForRoute,
    dependencies,
    model: createTenantSettingsWriteModel(dependencies)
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
    requestId: "req_tenant_settings",
    tenantExternalKey
  };
}

describe("tenantSettingsWriteModel", () => {
  it("updates tenant plan with RLS first, billing.manage, capacity check, and audit", async () => {
    const client = createFakeClient();
    const harness = createHarness();

    const result = await harness.model.updateTenantPlanInPostgres({
      ...baseInput(client),
      requestBody: tenantPlanInput()
    });

    expect(result.plan).toBe("district");
    expect(client.queries.slice(0, 3).map((query) => query.text)).toEqual([
      "BEGIN",
      "SELECT set_config('app.tenant_id', $1, true)",
      tenantPlanForUpdateSql
    ]);
    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "billing.manage", tenantUuid })
    );
    expect(harness.dependencies.assertTenantPlanCapacity).toHaveBeenCalled();
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "billing.plan.updated", entityType: "billing" })
    );
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
  });

  it("creates organization units with generated ids, parent/admin checks, insert, and audit", async () => {
    const client = createFakeClient();
    const harness = createHarness();

    const result = await harness.model.createOrganizationUnitInPostgres({
      ...baseInput(client),
      requestBody: organizationUnitInput()
    });

    expect(result.id).toMatch(/^org_/);
    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "workspace.manage" })
    );
    expect(client.queries.some((query) => query.text.includes("INSERT INTO enterprise_organization_units"))).toBe(true);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "organization_unit.created", entityType: "organization_unit" })
    );
  });

  it("rolls back organization-unit updates when capacity is below usage", async () => {
    const client = createFakeClient({
      organizationUsage: { students_used: 2000, teacher_seats_used: 100 }
    });
    const harness = createHarness();

    await expect(
      harness.model.updateOrganizationUnitInPostgres({
        ...baseInput(client),
        requestBody: organizationUnitInput({ studentLimit: 1000 }),
        unitExternalKey: "org_001"
      })
    ).rejects.toMatchObject({
      code: "organization_unit_student_limit_below_usage",
      status: 409
    });

    expect(client.queries.some((query) => query.text.includes("UPDATE enterprise_organization_units"))).toBe(false);
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("updates tenant security policy with legal-hold metadata and security.manage", async () => {
    const client = createFakeClient();
    const harness = createHarness();

    const result = await harness.model.updateTenantSecurityPolicyInPostgres({
      ...baseInput(client),
      requestBody: tenantSecurityInput()
    });

    expect(result.legalHoldEnabled).toBe(true);
    expect(result.legalHoldUpdatedAt).toBe(now.toISOString());
    expect(result.legalHoldUpdatedByName).toBe("Ada Lovelace");
    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage" })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "tenant.security.updated" })
    );
  });

  it("rolls back branding updates when tenant settings are missing", async () => {
    const client = createFakeClient({ emptyBrandingUpdate: true });
    const harness = createHarness();

    await expect(
      harness.model.updateSchoolBrandingInPostgres({
        ...baseInput(client),
        requestBody: {
          displayName: "Northview",
          footerNote: "Review before distribution.",
          primaryColor: "#167c7a"
        }
      })
    ).rejects.toMatchObject({
      code: "tenant_settings_not_found",
      status: 404
    });

    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(JSON.stringify(client.queries)).not.toContain("postgres://example.internal");
  });

  it("rejects workspace mode tenant mismatch before updating user metadata", async () => {
    const client = createFakeClient({ workspaceTenantExternalKey: "tenant_other" });
    const harness = createHarness();

    await expect(
      harness.model.updateWorkspaceModeInPostgres({
        ...baseInput(client),
        requestBody: { mode: "school" }
      })
    ).rejects.toMatchObject({
      code: "workspace_mode_tenant_mismatch",
      status: 403
    });

    expect(client.queries.some((query) => query.text.includes("api-worker.workspace-mode"))).toBe(false);
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("updates tenant export policy with updatedAt and branding.manage", async () => {
    const client = createFakeClient();
    const harness = createHarness();

    const result = await harness.model.updateTenantExportPolicyInPostgres({
      ...baseInput(client),
      requestBody: {
        allowTeacherPdfThemeOverride: false,
        defaultPaperSize: "letter",
        defaultPdfTheme: "clean",
        forceSchoolBranding: true,
        includeFooterNote: true,
        includeTeacherReviewNote: true,
        watermarkLabel: "Northview"
      }
    });

    expect(result.updatedAt).toBe(now.toISOString());
    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "branding.manage" })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "export.policy.updated" })
    );
  });

  it("updates launch operations policy with implementation.manage and audit metadata", async () => {
    const client = createFakeClient();
    const harness = createHarness();

    const result = await harness.model.updateLaunchOperationsPolicyInPostgres({
      ...baseInput(client),
      requestBody: {
        autoReviewEnabled: false,
        dueSoonHours: 12,
        escalateOverdueHours: 48,
        notifyOnDueSoon: true,
        notifyOnOverdue: true
      }
    });

    expect(result.updatedAt).toBe(now.toISOString());
    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "implementation.manage" })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "launch.operations_policy.updated" })
    );
    expect(client.queries.at(-1)?.text).toBe("COMMIT");
  });
});
