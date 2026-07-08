import { describe, expect, it, vi } from "vitest";
import {
  createTemplateWriteModel,
  type TemplateWriteModelDependencies,
  type WorkerApprovalRequest,
  type WorkerTemplateGovernanceInput,
  type WorkerTemplateLibraryItem,
  type WorkerTemplatePublishInput,
  type WorkerTemplateRollbackInput,
  type WorkerTemplateUseInput,
  type WorkerTemplateVersionCreationInput,
  type WorkerTemplateVersionSnapshot
} from "./templateWriteModel";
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

const now = new Date("2024-01-01T00:00:00.000Z");
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const tenantExternalKey = "tenant_northview";
const userExternalKey = "teacher_001";

const approvalForStatusForUpdateSql = "APPROVAL_FOR_STATUS_FOR_UPDATE_SQL";
const templateForUpdateSql = "TEMPLATE_FOR_UPDATE_SQL";
const templateUseTemplateUpdateSql = "TEMPLATE_USE_TEMPLATE_UPDATE_SQL";

function approvalRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    external_key: "approval_001",
    payload: {},
    payload_integrity_version: "v1",
    payload_sha256: "digest",
    record_type: "approval_request",
    status: "approved",
    ...overrides
  };
}

function approval(overrides: Partial<WorkerApprovalRequest> = {}): WorkerApprovalRequest {
  return {
    id: "approval_001",
    organizationUnitId: "ou_001",
    organizationUnitName: "Northview High",
    requestType: "resource",
    requesterId: userExternalKey,
    requesterName: "Ada Lovelace",
    resource: { id: "resource_001" },
    resourceType: "worksheet",
    riskFlags: [],
    status: "approved",
    subject: "math",
    submittedAt: "2023-12-01T00:00:00.000Z",
    tenantId: tenantExternalKey,
    title: "Fractions Worksheet",
    ...overrides
  };
}

function generatedResource(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    createdAt: "2023-12-01T00:00:00.000Z",
    id: "resource_001",
    resourceType: "worksheet",
    subject: "math",
    title: "Fractions Worksheet",
    ...overrides
  };
}

function templateRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    external_key: "template_001",
    tenant_id: tenantUuid,
    ...overrides
  };
}

function template(overrides: Partial<WorkerTemplateLibraryItem> = {}): WorkerTemplateLibraryItem {
  return {
    approved: true,
    createdAt: "2023-12-01T00:00:00.000Z",
    createdById: userExternalKey,
    createdByName: "Ada Lovelace",
    gradeBand: "5",
    governanceStatus: "school_safe",
    id: "template_001",
    lifecycleStatus: "published",
    organizationUnitId: "ou_001",
    organizationUnitName: "Northview High",
    resourceType: "worksheet",
    subject: "math",
    tags: ["worksheet", "math", "5"],
    tenantId: tenantExternalKey,
    title: "Fractions Worksheet",
    usageCount: 0,
    version: 1,
    visibility: "school",
    ...overrides
  };
}

function versionSnapshot(overrides: Partial<WorkerTemplateVersionSnapshot> = {}): WorkerTemplateVersionSnapshot {
  return {
    approved: true,
    changeSummary: "Initial version.",
    createdAt: "2023-12-01T00:00:00.000Z",
    createdById: userExternalKey,
    createdByName: "Ada Lovelace",
    governanceStatus: "school_safe",
    gradeBand: "5",
    id: "template_001_v1",
    lifecycleStatus: "published",
    resourceType: "worksheet",
    subject: "math",
    tags: ["worksheet", "math", "5"],
    templateId: "template_001",
    tenantId: tenantExternalKey,
    title: "Fractions Worksheet",
    version: 1,
    visibility: "school",
    ...overrides
  };
}

type FakeClientOptions = {
  approvalRow?: Record<string, unknown> | null;
  duplicateApprovalRow?: Record<string, unknown> | null;
  openViolationCount?: number;
  organizationUnitRow?: Record<string, unknown> | null;
  templateInsertThrows?: boolean;
  templateRow?: Record<string, unknown> | null;
  templateUpdateThrows?: boolean;
  throwOn?: {
    duplicateApprovalQuery?: boolean;
    insertQuery?: boolean;
    openPolicyViolationsQuery?: boolean;
    organizationUnitQuery?: boolean;
    templateUpdateQuery?: boolean;
  };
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

      if (text === approvalForStatusForUpdateSql) {
        return {
          rows: options.approvalRow === undefined
            ? [approvalRow()]
            : options.approvalRow
              ? [options.approvalRow]
              : []
        };
      }

      if (text === templateForUpdateSql) {
        return {
          rows: options.templateRow === undefined
            ? [templateRow()]
            : options.templateRow
              ? [options.templateRow]
              : []
        };
      }

      if (text === templateUseTemplateUpdateSql) {
        if (options.throwOn?.templateUpdateQuery || options.templateUpdateThrows) {
          throw new Error("template_use_update_failed");
        }

        return { rows: [{ external_key: "template_001" }] };
      }

      if (text.includes("sourceApprovalId' = $2")) {
        if (options.throwOn?.duplicateApprovalQuery) {
          throw new Error("duplicate_approval_query_failed");
        }

        return {
          rows: options.duplicateApprovalRow === undefined ? [] : options.duplicateApprovalRow ? [options.duplicateApprovalRow] : []
        };
      }

      if (text.includes("policy_violation")) {
        if (options.throwOn?.openPolicyViolationsQuery) {
          throw new Error("open_policy_violations_query_failed");
        }

        return { rows: [{ open_violation_count: options.openViolationCount ?? 0 }] };
      }

      if (text.includes("INSERT INTO enterprise_resource_templates")) {
        if (options.throwOn?.insertQuery || options.templateInsertThrows) {
          throw new Error("template_insert_failed");
        }

        return { rows: [{ external_key: values?.[2] ?? "template_001" }] };
      }

      if (text.includes("unit.status, unit.type,")) {
        if (options.throwOn?.organizationUnitQuery) {
          throw new Error("organization_unit_query_failed");
        }

        return {
          rows: options.organizationUnitRow === undefined
            ? [{ external_key: "ou_001", name: "Northview High", status: "active", type: "school" }]
            : options.organizationUnitRow
              ? [options.organizationUnitRow]
              : []
        };
      }

      if (text.includes("SET visibility = $3")) {
        if (options.throwOn?.templateUpdateQuery || options.templateUpdateThrows) {
          throw new Error("template_governance_update_failed");
        }

        return { rows: [{ external_key: "template_001" }] };
      }

      if (text.includes("unit.external_key = $2") && !text.includes("unit.type")) {
        if (options.throwOn?.organizationUnitQuery) {
          throw new Error("organization_unit_query_failed");
        }

        return {
          rows: options.organizationUnitRow === undefined
            ? [{ external_key: "ou_001", name: "Northview High", status: "active" }]
            : options.organizationUnitRow
              ? [options.organizationUnitRow]
              : []
        };
      }

      if (text.includes("CASE WHEN unit.type = 'school'")) {
        if (options.throwOn?.organizationUnitQuery) {
          throw new Error("organization_unit_query_failed");
        }

        return {
          rows: options.organizationUnitRow === undefined
            ? [{ external_key: "ou_001", name: "Northview High", status: "active" }]
            : options.organizationUnitRow
              ? [options.organizationUnitRow]
              : []
        };
      }

      if (text.includes("SET name = $3")) {
        if (options.throwOn?.templateUpdateQuery || options.templateUpdateThrows) {
          throw new Error("template_version_update_failed");
        }

        return { rows: [{ external_key: "template_001" }] };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  } satisfies PostgresClientLike & { queries: QueryCall[] };
}

function createHarness(
  overrides: Partial<TemplateWriteModelDependencies<TestConfig, unknown>> = {}
) {
  const appendAuditLogEntry = vi.fn(async () => undefined);
  const insertPolicyDecision = vi.fn(async () => undefined);
  const upsertOperationalRecord = vi.fn(async () => undefined);
  const authorizeWorkerSessionForRoute = vi.fn(async () => ({
    expiresAt: now.toISOString(),
    externalKey: "session_proof_001",
    organizationUnitId: "ou_001",
    organizationUnitName: "Northview High",
    roles: ["teacher"],
    userExternalKey,
    userName: "Ada Lovelace",
    userUuid: "22222222-2222-2222-2222-222222222222"
  }));
  const approvalRequestFromOperationalRow = vi.fn(async () =>
    approval({ resource: generatedResource() })
  );

  const dependencies: TemplateWriteModelDependencies<TestConfig, unknown> = {
    appendAuditLogEntry,
    approvalForStatusForUpdateSql,
    approvalRequestFromOperationalRow,
    authorizeWorkerSessionForRoute,
    buildTemplateLineageReport: () => ({ ready: true }),
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    hasTenantWideTemplateRole: (authority) =>
      authority.roles.includes("owner") || authority.roles.includes("school_admin"),
    insertPolicyDecision,
    requiredSessionProof: () => "session_proof_001",
    reviewNotificationSeverity: (priority) => (priority === "urgent" ? "critical" : priority === "high" ? "warning" : "info"),
    reviewTaskPriority: () => "high",
    reviewTaskSlaHours: () => 24,
    serviceName: "template-write-model-test",
    storedGeneratedResource: (value) =>
      value && typeof value === "object" ? (value as ReturnType<typeof generatedResource>) as never : undefined,
    templateForUpdateSql,
    templateFromRow: (row, tenantKey) => {
      const rawRow = row as Record<string, unknown>;
      const storedTemplate = rawRow.template && typeof rawRow.template === "object"
        ? (rawRow.template as Partial<WorkerTemplateLibraryItem>)
        : {};

      return {
        ...template({ tenantId: tenantKey }),
        ...storedTemplate,
        ...(typeof rawRow.current_version === "number" ? { version: rawRow.current_version } : {}),
        ...(typeof rawRow.lifecycle_status === "string"
          ? { lifecycleStatus: rawRow.lifecycle_status as WorkerTemplateLibraryItem["lifecycleStatus"] }
          : {}),
        ...(typeof rawRow.name === "string" ? { title: rawRow.name } : {}),
        ...(typeof rawRow.organization_unit_name === "string"
          ? { organizationUnitName: rawRow.organization_unit_name }
          : {}),
        ...(typeof rawRow.visibility === "string"
          ? { visibility: rawRow.visibility as WorkerTemplateLibraryItem["visibility"] }
          : {})
      };
    },
    templateUseTemplateUpdateSql,
    templateVersionId: (templateId, version) => `${templateId}_v${version}`,
    templateVisibleToAuthority: () => true,
    tenantExternalKeyToUuid: async () => tenantUuid,
    upsertOperationalRecord,
    ...overrides
  };

  return dependencies as TemplateWriteModelDependencies<TestConfig, unknown> & {
    appendAuditLogEntry: typeof appendAuditLogEntry;
    approvalRequestFromOperationalRow: typeof approvalRequestFromOperationalRow;
    authorizeWorkerSessionForRoute: typeof authorizeWorkerSessionForRoute;
    insertPolicyDecision: typeof insertPolicyDecision;
    upsertOperationalRecord: typeof upsertOperationalRecord;
  };
}

function baseInput<T extends Record<string, unknown>>(overrides: T = {} as T) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    request: new Request("https://worker.test/api/enterprise/templates", { method: "POST" }),
    requestId: "req_001",
    tenantExternalKey,
    ...overrides
  };
}

function createSequenceTracker() {
  const sequence: string[] = [];

  return {
    sequence,
    mark(label: string) {
      sequence.push(label);
    }
  };
}

describe("publishTemplateFromApprovalInPostgres", () => {
  function publishInput(overrides: Partial<WorkerTemplatePublishInput> = {}): WorkerTemplatePublishInput {
    return {
      approvalId: "approval_001",
      gradeBand: "5",
      organizationUnitId: "ou_001",
      title: "Fractions Worksheet",
      visibility: "school",
      ...overrides
    };
  }

  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient({
      approvalRow: approvalRow(),
      duplicateApprovalRow: null
    });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await model.publishTemplateFromApprovalInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: publishInput() })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with template.publish before any mutating statement", async () => {
    const client = createFakeClient({ approvalRow: approvalRow(), duplicateApprovalRow: null });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await model.publishTemplateFromApprovalInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: publishInput() })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "template.publish" })
    );
    expect(harness.insertPolicyDecision).toHaveBeenCalledTimes(1);
  });

  it("publishes an approved resource into a new template", async () => {
    const client = createFakeClient({ approvalRow: approvalRow(), duplicateApprovalRow: null });
    const harness = createHarness({
      approvalRequestFromOperationalRow: vi.fn(async () =>
        approval({ resource: generatedResource(), status: "approved", requestType: "resource" })
      )
    });
    const model = createTemplateWriteModel(harness);

    const result = await model.publishTemplateFromApprovalInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: publishInput() })
    );

    expect(result.title).toBe("Fractions Worksheet");
    expect(result.visibility).toBe("school");
    expect(result.sourceApprovalId).toBe("approval_001");
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "template.published" })
    );
  });

  it("rejects when the approval is not found", async () => {
    const client = createFakeClient({ approvalRow: null });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.publishTemplateFromApprovalInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: publishInput() })
      )
    ).rejects.toMatchObject({ code: "template_publish_approval_not_found", status: 404 });
  });

  it("rejects a cross-tenant approval", async () => {
    const client = createFakeClient({ approvalRow: approvalRow(), duplicateApprovalRow: null });
    const harness = createHarness({
      approvalRequestFromOperationalRow: vi.fn(async () => approval({ tenantId: "tenant_other" }))
    });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.publishTemplateFromApprovalInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: publishInput() })
      )
    ).rejects.toMatchObject({ code: "template_publish_cross_tenant_approval", status: 403 });
  });

  it("rejects an approval that is not approved", async () => {
    const client = createFakeClient({ approvalRow: approvalRow(), duplicateApprovalRow: null });
    const harness = createHarness({
      approvalRequestFromOperationalRow: vi.fn(async () => approval({ status: "pending" }))
    });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.publishTemplateFromApprovalInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: publishInput() })
      )
    ).rejects.toMatchObject({ code: "template_publish_approval_not_approved", status: 409 });
  });

  it("rejects an approval whose request type is not resource", async () => {
    const client = createFakeClient({ approvalRow: approvalRow(), duplicateApprovalRow: null });
    const harness = createHarness({
      approvalRequestFromOperationalRow: vi.fn(async () => approval({ requestType: "template_version" }))
    });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.publishTemplateFromApprovalInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: publishInput() })
      )
    ).rejects.toMatchObject({ code: "template_publish_approval_type_invalid", status: 409 });
  });

  it("rejects a duplicate publish of the same approval", async () => {
    const client = createFakeClient({
      approvalRow: approvalRow(),
      duplicateApprovalRow: { external_key: "template_existing" }
    });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.publishTemplateFromApprovalInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: publishInput() })
      )
    ).rejects.toMatchObject({ code: "template_publish_duplicate_approval", status: 409 });
  });

  it("rejects publish when open policy violations exist", async () => {
    const client = createFakeClient({
      approvalRow: approvalRow(),
      duplicateApprovalRow: null,
      openViolationCount: 2
    });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.publishTemplateFromApprovalInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: publishInput() })
      )
    ).rejects.toMatchObject({ code: "template_publish_policy_gate_blocked", status: 409 });
  });

  it("rejects district visibility without a tenant-wide role", async () => {
    const client = createFakeClient({ approvalRow: approvalRow(), duplicateApprovalRow: null });
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => ({
        expiresAt: now.toISOString(),
        externalKey: "session_proof_001",
        organizationUnitId: "ou_001",
        roles: ["teacher"],
        userExternalKey,
        userName: "Ada Lovelace",
        userUuid: "22222222-2222-2222-2222-222222222222"
      }))
    });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.publishTemplateFromApprovalInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: publishInput({ visibility: "district", organizationUnitId: "ou_district" })
        })
      )
    ).rejects.toMatchObject({ code: "template_publish_district_visibility_denied", status: 403 });
  });

  it("rejects publish when the organization unit is not found", async () => {
    const client = createFakeClient({
      approvalRow: approvalRow(),
      duplicateApprovalRow: null,
      organizationUnitRow: null
    });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.publishTemplateFromApprovalInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: publishInput() })
      )
    ).rejects.toMatchObject({ code: "template_publish_organization_unit_not_found", status: 404 });
  });

  it("rejects publish when the organization unit is archived", async () => {
    const client = createFakeClient({
      approvalRow: approvalRow(),
      duplicateApprovalRow: null,
      organizationUnitRow: {
        external_key: "ou_001",
        name: "Northview High",
        status: "archived",
        type: "school"
      }
    });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.publishTemplateFromApprovalInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: publishInput() })
      )
    ).rejects.toMatchObject({ code: "template_publish_organization_unit_archived", status: 409 });
  });

  it("rejects a non-district organization unit when publishing with district visibility", async () => {
    const client = createFakeClient({
      approvalRow: approvalRow(),
      duplicateApprovalRow: null,
      organizationUnitRow: {
        external_key: "ou_001",
        name: "Northview High",
        status: "active",
        type: "school"
      }
    });
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => ({
        expiresAt: now.toISOString(),
        externalKey: "session_proof_001",
        organizationUnitId: "ou_001",
        roles: ["owner"],
        userExternalKey,
        userName: "Ada Lovelace",
        userUuid: "22222222-2222-2222-2222-222222222222"
      }))
    });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.publishTemplateFromApprovalInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: publishInput({ visibility: "district", organizationUnitId: "ou_001" })
        })
      )
    ).rejects.toMatchObject({ code: "template_publish_district_organization_unit_required", status: 409 });
  });

  it("rejects a scope the authority does not own when publishing", async () => {
    const client = createFakeClient({
      approvalRow: approvalRow(),
      duplicateApprovalRow: null,
      organizationUnitRow: {
        external_key: "ou_other",
        name: "Other School",
        status: "active",
        type: "school"
      }
    });
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => ({
        expiresAt: now.toISOString(),
        externalKey: "session_proof_001",
        organizationUnitId: "ou_001",
        roles: ["teacher"],
        userExternalKey,
        userName: "Ada Lovelace",
        userUuid: "22222222-2222-2222-2222-222222222222"
      }))
    });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.publishTemplateFromApprovalInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: publishInput({ organizationUnitId: "ou_other" })
        })
      )
    ).rejects.toMatchObject({ code: "template_publish_scope_denied", status: 403 });
  });

  it("rolls back when the policy decision insert throws", async () => {
    const client = createFakeClient({ approvalRow: approvalRow(), duplicateApprovalRow: null });
    const harness = createHarness({
      insertPolicyDecision: vi.fn(async () => {
        throw new Error("policy_decision_insert_failed");
      })
    });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.publishTemplateFromApprovalInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: publishInput() })
      )
    ).rejects.toThrow("policy_decision_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back when the template insert throws", async () => {
    const client = createFakeClient({
      approvalRow: approvalRow(),
      duplicateApprovalRow: null,
      templateInsertThrows: true
    });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.publishTemplateFromApprovalInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: publishInput() })
      )
    ).rejects.toThrow("template_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.appendAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rolls back when the audit append throws", async () => {
    const client = createFakeClient({ approvalRow: approvalRow(), duplicateApprovalRow: null });
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("audit_append_failed");
      })
    });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.publishTemplateFromApprovalInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: publishInput() })
      )
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("never leaks the connection string on failure", async () => {
    const client = createFakeClient({
      approvalRow: approvalRow(),
      duplicateApprovalRow: null,
      templateInsertThrows: true
    });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.publishTemplateFromApprovalInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret@host/db",
          createPostgresClient: () => client,
          requestBody: publishInput()
        })
      )
    ).rejects.not.toMatchObject({ message: expect.stringContaining("super-secret") });
  });

  it("runs the exact statement and dependency call sequence", async () => {
    const { mark, sequence } = createSequenceTracker();
    const client = createFakeClient({ approvalRow: approvalRow(), duplicateApprovalRow: null });
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        mark("rls");
      } else if (text === approvalForStatusForUpdateSql) {
        mark("approvalQuery");
      } else if (text.includes("sourceApprovalId' = $2")) {
        mark("duplicateApprovalQuery");
      } else if (text.includes("policy_violation")) {
        mark("openViolationsQuery");
      } else if (text.includes("unit.status, unit.type,")) {
        mark("organizationUnitQuery");
      } else if (text.includes("INSERT INTO enterprise_resource_templates")) {
        mark("insertQuery");
      }

      return innerQuery(text, values);
    };
    const harness = createHarness();
    harness.authorizeWorkerSessionForRoute.mockImplementationOnce(async () => {
      mark("authorize");

      return {
        expiresAt: now.toISOString(),
        externalKey: "session_proof_001",
        organizationUnitId: "ou_001",
        organizationUnitName: "Northview High",
        roles: ["teacher"],
        userExternalKey,
        userName: "Ada Lovelace",
        userUuid: "22222222-2222-2222-2222-222222222222"
      };
    });
    harness.insertPolicyDecision.mockImplementationOnce(async () => {
      mark("insertPolicyDecision");
    });
    harness.appendAuditLogEntry.mockImplementationOnce(async () => {
      mark("appendAuditLogEntry");
    });
    const model = createTemplateWriteModel(harness);

    await model.publishTemplateFromApprovalInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: publishInput() })
    );

    expect(sequence).toEqual([
      "rls",
      "authorize",
      "approvalQuery",
      "duplicateApprovalQuery",
      "openViolationsQuery",
      "organizationUnitQuery",
      "insertPolicyDecision",
      "insertQuery",
      "appendAuditLogEntry"
    ]);
  });
});

describe("updateTemplateGovernanceInPostgres", () => {
  function governanceInput(overrides: Partial<WorkerTemplateGovernanceInput> = {}): WorkerTemplateGovernanceInput {
    return {
      governanceStatus: "school_safe",
      lifecycleStatus: "published",
      visibility: "school",
      ...overrides
    };
  }

  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await model.updateTemplateGovernanceInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: governanceInput(), templateId: "template_001" })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with template.publish before the update statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await model.updateTemplateGovernanceInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: governanceInput(), templateId: "template_001" })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "template.publish" })
    );
  });

  it("updates lifecycle, governance, and visibility and bumps the version", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    const result = await model.updateTemplateGovernanceInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: governanceInput({ lifecycleStatus: "archived" }),
        templateId: "template_001"
      })
    );

    expect(result.lifecycleStatus).toBe("archived");
    expect(result.version).toBe(2);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "template.governance.updated" })
    );
  });

  it("rejects when the template is not found", async () => {
    const client = createFakeClient({ templateRow: null });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.updateTemplateGovernanceInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: governanceInput(), templateId: "template_001" })
      )
    ).rejects.toMatchObject({ code: "template_not_found", status: 404 });
  });

  it("rejects promotion to district visibility without a tenant-wide role", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => ({
        expiresAt: now.toISOString(),
        externalKey: "session_proof_001",
        organizationUnitId: "ou_001",
        roles: ["teacher"],
        userExternalKey,
        userName: "Ada Lovelace",
        userUuid: "22222222-2222-2222-2222-222222222222"
      }))
    });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.updateTemplateGovernanceInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: governanceInput({ visibility: "district" }),
          templateId: "template_001"
        })
      )
    ).rejects.toMatchObject({ code: "template_governance_district_promotion_denied", status: 403 });
  });

  it("rejects a scope the authority does not own", async () => {
    const client = createFakeClient({
      organizationUnitRow: { external_key: "ou_other", name: "Other School", status: "active" }
    });
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => ({
        expiresAt: now.toISOString(),
        externalKey: "session_proof_001",
        organizationUnitId: "ou_001",
        roles: ["teacher"],
        userExternalKey,
        userName: "Ada Lovelace",
        userUuid: "22222222-2222-2222-2222-222222222222"
      }))
    });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.updateTemplateGovernanceInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: governanceInput({ organizationUnitId: "ou_other" }),
          templateId: "template_001"
        })
      )
    ).rejects.toMatchObject({ code: "template_governance_scope_denied", status: 403 });
  });

  it("rejects when the organization unit is archived", async () => {
    const client = createFakeClient({
      organizationUnitRow: { external_key: "ou_001", name: "Northview High", status: "archived" }
    });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.updateTemplateGovernanceInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: governanceInput({ organizationUnitId: "ou_001" }),
          templateId: "template_001"
        })
      )
    ).rejects.toMatchObject({ code: "organization_unit_archived", status: 409 });
  });

  it("rejects when the requested organization unit is not found", async () => {
    const client = createFakeClient({ organizationUnitRow: null });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.updateTemplateGovernanceInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: governanceInput({ organizationUnitId: "ou_missing" }),
          templateId: "template_001"
        })
      )
    ).rejects.toMatchObject({ code: "organization_unit_not_found", status: 404 });
  });

  it("rolls back when the update statement throws", async () => {
    const client = createFakeClient({ templateUpdateThrows: true });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.updateTemplateGovernanceInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: governanceInput(), templateId: "template_001" })
      )
    ).rejects.toThrow("template_governance_update_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.appendAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rolls back when the audit append throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("audit_append_failed");
      })
    });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.updateTemplateGovernanceInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: governanceInput(), templateId: "template_001" })
      )
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("runs the exact statement and dependency call sequence", async () => {
    const { mark, sequence } = createSequenceTracker();
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        mark("rls");
      } else if (text === templateForUpdateSql) {
        mark("templateQuery");
      } else if (text.includes("SET visibility = $3")) {
        mark("updateQuery");
      }

      return innerQuery(text, values);
    };
    const harness = createHarness();
    harness.authorizeWorkerSessionForRoute.mockImplementationOnce(async () => {
      mark("authorize");

      return {
        expiresAt: now.toISOString(),
        externalKey: "session_proof_001",
        organizationUnitId: "ou_001",
        organizationUnitName: "Northview High",
        roles: ["teacher"],
        userExternalKey,
        userName: "Ada Lovelace",
        userUuid: "22222222-2222-2222-2222-222222222222"
      };
    });
    harness.appendAuditLogEntry.mockImplementationOnce(async () => {
      mark("appendAuditLogEntry");
    });
    const model = createTemplateWriteModel(harness);

    await model.updateTemplateGovernanceInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: governanceInput(), templateId: "template_001" })
    );

    expect(sequence).toEqual(["rls", "authorize", "templateQuery", "updateQuery", "appendAuditLogEntry"]);
  });
});

describe("recordTemplateUseInPostgres", () => {
  function useInput(overrides: Partial<WorkerTemplateUseInput> = {}): WorkerTemplateUseInput {
    return {
      useContext: "assignment",
      ...overrides
    };
  }

  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await model.recordTemplateUseInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: useInput(), templateId: "template_001" })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with resource.generate before the update statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await model.recordTemplateUseInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: useInput(), templateId: "template_001" })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "resource.generate" })
    );
  });

  it("increments usage count and stamps last-used metadata", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    const result = await model.recordTemplateUseInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: useInput(), templateId: "template_001" })
    );

    expect(result.usageCount).toBe(1);
    expect(result.lastUsedAt).toBe(now.toISOString());
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "template.used" })
    );
  });

  it("rejects when the template is not found", async () => {
    const client = createFakeClient({ templateRow: null });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.recordTemplateUseInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: useInput(), templateId: "template_001" })
      )
    ).rejects.toMatchObject({ code: "template_not_found", status: 404 });
  });

  it("rejects when the template is not visible to the authority", async () => {
    const client = createFakeClient();
    const harness = createHarness({ templateVisibleToAuthority: () => false });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.recordTemplateUseInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: useInput(), templateId: "template_001" })
      )
    ).rejects.toMatchObject({ code: "template_not_visible", status: 403 });
  });

  it("rejects use of an archived template", async () => {
    const client = createFakeClient({
      templateRow: templateRow({ template: { lifecycleStatus: "archived" } })
    });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.recordTemplateUseInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: useInput(), templateId: "template_001" })
      )
    ).rejects.toMatchObject({ code: "template_unavailable", status: 409 });
  });

  it("rolls back when the update statement throws", async () => {
    const client = createFakeClient({ templateUpdateThrows: true });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.recordTemplateUseInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: useInput(), templateId: "template_001" })
      )
    ).rejects.toThrow("template_use_update_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.appendAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rolls back when the audit append throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("audit_append_failed");
      })
    });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.recordTemplateUseInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: useInput(), templateId: "template_001" })
      )
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("runs the exact statement and dependency call sequence", async () => {
    const { mark, sequence } = createSequenceTracker();
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        mark("rls");
      } else if (text === templateForUpdateSql) {
        mark("templateQuery");
      } else if (text === templateUseTemplateUpdateSql) {
        mark("updateQuery");
      }

      return innerQuery(text, values);
    };
    const harness = createHarness();
    harness.authorizeWorkerSessionForRoute.mockImplementationOnce(async () => {
      mark("authorize");

      return {
        expiresAt: now.toISOString(),
        externalKey: "session_proof_001",
        organizationUnitId: "ou_001",
        organizationUnitName: "Northview High",
        roles: ["teacher"],
        userExternalKey,
        userName: "Ada Lovelace",
        userUuid: "22222222-2222-2222-2222-222222222222"
      };
    });
    harness.appendAuditLogEntry.mockImplementationOnce(async () => {
      mark("appendAuditLogEntry");
    });
    const model = createTemplateWriteModel(harness);

    await model.recordTemplateUseInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: useInput(), templateId: "template_001" })
    );

    expect(sequence).toEqual(["rls", "authorize", "templateQuery", "updateQuery", "appendAuditLogEntry"]);
  });
});

describe("createTemplateVersionInPostgres", () => {
  function versionInput(
    overrides: Partial<WorkerTemplateVersionCreationInput> = {}
  ): WorkerTemplateVersionCreationInput {
    return {
      changeSummary: "Updated rubric alignment.",
      tags: ["worksheet", "math", "5"],
      ...overrides
    };
  }

  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await model.createTemplateVersionInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: versionInput(), templateId: "template_001" })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with template.publish before the update statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await model.createTemplateVersionInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: versionInput(), templateId: "template_001" })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "template.publish" })
    );
  });

  it("creates a pending version with an approval, review task, and notification", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    const result = await model.createTemplateVersionInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: versionInput(), templateId: "template_001" })
    );

    expect(result.template.version).toBe(2);
    expect(result.template.lifecycleStatus).toBe("needs_review");
    expect(result.template.currentVersionApprovalStatus).toBe("pending");
    expect(result.approval.requestType).toBe("template_version");
    expect(result.approval.status).toBe("pending");
    expect(result.reviewTask.taskType).toBe("template_version_approval");
    expect(result.adminNotification.category).toBe("review_queue");
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(3);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(3);
  });

  it("rejects when the template is not found", async () => {
    const client = createFakeClient({ templateRow: null });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.createTemplateVersionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: versionInput(), templateId: "template_001" })
      )
    ).rejects.toMatchObject({ code: "template_not_found", status: 404 });
  });

  it("rejects when the template is not visible to the authority", async () => {
    const client = createFakeClient();
    const harness = createHarness({ templateVisibleToAuthority: () => false });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.createTemplateVersionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: versionInput(), templateId: "template_001" })
      )
    ).rejects.toMatchObject({ code: "template_not_visible", status: 403 });
  });

  it("rejects a new version for an archived template", async () => {
    const client = createFakeClient({
      templateRow: templateRow({ template: { lifecycleStatus: "archived" } })
    });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.createTemplateVersionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: versionInput(), templateId: "template_001" })
      )
    ).rejects.toMatchObject({ code: "template_version_unavailable", status: 409 });
  });

  it("rolls back when the update statement throws", async () => {
    const client = createFakeClient({ templateUpdateThrows: true });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.createTemplateVersionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: versionInput(), templateId: "template_001" })
      )
    ).rejects.toThrow("template_version_update_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.upsertOperationalRecord).not.toHaveBeenCalled();
  });

  it("rolls back when the approval-record upsert throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      upsertOperationalRecord: vi.fn(async () => {
        throw new Error("approval_record_upsert_failed");
      })
    });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.createTemplateVersionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: versionInput(), templateId: "template_001" })
      )
    ).rejects.toThrow("approval_record_upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(1);
  });

  it("rolls back when the review-task upsert throws", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    harness.upsertOperationalRecord
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => {
        throw new Error("review_task_upsert_failed");
      });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.createTemplateVersionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: versionInput(), templateId: "template_001" })
      )
    ).rejects.toThrow("review_task_upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(2);
  });

  it("rolls back when the notification upsert throws", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    harness.upsertOperationalRecord
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => {
        throw new Error("notification_upsert_failed");
      });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.createTemplateVersionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: versionInput(), templateId: "template_001" })
      )
    ).rejects.toThrow("notification_upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.upsertOperationalRecord).toHaveBeenCalledTimes(3);
    expect(harness.appendAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rolls back when the review-task-created audit append throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("review_task_created_audit_failed");
      })
    });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.createTemplateVersionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: versionInput(), templateId: "template_001" })
      )
    ).rejects.toThrow("review_task_created_audit_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(1);
  });

  it("rolls back when the approval-submitted audit append throws", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    harness.appendAuditLogEntry
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => {
        throw new Error("approval_submitted_audit_failed");
      });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.createTemplateVersionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: versionInput(), templateId: "template_001" })
      )
    ).rejects.toThrow("approval_submitted_audit_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(2);
  });

  it("rolls back when the template-version-created audit append throws", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    harness.appendAuditLogEntry
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => {
        throw new Error("template_version_created_audit_failed");
      });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.createTemplateVersionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: versionInput(), templateId: "template_001" })
      )
    ).rejects.toThrow("template_version_created_audit_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(3);
  });

  it("runs the exact statement and dependency call sequence", async () => {
    const { mark, sequence } = createSequenceTracker();
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        mark("rls");
      } else if (text === templateForUpdateSql) {
        mark("templateQuery");
      } else if (text.includes("SET name = $3")) {
        mark("updateQuery");
      }

      return innerQuery(text, values);
    };
    const harness = createHarness();
    harness.authorizeWorkerSessionForRoute.mockImplementationOnce(async () => {
      mark("authorize");

      return {
        expiresAt: now.toISOString(),
        externalKey: "session_proof_001",
        organizationUnitId: "ou_001",
        organizationUnitName: "Northview High",
        roles: ["teacher"],
        userExternalKey,
        userName: "Ada Lovelace",
        userUuid: "22222222-2222-2222-2222-222222222222"
      };
    });
    harness.upsertOperationalRecord
      .mockImplementationOnce(async () => {
        mark("upsertApprovalRecord");
      })
      .mockImplementationOnce(async () => {
        mark("upsertTaskRecord");
      })
      .mockImplementationOnce(async () => {
        mark("upsertNotificationRecord");
      });
    harness.appendAuditLogEntry
      .mockImplementationOnce(async () => {
        mark("appendReviewTaskCreated");
      })
      .mockImplementationOnce(async () => {
        mark("appendApprovalSubmitted");
      })
      .mockImplementationOnce(async () => {
        mark("appendTemplateVersionCreated");
      });
    const model = createTemplateWriteModel(harness);

    await model.createTemplateVersionInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: versionInput(), templateId: "template_001" })
    );

    expect(sequence).toEqual([
      "rls",
      "authorize",
      "templateQuery",
      "updateQuery",
      "upsertApprovalRecord",
      "upsertTaskRecord",
      "upsertNotificationRecord",
      "appendReviewTaskCreated",
      "appendApprovalSubmitted",
      "appendTemplateVersionCreated"
    ]);
  });
});

describe("rollbackTemplateVersionInPostgres", () => {
  function rollbackInput(overrides: Partial<WorkerTemplateRollbackInput> = {}): WorkerTemplateRollbackInput {
    return {
      rollbackNote: "Reverting a bad edit.",
      versionId: "template_001_v1",
      ...overrides
    };
  }

  function templateRowWithHistory(): Record<string, unknown> {
    return templateRow({
      template: {
        version: 2,
        versionHistory: [versionSnapshot({ id: "template_001_v1", version: 1 })]
      }
    });
  }

  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient({ templateRow: templateRowWithHistory() });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await model.rollbackTemplateVersionInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: rollbackInput(), templateId: "template_001" })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with template.publish before the update statement", async () => {
    const client = createFakeClient({ templateRow: templateRowWithHistory() });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await model.rollbackTemplateVersionInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: rollbackInput(), templateId: "template_001" })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "template.publish" })
    );
  });

  it("restores the target version and bumps past the highest known version", async () => {
    const client = createFakeClient({ templateRow: templateRowWithHistory() });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    const result = await model.rollbackTemplateVersionInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: rollbackInput(), templateId: "template_001" })
    );

    expect(result.template.version).toBe(3);
    expect(result.template.rollbackOfVersionId).toBe("template_001_v1");
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "template.version.rollback" })
    );
  });

  it("filters out empty and whitespace-only rubric standard ids on rollback", async () => {
    const client = createFakeClient({
      templateRow: templateRow({
        template: {
          version: 2,
          versionHistory: [
            versionSnapshot({
              id: "template_001_v1",
              rubric: { standardIds: ["CCSS.5.NF.1", "", "   "] },
              standardIds: [],
              version: 1
            })
          ]
        }
      })
    });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    const result = await model.rollbackTemplateVersionInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: rollbackInput(), templateId: "template_001" })
    );

    expect(result.template.standardIds).toEqual(["CCSS.5.NF.1"]);
    expect((result.template.rubric as { standardIds: string[] } | undefined)?.standardIds).toEqual([
      "CCSS.5.NF.1"
    ]);
  });

  it("rejects when the template is not found", async () => {
    const client = createFakeClient({ templateRow: null });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.rollbackTemplateVersionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: rollbackInput(), templateId: "template_001" })
      )
    ).rejects.toMatchObject({ code: "template_not_found", status: 404 });
  });

  it("rejects when the template is not visible to the authority", async () => {
    const client = createFakeClient({ templateRow: templateRowWithHistory() });
    const harness = createHarness({ templateVisibleToAuthority: () => false });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.rollbackTemplateVersionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: rollbackInput(), templateId: "template_001" })
      )
    ).rejects.toMatchObject({ code: "template_not_visible", status: 403 });
  });

  it("rejects when the requested version is not in history", async () => {
    const client = createFakeClient({ templateRow: templateRowWithHistory() });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.rollbackTemplateVersionInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: rollbackInput({ versionId: "template_001_v99" }),
          templateId: "template_001"
        })
      )
    ).rejects.toMatchObject({ code: "template_version_not_found", status: 404 });
  });

  it("rolls back when the update statement throws", async () => {
    const client = createFakeClient({ templateRow: templateRowWithHistory(), templateUpdateThrows: true });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.rollbackTemplateVersionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: rollbackInput(), templateId: "template_001" })
      )
    ).rejects.toThrow("template_version_update_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.appendAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rolls back when the audit append throws", async () => {
    const client = createFakeClient({ templateRow: templateRowWithHistory() });
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("audit_append_failed");
      })
    });
    const model = createTemplateWriteModel(harness);

    await expect(
      model.rollbackTemplateVersionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: rollbackInput(), templateId: "template_001" })
      )
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("never leaks the connection string on failure", async () => {
    const client = createFakeClient({ templateRow: templateRowWithHistory(), templateUpdateThrows: true });
    const harness = createHarness();
    const model = createTemplateWriteModel(harness);

    await expect(
      model.rollbackTemplateVersionInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret@host/db",
          createPostgresClient: () => client,
          requestBody: rollbackInput(),
          templateId: "template_001"
        })
      )
    ).rejects.not.toMatchObject({ message: expect.stringContaining("super-secret") });
  });

  it("runs the exact statement and dependency call sequence", async () => {
    const { mark, sequence } = createSequenceTracker();
    const client = createFakeClient({ templateRow: templateRowWithHistory() });
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        mark("rls");
      } else if (text === templateForUpdateSql) {
        mark("templateQuery");
      } else if (text.includes("SET name = $3")) {
        mark("updateQuery");
      }

      return innerQuery(text, values);
    };
    const harness = createHarness();
    harness.authorizeWorkerSessionForRoute.mockImplementationOnce(async () => {
      mark("authorize");

      return {
        expiresAt: now.toISOString(),
        externalKey: "session_proof_001",
        organizationUnitId: "ou_001",
        organizationUnitName: "Northview High",
        roles: ["teacher"],
        userExternalKey,
        userName: "Ada Lovelace",
        userUuid: "22222222-2222-2222-2222-222222222222"
      };
    });
    harness.appendAuditLogEntry.mockImplementationOnce(async () => {
      mark("appendAuditLogEntry");
    });
    const model = createTemplateWriteModel(harness);

    await model.rollbackTemplateVersionInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: rollbackInput(), templateId: "template_001" })
    );

    expect(sequence).toEqual(["rls", "authorize", "templateQuery", "updateQuery", "appendAuditLogEntry"]);
  });
});
