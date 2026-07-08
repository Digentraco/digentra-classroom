import { describe, expect, it, vi } from "vitest";
import {
  createSubmissionWriteModel,
  type SubmissionWriteModelDependencies,
  type WorkerAssignmentDeliveryInput,
  type WorkerAssignmentSubmissionInput,
  type WorkerAssignmentSubmissionReviewInput,
  type WorkerStudentAssignment,
  type WorkerTemplateAssignmentClassroom
} from "./submissionWriteModel";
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
const studentExternalKey = "student_001";

const assignmentDeliveryAssignmentForUpdateSql = "ASSIGNMENT_DELIVERY_ASSIGNMENT_FOR_UPDATE_SQL";
const assignmentDeliveryUpdateSql = "ASSIGNMENT_DELIVERY_UPDATE_SQL";
const templateAssignmentClassroomForUpdateSql = "TEMPLATE_ASSIGNMENT_CLASSROOM_FOR_UPDATE_SQL";
const templateAssignmentConnectedLmsIntegrationSql = "TEMPLATE_ASSIGNMENT_CONNECTED_LMS_SQL";
const approvalSubmissionTenantPolicySql = "APPROVAL_SUBMISSION_TENANT_POLICY_SQL";

function readiness(overrides: Record<string, unknown> = {}) {
  return {
    approvalReady: true,
    blockers: [] as string[],
    dueDateReady: true,
    lmsReady: true,
    recommendedActions: [] as string[],
    resourceReady: true,
    status: "delivered" as const,
    studentVisible: true,
    warnings: [] as string[],
    ...overrides
  };
}

function assignment(overrides: Partial<WorkerStudentAssignment> = {}): WorkerStudentAssignment {
  return {
    classroomId: "classroom_001",
    deliveryReadiness: readiness(),
    deliveryStatus: "delivered",
    dueAt: "2024-02-01T00:00:00.000Z",
    id: "assign_001",
    resourceType: "worksheet",
    status: "assigned",
    studentCompletionRate: 0,
    studentVisible: true,
    tenantId: tenantExternalKey,
    title: "Fractions Worksheet",
    ...overrides
  } as WorkerStudentAssignment;
}

function classroom(overrides: Partial<WorkerTemplateAssignmentClassroom> = {}): WorkerTemplateAssignmentClassroom {
  return {
    gradeLevel: "5",
    id: "classroom_001",
    name: "Ms. Ada's Class",
    organizationUnitId: "ou_001",
    organizationUnitName: "Northview High",
    organizationUnitStatus: "active",
    organizationUnitUuid: "44444444-4444-4444-4444-444444444444",
    status: "active",
    teacherExternalKey: userExternalKey,
    ...overrides
  };
}

function assignmentRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    assignment_uuid: "66666666-6666-6666-6666-666666666666",
    external_key: "assign_001",
    ...overrides
  };
}

function classroomRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    external_key: "classroom_001",
    organization_unit_status: "active",
    teacher_external_key: userExternalKey,
    ...overrides
  };
}

function studentRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    classroom_external_key: "classroom_001",
    classroom_name: "Ms. Ada's Class",
    classroom_status: "active",
    organization_unit_external_key: "ou_001",
    student_count: 24,
    student_external_key: studentExternalKey,
    student_metadata: {},
    student_name: "Grace Hopper",
    student_status: "active",
    student_uuid: "55555555-5555-5555-5555-555555555555",
    teacher_external_key: userExternalKey,
    ...overrides
  };
}

function submissionRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    created_at: "2024-01-01T00:00:00.000Z",
    external_key: "submission_001",
    feedback: { maxScore: 10 },
    id: "88888888-8888-8888-8888-888888888888",
    response: { responseText: "My answer" },
    reviewed_at: null,
    reviewed_by_external_key: null,
    reviewed_by_name: null,
    status: "submitted",
    submitted_at: "2024-01-01T00:00:00.000Z",
    updated_at: "2024-01-01T00:00:00.000Z",
    ...overrides
  };
}

function reviewSourceRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    assignment_uuid: "66666666-6666-6666-6666-666666666666",
    classroom_external_key: "classroom_001",
    classroom_name: "Ms. Ada's Class",
    classroom_status: "active",
    created_at: "2023-12-01T00:00:00.000Z",
    delivery_status: "delivered",
    due_at: "2024-02-01T00:00:00.000Z",
    external_key: "assign_001",
    organization_unit_external_key: "ou_001",
    reviewed_by_external_key: null,
    reviewed_by_name: null,
    settings: {},
    status: "assigned",
    student_count: 24,
    student_external_key: studentExternalKey,
    student_metadata: {},
    student_name: "Grace Hopper",
    student_status: "active",
    student_uuid: "55555555-5555-5555-5555-555555555555",
    submission_created_at: "2024-01-01T00:00:00.000Z",
    submission_external_key: "submission_001",
    submission_feedback: { maxScore: 10 },
    submission_reviewed_at: null,
    submission_response: { responseText: "My answer" },
    submission_status: "submitted",
    submission_submitted_at: "2024-01-01T00:00:00.000Z",
    submission_updated_at: "2024-01-01T00:00:00.000Z",
    submission_uuid: "88888888-8888-8888-8888-888888888888",
    teacher_external_key: userExternalKey,
    title: "Fractions Worksheet",
    ...overrides
  };
}

type FakeClientOptions = {
  assignmentDeliveryUpdateRow?: Record<string, unknown> | null;
  assignmentDeliveryUpdateThrows?: boolean;
  assignmentRow?: Record<string, unknown> | null;
  auditAppendThrows?: boolean;
  classroomRow?: Record<string, unknown> | null;
  connectedLmsIntegrationRow?: Record<string, unknown> | null;
  reviewSourceRow?: Record<string, unknown> | null;
  reviewUpdateRow?: Record<string, unknown> | null;
  reviewUpdateThrows?: boolean;
  studentRow?: Record<string, unknown> | null;
  submissionAssignmentUpdateThrows?: boolean;
  submissionAssignmentUpdateRow?: Record<string, unknown> | null;
  submissionInsertThrows?: boolean;
  submissionRow?: Record<string, unknown> | null;
  summaryRow?: Record<string, unknown> | null;
  throwOn?: {
    assignmentQuery?: boolean;
    classroomQuery?: boolean;
    connectedLmsQuery?: boolean;
    reviewQuery?: boolean;
    studentQuery?: boolean;
    summaryQuery?: boolean;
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

      if (text === assignmentDeliveryAssignmentForUpdateSql) {
        if (options.throwOn?.assignmentQuery) {
          throw new Error("assignment_query_failed");
        }

        return {
          rows: options.assignmentRow === undefined ? [assignmentRow()] : options.assignmentRow ? [options.assignmentRow] : []
        };
      }

      if (text.includes("FOR UPDATE OF users")) {
        if (options.throwOn?.studentQuery) {
          throw new Error("student_query_failed");
        }

        return {
          rows: options.studentRow === undefined ? [studentRow()] : options.studentRow ? [options.studentRow] : []
        };
      }

      if (text.includes("INSERT INTO enterprise_student_submissions")) {
        if (options.submissionInsertThrows) {
          throw new Error("submission_insert_failed");
        }

        return {
          rows: options.submissionRow === undefined
            ? [submissionRow({ feedback: values?.[6] ?? { maxScore: 10 }, response: values?.[5] ?? {} })]
            : options.submissionRow
              ? [options.submissionRow]
              : []
        };
      }

      if (text.includes("AS submitted_count")) {
        if (options.throwOn?.summaryQuery) {
          throw new Error("summary_query_failed");
        }

        return {
          rows: options.summaryRow === undefined
            ? [{ average_score: null, reviewed_count: 0, submitted_count: 1 }]
            : options.summaryRow
              ? [options.summaryRow]
              : []
        };
      }

      if (text.includes("-- assignment_submission_summary_update")) {
        if (options.submissionAssignmentUpdateThrows) {
          throw new Error("submission_assignment_update_failed");
        }

        return {
          rows: options.submissionAssignmentUpdateRow === undefined
            ? [{ external_key: (values?.[1] as string) ?? "assign_001", settings: values?.[2] ?? {} }]
            : options.submissionAssignmentUpdateRow
              ? [options.submissionAssignmentUpdateRow]
              : []
        };
      }

      if (text.includes("FOR UPDATE OF submissions, assignments")) {
        if (options.throwOn?.reviewQuery) {
          throw new Error("review_query_failed");
        }

        return {
          rows: options.reviewSourceRow === undefined ? [reviewSourceRow()] : options.reviewSourceRow ? [options.reviewSourceRow] : []
        };
      }

      if (text.includes("-- assignment_submission_review_update")) {
        if (options.reviewUpdateThrows) {
          throw new Error("review_update_failed");
        }

        return {
          rows: options.reviewUpdateRow === undefined
            ? [
                {
                  ...submissionRow(),
                  feedback: values?.[4] ?? {},
                  status: values?.[3] ?? "reviewed"
                }
              ]
            : options.reviewUpdateRow
              ? [options.reviewUpdateRow]
              : []
        };
      }

      if (text === templateAssignmentClassroomForUpdateSql) {
        if (options.throwOn?.classroomQuery) {
          throw new Error("classroom_query_failed");
        }

        return {
          rows: options.classroomRow === undefined ? [classroomRow()] : options.classroomRow ? [options.classroomRow] : []
        };
      }

      if (text === approvalSubmissionTenantPolicySql) {
        if (options.throwOn?.tenantPolicyQuery) {
          throw new Error("tenant_policy_query_failed");
        }

        return { rows: [{ settings: {} }] };
      }

      if (text === templateAssignmentConnectedLmsIntegrationSql) {
        if (options.throwOn?.connectedLmsQuery) {
          throw new Error("connected_lms_query_failed");
        }

        return {
          rows: options.connectedLmsIntegrationRow === undefined
            ? []
            : options.connectedLmsIntegrationRow
              ? [options.connectedLmsIntegrationRow]
              : []
        };
      }

      if (text === assignmentDeliveryUpdateSql) {
        if (options.assignmentDeliveryUpdateThrows) {
          throw new Error("assignment_delivery_update_failed");
        }

        return {
          rows: options.assignmentDeliveryUpdateRow === undefined
            ? [{ external_key: (values?.[1] as string) ?? "assign_001" }]
            : options.assignmentDeliveryUpdateRow
              ? [options.assignmentDeliveryUpdateRow]
              : []
        };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  } satisfies PostgresClientLike & { queries: QueryCall[] };
}

function createHarness(overrides: Partial<SubmissionWriteModelDependencies<TestConfig>> = {}) {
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
  const assignmentDeliveryAssignmentFromRow = vi.fn(
    (input: { row: Record<string, unknown>; tenantExternalKey: string }) =>
      assignment({ tenantId: input.tenantExternalKey })
  );
  const assertAssignmentDeliveryActorScope = vi.fn(() => undefined);
  const assertAssignmentDeliveryActionAllowed = vi.fn(() => undefined);
  const assignmentDeliveryPolicyDecision = vi.fn(
    (input: {
      assignment: WorkerStudentAssignment;
      authority: { userExternalKey: string; userName: string };
      now: Date;
      tenantExternalKey: string;
    }) => ({
      action: "assignment.deliver" as const,
      actorId: input.authority.userExternalKey,
      actorName: input.authority.userName,
      allowed: true,
      createdAt: input.now.toISOString(),
      effect: "allow" as const,
      entityId: input.assignment.id,
      entityType: "assignment",
      id: "policy_decision_delivery_001",
      reasons: ["Policy check passed."],
      requiresApproval: false,
      ruleIds: [],
      tenantId: input.tenantExternalKey
    })
  );
  const assignmentDeliveryApplyAction = vi.fn(
    (input: {
      action: WorkerAssignmentDeliveryInput["action"];
      assignment: WorkerStudentAssignment;
    }) => {
      if (input.action === "publish") {
        return assignment({
          ...input.assignment,
          deliveryReadiness: readiness({ status: "delivered", studentVisible: true }),
          deliveryStatus: "delivered",
          status: "assigned",
          studentVisible: true
        });
      }

      if (input.action === "close") {
        return assignment({
          ...input.assignment,
          deliveryReadiness: readiness({ status: "closed", studentVisible: false }),
          deliveryStatus: "closed",
          status: "closed",
          studentVisible: false
        });
      }

      return assignment({
        ...input.assignment,
        deliveryReadiness: readiness({
          status: input.assignment.deliveryStatus,
          studentVisible: input.assignment.studentVisible
        })
      });
    }
  );

  const dependencies: SubmissionWriteModelDependencies<TestConfig> = {
    appendAuditLogEntry,
    approvalSubmissionTenantPolicySql,
    assertAssignmentDeliveryActionAllowed,
    assertAssignmentDeliveryActorScope,
    assignmentDeliveryApplyAction,
    assignmentDeliveryAssignmentForUpdateSql,
    assignmentDeliveryAssignmentFromRow,
    assignmentDeliveryAuditMetadata: () => ({}),
    assignmentDeliveryPolicyDecision,
    assignmentDeliverySettings: () => ({}),
    assignmentDeliveryUpdateSql,
    authorizeWorkerSessionForRoute,
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    insertPolicyDecision,
    progressMasteryBandForRate: (rate) =>
      rate >= 0.9 ? "advanced" : rate >= 0.75 ? "secure" : rate >= 0.5 ? "approaching" : "developing",
    requiredGeneratedResourceText: (value) => String(value),
    requiredSessionProof: () => "session_proof_001",
    serviceName: "submission-write-model-test",
    templateAssignmentClassroomForUpdateSql,
    templateAssignmentClassroomFromRow: () => classroom(),
    templateAssignmentConnectedLmsIntegrationSql,
    templateAssignmentLmsIntegrationFromRow: (row) => {
      const rawRow = row as Record<string, unknown>;

      return {
        id: rawRow.external_key as string,
        name: (rawRow.provider_key as string) ?? "Learning management system",
        providerKey: rawRow.provider_key as string,
        status: rawRow.status as string
      };
    },
    templateAssignmentSecurityPolicy: () => ({
      allowStudentSelfAccess: true,
      requireApprovalBeforeSharing: false
    }),
    tenantExternalKeyToUuid: async (scope) => (scope === "enterprise_tenant" ? tenantUuid : "77777777-7777-7777-7777-777777777777"),
    ...overrides
  };

  return dependencies as SubmissionWriteModelDependencies<TestConfig> & {
    appendAuditLogEntry: typeof appendAuditLogEntry;
    assertAssignmentDeliveryActionAllowed: typeof assertAssignmentDeliveryActionAllowed;
    assertAssignmentDeliveryActorScope: typeof assertAssignmentDeliveryActorScope;
    assignmentDeliveryApplyAction: typeof assignmentDeliveryApplyAction;
    assignmentDeliveryAssignmentFromRow: typeof assignmentDeliveryAssignmentFromRow;
    assignmentDeliveryPolicyDecision: typeof assignmentDeliveryPolicyDecision;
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

describe("createAssignmentSubmissionInPostgres", () => {
  function submissionInput(overrides: Partial<WorkerAssignmentSubmissionInput> = {}): WorkerAssignmentSubmissionInput {
    return {
      responseText: "My answer to the worksheet",
      studentId: studentExternalKey,
      ...overrides
    };
  }

  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await model.createAssignmentSubmissionInPostgres(
      baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with student.access before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await model.createAssignmentSubmissionInPostgres(
      baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "student.access" })
    );
    expect(harness.insertPolicyDecision).toHaveBeenCalledTimes(1);
  });

  it("creates a submission and returns the assignment summary", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    const result = await model.createAssignmentSubmissionInPostgres(
      baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
    );

    expect(result.submission.responseText).toBe("My answer to the worksheet");
    expect(result.submission.status).toBe("submitted");
    expect(result.submission.studentId).toBe(studentExternalKey);
    expect(result.submission.classroomId).toBe("classroom_001");
    expect(result.assignmentSummary.assignmentId).toBe("assign_001");
    expect(result.assignmentSummary.submittedCount).toBe(1);
  });

  it("falls back to the row id when external_key is missing on readback", async () => {
    const client = createFakeClient({ submissionRow: submissionRow({ external_key: null }) });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    const result = await model.createAssignmentSubmissionInPostgres(
      baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
    );

    expect(result.submission.id).toBe("88888888-8888-8888-8888-888888888888");
  });

  it("rejects when the assignment is not found", async () => {
    const client = createFakeClient({ assignmentRow: null });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.createAssignmentSubmissionInPostgres(
        baseInput({ assignmentId: "missing", createPostgresClient: () => client, requestBody: submissionInput() })
      )
    ).rejects.toMatchObject({ code: "assignment_not_found", status: 404 });
  });

  it("rejects when the student is not found", async () => {
    const client = createFakeClient({ studentRow: null });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.createAssignmentSubmissionInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
      )
    ).rejects.toMatchObject({ code: "student_not_found", status: 404 });
  });

  it("rejects a student submitting for someone else", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => ({
        expiresAt: now.toISOString(),
        externalKey: "session_proof_001",
        roles: ["student"],
        userExternalKey: "student_other",
        userName: "Someone Else",
        userUuid: "99999999-9999-9999-9999-999999999999"
      }))
    });
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.createAssignmentSubmissionInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
      )
    ).rejects.toMatchObject({ code: "student_submission_scope_denied", status: 403 });
  });

  it("allows a student submitting for themselves", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => ({
        expiresAt: now.toISOString(),
        externalKey: "session_proof_001",
        roles: ["student"],
        userExternalKey: studentExternalKey,
        userName: "Grace Hopper",
        userUuid: "99999999-9999-9999-9999-999999999999"
      }))
    });
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.createAssignmentSubmissionInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
      )
    ).resolves.toBeDefined();
  });

  it("allows a tenant-wide role to submit on behalf of any student", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => ({
        expiresAt: now.toISOString(),
        externalKey: "session_proof_001",
        roles: ["school_admin"],
        userExternalKey: "admin_001",
        userName: "Admin",
        userUuid: "99999999-9999-9999-9999-999999999999"
      }))
    });
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.createAssignmentSubmissionInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
      )
    ).resolves.toBeDefined();
  });

  it("rejects an inactive student account", async () => {
    const client = createFakeClient({ studentRow: studentRow({ student_status: "suspended" }) });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.createAssignmentSubmissionInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
      )
    ).rejects.toMatchObject({ code: "student_account_inactive", status: 403 });
  });

  it("rejects when the student's classroom does not match the assignment", async () => {
    const client = createFakeClient({ studentRow: studentRow({ classroom_external_key: "classroom_other" }) });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.createAssignmentSubmissionInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
      )
    ).rejects.toMatchObject({ code: "assignment_student_classroom_mismatch", status: 409 });
  });

  it("rejects submissions to a closed assignment", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      assignmentDeliveryAssignmentFromRow: vi.fn(() => assignment({ status: "closed" }))
    });
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.createAssignmentSubmissionInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
      )
    ).rejects.toMatchObject({ code: "assignment_closed", status: 409 });
  });

  it("rejects submissions when the assignment is not delivered to students", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      assignmentDeliveryAssignmentFromRow: vi.fn(() => assignment({ deliveryStatus: "ready", studentVisible: false }))
    });
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.createAssignmentSubmissionInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
      )
    ).rejects.toMatchObject({ code: "assignment_not_open_for_submission", status: 409 });
  });

  it("rejects when the assignment_uuid is missing from the assignment row", async () => {
    const client = createFakeClient({ assignmentRow: assignmentRow({ assignment_uuid: null }) });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.createAssignmentSubmissionInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
      )
    ).rejects.toThrow("assignment_submission_assignment_uuid_missing");
  });

  it("rejects when the readback status is not a known submission status", async () => {
    const client = createFakeClient({ submissionRow: submissionRow({ status: "archived" }) });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.createAssignmentSubmissionInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
      )
    ).rejects.toThrow("assignment_submission_readback_invalid");
  });

  it("rolls back when the assignment-for-update query throws", async () => {
    const client = createFakeClient({ throwOn: { assignmentQuery: true } });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.createAssignmentSubmissionInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
      )
    ).rejects.toThrow("assignment_query_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the student-for-update query throws", async () => {
    const client = createFakeClient({ throwOn: { studentQuery: true } });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.createAssignmentSubmissionInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
      )
    ).rejects.toThrow("student_query_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the policy decision insert throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      insertPolicyDecision: vi.fn(async () => {
        throw new Error("policy_decision_insert_failed");
      })
    });
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.createAssignmentSubmissionInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
      )
    ).rejects.toThrow("policy_decision_insert_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(client.queries.some((query) => query.text.includes("INSERT INTO enterprise_student_submissions"))).toBe(false);
  });

  it("rolls back when the submission insert throws", async () => {
    const client = createFakeClient({ submissionInsertThrows: true });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.createAssignmentSubmissionInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
      )
    ).rejects.toThrow("submission_insert_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the summary query throws", async () => {
    const client = createFakeClient({ throwOn: { summaryQuery: true } });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.createAssignmentSubmissionInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
      )
    ).rejects.toThrow("summary_query_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the assignment summary update returns no row", async () => {
    const client = createFakeClient({ submissionAssignmentUpdateRow: null });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.createAssignmentSubmissionInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
      )
    ).rejects.toThrow("assignment_submission_assignment_summary_update_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the assignment summary update throws", async () => {
    const client = createFakeClient({ submissionAssignmentUpdateThrows: true });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.createAssignmentSubmissionInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
      )
    ).rejects.toThrow("submission_assignment_update_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the audit log append throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("audit_append_failed");
      })
    });
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.createAssignmentSubmissionInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: submissionInput() })
      )
    ).rejects.toThrow("audit_append_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("never leaks the connection string in a thrown error", async () => {
    const client = createFakeClient({ assignmentRow: null });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    try {
      await model.createAssignmentSubmissionInPostgres(
        baseInput({
          assignmentId: "assign_001",
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          requestBody: submissionInput()
        })
      );
      expect.unreachable("expected createAssignmentSubmissionInPostgres to throw");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("runs statements and dependency calls in the exact expected order", async () => {
    const tracker = createSequenceTracker();
    const client = createFakeClient();
    const trackedClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        tracker.mark(`query:${text.slice(0, 24).replace(/\s+/g, " ").trim()}`);

        return client.query(text, values);
      }
    };
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        tracker.mark("appendAuditLogEntry");

        return undefined;
      }),
      assignmentDeliveryAssignmentFromRow: vi.fn((input: { row: Record<string, unknown>; tenantExternalKey: string }) => {
        tracker.mark("assignmentDeliveryAssignmentFromRow");

        return assignment({ tenantId: input.tenantExternalKey });
      }),
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        tracker.mark("authorizeWorkerSessionForRoute");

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
      }),
      insertPolicyDecision: vi.fn(async () => {
        tracker.mark("insertPolicyDecision");

        return undefined;
      })
    });
    const model = createSubmissionWriteModel(harness);

    await model.createAssignmentSubmissionInPostgres(
      baseInput({ assignmentId: "assign_001", createPostgresClient: () => trackedClient, requestBody: submissionInput() })
    );

    expect(tracker.sequence).toEqual([
      "query:BEGIN",
      "query:SELECT set_config('app.t",
      "authorizeWorkerSessionForRoute",
      "query:ASSIGNMENT_DELIVERY_ASSI",
      "assignmentDeliveryAssignmentFromRow",
      "query:SELECT users.id::text A",
      "insertPolicyDecision",
      "query:INSERT INTO enterprise_",
      "query:SELECT COUNT(*)::int AS",
      "query:-- assignment_submissio",
      "appendAuditLogEntry",
      "query:COMMIT"
    ]);
  });
});

describe("reviewAssignmentSubmissionInPostgres", () => {
  function reviewInput(overrides: Partial<WorkerAssignmentSubmissionReviewInput> = {}): WorkerAssignmentSubmissionReviewInput {
    return {
      feedback: "Nice work!",
      maxScore: 10,
      score: 8,
      ...overrides
    };
  }

  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await model.reviewAssignmentSubmissionInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: reviewInput(), submissionId: "submission_001" })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with assignment.review before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await model.reviewAssignmentSubmissionInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: reviewInput(), submissionId: "submission_001" })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "assignment.review" })
    );
  });

  it("reviews a submission and marks it reviewed", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    const result = await model.reviewAssignmentSubmissionInPostgres(
      baseInput({ createPostgresClient: () => client, requestBody: reviewInput(), submissionId: "submission_001" })
    );

    expect(result.submission.status).toBe("reviewed");
    expect(result.submission.score).toBe(8);
    expect(result.submission.maxScore).toBe(10);
    expect(result.submission.reviewedById).toBe(userExternalKey);
  });

  it("returns the submission to the student when requested", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    const result = await model.reviewAssignmentSubmissionInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: reviewInput({ returnToStudent: true }),
        submissionId: "submission_001"
      })
    );

    expect(result.submission.status).toBe("returned");
    expect(client.queries.find((query) => query.text.includes("-- assignment_submission_review_update"))?.values?.[3]).toBe(
      "returned"
    );
  });

  it("scores using rubric criteria when rubricScores are supplied", async () => {
    const client = createFakeClient({
      reviewSourceRow: reviewSourceRow({
        settings: { legacyAssignment: { rubric: { criteria: [{ id: "crit_1", label: "Accuracy", maxScore: 5 }] } } }
      })
    });
    const harness = createHarness({
      assignmentDeliveryAssignmentFromRow: vi.fn(() =>
        assignment({
          rubric: { criteria: [{ id: "crit_1", label: "Accuracy", maxScore: 5, standardIds: ["CCSS.5.NF.1"] }] }
        } as unknown as Partial<WorkerStudentAssignment>)
      )
    });
    const model = createSubmissionWriteModel(harness);

    const result = await model.reviewAssignmentSubmissionInPostgres(
      baseInput({
        createPostgresClient: () => client,
        requestBody: reviewInput({
          maxScore: 5,
          rubricScores: [{ criterionId: "crit_1", score: 4 }],
          score: 4
        }),
        submissionId: "submission_001"
      })
    );

    expect(result.submission.maxScore).toBe(5);
    expect(result.submission.score).toBe(4);
    expect(result.submission.rubricScores).toHaveLength(1);
  });

  it("rejects an unknown rubric criterion id", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      assignmentDeliveryAssignmentFromRow: vi.fn(() =>
        assignment({ rubric: { criteria: [{ id: "crit_1", label: "Accuracy", maxScore: 5 }] } } as unknown as Partial<WorkerStudentAssignment>)
      )
    });
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.reviewAssignmentSubmissionInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: reviewInput({ rubricScores: [{ criterionId: "crit_unknown", score: 4 }] }),
          submissionId: "submission_001"
        })
      )
    ).rejects.toMatchObject({ code: "rubric_criterion_not_found", status: 400 });
  });

  it("rejects a rubric score above the criterion's max score", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      assignmentDeliveryAssignmentFromRow: vi.fn(() =>
        assignment({ rubric: { criteria: [{ id: "crit_1", label: "Accuracy", maxScore: 5 }] } } as unknown as Partial<WorkerStudentAssignment>)
      )
    });
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.reviewAssignmentSubmissionInPostgres(
        baseInput({
          createPostgresClient: () => client,
          requestBody: reviewInput({ rubricScores: [{ criterionId: "crit_1", score: 99 }] }),
          submissionId: "submission_001"
        })
      )
    ).rejects.toMatchObject({ code: "rubric_score_out_of_range", status: 400 });
  });

  it("rejects when the submission is not found", async () => {
    const client = createFakeClient({ reviewSourceRow: null });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.reviewAssignmentSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: reviewInput(), submissionId: "missing" })
      )
    ).rejects.toMatchObject({ code: "student_submission_not_found", status: 404 });
  });

  it("rejects when the assignment_uuid is missing from the review source row", async () => {
    const client = createFakeClient({ reviewSourceRow: reviewSourceRow({ assignment_uuid: null }) });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.reviewAssignmentSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: reviewInput(), submissionId: "submission_001" })
      )
    ).rejects.toThrow("assignment_submission_review_assignment_uuid_missing");
  });

  it("rejects when the readback status is not a known submission status", async () => {
    const client = createFakeClient({ reviewUpdateRow: submissionRow({ status: "archived" }) });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.reviewAssignmentSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: reviewInput(), submissionId: "submission_001" })
      )
    ).rejects.toThrow("assignment_submission_readback_invalid");
  });

  it("rejects a teacher reviewing another teacher's assignment", async () => {
    const client = createFakeClient({ reviewSourceRow: reviewSourceRow({ teacher_external_key: "teacher_other" }) });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.reviewAssignmentSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: reviewInput(), submissionId: "submission_001" })
      )
    ).rejects.toMatchObject({ code: "teacher_assignment_review_scope_denied", status: 403 });
  });

  it("allows a tenant-wide role to review any submission", async () => {
    const client = createFakeClient({ reviewSourceRow: reviewSourceRow({ teacher_external_key: "teacher_other" }) });
    const harness = createHarness({
      authorizeWorkerSessionForRoute: vi.fn(async () => ({
        expiresAt: now.toISOString(),
        externalKey: "session_proof_001",
        roles: ["curriculum_lead"],
        userExternalKey: "lead_001",
        userName: "Curriculum Lead",
        userUuid: "99999999-9999-9999-9999-999999999999"
      }))
    });
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.reviewAssignmentSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: reviewInput(), submissionId: "submission_001" })
      )
    ).resolves.toBeDefined();
  });

  it("rolls back when the review-source query throws", async () => {
    const client = createFakeClient({ throwOn: { reviewQuery: true } });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.reviewAssignmentSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: reviewInput(), submissionId: "submission_001" })
      )
    ).rejects.toThrow("review_query_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the review update throws", async () => {
    const client = createFakeClient({ reviewUpdateThrows: true });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.reviewAssignmentSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: reviewInput(), submissionId: "submission_001" })
      )
    ).rejects.toThrow("review_update_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the review update returns no row", async () => {
    const client = createFakeClient({ reviewUpdateRow: null });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.reviewAssignmentSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: reviewInput(), submissionId: "submission_001" })
      )
    ).rejects.toThrow("assignment_submission_review_update_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the summary query throws", async () => {
    const client = createFakeClient({ throwOn: { summaryQuery: true } });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.reviewAssignmentSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: reviewInput(), submissionId: "submission_001" })
      )
    ).rejects.toThrow("summary_query_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the assignment summary update returns no row", async () => {
    const client = createFakeClient({ submissionAssignmentUpdateRow: null });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.reviewAssignmentSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: reviewInput(), submissionId: "submission_001" })
      )
    ).rejects.toThrow("assignment_submission_review_assignment_summary_update_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the assignment summary update throws", async () => {
    const client = createFakeClient({ submissionAssignmentUpdateThrows: true });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.reviewAssignmentSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: reviewInput(), submissionId: "submission_001" })
      )
    ).rejects.toThrow("submission_assignment_update_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the audit log append throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("audit_append_failed");
      })
    });
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.reviewAssignmentSubmissionInPostgres(
        baseInput({ createPostgresClient: () => client, requestBody: reviewInput(), submissionId: "submission_001" })
      )
    ).rejects.toThrow("audit_append_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("never leaks the connection string in a thrown error", async () => {
    const client = createFakeClient({ reviewSourceRow: null });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    try {
      await model.reviewAssignmentSubmissionInPostgres(
        baseInput({
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          requestBody: reviewInput(),
          submissionId: "submission_001"
        })
      );
      expect.unreachable("expected reviewAssignmentSubmissionInPostgres to throw");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("runs statements and dependency calls in the exact expected order", async () => {
    const tracker = createSequenceTracker();
    const client = createFakeClient();
    const trackedClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        tracker.mark(`query:${text.slice(0, 24).replace(/\s+/g, " ").trim()}`);

        return client.query(text, values);
      }
    };
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        tracker.mark("appendAuditLogEntry");

        return undefined;
      }),
      assignmentDeliveryAssignmentFromRow: vi.fn((input: { row: Record<string, unknown>; tenantExternalKey: string }) => {
        tracker.mark("assignmentDeliveryAssignmentFromRow");

        return assignment({ tenantId: input.tenantExternalKey });
      }),
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        tracker.mark("authorizeWorkerSessionForRoute");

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
      })
    });
    const model = createSubmissionWriteModel(harness);

    await model.reviewAssignmentSubmissionInPostgres(
      baseInput({ createPostgresClient: () => trackedClient, requestBody: reviewInput(), submissionId: "submission_001" })
    );

    expect(tracker.sequence).toEqual([
      "query:BEGIN",
      "query:SELECT set_config('app.t",
      "authorizeWorkerSessionForRoute",
      "query:SELECT submissions.id::",
      "assignmentDeliveryAssignmentFromRow",
      "query:-- assignment_submissio",
      "query:SELECT COUNT(*)::int AS",
      "query:-- assignment_submissio",
      "appendAuditLogEntry",
      "query:COMMIT"
    ]);
  });
});

describe("updateAssignmentDeliveryInPostgres", () => {
  function deliveryInput(overrides: Partial<WorkerAssignmentDeliveryInput> = {}): WorkerAssignmentDeliveryInput {
    return {
      action: "publish",
      ...overrides
    };
  }

  it("runs RLS set_config as the first query", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await model.updateAssignmentDeliveryInPostgres(
      baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: deliveryInput() })
    );

    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with assignment.create before any mutating statement", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await model.updateAssignmentDeliveryInPostgres(
      baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: deliveryInput() })
    );

    expect(harness.authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "assignment.create" })
    );
    expect(harness.assertAssignmentDeliveryActorScope).toHaveBeenCalledTimes(1);
  });

  it("publishes an assignment", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    const result = await model.updateAssignmentDeliveryInPostgres(
      baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: deliveryInput() })
    );

    expect(result.deliveryStatus).toBe("delivered");
    expect(result.studentVisible).toBe(true);
    expect(harness.insertPolicyDecision).toHaveBeenCalledTimes(1);
  });

  it("closes an assignment", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    const result = await model.updateAssignmentDeliveryInPostgres(
      baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: deliveryInput({ action: "close" }) })
    );

    expect(result.deliveryStatus).toBe("closed");
    expect(result.studentVisible).toBe(false);
    expect(harness.insertPolicyDecision).not.toHaveBeenCalled();
  });

  it("sends a reminder without evaluating delivery policy", async () => {
    const client = createFakeClient();
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await model.updateAssignmentDeliveryInPostgres(
      baseInput({
        assignmentId: "assign_001",
        createPostgresClient: () => client,
        requestBody: deliveryInput({ action: "remind", note: "Please submit soon" })
      })
    );

    expect(harness.assignmentDeliveryPolicyDecision).not.toHaveBeenCalled();
    expect(harness.insertPolicyDecision).not.toHaveBeenCalled();
  });

  it("attaches the connected LMS integration when one exists", async () => {
    const client = createFakeClient({
      connectedLmsIntegrationRow: { external_key: "lms_001", provider_key: "canvas", status: "connected" }
    });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await model.updateAssignmentDeliveryInPostgres(
      baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: deliveryInput() })
    );

    expect(harness.assignmentDeliveryApplyAction).toHaveBeenCalledWith(
      expect.objectContaining({ connectedLmsIntegration: expect.objectContaining({ providerKey: "canvas" }) })
    );
  });

  it("rejects when the assignment is not found", async () => {
    const client = createFakeClient({ assignmentRow: null });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.updateAssignmentDeliveryInPostgres(
        baseInput({ assignmentId: "missing", createPostgresClient: () => client, requestBody: deliveryInput() })
      )
    ).rejects.toMatchObject({ code: "assignment_not_found", status: 404 });
  });

  it("rejects when the classroom is not found", async () => {
    const client = createFakeClient({ classroomRow: null });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.updateAssignmentDeliveryInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: deliveryInput() })
      )
    ).rejects.toMatchObject({ code: "classroom_not_found", status: 404 });
  });

  it("rejects when the actor is outside the classroom's scope", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      assertAssignmentDeliveryActorScope: vi.fn(() => {
        throw new TestAuthorizationError(403, "teacher_assignment_scope_denied");
      })
    });
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.updateAssignmentDeliveryInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: deliveryInput() })
      )
    ).rejects.toMatchObject({ code: "teacher_assignment_scope_denied", status: 403 });
  });

  it("rejects publishing when the policy decision requires approval, after rolling back the recorded decision", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      assignmentDeliveryPolicyDecision: vi.fn((input: { assignment: WorkerStudentAssignment; tenantExternalKey: string }) => ({
        action: "assignment.deliver" as const,
        actorId: userExternalKey,
        actorName: "Ada Lovelace",
        allowed: false,
        createdAt: now.toISOString(),
        effect: "require_approval" as const,
        entityId: input.assignment.id,
        entityType: "assignment",
        id: "policy_decision_delivery_002",
        reasons: ["Requires review."],
        requiresApproval: true,
        ruleIds: [],
        tenantId: input.tenantExternalKey
      }))
    });
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.updateAssignmentDeliveryInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: deliveryInput() })
      )
    ).rejects.toMatchObject({ code: "assignment_delivery_requires_approval", status: 409 });

    expect(harness.insertPolicyDecision).toHaveBeenCalledTimes(1);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(client.queries).not.toContainEqual(expect.objectContaining({ text: assignmentDeliveryUpdateSql }));
  });

  it("rejects publishing when the policy decision blocks delivery, after rolling back the recorded decision", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      assignmentDeliveryPolicyDecision: vi.fn((input: { assignment: WorkerStudentAssignment; tenantExternalKey: string }) => ({
        action: "assignment.deliver" as const,
        actorId: userExternalKey,
        actorName: "Ada Lovelace",
        allowed: false,
        createdAt: now.toISOString(),
        effect: "block" as const,
        entityId: input.assignment.id,
        entityType: "assignment",
        id: "policy_decision_delivery_003",
        reasons: ["Blocked."],
        requiresApproval: false,
        ruleIds: [],
        tenantId: input.tenantExternalKey
      }))
    });
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.updateAssignmentDeliveryInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: deliveryInput() })
      )
    ).rejects.toMatchObject({ code: "assignment_delivery_policy_denied", status: 409 });

    expect(harness.insertPolicyDecision).toHaveBeenCalledTimes(1);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(client.queries).not.toContainEqual(expect.objectContaining({ text: assignmentDeliveryUpdateSql }));
  });

  it("rejects publishing when the delivery readiness has blockers, after rolling back the recorded decision", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      assertAssignmentDeliveryActionAllowed: vi.fn(() => {
        throw new TestAuthorizationError(409, "assignment_delivery_not_ready");
      })
    });
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.updateAssignmentDeliveryInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: deliveryInput() })
      )
    ).rejects.toMatchObject({ code: "assignment_delivery_not_ready", status: 409 });

    expect(harness.insertPolicyDecision).toHaveBeenCalledTimes(1);
    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(client.queries).not.toContainEqual(expect.objectContaining({ text: assignmentDeliveryUpdateSql }));
  });

  it("rolls back when the assignment-for-update query throws", async () => {
    const client = createFakeClient({ throwOn: { assignmentQuery: true } });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.updateAssignmentDeliveryInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: deliveryInput() })
      )
    ).rejects.toThrow("assignment_query_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the classroom-for-update query throws", async () => {
    const client = createFakeClient({ throwOn: { classroomQuery: true } });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.updateAssignmentDeliveryInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: deliveryInput() })
      )
    ).rejects.toThrow("classroom_query_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the tenant security policy query throws", async () => {
    const client = createFakeClient({ throwOn: { tenantPolicyQuery: true } });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.updateAssignmentDeliveryInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: deliveryInput() })
      )
    ).rejects.toThrow("tenant_policy_query_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the connected LMS integration query throws", async () => {
    const client = createFakeClient({ throwOn: { connectedLmsQuery: true } });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.updateAssignmentDeliveryInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: deliveryInput() })
      )
    ).rejects.toThrow("connected_lms_query_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the policy decision insert throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      insertPolicyDecision: vi.fn(async () => {
        throw new Error("policy_decision_insert_failed");
      })
    });
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.updateAssignmentDeliveryInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: deliveryInput() })
      )
    ).rejects.toThrow("policy_decision_insert_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
    expect(client.queries).not.toContainEqual(expect.objectContaining({ text: assignmentDeliveryUpdateSql }));
  });

  it("rolls back when the assignment update throws", async () => {
    const client = createFakeClient({ assignmentDeliveryUpdateThrows: true });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.updateAssignmentDeliveryInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: deliveryInput() })
      )
    ).rejects.toThrow("assignment_delivery_update_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the assignment update returns no row", async () => {
    const client = createFakeClient({ assignmentDeliveryUpdateRow: null });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.updateAssignmentDeliveryInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: deliveryInput() })
      )
    ).rejects.toThrow("assignment_delivery_update_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("rolls back when the audit log append throws", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        throw new Error("audit_append_failed");
      })
    });
    const model = createSubmissionWriteModel(harness);

    await expect(
      model.updateAssignmentDeliveryInPostgres(
        baseInput({ assignmentId: "assign_001", createPostgresClient: () => client, requestBody: deliveryInput() })
      )
    ).rejects.toThrow("audit_append_failed");

    expect(client.queries.map((query) => query.text)).toContain("ROLLBACK");
  });

  it("never leaks the connection string in a thrown error", async () => {
    const client = createFakeClient({ assignmentRow: null });
    const harness = createHarness();
    const model = createSubmissionWriteModel(harness);

    try {
      await model.updateAssignmentDeliveryInPostgres(
        baseInput({
          assignmentId: "assign_001",
          connectionString: "postgres://user:super-secret-password@host/db",
          createPostgresClient: () => client,
          requestBody: deliveryInput()
        })
      );
      expect.unreachable("expected updateAssignmentDeliveryInPostgres to throw");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("runs statements and dependency calls in the exact expected order for publish", async () => {
    const tracker = createSequenceTracker();
    const client = createFakeClient();
    const trackedClient: PostgresClientLike & { queries: QueryCall[] } = {
      ...client,
      async query(text: string, values?: readonly unknown[]) {
        tracker.mark(`query:${text.slice(0, 24).replace(/\s+/g, " ").trim()}`);

        return client.query(text, values);
      }
    };
    const harness = createHarness({
      appendAuditLogEntry: vi.fn(async () => {
        tracker.mark("appendAuditLogEntry");

        return undefined;
      }),
      assertAssignmentDeliveryActionAllowed: vi.fn(() => {
        tracker.mark("assertAssignmentDeliveryActionAllowed");
      }),
      assertAssignmentDeliveryActorScope: vi.fn(() => {
        tracker.mark("assertAssignmentDeliveryActorScope");
      }),
      assignmentDeliveryApplyAction: vi.fn((input: { action: WorkerAssignmentDeliveryInput["action"]; assignment: WorkerStudentAssignment }) => {
        tracker.mark("assignmentDeliveryApplyAction");

        return assignment({
          ...input.assignment,
          deliveryReadiness: readiness({ status: "delivered", studentVisible: true }),
          deliveryStatus: "delivered",
          status: "assigned",
          studentVisible: true
        });
      }),
      assignmentDeliveryAssignmentFromRow: vi.fn((input: { row: Record<string, unknown>; tenantExternalKey: string }) => {
        tracker.mark("assignmentDeliveryAssignmentFromRow");

        return assignment({ tenantId: input.tenantExternalKey });
      }),
      assignmentDeliveryAuditMetadata: vi.fn(() => {
        tracker.mark("assignmentDeliveryAuditMetadata");

        return {};
      }),
      assignmentDeliveryPolicyDecision: vi.fn(
        (input: { assignment: WorkerStudentAssignment; authority: { userExternalKey: string; userName: string }; now: Date; tenantExternalKey: string }) => {
          tracker.mark("assignmentDeliveryPolicyDecision");

          return {
            action: "assignment.deliver" as const,
            actorId: input.authority.userExternalKey,
            actorName: input.authority.userName,
            allowed: true,
            createdAt: input.now.toISOString(),
            effect: "allow" as const,
            entityId: input.assignment.id,
            entityType: "assignment",
            id: "policy_decision_delivery_001",
            reasons: ["Policy check passed."],
            requiresApproval: false,
            ruleIds: [],
            tenantId: input.tenantExternalKey
          };
        }
      ),
      assignmentDeliverySettings: vi.fn(() => {
        tracker.mark("assignmentDeliverySettings");

        return {};
      }),
      authorizeWorkerSessionForRoute: vi.fn(async () => {
        tracker.mark("authorizeWorkerSessionForRoute");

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
      }),
      insertPolicyDecision: vi.fn(async () => {
        tracker.mark("insertPolicyDecision");

        return undefined;
      }),
      templateAssignmentClassroomFromRow: vi.fn(() => {
        tracker.mark("templateAssignmentClassroomFromRow");

        return classroom();
      }),
      templateAssignmentSecurityPolicy: vi.fn(() => {
        tracker.mark("templateAssignmentSecurityPolicy");

        return {
          allowStudentSelfAccess: true,
          requireApprovalBeforeSharing: false
        };
      })
    });
    const model = createSubmissionWriteModel(harness);

    await model.updateAssignmentDeliveryInPostgres(
      baseInput({ assignmentId: "assign_001", createPostgresClient: () => trackedClient, requestBody: deliveryInput() })
    );

    expect(tracker.sequence).toEqual([
      "query:BEGIN",
      "query:SELECT set_config('app.t",
      "authorizeWorkerSessionForRoute",
      "query:ASSIGNMENT_DELIVERY_ASSI",
      "assignmentDeliveryAssignmentFromRow",
      "query:TEMPLATE_ASSIGNMENT_CLAS",
      "templateAssignmentClassroomFromRow",
      "assertAssignmentDeliveryActorScope",
      "query:APPROVAL_SUBMISSION_TENA",
      "templateAssignmentSecurityPolicy",
      "query:TEMPLATE_ASSIGNMENT_CONN",
      "assignmentDeliveryPolicyDecision",
      "insertPolicyDecision",
      "assignmentDeliveryApplyAction",
      "assertAssignmentDeliveryActionAllowed",
      "assignmentDeliverySettings",
      "query:ASSIGNMENT_DELIVERY_UPDA",
      "assignmentDeliveryAuditMetadata",
      "appendAuditLogEntry",
      "query:COMMIT"
    ]);
  });
});
