import { describe, expect, it, vi } from "vitest";
import {
  createAssignmentWriteModel,
  type AssignmentWriteModelDependencies,
  type WorkerAssignmentCreationInput,
  type WorkerAssignmentRubricInput,
  type WorkerTemplateAssignmentInput,
  type WorkerTemplateLibraryItem
} from "./assignmentWriteModel";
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
const approvalSubmissionTenantPolicySql = "APPROVAL_SUBMISSION_TENANT_POLICY_SQL";
const templateForUpdateSql = "TEMPLATE_FOR_UPDATE_SQL";
const templateAssignmentClassroomForUpdateSql = "TEMPLATE_ASSIGNMENT_CLASSROOM_FOR_UPDATE_SQL";
const templateAssignmentConnectedLmsIntegrationSql = "TEMPLATE_ASSIGNMENT_CONNECTED_LMS_SQL";
const templateAssignmentRequestedLmsIntegrationSql = "TEMPLATE_ASSIGNMENT_REQUESTED_LMS_SQL";
const templateAssignmentResourceInsertSql = "TEMPLATE_ASSIGNMENT_RESOURCE_INSERT_SQL";
const templateUseTemplateUpdateSql = "TEMPLATE_USE_TEMPLATE_UPDATE_SQL";

function classroom(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    external_key: "classroom_001",
    grade_level: "5",
    name: "Ms. Ada's Class",
    organization_unit_external_key: "ou_001",
    organization_unit_name: "Northview High",
    organization_unit_status: "active",
    organization_unit_uuid: "44444444-4444-4444-4444-444444444444",
    status: "active",
    teacher_external_key: userExternalKey,
    ...overrides
  };
}

function generatedResource(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    createdAt: "2023-12-01T00:00:00.000Z",
    gradeLevel: "5",
    id: "resource_001",
    resourceType: "worksheet",
    subject: "math",
    title: "Fractions Worksheet",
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
    resource: generatedResource() as never,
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

function templateRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    external_key: "template_001",
    tenant_id: tenantUuid,
    ...overrides
  };
}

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

function assignmentRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    delivery_status: "ready",
    due_at: "2024-02-01T00:00:00.000Z",
    external_key: "assign_001",
    id: 1,
    settings: {},
    status: "assigned",
    teacher_external_key: userExternalKey,
    title: "Fractions Worksheet",
    ...overrides
  };
}

type FakeClientOptions = {
  approvalRow?: Record<string, unknown> | null;
  assignmentInsertThrows?: boolean;
  assignmentRow?: Record<string, unknown> | null;
  assignmentRubricUpdateThrows?: boolean;
  classroomRow?: Record<string, unknown> | null;
  connectedLmsIntegrationRow?: Record<string, unknown> | null;
  knownStandardIds?: string[];
  requestedLmsIntegrationRow?: Record<string, unknown> | null;
  resourceInsertThrows?: boolean;
  templateRow?: Record<string, unknown> | null;
  templateUpdateThrows?: boolean;
  throwOn?: {
    approvalQuery?: boolean;
    assignmentQuery?: boolean;
    classroomQuery?: boolean;
    curriculumStandardsQuery?: boolean;
    tenantPolicyQuery?: boolean;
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

      if (text === approvalSubmissionTenantPolicySql) {
        if (options.throwOn?.tenantPolicyQuery) {
          throw new Error("tenant_policy_query_failed");
        }

        return { rows: [{ settings: {} }] };
      }

      if (text === templateAssignmentClassroomForUpdateSql) {
        if (options.throwOn?.classroomQuery) {
          throw new Error("classroom_query_failed");
        }

        return {
          rows: options.classroomRow === undefined ? [classroom()] : options.classroomRow ? [options.classroomRow] : []
        };
      }

      if (text === approvalForStatusForUpdateSql) {
        if (options.throwOn?.approvalQuery) {
          throw new Error("approval_query_failed");
        }

        return {
          rows: options.approvalRow === undefined ? [approvalRow()] : options.approvalRow ? [options.approvalRow] : []
        };
      }

      if (text === templateForUpdateSql) {
        return {
          rows: options.templateRow === undefined ? [templateRow()] : options.templateRow ? [options.templateRow] : []
        };
      }

      if (text.includes("curriculum_standard")) {
        if (options.throwOn?.curriculumStandardsQuery) {
          throw new Error("curriculum_standards_query_failed");
        }

        return {
          rows: (options.knownStandardIds ?? ["CCSS.5.NF.1"]).map((id) => ({ external_key: id }))
        };
      }

      if (text === templateAssignmentRequestedLmsIntegrationSql) {
        return {
          rows: options.requestedLmsIntegrationRow === undefined
            ? [{ external_key: "lms_001", provider_key: "canvas", status: "connected" }]
            : options.requestedLmsIntegrationRow
              ? [options.requestedLmsIntegrationRow]
              : []
        };
      }

      if (text === templateAssignmentConnectedLmsIntegrationSql) {
        return {
          rows: options.connectedLmsIntegrationRow === undefined
            ? []
            : options.connectedLmsIntegrationRow
              ? [options.connectedLmsIntegrationRow]
              : []
        };
      }

      if (text === templateAssignmentResourceInsertSql) {
        if (options.resourceInsertThrows) {
          throw new Error("resource_insert_failed");
        }

        return { rows: [{ id: "resource_uuid_001" }] };
      }

      if (text.includes("INSERT INTO enterprise_assignments")) {
        if (options.assignmentInsertThrows) {
          throw new Error("assignment_insert_failed");
        }

        return { rows: [{ external_key: (values?.[2] as string) ?? "assign_001" }] };
      }

      if (text === templateUseTemplateUpdateSql) {
        if (options.templateUpdateThrows) {
          throw new Error("template_use_update_failed");
        }

        return { rows: [{ external_key: "template_001" }] };
      }

      if (text.includes("FOR UPDATE OF assignments")) {
        if (options.throwOn?.assignmentQuery) {
          throw new Error("assignment_query_failed");
        }

        return {
          rows: options.assignmentRow === undefined
            ? [assignmentRow()]
            : options.assignmentRow
              ? [options.assignmentRow]
              : []
        };
      }

      if (text.includes("UPDATE enterprise_assignments")) {
        if (options.assignmentRubricUpdateThrows) {
          throw new Error("assignment_rubric_update_failed");
        }

        return { rows: [{ external_key: "assign_001", settings: values?.[2] ?? {} }] };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  } satisfies PostgresClientLike & { queries: QueryCall[] };
}

function createHarness(
  overrides: Partial<AssignmentWriteModelDependencies<TestConfig>> = {}
) {
  const appendAuditLogEntry = vi.fn(async () => undefined);
  const insertPolicyDecision = vi.fn(async () => undefined);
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
  const approvalRequestFromOperationalRow = vi.fn(async () => ({
    id: "approval_001",
    organizationUnitId: "ou_001",
    requestType: "resource" as const,
    requesterName: "Ada Lovelace",
    resource: { input: {}, resourceType: "worksheet" },
    resourceType: "worksheet",
    riskFlags: [],
    status: "approved" as const,
    subject: "math",
    submittedAt: "2023-12-01T00:00:00.000Z",
    tenantId: tenantExternalKey,
    title: "Fractions Worksheet"
  }));

  const dependencies: AssignmentWriteModelDependencies<TestConfig> = {
    appendAuditLogEntry,
    approvalForStatusForUpdateSql,
    approvalRequestFromOperationalRow,
    approvalSubmissionTenantPolicySql,
    assignmentRubricSettingsFromRow: (row) => (row as Record<string, unknown>).settings as Record<string, unknown> ?? {},
    authorizeWorkerSessionForRoute,
    computeWorkerTemplateAssignmentDeliveryReadiness: () => ({
      approvalReady: true,
      blockers: [],
      dueDateReady: true,
      lmsReady: true,
      recommendedActions: [],
      resourceReady: true,
      status: "ready",
      studentVisible: false,
      warnings: []
    }),
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    hasTenantWideTemplateRole: (authority) =>
      authority.roles.includes("owner") || authority.roles.includes("school_admin"),
    insertPolicyDecision,
    requiredSessionProof: () => "session_proof_001",
    serviceName: "assignment-write-model-test",
    templateAssignmentClassroomForUpdateSql,
    templateAssignmentClassroomFromRow: (row) => {
      const rawRow = row as Record<string, unknown>;

      return {
        gradeLevel: rawRow.grade_level as string | undefined,
        id: rawRow.external_key as string,
        name: rawRow.name as string | undefined,
        organizationUnitId: rawRow.organization_unit_external_key as string | undefined,
        organizationUnitName: rawRow.organization_unit_name as string | undefined,
        organizationUnitStatus: rawRow.organization_unit_status as string | undefined,
        organizationUnitUuid: rawRow.organization_unit_uuid as string | undefined,
        status: rawRow.status as string | undefined,
        teacherExternalKey: rawRow.teacher_external_key as string | undefined
      };
    },
    templateAssignmentConnectedLmsIntegrationSql,
    templateAssignmentLmsExternalUrl: (assignmentId, lmsIntegration) =>
      lmsIntegration ? `https://classroom.example.digentra.local/assignments/${assignmentId}` : undefined,
    templateAssignmentLmsIntegrationFromRow: (row) => {
      const rawRow = row as Record<string, unknown>;

      return {
        id: rawRow.external_key as string,
        name: (rawRow.provider_key as string) ?? "Learning management system",
        providerKey: rawRow.provider_key as string,
        status: rawRow.status as string
      };
    },
    templateAssignmentRequestedLmsIntegrationSql,
    templateAssignmentResourceContent: (input) => ({ ...(input.resource as Record<string, unknown>) }),
    templateAssignmentResourceInput: (resource) => ({
      gradeLevel: (resource as Record<string, unknown>).gradeLevel,
      resourceType: (resource as Record<string, unknown>).resourceType,
      subject: (resource as Record<string, unknown>).subject,
      topic: "Fractions"
    }),
    templateAssignmentResourceInsertSql,
    templateAssignmentResourceSafetyStatus: () => "approved",
    templateAssignmentSecurityPolicy: () => ({
      allowStudentSelfAccess: true,
      requireApprovalBeforeSharing: false
    }),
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
        ...(typeof rawRow.name === "string" ? { title: rawRow.name } : {}),
        ...(typeof rawRow.updated_at === "string" ? {} : {})
      };
    },
    templateUseTemplateUpdateSql,
    templateVersionId: (templateId, version) => `${templateId}_v${version}`,
    templateVisibleToAuthority: () => true,
    tenantExternalKeyToUuid: async () => tenantUuid,
    ...overrides
  };

  return dependencies as AssignmentWriteModelDependencies<TestConfig> & {
    appendAuditLogEntry: typeof appendAuditLogEntry;
    approvalRequestFromOperationalRow: typeof approvalRequestFromOperationalRow;
    authorizeWorkerSessionForRoute: typeof authorizeWorkerSessionForRoute;
    insertPolicyDecision: typeof insertPolicyDecision;
  };
}

function baseInput<T extends Record<string, unknown>>(overrides: T = {} as T) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    request: new Request("https://worker.test/api/enterprise/assignments", { method: "POST" }),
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

describe("createAssignmentInPostgres", () => {
  function creationInput(overrides: Partial<WorkerAssignmentCreationInput> = {}): WorkerAssignmentCreationInput {
    return {
      classroomId: "classroom_001",
      dueAt: "2024-02-01T00:00:00.000Z",
      resource: generatedResource() as never,
      resourceType: "worksheet",
      title: "Fractions Worksheet",
      ...overrides
    };
  }

  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await model.createAssignmentInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: creationInput() })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with assignment.create before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await model.createAssignmentInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: creationInput() })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "assignment.create" })
    );
    expect(harness.insertPolicyDecision).toHaveBeenCalledTimes(1);
  });

  it("creates an assignment from a plain resource", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    const result = await model.createAssignmentInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: creationInput() })
    );

    expect(result.assignment.classroomId).toBe("classroom_001");
    expect(result.status).toBe("created");
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "assignment.created" })
    );
  });

  it("rejects when the classroom is not found", async () => {
    const client = createFakeClient({ classroomRow: null });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: creationInput() })
      )
    ).rejects.toMatchObject({ code: "classroom_not_found", status: 404 });
  });

  it("rejects when the classroom is not active", async () => {
    const client = createFakeClient({ classroomRow: classroom({ status: "inactive" }) });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: creationInput() })
      )
    ).rejects.toMatchObject({ code: "classroom_not_active", status: 409 });
  });

  it("rejects a teacher assigning outside their own classroom", async () => {
    const client = createFakeClient({ classroomRow: classroom({ teacher_external_key: "other_teacher" }) });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: creationInput() })
      )
    ).rejects.toMatchObject({ code: "teacher_classroom_scope_denied", status: 403 });
  });

  it("rejects when the referenced approval is not found", async () => {
    const client = createFakeClient({ approvalRow: null });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createAssignmentInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: creationInput({ approvalId: "approval_001" })
        })
      )
    ).rejects.toMatchObject({ code: "assignment_approval_not_found", status: 404 });
  });

  it("rejects when the approval resource does not match the request", async () => {
    const client = createFakeClient({ approvalRow: approvalRow() });
    const harness = createHarness({
      approvalRequestFromOperationalRow: vi.fn(async () => ({
        id: "approval_001",
        requestType: "resource" as const,
        requesterName: "Ada Lovelace",
        resource: { id: "resource_other", resourceType: "quiz" },
        resourceType: "quiz",
        riskFlags: [],
        status: "approved" as const,
        subject: "science",
        submittedAt: "2023-12-01T00:00:00.000Z",
        tenantId: tenantExternalKey,
        title: "Quiz"
      }))
    });
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createAssignmentInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: creationInput({ approvalId: "approval_001", resourceType: "worksheet" })
        })
      )
    ).rejects.toMatchObject({ code: "assignment_approval_resource_mismatch", status: 409 });
  });

  it("rejects when the policy decision blocks assignment", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      templateAssignmentResourceSafetyStatus: () => "blocked"
    });
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: creationInput() })
      )
    ).rejects.toMatchObject({ code: "assignment_creation_policy_denied", status: 409 });
  });

  it("rejects when the policy decision requires approval", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      templateAssignmentResourceSafetyStatus: () => "needs_review"
    });
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: creationInput() })
      )
    ).rejects.toMatchObject({ code: "assignment_creation_requires_approval", status: 409 });
  });

  it("rolls back when the resource insert throws", async () => {
    const client = createFakeClient({ resourceInsertThrows: true });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: creationInput() })
      )
    ).rejects.toThrow("resource_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.appendAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rolls back when the assignment insert throws", async () => {
    const client = createFakeClient({ assignmentInsertThrows: true });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: creationInput() })
      )
    ).rejects.toThrow("assignment_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.appendAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rolls back when the policy decision insert throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      insertPolicyDecision: vi.fn(async () => {
        throw new Error("policy_decision_insert_failed");
      })
    });
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: creationInput() })
      )
    ).rejects.toThrow("policy_decision_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back when the audit append throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("audit_append_failed");
      })
    });
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: creationInput() })
      )
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("never leaks the connection string on failure", async () => {
    const client = createFakeClient({ assignmentInsertThrows: true });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createAssignmentInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret@host/db",
          createPostgresClient: () => client,
          requestBody: creationInput()
        })
      )
    ).rejects.not.toMatchObject({ message: expect.stringContaining("super-secret") });
  });

  it("runs the exact statement and dependency call sequence", async () => {
    const { mark, sequence } = createSequenceTracker();
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        mark("rls");
      } else if (text === approvalSubmissionTenantPolicySql) {
        mark("tenantPolicyQuery");
      } else if (text === templateAssignmentClassroomForUpdateSql) {
        mark("classroomQuery");
      } else if (text === templateAssignmentResourceInsertSql) {
        mark("resourceInsertQuery");
      } else if (text.includes("INSERT INTO enterprise_assignments")) {
        mark("assignmentInsertQuery");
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
    const model = createAssignmentWriteModel(harness);

    await model.createAssignmentInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: creationInput() })
    );

    expect(sequence).toEqual([
      "rls",
      "authorize",
      "tenantPolicyQuery",
      "classroomQuery",
      "insertPolicyDecision",
      "resourceInsertQuery",
      "assignmentInsertQuery",
      "appendAuditLogEntry"
    ]);
  });
});

describe("createTemplateAssignmentInPostgres", () => {
  function assignmentInput(overrides: Partial<WorkerTemplateAssignmentInput> = {}): WorkerTemplateAssignmentInput {
    return {
      attachRubric: false,
      classroomId: "classroom_001",
      dueAt: "2024-02-01T00:00:00.000Z",
      ...overrides
    };
  }

  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await model.createTemplateAssignmentInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: assignmentInput(), templateId: "template_001" })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with assignment.create before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await model.createTemplateAssignmentInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: assignmentInput(), templateId: "template_001" })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "assignment.create" })
    );
  });

  it("creates an assignment from a published template", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    const result = await model.createTemplateAssignmentInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: assignmentInput(), templateId: "template_001" })
    );

    expect(result.assignment.classroomId).toBe("classroom_001");
    expect(result.assignment.sourceTemplateId).toBe("template_001");
    expect(result.status).toBe("created");
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "template.assignment.created" })
    );
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "assignment.created" })
    );
  });

  it("attaches a rubric when requested and the template has one", async () => {
    const client = createFakeClient({
      templateRow: templateRow({ template: { rubric: { criteria: [] }, standardIds: ["CCSS.5.NF.1"] } })
    });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    const result = await model.createTemplateAssignmentInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: assignmentInput({ attachRubric: true }),
        templateId: "template_001"
      })
    );

    expect(result.assignment.rubric).toBeDefined();
  });

  it("rejects when the template is not found", async () => {
    const client = createFakeClient({ templateRow: null });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createTemplateAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: assignmentInput(), templateId: "template_001" })
      )
    ).rejects.toMatchObject({ code: "template_not_found", status: 404 });
  });

  it("rejects when the template is not visible to the authority", async () => {
    const client = createFakeClient();
    const harness = createHarness({ templateVisibleToAuthority: () => false });
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createTemplateAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: assignmentInput(), templateId: "template_001" })
      )
    ).rejects.toMatchObject({ code: "template_not_visible", status: 403 });
  });

  it("rejects assigning an unpublished template", async () => {
    const client = createFakeClient({
      templateRow: templateRow({ template: { lifecycleStatus: "needs_review" } })
    });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createTemplateAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: assignmentInput(), templateId: "template_001" })
      )
    ).rejects.toMatchObject({ code: "template_not_assignable", status: 409 });
  });

  it("rejects when the classroom is not found", async () => {
    const client = createFakeClient({ classroomRow: null });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createTemplateAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: assignmentInput(), templateId: "template_001" })
      )
    ).rejects.toMatchObject({ code: "classroom_not_found", status: 404 });
  });

  it("rejects when the classroom is not active", async () => {
    const client = createFakeClient({ classroomRow: classroom({ status: "inactive" }) });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createTemplateAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: assignmentInput(), templateId: "template_001" })
      )
    ).rejects.toMatchObject({ code: "classroom_not_active", status: 409 });
  });

  it("rejects a teacher assigning outside their own classroom", async () => {
    const client = createFakeClient({ classroomRow: classroom({ teacher_external_key: "other_teacher" }) });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createTemplateAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: assignmentInput(), templateId: "template_001" })
      )
    ).rejects.toMatchObject({ code: "teacher_classroom_scope_denied", status: 403 });
  });

  it("rejects unknown curriculum standard ids", async () => {
    const client = createFakeClient({
      knownStandardIds: [],
      templateRow: templateRow({ template: { standardIds: ["CCSS.5.NF.9"] } })
    });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createTemplateAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: assignmentInput(), templateId: "template_001" })
      )
    ).rejects.toMatchObject({ code: "template_assignment_unknown_standards", status: 409 });
  });

  it("rejects when the template has no resource attached", async () => {
    const client = createFakeClient({
      templateRow: templateRow({ template: { resource: undefined } })
    });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createTemplateAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: assignmentInput(), templateId: "template_001" })
      )
    ).rejects.toMatchObject({ code: "template_resource_required", status: 409 });
  });

  it("uses the requested LMS integration when specified", async () => {
    const client = createFakeClient({
      requestedLmsIntegrationRow: { external_key: "lms_002", provider_key: "google_classroom", status: "connected" }
    });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    const result = await model.createTemplateAssignmentInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: assignmentInput({ lmsIntegrationId: "lms_002" }),
        templateId: "template_001"
      })
    );

    expect(result.assignment.lmsIntegrationId).toBe("lms_002");
  });

  it("rejects a requested LMS integration that is not found", async () => {
    const client = createFakeClient({ requestedLmsIntegrationRow: null });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createTemplateAssignmentInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: assignmentInput({ lmsIntegrationId: "lms_missing" }),
          templateId: "template_001"
        })
      )
    ).rejects.toMatchObject({ code: "lms_integration_not_found", status: 404 });
  });

  it("rejects a requested LMS integration that is not connected", async () => {
    const client = createFakeClient({
      requestedLmsIntegrationRow: { external_key: "lms_002", provider_key: "canvas", status: "disconnected" }
    });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createTemplateAssignmentInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: assignmentInput({ lmsIntegrationId: "lms_002" }),
          templateId: "template_001"
        })
      )
    ).rejects.toMatchObject({ code: "lms_integration_not_connected", status: 409 });
  });

  it("falls back to the connected LMS integration when syncToLms is requested", async () => {
    const client = createFakeClient({
      connectedLmsIntegrationRow: { external_key: "lms_003", provider_key: "canvas", status: "connected" }
    });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    const result = await model.createTemplateAssignmentInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: assignmentInput({ syncToLms: true }),
        templateId: "template_001"
      })
    );

    expect(result.assignment.lmsIntegrationId).toBe("lms_003");
  });

  it("rolls back when the policy decision insert throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      insertPolicyDecision: vi.fn(async () => {
        throw new Error("policy_decision_insert_failed");
      })
    });
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createTemplateAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: assignmentInput(), templateId: "template_001" })
      )
    ).rejects.toThrow("policy_decision_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back when the resource insert throws", async () => {
    const client = createFakeClient({ resourceInsertThrows: true });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createTemplateAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: assignmentInput(), templateId: "template_001" })
      )
    ).rejects.toThrow("resource_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back when the assignment insert throws", async () => {
    const client = createFakeClient({ assignmentInsertThrows: true });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createTemplateAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: assignmentInput(), templateId: "template_001" })
      )
    ).rejects.toThrow("assignment_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back when the template usage update throws", async () => {
    const client = createFakeClient({ templateUpdateThrows: true });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createTemplateAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: assignmentInput(), templateId: "template_001" })
      )
    ).rejects.toThrow("template_use_update_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.appendAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rolls back when the template-assignment-created audit append throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("template_assignment_created_audit_failed");
      })
    });
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createTemplateAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: assignmentInput(), templateId: "template_001" })
      )
    ).rejects.toThrow("template_assignment_created_audit_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(1);
  });

  it("rolls back when the assignment-created audit append throws", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    harness.appendAuditLogEntry
      .mockImplementationOnce(async () => undefined)
      .mockImplementationOnce(async () => {
        throw new Error("assignment_created_audit_failed");
      });
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createTemplateAssignmentInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: assignmentInput(), templateId: "template_001" })
      )
    ).rejects.toThrow("assignment_created_audit_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    expect(harness.appendAuditLogEntry).toHaveBeenCalledTimes(2);
  });

  it("rolls back when the LMS-synced audit append throws", async () => {
    const client = createFakeClient({
      requestedLmsIntegrationRow: { external_key: "lms_002", provider_key: "canvas", status: "connected" }
    });
    const harness = createHarness();
    harness.appendAuditLogEntry.mockImplementationOnce(async () => {
      throw new Error("lms_synced_audit_failed");
    });
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createTemplateAssignmentInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: assignmentInput({ lmsIntegrationId: "lms_002" }),
          templateId: "template_001"
        })
      )
    ).rejects.toThrow("lms_synced_audit_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("never leaks the connection string on failure", async () => {
    const client = createFakeClient({ assignmentInsertThrows: true });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.createTemplateAssignmentInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret@host/db",
          createPostgresClient: () => client,
          requestBody: assignmentInput(),
          templateId: "template_001"
        })
      )
    ).rejects.not.toMatchObject({ message: expect.stringContaining("super-secret") });
  });

  it("runs the exact statement and dependency call sequence", async () => {
    const { mark, sequence } = createSequenceTracker();
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        mark("rls");
      } else if (text === approvalSubmissionTenantPolicySql) {
        mark("tenantPolicyQuery");
      } else if (text === templateForUpdateSql) {
        mark("templateQuery");
      } else if (text === templateAssignmentClassroomForUpdateSql) {
        mark("classroomQuery");
      } else if (text === templateAssignmentConnectedLmsIntegrationSql) {
        mark("connectedLmsQuery");
      } else if (text === templateAssignmentResourceInsertSql) {
        mark("resourceInsertQuery");
      } else if (text.includes("INSERT INTO enterprise_assignments")) {
        mark("assignmentInsertQuery");
      } else if (text === templateUseTemplateUpdateSql) {
        mark("templateUpdateQuery");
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
    harness.appendAuditLogEntry
      .mockImplementationOnce(async () => {
        mark("appendTemplateAssignmentCreated");
      })
      .mockImplementationOnce(async () => {
        mark("appendAssignmentCreated");
      });
    const model = createAssignmentWriteModel(harness);

    await model.createTemplateAssignmentInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: assignmentInput(), templateId: "template_001" })
    );

    expect(sequence).toEqual([
      "rls",
      "authorize",
      "tenantPolicyQuery",
      "templateQuery",
      "classroomQuery",
      "connectedLmsQuery",
      "insertPolicyDecision",
      "resourceInsertQuery",
      "assignmentInsertQuery",
      "templateUpdateQuery",
      "appendTemplateAssignmentCreated",
      "appendAssignmentCreated"
    ]);
  });
});

describe("upsertAssignmentRubricInPostgres", () => {
  function rubricInput(overrides: Partial<WorkerAssignmentRubricInput> = {}): WorkerAssignmentRubricInput {
    return {
      criteria: [
        { description: "Shows work clearly.", label: "Clarity", maxScore: 10, standardIds: ["CCSS.5.NF.1"] }
      ],
      standardIds: ["CCSS.5.NF.1"],
      title: "Fractions Rubric",
      ...overrides
    };
  }

  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await model.upsertAssignmentRubricInPostgres(
      baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: rubricInput() })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with assignment.review before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await model.upsertAssignmentRubricInPostgres(
      baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: rubricInput() })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "assignment.review" })
    );
  });

  it("creates a rubric with the requested criteria and standards", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    const result = await model.upsertAssignmentRubricInPostgres(
      baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: rubricInput() })
    );

    expect(result.assignmentId).toBe("assign_001");
    expect(result.rubric.title).toBe("Fractions Rubric");
    expect(result.rubric.criteria).toHaveLength(1);
    expect(result.standardIds).toEqual(["CCSS.5.NF.1"]);
    expect(harness.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "assignment.rubric.updated" })
    );
  });

  it("rejects when the assignment is not found", async () => {
    const client = createFakeClient({ assignmentRow: null });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.upsertAssignmentRubricInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: rubricInput() })
      )
    ).rejects.toMatchObject({ code: "assignment_not_found", status: 404 });
  });

  it("rejects a teacher reviewing an assignment outside their own scope", async () => {
    const client = createFakeClient({ assignmentRow: assignmentRow({ teacher_external_key: "other_teacher" }) });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.upsertAssignmentRubricInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: rubricInput() })
      )
    ).rejects.toMatchObject({ code: "teacher_assignment_scope_denied", status: 403 });
  });

  it("allows a tenant-wide role to review any assignment", async () => {
    const client = createFakeClient({ assignmentRow: assignmentRow({ teacher_external_key: "other_teacher" }) });
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => ({
        expiresAt: now.toISOString(),
        externalKey: "session_proof_001",
        organizationUnitId: "ou_001",
        roles: ["curriculum_lead"],
        userExternalKey,
        userName: "Ada Lovelace",
        userUuid: "22222222-2222-2222-2222-222222222222"
      }))
    });
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.upsertAssignmentRubricInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: rubricInput() })
      )
    ).resolves.toBeDefined();
  });

  it("rejects unknown curriculum standard ids", async () => {
    const client = createFakeClient({ knownStandardIds: [] });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.upsertAssignmentRubricInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: rubricInput() })
      )
    ).rejects.toMatchObject({ code: "assignment_rubric_unknown_standards", status: 409 });
  });

  it("preserves an existing rubric id and creation timestamp on update", async () => {
    const client = createFakeClient({
      assignmentRow: assignmentRow({
        settings: { rubric: { createdAt: "2023-11-01T00:00:00.000Z", id: "rubric_existing_001" } }
      })
    });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    const result = await model.upsertAssignmentRubricInPostgres(
      baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: rubricInput() })
    );

    expect(result.rubric.id).toBe("rubric_existing_001");
    expect(result.rubric.createdAt).toBe("2023-11-01T00:00:00.000Z");
  });

  it("rolls back when the rubric update statement throws", async () => {
    const client = createFakeClient({ assignmentRubricUpdateThrows: true });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.upsertAssignmentRubricInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: rubricInput() })
      )
    ).rejects.toThrow("assignment_rubric_update_failed");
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
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.upsertAssignmentRubricInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: rubricInput() })
      )
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("never leaks the connection string on failure", async () => {
    const client = createFakeClient({ assignmentRubricUpdateThrows: true });
    const harness = createHarness();
    const model = createAssignmentWriteModel(harness);

    await expect(
      model.upsertAssignmentRubricInPostgres(
        baseInput({
          assignmentId: "assign_001",
          connectionString: "postgres://user:super-secret@host/db",
          createPostgresClient: () => client,
          requestBody: rubricInput()
        })
      )
    ).rejects.not.toMatchObject({ message: expect.stringContaining("super-secret") });
  });

  it("runs the exact statement and dependency call sequence", async () => {
    const { mark, sequence } = createSequenceTracker();
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        mark("rls");
      } else if (text.includes("FOR UPDATE OF assignments")) {
        mark("assignmentQuery");
      } else if (text.includes("curriculum_standard")) {
        mark("curriculumStandardsQuery");
      } else if (text.includes("UPDATE enterprise_assignments")) {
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
    const model = createAssignmentWriteModel(harness);

    await model.upsertAssignmentRubricInPostgres(
      baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: rubricInput() })
    );

    expect(sequence).toEqual([
      "rls",
      "authorize",
      "assignmentQuery",
      "curriculumStandardsQuery",
      "updateQuery",
      "appendAuditLogEntry"
    ]);
  });
});
