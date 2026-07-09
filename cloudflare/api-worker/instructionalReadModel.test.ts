import { describe, expect, it, vi } from "vitest";
import type { QueryResultRow } from "pg";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";
import {
  createInstructionalReadModel,
  curriculumCoverageAssignmentsReadModelSql,
  curriculumCoverageCurriculumStandardsReadModelSql,
  curriculumCoverageSubmissionRubricScoresReadModelSql,
  progressAnalyticsAssignmentsReadModelSql,
  progressAnalyticsClassroomsReadModelSql,
  progressAnalyticsCurriculumStandardsReadModelSql,
  progressAnalyticsStudentsReadModelSql,
  progressAnalyticsSubmissionsReadModelSql,
  studentAssignmentsReadModelSql,
  studentAssignmentsStudentReadModelSql,
  templateLineageAssignmentsReadModelSql,
  templateLineageAuditReadModelSql,
  templateLineageTemplateReadModelSql
} from "./instructionalReadModel";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
};

type TestAuthority = {
  externalKey: string;
  roles: string[];
  userExternalKey: string;
  userName: string;
  userUuid: string;
};

const tenantExternalKey = "tenant_northview";
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const connectionString = "postgres://user:secret@db.example/digentra";
const now = new Date("2026-07-09T18:00:00.000Z");
const generatedAt = new Date("2026-07-09T18:05:00.000Z");

const sql = {
  aiSafetyEvaluationsReadModelSql: "ai_safety_evaluations_read_model",
  curriculumCoverageAssignmentsReadModelSql,
  curriculumCoverageCurriculumStandardsReadModelSql,
  curriculumCoverageSubmissionRubricScoresReadModelSql,
  launchOperationsPolicyReadModelSql: "launch_operations_policy_read_model",
  progressAnalyticsAssignmentsReadModelSql,
  progressAnalyticsClassroomsReadModelSql,
  progressAnalyticsCurriculumStandardsReadModelSql,
  progressAnalyticsStudentsReadModelSql,
  progressAnalyticsSubmissionsReadModelSql,
  riskRegisterOperationalReadModelSql: "risk_register_operational_read_model",
  riskRegisterTenantProfileSql: "risk_register_tenant_profile",
  studentAssignmentsReadModelSql,
  studentAssignmentsStudentReadModelSql,
  templateLineageAssignmentsReadModelSql,
  templateLineageAuditReadModelSql,
  templateLineageTemplateReadModelSql
};

function request(path = "/api/enterprise/progress-analytics") {
  return new Request(`https://api.digentra.example${path}`, {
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

function authorizationError(status: number, code: string) {
  return Object.assign(new Error(code), {
    code,
    status
  });
}

function createModel(options: FakeClientOptions = {}) {
  const events: string[] = [];
  const client = createFakeClient(events, options);
  const authority: TestAuthority = {
    externalKey: "session_admin",
    roles: ["district_admin"],
    userExternalKey: "user_admin",
    userName: "Admin User",
    userUuid: "22222222-2222-2222-2222-222222222222"
  };
  const dependencies = {
    ...sql,
    aiSafetyEvaluationFromRow: vi.fn((row: QueryResultRow, tenantId: string) => ({
      evaluation: row,
      tenantId
    })),
    aiSafetyEvaluationRowFromQueryRow: vi.fn((row: QueryResultRow) => ({
      aiSafetyRow: row
    })),
    appendAuditLogEntry: vi.fn(async (input: { action: string }) => {
      events.push(`audit:${input.action}`);
      return { id: "audit_student_assignments" };
    }),
    assertStudentAssignmentScope: vi.fn(() => {
      events.push("assert-student-scope");
    }),
    authorizeWorkerSessionForAnyRoute: vi.fn(
      async ({ permissions }: { permissions: readonly string[] }) => {
        events.push(`authorize-any:${permissions.join(",")}`);
        return authority;
      }
    ),
    authorizeWorkerSessionForRoute: vi.fn(async ({ permission }: { permission: string }) => {
      events.push(`authorize:${permission}`);
      return authority;
    }),
    buildWorkerCurriculumCoverageReport: vi.fn((input: unknown) => ({
      curriculumCoverageInput: input
    })),
    buildWorkerProgressAnalytics: vi.fn((input: unknown) => ({
      progressAnalyticsInput: input
    })),
    buildWorkerRiskRegister: vi.fn(async (input: unknown) => ({
      riskRegisterInput: input
    })),
    buildWorkerTemplateLineageReport: vi.fn((input: unknown) => ({
      templateLineageInput: input
    })),
    createAuthorizationError: vi.fn(authorizationError),
    curriculumCoverageAssignmentStandardIdsFromRow: vi.fn((row: QueryResultRow) => [
      String(row.standard_id)
    ]),
    curriculumCoverageRubricScoresFromRow: vi.fn((row: QueryResultRow) => ({
      assignmentId: String(row.assignment_external_key),
      scores: [Number(row.score)]
    })),
    curriculumStandardFromRow: vi.fn(async (row: QueryResultRow, tenantId: string) => ({
      standard: row,
      tenantId
    })),
    launchOperationsPolicyFromRow: vi.fn((row: QueryResultRow | undefined) => ({
      policy: row ?? null
    })),
    progressAssignmentFromRow: vi.fn((row: QueryResultRow, tenantId: string) => ({
      assignment: row,
      tenantId
    })),
    progressClassroomFromRow: vi.fn((row: QueryResultRow) => ({ classroom: row })),
    progressStudentFromRow: vi.fn((row: QueryResultRow) => ({ student: row })),
    progressSubmissionFromRow: vi.fn((row: QueryResultRow) => ({ submission: row })),
    requiredSessionProof: vi.fn(() => "session-proof"),
    riskRegisterOperationalRecordTypes: ["risk", "policy_violation"] as const,
    riskRegisterTenantProfileFromRow: vi.fn(
      (row: QueryResultRow | undefined, tenantId: string) => ({
        tenantId,
        tenantProfile: row ?? null
      })
    ),
    riskRegisterVerifiedOperationalRows: vi.fn(
      async (rows: QueryResultRow[], tenantId: string) =>
        rows.map((row) => ({
          ...row,
          tenantId
        }))
    ),
    serviceName: "digentra-classroom-api",
    studentAssignmentFromRow: vi.fn(
      (row: QueryResultRow, input: { classroomId: string; tenantExternalKey: string }) => ({
        assignment: row,
        ...input
      })
    ),
    studentRowFromQueryRow: vi.fn((row: QueryResultRow) => ({
      classroom_external_key:
        typeof row.classroom_external_key === "string" ? row.classroom_external_key : null,
      organization_unit_external_key:
        typeof row.organization_unit_external_key === "string"
          ? row.organization_unit_external_key
          : null,
      status: typeof row.status === "string" ? row.status : null,
      student_external_key:
        typeof row.student_external_key === "string" ? row.student_external_key : null,
      teacher_external_key:
        typeof row.teacher_external_key === "string" ? row.teacher_external_key : null
    })),
    templateLineageTemplateFromRow: vi.fn((row: QueryResultRow, tenantId: string) => ({
      template: row,
      tenantId
    })),
    templateVisibleToAuthority: vi.fn(() => true),
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid)
  };
  const model = createInstructionalReadModel(dependencies);
  const baseInput = {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" } satisfies TestConfig,
    connectionString,
    createPostgresClient: vi.fn(() => client),
    now,
    request: request(),
    tenantExternalKey
  };

  return { authority, client, dependencies, events, model, baseInput };
}

describe("instructionalReadModel", () => {
  it("reads curriculum coverage with tenant RLS before analytics authorization", async () => {
    const { dependencies, events, model, baseInput } = createModel({
      rows: {
        curriculumCoverageAssignmentsReadModelSql: [{ standard_id: "standard_math" }],
        curriculumCoverageCurriculumStandardsReadModelSql: [{ external_key: "standard_math" }],
        curriculumCoverageSubmissionRubricScoresReadModelSql: [
          { assignment_external_key: "assignment_1", score: 4 }
        ]
      }
    });

    await model.readCurriculumCoverageFromPostgres({ ...baseInput, generatedAt });

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:analytics.read",
      "query:curriculumCoverageAssignmentsReadModelSql",
      "query:curriculumCoverageSubmissionRubricScoresReadModelSql",
      "query:curriculumCoverageCurriculumStandardsReadModelSql",
      "query:COMMIT",
      "end"
    ]);
    expect(dependencies.buildWorkerCurriculumCoverageReport).toHaveBeenCalledWith({
      assignmentStandardIds: [["standard_math"]],
      generatedAt: generatedAt.toISOString(),
      standards: [
        {
          standard: { external_key: "standard_math" },
          tenantId: tenantExternalKey
        }
      ],
      submissionRubricScores: [{ assignmentId: "assignment_1", scores: [4] }],
      tenantExternalKey
    });
  });

  it("reads the risk register through the bounded operational record set", async () => {
    const { client, dependencies, events, model, baseInput } = createModel({
      rows: {
        aiSafetyEvaluationsReadModelSql: [{ external_key: "evaluation_1" }],
        launchOperationsPolicyReadModelSql: [{ external_key: "policy_1" }],
        riskRegisterOperationalReadModelSql: [{ external_key: "risk_1" }],
        riskRegisterTenantProfileSql: [{ external_key: tenantExternalKey }]
      }
    });

    await model.readRiskRegisterFromPostgres({ ...baseInput, generatedAt });

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:analytics.read",
      "query:riskRegisterTenantProfileSql",
      "query:launchOperationsPolicyReadModelSql",
      "query:riskRegisterOperationalReadModelSql",
      "query:aiSafetyEvaluationsReadModelSql",
      "query:COMMIT",
      "end"
    ]);
    expect(
      client.queries.find((query) => query.text === sql.riskRegisterOperationalReadModelSql)?.values
    ).toEqual([tenantUuid, ["risk", "policy_violation"]]);
    expect(dependencies.buildWorkerRiskRegister).toHaveBeenCalledOnce();
  });

  it("reads progress analytics with all tenant-scoped projections in order", async () => {
    const { dependencies, events, model, baseInput } = createModel({
      rows: {
        progressAnalyticsAssignmentsReadModelSql: [{ external_key: "assignment_1" }],
        progressAnalyticsClassroomsReadModelSql: [{ classroom_external_key: "classroom_1" }],
        curriculumCoverageCurriculumStandardsReadModelSql: [{ external_key: "standard_1" }],
        progressAnalyticsStudentsReadModelSql: [{ student_external_key: "student_1" }],
        progressAnalyticsSubmissionsReadModelSql: [{ assignment_external_key: "assignment_1" }]
      }
    });

    await model.readProgressAnalyticsFromPostgres({ ...baseInput, generatedAt });

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:analytics.read",
      "query:progressAnalyticsClassroomsReadModelSql",
      "query:progressAnalyticsStudentsReadModelSql",
      "query:progressAnalyticsAssignmentsReadModelSql",
      "query:progressAnalyticsSubmissionsReadModelSql",
      "query:curriculumCoverageCurriculumStandardsReadModelSql",
      "query:COMMIT",
      "end"
    ]);
    expect(dependencies.buildWorkerProgressAnalytics).toHaveBeenCalledWith(
      expect.objectContaining({
        generatedAt: generatedAt.toISOString(),
        tenantExternalKey
      })
    );
  });

  it("enforces student object scope and appends the read audit entry", async () => {
    const { authority, dependencies, events, model, baseInput } = createModel({
      rows: {
        studentAssignmentsReadModelSql: [{ external_key: "assignment_1" }],
        studentAssignmentsStudentReadModelSql: [
          {
            classroom_external_key: "classroom_1",
            organization_unit_external_key: "org_1",
            status: "active",
            student_external_key: "student_1",
            teacher_external_key: "teacher_1"
          }
        ]
      }
    });

    await model.readStudentAssignmentsFromPostgres({
      ...baseInput,
      request: request("/api/enterprise/students/student_1/assignments"),
      requestId: "req_student_assignments",
      studentId: "student_1"
    });

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize-any:student.access,assignment.review",
      "query:studentAssignmentsStudentReadModelSql",
      "assert-student-scope",
      "query:studentAssignmentsReadModelSql",
      "audit:student.assignments.read",
      "query:COMMIT",
      "end"
    ]);
    expect(dependencies.assertStudentAssignmentScope).toHaveBeenCalledWith({
      authority,
      student: expect.objectContaining({ student_external_key: "student_1" }),
      studentId: "student_1"
    });
    expect(dependencies.appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "student.assignments.read",
        authority,
        entityId: "student_1",
        entityType: "student",
        metadata: {
          assignmentCount: 1,
          classroomId: "classroom_1",
          organizationUnitId: "org_1",
          sessionId: "session_admin"
        },
        requestId: "req_student_assignments",
        tenantExternalKey,
        tenantUuid
      })
    );
  });

  it("fails closed when the requested student does not exist", async () => {
    const { dependencies, events, model, baseInput } = createModel();

    await expect(
      model.readStudentAssignmentsFromPostgres({
        ...baseInput,
        requestId: "req_missing_student",
        studentId: "student_missing"
      })
    ).rejects.toMatchObject({ code: "student_not_found", status: 404 });

    expect(dependencies.createAuthorizationError).toHaveBeenCalledWith(404, "student_not_found");
    expect(events).toContain("query:ROLLBACK");
    expect(dependencies.appendAuditLogEntry).not.toHaveBeenCalled();
  });

  it.each([
    {
      classroomId: "classroom_1",
      code: "student_account_inactive",
      expectedStatus: 403,
      studentStatus: "suspended"
    },
    {
      classroomId: null,
      code: "student_classroom_reference_invalid",
      expectedStatus: 503,
      studentStatus: "active"
    }
  ])("fails closed with $code", async ({ classroomId, code, expectedStatus, studentStatus }) => {
    const { dependencies, events, model, baseInput } = createModel({
      rows: {
        studentAssignmentsStudentReadModelSql: [
          {
            classroom_external_key: classroomId,
            organization_unit_external_key: "org_1",
            status: studentStatus,
            student_external_key: "student_1"
          }
        ]
      }
    });

    await expect(
      model.readStudentAssignmentsFromPostgres({
        ...baseInput,
        requestId: `req_${code}`,
        studentId: "student_1"
      })
    ).rejects.toMatchObject({ code, status: expectedStatus });

    expect(dependencies.createAuthorizationError).toHaveBeenCalledWith(expectedStatus, code);
    expect(events).toContain("query:ROLLBACK");
    expect(events).not.toContain("assert-student-scope");
    expect(events).not.toContain("query:studentAssignmentsReadModelSql");
    expect(dependencies.appendAuditLogEntry).not.toHaveBeenCalled();
  });

  it("fails closed when the requested template does not exist", async () => {
    const { dependencies, events, model, baseInput } = createModel();

    await expect(
      model.readTemplateLineageFromPostgres({
        ...baseInput,
        generatedAt: generatedAt.toISOString(),
        templateId: "template_missing"
      })
    ).rejects.toMatchObject({ code: "template_not_found", status: 404 });

    expect(dependencies.createAuthorizationError).toHaveBeenCalledWith(404, "template_not_found");
    expect(events).toContain("query:ROLLBACK");
    expect(dependencies.templateVisibleToAuthority).not.toHaveBeenCalled();
  });

  it("reads visible template lineage after enterprise.read authorization", async () => {
    const { dependencies, events, model, baseInput } = createModel({
      rows: {
        templateLineageAssignmentsReadModelSql: [{ external_key: "assignment_1" }],
        templateLineageAuditReadModelSql: [{ assignment_id: "assignment_1" }],
        templateLineageTemplateReadModelSql: [{ external_key: "template_1" }]
      }
    });

    await model.readTemplateLineageFromPostgres({
      ...baseInput,
      generatedAt: generatedAt.toISOString(),
      templateId: "template_1"
    });

    expect(events).toEqual([
      "connect",
      "query:BEGIN",
      "query:set_config",
      "authorize:enterprise.read",
      "query:templateLineageTemplateReadModelSql",
      "query:templateLineageAuditReadModelSql",
      "query:templateLineageAssignmentsReadModelSql",
      "query:COMMIT",
      "end"
    ]);
    expect(dependencies.templateVisibleToAuthority).toHaveBeenCalledOnce();
    expect(dependencies.buildWorkerTemplateLineageReport).toHaveBeenCalledWith(
      expect.objectContaining({
        generatedAt: generatedAt.toISOString(),
        tenantExternalKey
      })
    );
  });

  it("rolls back when template visibility is denied", async () => {
    const { dependencies, events, model, baseInput } = createModel({
      rows: {
        templateLineageTemplateReadModelSql: [{ external_key: "template_private" }]
      }
    });
    dependencies.templateVisibleToAuthority.mockReturnValue(false);

    await expect(
      model.readTemplateLineageFromPostgres({
        ...baseInput,
        generatedAt: generatedAt.toISOString(),
        templateId: "template_private"
      })
    ).rejects.toMatchObject({ code: "template_not_visible", status: 403 });

    expect(events).toContain("query:ROLLBACK");
    expect(events).not.toContain("query:templateLineageAuditReadModelSql");
    expect(events).not.toContain("query:templateLineageAssignmentsReadModelSql");
  });

  it("redacts rollback failures while preserving the underlying read error", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { events, model, baseInput } = createModel({
      failOnKind: "progressAnalyticsAssignmentsReadModelSql",
      failRollback: true
    });

    try {
      await expect(
        model.readProgressAnalyticsFromPostgres({ ...baseInput, generatedAt })
      ).rejects.toThrow(connectionString);

      expect(events).toContain("query:ROLLBACK");
      expect(events.at(-1)).toBe("end");
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "progress_analytics_read_model_rollback_failed",
          errorType: "Error",
          service: "digentra-classroom-api"
        })
      );
      expect(consoleError.mock.calls.flat().join(" ")).not.toContain(connectionString);
    } finally {
      consoleError.mockRestore();
    }
  });
});
