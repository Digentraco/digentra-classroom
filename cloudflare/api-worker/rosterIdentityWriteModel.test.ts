import { describe, expect, it, vi } from "vitest";
import {
  createRosterIdentityWriteModel,
  type EnterpriseRole,
  type RosterIdentityWriteModelDependencies,
  type WorkerInvitationOrganizationUnit
} from "./rosterIdentityWriteModel";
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
    public readonly status: 404 | 409 | 503,
    public readonly code: string
  ) {
    super(code);
    this.name = "TestAuthorizationError";
  }
}

const now = new Date("2024-01-01T00:00:00.000Z");
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const tenantExternalKey = "tenant_northview";
const userUuid = "22222222-2222-2222-2222-222222222222";
const userExternalKey = "user_001";
const emailLockSql = "EMAIL_LOCK_SQL";
const organizationUnitForUpdateSql = "ORGANIZATION_UNIT_FOR_UPDATE_SQL";
const planUsageSql = "PLAN_USAGE_SQL";
const userRolesInsertSql = "USER_ROLES_INSERT_SQL";
const teacherSeatUserInsertSql = "TEACHER_SEAT_USER_INSERT_SQL";
const classroomCreateInsertSql = "CLASSROOM_CREATE_INSERT_SQL";
const studentUserInsertSql = "STUDENT_USER_INSERT_SQL";
const studentClassroomCountUpdateSql = "STUDENT_CLASSROOM_COUNT_UPDATE_SQL";

function organizationUnit(overrides: Partial<WorkerInvitationOrganizationUnit> = {}): WorkerInvitationOrganizationUnit {
  return {
    externalKey: "ou_001",
    name: "Northview High",
    status: "active",
    type: "school",
    uuid: "44444444-4444-4444-4444-444444444444",
    ...overrides
  };
}

type FakeClientOptions = {
  activeAssignmentsRow?: Record<string, unknown> | null;
  classroomInsertRow?: Record<string, unknown> | null;
  classroomTeacherRow?: Record<string, unknown> | null;
  classroomUpdateRow?: Record<string, unknown> | null;
  organizationUnitRow?: Record<string, unknown> | null;
  planUsageRow?: Record<string, unknown> | null;
  studentClassroomRow?: Record<string, unknown> | null;
  studentInsertRow?: Record<string, unknown> | null;
  teacherExistingRow?: Record<string, unknown> | null;
  teacherInsertRow?: Record<string, unknown> | null;
};

function createFakeClient(
  options: FakeClientOptions = {}
): PostgresClientLike & { queries: QueryCall[] } {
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

      if (text === emailLockSql) {
        return { rows: [] };
      }

      if (text === organizationUnitForUpdateSql) {
        return {
          rows: options.organizationUnitRow === undefined ? [] : options.organizationUnitRow ? [options.organizationUnitRow] : []
        };
      }

      if (text.includes("teacher_seat_existing_user")) {
        return {
          rows:
            options.teacherExistingRow === undefined
              ? []
              : options.teacherExistingRow
                ? [options.teacherExistingRow]
                : []
        };
      }

      if (text === planUsageSql) {
        return {
          rows: options.planUsageRow === undefined ? [{ payload: {} }] : options.planUsageRow ? [options.planUsageRow] : []
        };
      }

      if (text === teacherSeatUserInsertSql) {
        return {
          rows:
            options.teacherInsertRow === undefined
              ? [
                  {
                    email: values?.[4],
                    external_key: values?.[3],
                    metadata: values?.[6],
                    name: values?.[5],
                    status: "invited"
                  }
                ]
              : options.teacherInsertRow
                ? [options.teacherInsertRow]
                : []
        };
      }

      if (text === userRolesInsertSql) {
        return { rows: (values?.[4] as string[] | undefined)?.map((role) => ({ role })) ?? [] };
      }

      if (text.includes("classroom_create_teacher_for_update")) {
        return {
          rows:
            options.classroomTeacherRow === undefined
              ? [
                  {
                    organization_unit_external_key: "ou_001",
                    organization_unit_uuid: "44444444-4444-4444-4444-444444444444",
                    roles: ["teacher"],
                    teacher_external_key: "teacher_001",
                    teacher_name: "Ada Lovelace",
                    teacher_status: "active",
                    teacher_user_uuid: "33333333-3333-3333-3333-333333333333",
                    user_type: "staff"
                  }
                ]
              : options.classroomTeacherRow
                ? [options.classroomTeacherRow]
                : []
        };
      }

      if (text === classroomCreateInsertSql) {
        return {
          rows:
            options.classroomInsertRow === undefined
              ? [
                  {
                    external_key: values?.[4],
                    grade_level: values?.[6],
                    metadata: values?.[9],
                    name: values?.[5],
                    status: "active",
                    student_count: values?.[7],
                    subject_focus: values?.[8]
                  }
                ]
              : options.classroomInsertRow
                ? [options.classroomInsertRow]
                : []
        };
      }

      if (text.includes("student_create_classroom_for_update")) {
        return {
          rows:
            options.studentClassroomRow === undefined
              ? [
                  {
                    classroom_external_key: "class_001",
                    classroom_uuid: "55555555-5555-5555-5555-555555555555",
                    organization_unit_external_key: "ou_001",
                    organization_unit_uuid: "44444444-4444-4444-4444-444444444444",
                    status: "active",
                    student_count: 0
                  }
                ]
              : options.studentClassroomRow
                ? [options.studentClassroomRow]
                : []
        };
      }

      if (text.includes("student_create_active_assignments")) {
        return {
          rows:
            options.activeAssignmentsRow === undefined
              ? [{ active_assignments: 2 }]
              : options.activeAssignmentsRow
                ? [options.activeAssignmentsRow]
                : []
        };
      }

      if (text === studentUserInsertSql) {
        return {
          rows:
            options.studentInsertRow === undefined
              ? [
                  {
                    external_key: values?.[3],
                    metadata: values?.[5],
                    name: values?.[4],
                    status: "active"
                  }
                ]
              : options.studentInsertRow
                ? [options.studentInsertRow]
                : []
        };
      }

      if (text === studentClassroomCountUpdateSql) {
        return {
          rows:
            options.classroomUpdateRow === undefined
              ? [{ external_key: "class_001", student_count: 1 }]
              : options.classroomUpdateRow
                ? [options.classroomUpdateRow]
                : []
        };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  };
}

function createHarness(overrides: Partial<RosterIdentityWriteModelDependencies<TestConfig>> = {}) {
  const appendAuditLogEntry = vi.fn(async () => undefined);
  const assertOrganizationUnitAllowed = vi.fn(
    (input: { organizationUnit: WorkerInvitationOrganizationUnit | undefined }) => input.organizationUnit
  );
  const assertTeacherSeatCapacity = vi.fn();
  const authorizeWorkerSessionForRoute = vi.fn(async () => ({
    expiresAt: now.toISOString(),
    externalKey: "session_proof_001",
    roles: ["roster.manage"],
    userExternalKey,
    userName: "Ada Lovelace",
    userUuid
  }));
  const organizationUnitFromRow = vi.fn((row: unknown) => (row ? organizationUnit() : undefined));
  const isEnterpriseRole = (value: string): value is EnterpriseRole =>
    ["owner", "school_admin", "curriculum_lead", "teacher", "student", "reviewer"].includes(value);
  const planUsageFromRow = vi.fn(async () => ({
    organizationUsage: [
      {
        organizationUnitId: "ou_001",
        studentLimit: 500,
        studentsUsed: 10,
        teacherSeatLimit: 50,
        teacherSeatsUsed: 5
      }
    ],
    studentLimit: 5000,
    studentsUsed: 100,
    teacherSeatLimit: 500,
    teacherSeatsUsed: 50
  }));
  const requiredNonNegativeInteger = vi.fn((value: unknown, context: string) => {
    const parsed = Number(value);

    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new Error(`invalid_${context}`);
    }

    return Math.trunc(parsed);
  });
  const rowOptionalText = vi.fn((value: unknown) => (typeof value === "string" && value.length ? value : undefined));
  const rowText = vi.fn((value: unknown, authorityName: string) => {
    if (typeof value === "string" && value.length) {
      return value;
    }

    return `${authorityName}_fallback`;
  });
  const userRoleFromRow = vi.fn((row: unknown) => (row as { role: EnterpriseRole }).role);
  const dependencies: RosterIdentityWriteModelDependencies<TestConfig> = {
    appendAuditLogEntry,
    assertOrganizationUnitAllowed,
    assertTeacherSeatCapacity,
    authorizeWorkerSessionForRoute,
    classroomCreateInsertSql,
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    emailLockSql,
    generatedInvitedTeacherExternalKey: vi.fn((nowArg: Date) => `teacher_${nowArg.getTime()}_generated`),
    isEnterpriseRole,
    operationalRecordRowFromQueryRow: vi.fn((row: unknown) => row),
    organizationUnitForUpdateSql,
    organizationUnitFromRow,
    planUsageFromRow,
    planUsageSql,
    requiredNonNegativeInteger,
    requiredSessionProof: vi.fn(() => "session_proof_001"),
    rowOptionalText,
    rowText,
    serviceName: "digentra-classroom-api-test",
    studentClassroomCountUpdateSql,
    studentUserInsertSql,
    teacherSeatUserInsertSql,
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid),
    userRoleFromRow,
    userRolesInsertSql,
    ...overrides
  };

  return {
    appendAuditLogEntry,
    assertOrganizationUnitAllowed,
    assertTeacherSeatCapacity,
    authorizeWorkerSessionForRoute,
    dependencies,
    organizationUnitFromRow,
    requiredNonNegativeInteger,
    rowText,
    ...createRosterIdentityWriteModel(dependencies)
  };
}

function createTeacherInput(overrides: Record<string, unknown> = {}) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    request: new Request("https://worker.test/api/enterprise/teachers", { method: "POST" }),
    requestBody: {
      email: "teacher@northview.edu",
      name: "Ada Lovelace",
      roles: ["teacher"] as EnterpriseRole[]
    },
    requestId: "req_001",
    tenantExternalKey,
    ...overrides
  };
}

function createClassroomInput(overrides: Record<string, unknown> = {}) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    request: new Request("https://worker.test/api/enterprise/classrooms", { method: "POST" }),
    requestBody: {
      gradeLevel: "6",
      name: "Homeroom 6A",
      studentCount: 0,
      subjectFocus: ["math"],
      teacherId: "teacher_001"
    },
    requestId: "req_001",
    tenantExternalKey,
    ...overrides
  };
}

function createStudentInput(overrides: Record<string, unknown> = {}) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    request: new Request("https://worker.test/api/enterprise/students", { method: "POST" }),
    requestBody: {
      classroomId: "class_001",
      gradeLevel: "6",
      name: "Grace Hopper"
    },
    requestId: "req_001",
    tenantExternalKey,
    ...overrides
  };
}

describe("createTeacherSeatInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { createTeacherSeatInPostgres } = createHarness();

    await createTeacherSeatInPostgres({
      ...createTeacherInput(),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with roster.manage before acquiring the email lock", async () => {
    const client = createFakeClient();
    const { authorizeWorkerSessionForRoute, createTeacherSeatInPostgres } = createHarness();

    await createTeacherSeatInPostgres({
      ...createTeacherInput(),
      createPostgresClient: () => client
    });

    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "roster.manage", tenantUuid })
    );
    expect(client.queries[2]?.text).toBe(emailLockSql);
  });

  it("rejects with 409 when the email already exists", async () => {
    const client = createFakeClient({ teacherExistingRow: { external_key: "teacher_001" } });
    const { createTeacherSeatInPostgres } = createHarness();

    await expect(
      createTeacherSeatInPostgres({
        ...createTeacherInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "teacher_seat_email_exists", status: 409 });
  });

  it("rejects with 503 when plan usage is missing", async () => {
    const client = createFakeClient({ planUsageRow: null });
    const { createTeacherSeatInPostgres } = createHarness();

    await expect(
      createTeacherSeatInPostgres({
        ...createTeacherInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "plan_usage_authority_missing", status: 503 });
  });

  it("checks seat capacity with additionalSeats = 1", async () => {
    const client = createFakeClient();
    const { assertTeacherSeatCapacity, createTeacherSeatInPostgres } = createHarness();

    await createTeacherSeatInPostgres({
      ...createTeacherInput(),
      createPostgresClient: () => client
    });

    expect(assertTeacherSeatCapacity).toHaveBeenCalledWith(
      expect.objectContaining({ additionalSeats: 1 })
    );
  });

  it("rejects with 409 when the persisted roles do not match the requested roles", async () => {
    const client = createFakeClient();
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === userRolesInsertSql) {
        return { rows: [{ role: "student" }] };
      }

      return createFakeClient().query(text, values);
    };
    const { createTeacherSeatInPostgres } = createHarness();

    await expect(
      createTeacherSeatInPostgres({
        ...createTeacherInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "teacher_seat_roles_not_persisted", status: 409 });
  });

  it("rejects with 409 when the staff upsert does not return a matching invited row", async () => {
    const client = createFakeClient({ teacherInsertRow: { external_key: "wrong_key", status: "invited" } });
    const { createTeacherSeatInPostgres } = createHarness();

    await expect(
      createTeacherSeatInPostgres({
        ...createTeacherInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "teacher_seat_not_persisted", status: 409 });
  });

  it("rejects with 409 when the persisted metadata's resourcesCreated is not a real number (regression: string/null must not coerce to a valid metric)", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === teacherSeatUserInsertSql) {
        const result = await innerQuery(text, values);
        const row = result.rows[0] as Record<string, unknown> | undefined;

        if (!row) {
          return result;
        }

        return {
          rows: [
            {
              ...row,
              metadata: {
                ...(row.metadata as Record<string, unknown>),
                resourcesCreated: null
              }
            }
          ]
        };
      }

      return innerQuery(text, values);
    };
    const { createTeacherSeatInPostgres } = createHarness();

    await expect(
      createTeacherSeatInPostgres({
        ...createTeacherInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "teacher_seat_not_persisted", status: 409 });
  });

  it("records a teacher.invited audit entry and returns the persisted teacher seat on success", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, createTeacherSeatInPostgres } = createHarness();

    const result = await createTeacherSeatInPostgres({
      ...createTeacherInput(),
      createPostgresClient: () => client
    });

    expect(result.email).toBe("teacher@northview.edu");
    expect(result.status).toBe("invited");
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "teacher.invited", entityType: "teacher" })
    );
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ planUsageRow: null });
    const { createTeacherSeatInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await createTeacherSeatInPostgres({
        ...createTeacherInput({ connectionString: secretConnectionString }),
        createPostgresClient: () => client
      });
      throw new Error("expected createTeacherSeatInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("rolls back the transaction when the teacher seat insert throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === teacherSeatUserInsertSql) {
        client.queries.push({ text, values });
        throw new Error("teacher_insert_failed");
      }

      return innerQuery(text, values);
    };
    const { createTeacherSeatInPostgres } = createHarness();

    await expect(
      createTeacherSeatInPostgres({
        ...createTeacherInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("teacher_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the roles insert throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === userRolesInsertSql) {
        client.queries.push({ text, values });
        throw new Error("roles_insert_failed");
      }

      return innerQuery(text, values);
    };
    const { createTeacherSeatInPostgres } = createHarness();

    await expect(
      createTeacherSeatInPostgres({
        ...createTeacherInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("roles_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the teacher.invited audit entry throws", async () => {
    const client = createFakeClient();
    const { createTeacherSeatInPostgres, dependencies } = createHarness();
    (dependencies.appendAuditLogEntry as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("audit_append_failed")
    );

    await expect(
      createTeacherSeatInPostgres({
        ...createTeacherInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });
});

describe("createClassroomInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { createClassroomInPostgres } = createHarness();

    await createClassroomInPostgres({
      ...createClassroomInput(),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
  });

  it("rejects with 404 when the teacher is not found", async () => {
    const client = createFakeClient({ classroomTeacherRow: null });
    const { createClassroomInPostgres } = createHarness();

    await expect(
      createClassroomInPostgres({
        ...createClassroomInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "teacher_seat_not_found", status: 404 });
  });

  it("rejects with 409 when the teacher does not have the teacher role", async () => {
    const client = createFakeClient({
      classroomTeacherRow: {
        roles: ["student"],
        teacher_external_key: "teacher_001",
        teacher_name: "Ada Lovelace",
        teacher_status: "active",
        teacher_user_uuid: "33333333-3333-3333-3333-333333333333",
        user_type: "staff"
      }
    });
    const { createClassroomInPostgres } = createHarness();

    await expect(
      createClassroomInPostgres({
        ...createClassroomInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "classroom_teacher_not_assignable", status: 409 });
  });

  it("rejects with 409 when the teacher is deprovisioned", async () => {
    const client = createFakeClient({
      classroomTeacherRow: {
        roles: ["teacher"],
        teacher_external_key: "teacher_001",
        teacher_name: "Ada Lovelace",
        teacher_status: "deprovisioned",
        teacher_user_uuid: "33333333-3333-3333-3333-333333333333",
        user_type: "staff"
      }
    });
    const { createClassroomInPostgres } = createHarness();

    await expect(
      createClassroomInPostgres({
        ...createClassroomInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "classroom_teacher_not_assignable", status: 409 });
  });

  it("records a classroom.created audit entry and returns the persisted classroom on success", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, createClassroomInPostgres } = createHarness();

    const result = await createClassroomInPostgres({
      ...createClassroomInput(),
      createPostgresClient: () => client
    });

    expect(result.teacherId).toBe("teacher_001");
    expect(result.name).toBe("Homeroom 6A");
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "classroom.created", entityType: "classroom" })
    );
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ classroomTeacherRow: null });
    const { createClassroomInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await createClassroomInPostgres({
        ...createClassroomInput({ connectionString: secretConnectionString }),
        createPostgresClient: () => client
      });
      throw new Error("expected createClassroomInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("rolls back the transaction when the classroom insert throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === classroomCreateInsertSql) {
        client.queries.push({ text, values });
        throw new Error("classroom_insert_failed");
      }

      return innerQuery(text, values);
    };
    const { createClassroomInPostgres } = createHarness();

    await expect(
      createClassroomInPostgres({
        ...createClassroomInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("classroom_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the classroom.created audit entry throws", async () => {
    const client = createFakeClient();
    const { createClassroomInPostgres, dependencies } = createHarness();
    (dependencies.appendAuditLogEntry as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("audit_append_failed")
    );

    await expect(
      createClassroomInPostgres({
        ...createClassroomInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });
});

describe("createStudentInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { createStudentInPostgres } = createHarness();

    await createStudentInPostgres({
      ...createStudentInput(),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
  });

  it("rejects with 404 when the classroom is not found", async () => {
    const client = createFakeClient({ studentClassroomRow: null });
    const { createStudentInPostgres } = createHarness();

    await expect(
      createStudentInPostgres({
        ...createStudentInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "classroom_not_found", status: 404 });
  });

  it("rejects with 409 when the classroom is archived", async () => {
    const client = createFakeClient({
      studentClassroomRow: {
        classroom_external_key: "class_001",
        classroom_uuid: "55555555-5555-5555-5555-555555555555",
        status: "archived",
        student_count: 0
      }
    });
    const { createStudentInPostgres } = createHarness();

    await expect(
      createStudentInPostgres({
        ...createStudentInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "classroom_archived", status: 409 });
  });

  it("rejects with 409 when the requested organization unit conflicts with the classroom's", async () => {
    const client = createFakeClient({
      studentClassroomRow: {
        classroom_external_key: "class_001",
        classroom_uuid: "55555555-5555-5555-5555-555555555555",
        organization_unit_external_key: "ou_001",
        status: "active",
        student_count: 0
      }
    });
    const { createStudentInPostgres } = createHarness();

    await expect(
      createStudentInPostgres({
        ...createStudentInput({
          requestBody: { classroomId: "class_001", gradeLevel: "6", name: "Grace Hopper", organizationUnitId: "ou_999" }
        }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "student_classroom_organization_mismatch", status: 409 });
  });

  it("rejects with 503 when plan usage is missing", async () => {
    const client = createFakeClient({ planUsageRow: null });
    const { createStudentInPostgres } = createHarness();

    await expect(
      createStudentInPostgres({
        ...createStudentInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "plan_usage_authority_missing", status: 503 });
  });

  it("rejects with 409 when the student limit is reached", async () => {
    const client = createFakeClient();
    const harness = createHarness({
      planUsageFromRow: vi.fn(async () => ({
        organizationUsage: [],
        studentLimit: 1,
        studentsUsed: 1,
        teacherSeatLimit: 500,
        teacherSeatsUsed: 50
      }))
    });

    await expect(
      harness.createStudentInPostgres({
        ...createStudentInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "student_limit_reached", status: 409 });
  });

  it("rejects with 409 when the classroom student count is not persisted correctly", async () => {
    const client = createFakeClient({ classroomUpdateRow: { external_key: "class_001", student_count: 5 } });
    const { createStudentInPostgres } = createHarness();

    await expect(
      createStudentInPostgres({
        ...createStudentInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "student_classroom_count_not_persisted", status: 409 });
  });

  it("records a student.created audit entry and returns the persisted student on success", async () => {
    const client = createFakeClient();
    const { appendAuditLogEntry, createStudentInPostgres } = createHarness();

    const result = await createStudentInPostgres({
      ...createStudentInput(),
      createPostgresClient: () => client
    });

    expect(result.classroomId).toBe("class_001");
    expect(result.status).toBe("active");
    expect(appendAuditLogEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: "student.created", entityType: "student" })
    );
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ studentClassroomRow: null });
    const { createStudentInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await createStudentInPostgres({
        ...createStudentInput({ connectionString: secretConnectionString }),
        createPostgresClient: () => client
      });
      throw new Error("expected createStudentInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("rolls back the transaction when the student insert throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === studentUserInsertSql) {
        client.queries.push({ text, values });
        throw new Error("student_insert_failed");
      }

      return innerQuery(text, values);
    };
    const { createStudentInPostgres } = createHarness();

    await expect(
      createStudentInPostgres({
        ...createStudentInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("student_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the roles insert throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === userRolesInsertSql) {
        client.queries.push({ text, values });
        throw new Error("roles_insert_failed");
      }

      return innerQuery(text, values);
    };
    const { createStudentInPostgres } = createHarness();

    await expect(
      createStudentInPostgres({
        ...createStudentInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("roles_insert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the classroom count update query throws", async () => {
    const client = createFakeClient();
    const innerQuery = client.query.bind(client);
    client.query = async (text: string, values?: readonly unknown[]) => {
      if (text === studentClassroomCountUpdateSql) {
        client.queries.push({ text, values });
        throw new Error("classroom_update_failed");
      }

      return innerQuery(text, values);
    };
    const { createStudentInPostgres } = createHarness();

    await expect(
      createStudentInPostgres({
        ...createStudentInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("classroom_update_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when appending the student.created audit entry throws", async () => {
    const client = createFakeClient();
    const { createStudentInPostgres, dependencies } = createHarness();
    (dependencies.appendAuditLogEntry as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("audit_append_failed")
    );

    await expect(
      createStudentInPostgres({
        ...createStudentInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("audit_append_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });
});

describe("createRosterIdentityWriteModel", () => {
  it("builds the write model purely from injected dependencies with no external module state", () => {
    const dependencies: RosterIdentityWriteModelDependencies<TestConfig> = {
      appendAuditLogEntry: vi.fn(),
      assertOrganizationUnitAllowed: vi.fn(),
      assertTeacherSeatCapacity: vi.fn(),
      authorizeWorkerSessionForRoute: vi.fn(),
      classroomCreateInsertSql,
      createAuthorizationError: (status, code) => new TestAuthorizationError(status, code),
      emailLockSql,
      generatedInvitedTeacherExternalKey: vi.fn(),
      isEnterpriseRole: (value: string): value is EnterpriseRole => value === "teacher",
      operationalRecordRowFromQueryRow: vi.fn(),
      organizationUnitForUpdateSql,
      organizationUnitFromRow: vi.fn(),
      planUsageFromRow: vi.fn(),
      planUsageSql,
      requiredNonNegativeInteger: vi.fn(),
      requiredSessionProof: vi.fn(),
      rowOptionalText: vi.fn(),
      rowText: vi.fn(),
      serviceName: "isolated-test-service",
      studentClassroomCountUpdateSql,
      studentUserInsertSql,
      teacherSeatUserInsertSql,
      tenantExternalKeyToUuid: vi.fn(),
      userRoleFromRow: vi.fn(),
      userRolesInsertSql
    };

    expect(() => createRosterIdentityWriteModel(dependencies)).not.toThrow();
  });
});
