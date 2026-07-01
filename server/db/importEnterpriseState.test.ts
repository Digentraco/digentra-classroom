import type { PoolClient } from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createInitialEnterpriseRepositoryState } from "../enterprise/enterpriseRepositoryStateNormalization";
import type { EnterpriseStateFile } from "../enterprise/enterpriseStateTypes";
import {
  collectSnapshotImportActiveDatabaseIds,
  enterpriseImportJsonForPostgres,
  importEnterpriseStateFile,
  pruneRowsMissingFromFullSnapshotImport,
  validateEnterpriseStateImportInput
} from "./importEnterpriseState";

const importBehaviorHarness = vi.hoisted(() => {
  const queries: { sql: string; values: unknown[] }[] = [];
  const transactionClients: unknown[] = [];
  const client = {
    query: vi.fn(async (sql: string, values: unknown[] = []) => {
      queries.push({ sql, values });
      return { rowCount: 0, rows: [] };
    })
  };

  return {
    clearMirrorFailures: vi.fn(async () => undefined),
    client,
    getPostgresPool: vi.fn(() => ({ pool: "mock" })),
    migrateToLatest: vi.fn(async () => undefined),
    mirrorIdentity: vi.fn(async () => undefined),
    queries,
    readEnterpriseStateFromDisk: vi.fn(async () => {
      if (!importBehaviorHarness.stateForImport) {
        throw new Error("Test did not provide import state.");
      }

      return { state: importBehaviorHarness.stateForImport };
    }),
    reset: () => {
      queries.length = 0;
      transactionClients.length = 0;
      client.query.mockClear();
      importBehaviorHarness.clearMirrorFailures.mockClear();
      importBehaviorHarness.getPostgresPool.mockClear();
      importBehaviorHarness.migrateToLatest.mockClear();
      importBehaviorHarness.mirrorIdentity.mockClear();
      importBehaviorHarness.readEnterpriseStateFromDisk.mockClear();
      importBehaviorHarness.syncOperational.mockClear();
      importBehaviorHarness.withPostgresTransaction.mockClear();
      importBehaviorHarness.stateForImport = undefined;
    },
    stateForImport: undefined as EnterpriseStateFile | undefined,
    syncOperational: vi.fn(async () => undefined),
    transactionClients,
    withPostgresTransaction: vi.fn(
      async (callback: (client: unknown) => Promise<unknown> | unknown) => {
        transactionClients.push(client);
        return callback(client);
      }
    )
  };
});

vi.mock("./migrate", () => ({
  migrateToLatest: importBehaviorHarness.migrateToLatest
}));

vi.mock("./pool", () => ({
  closePostgresPool: vi.fn(async () => undefined),
  getPostgresPool: importBehaviorHarness.getPostgresPool,
  withPostgresTransaction: importBehaviorHarness.withPostgresTransaction
}));

vi.mock("../enterprise/enterprisePostgresIdentityWrites", () => ({
  mirrorEnterpriseIdentityStateToPostgres: importBehaviorHarness.mirrorIdentity
}));

vi.mock("../enterprise/enterprisePostgresMirrorDivergence", () => ({
  clearEnterprisePostgresMirrorFailures: importBehaviorHarness.clearMirrorFailures
}));

vi.mock("../enterprise/enterprisePostgresOperationalRecords", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../enterprise/enterprisePostgresOperationalRecords")>();

  return {
    ...actual,
    syncEnterpriseOperationalRecordsSnapshotToPostgres:
      importBehaviorHarness.syncOperational
  };
});

vi.mock("../enterprise/enterpriseStatePersistence", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../enterprise/enterpriseStatePersistence")>();

  return {
    ...actual,
    readEnterpriseStateFromDisk: importBehaviorHarness.readEnterpriseStateFromDisk
  };
});

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function stateForImport(): EnterpriseStateFile {
  return clone(createInitialEnterpriseRepositoryState());
}

function createCapturingClient() {
  const queries: { sql: string; values: unknown[] }[] = [];
  const client = {
    query: async (sql: string, values: unknown[] = []) => {
      queries.push({ sql, values });
      return { rowCount: 0, rows: [] };
    }
  } as unknown as PoolClient;

  return { client, queries };
}

function sqlIncludes(query: { sql: string }, fragment: string): boolean {
  return query.sql.replace(/\s+/g, " ").includes(fragment.replace(/\s+/g, " "));
}

async function runMockedImport(state: EnterpriseStateFile = stateForImport()) {
  const stateFilePath = "/tmp/digentra-enterprise-import-behavior.json";
  importBehaviorHarness.stateForImport = state;
  const result = await importEnterpriseStateFile(stateFilePath);

  return {
    queries: importBehaviorHarness.queries,
    result,
    state,
    stateFilePath
  };
}

beforeEach(() => {
  importBehaviorHarness.reset();
});

describe("enterprise state import validation", () => {
  it("accepts the normalized enterprise state shape used by imports", () => {
    const state = stateForImport();

    expect(validateEnterpriseStateImportInput(state)).toBe(state);
  });

  it("rejects unexpected root import fields before database work", () => {
    expect(() =>
      validateEnterpriseStateImportInput({
        ...stateForImport(),
        plaintextDumpPath: "/tmp/dump.sql"
      } as never)
    ).toThrow("Enterprise state import input is invalid");
  });

  it("rejects unexpected nested identity fields before projection writes", () => {
    const state = stateForImport();
    state.snapshot.teachers = [
      {
        email: "teacher@school.example",
        id: "teacher_import",
        lastActiveAt: "2026-06-01T00:00:00.000Z",
        name: "Import Teacher",
        resourcesCreated: 0,
        roles: ["teacher"],
        status: "active",
        systemRole: "owner",
        tenantId: state.snapshot.tenant.id
      } as never
    ];

    expect(() => validateEnterpriseStateImportInput(state)).toThrow(
      "Enterprise state import input is invalid"
    );
  });

  it("rejects cross-tenant scoped rows before import migration or transaction work", () => {
    const state = stateForImport();
    state.snapshot.teachers = [
      {
        email: "teacher@school.example",
        id: "teacher_import",
        lastActiveAt: "2026-06-01T00:00:00.000Z",
        name: "Import Teacher",
        resourcesCreated: 0,
        roles: ["teacher"],
        status: "active",
        tenantId: "tenant_other"
      }
    ];

    expect(() => validateEnterpriseStateImportInput(state)).toThrow(
      "Enterprise state import tenant scope is invalid"
    );
  });

  it("rejects future snapshot update timestamps before import migration or transaction work", () => {
    const state = stateForImport();
    state.updatedAt = "2099-01-01T00:00:00.000Z";

    expect(() => validateEnterpriseStateImportInput(state)).toThrow(
      "Enterprise state import temporal integrity is invalid"
    );
  });

  it("rejects organization-unit updates before creation before import transaction work", () => {
    const state = stateForImport();
    state.snapshot.organizationUnits[0] = {
      ...state.snapshot.organizationUnits[0],
      createdAt: "2026-06-10T00:00:00.000Z",
      updatedAt: "2026-06-09T23:59:59.000Z"
    } as never;

    expect(() => validateEnterpriseStateImportInput(state)).toThrow(
      "snapshot.organizationUnits.0.updatedAt"
    );
  });

  it("rejects session last-seen timestamps before creation before import SQL work", () => {
    const state = stateForImport();
    state.snapshot.sessions[0] = {
      ...state.snapshot.sessions[0],
      createdAt: "2026-06-13T09:15:00.000Z",
      lastSeenAt: "2026-06-13T09:14:59.000Z"
    };

    expect(() => validateEnterpriseStateImportInput(state)).toThrow(
      "snapshot.sessions.0.lastSeenAt"
    );
  });

  it("rejects future generated-resource creation timestamps before import SQL work", () => {
    const state = stateForImport();
    state.snapshot.assignments[0] = {
      ...state.snapshot.assignments[0],
      resource: {
        createdAt: "2099-01-01T00:00:00.000Z",
        gradeLevel: "Grade 6",
        id: "resource_future_import",
        resourceType: "quiz",
        sections: [],
        subject: "science",
        title: "Future Resource"
      }
    } as never;

    expect(() => validateEnterpriseStateImportInput(state)).toThrow(
      "snapshot.resources.0.createdAt"
    );
  });

  it("redacts secret-bearing legacy JSON before import SQL values are built", () => {
    const persisted = JSON.stringify(
      enterpriseImportJsonForPostgres({
        id: "assignment_secret_boundary",
        legacyAssignment: {
          apiKey: "sk-import-assignment-secret",
          classroomId: "classroom_001",
          clientSecret: "raw-import-client-secret",
          sessionToken: "raw-import-session-token",
          title: "Safe assignment"
        },
        legacySubmission: {
          feedback: "Safe feedback",
          webhookSecret: "raw-import-webhook-secret"
        },
        rawClaims: {
          id_token: "raw-import-id-token"
        }
      })
    );

    expect(persisted).toContain("assignment_secret_boundary");
    expect(persisted).toContain("Safe assignment");
    expect(persisted).toContain("Safe feedback");
    expect(persisted).not.toContain("sk-import-assignment-secret");
    expect(persisted).not.toContain("raw-import-client-secret");
    expect(persisted).not.toContain("raw-import-session-token");
    expect(persisted).not.toContain("raw-import-webhook-secret");
    expect(persisted).not.toContain("raw-import-id-token");
  });

  it("collects active database ids for full-snapshot import reconciliation", () => {
    const state = stateForImport();
    const activeIds = collectSnapshotImportActiveDatabaseIds(state.snapshot);

    expect(activeIds.assignments).toHaveLength(state.snapshot.assignments.length);
    expect(activeIds.integrations).toHaveLength(state.snapshot.integrations.length);
    expect(activeIds.studentSubmissions).toHaveLength(state.snapshot.studentSubmissions.length);
    expect(activeIds.templates).toHaveLength(state.snapshot.templates.length);
    expect(activeIds.resources.length).toBeGreaterThanOrEqual(state.snapshot.assignments.length);
  });

  it("soft-deletes current-state rows missing from a full snapshot import", async () => {
    const state = stateForImport();
    const tenantId = "00000000-0000-4000-8000-000000000001";
    const { client, queries } = createCapturingClient();

    state.snapshot.assignments = [];
    state.snapshot.approvals = [];
    state.snapshot.integrations = [];
    state.snapshot.studentSubmissions = [];
    state.snapshot.templates = [];

    await pruneRowsMissingFromFullSnapshotImport(client, state.snapshot, tenantId);

    const sql = queries.map((query) => query.sql).join("\n");
    expect(sql).toContain("UPDATE enterprise_assignments");
    expect(sql).toContain("UPDATE enterprise_student_submissions");
    expect(sql).toContain("UPDATE enterprise_resource_templates");
    expect(sql).toContain("UPDATE enterprise_resources");
    expect(sql).toContain("UPDATE enterprise_integrations");
    expect(sql).toContain("SET deleted_at = now(), updated_at = now()");
    expect(sql).toContain("AND deleted_at IS NULL");
    expect(sql).not.toContain("enterprise_audit_log");
    expect(sql).not.toContain("enterprise_policy_decisions");
    expect(sql).not.toContain("enterprise_ai_generation_jobs");
    expect(queries).toHaveLength(5);
    expect(queries.every((query) => query.values.length === 1)).toBe(true);
    expect(queries.every((query) => query.values[0] === tenantId)).toBe(true);
  });

  it("passes the active transaction client explicitly to nested import projections", async () => {
    const { state } = await runMockedImport();

    expect(importBehaviorHarness.migrateToLatest).toHaveBeenCalledOnce();
    expect(importBehaviorHarness.getPostgresPool).toHaveBeenCalledOnce();
    expect(importBehaviorHarness.transactionClients).toEqual([
      importBehaviorHarness.client
    ]);
    expect(importBehaviorHarness.mirrorIdentity).toHaveBeenCalledWith(
      state.snapshot,
      state.auditLog,
      importBehaviorHarness.client
    );
    expect(importBehaviorHarness.syncOperational).toHaveBeenCalledWith(
      state.snapshot,
      importBehaviorHarness.client
    );
  });

  it("clears only the mirror divergence scopes reconciled by full snapshot import", async () => {
    const { stateFilePath } = await runMockedImport();

    expect(importBehaviorHarness.clearMirrorFailures).toHaveBeenCalledOnce();
    expect(importBehaviorHarness.clearMirrorFailures).toHaveBeenCalledWith(
      ["identity", "operational", "tenant_admin"],
      { stateFilePath }
    );
  });

  it("resolves imported policy and audit actors through current tenant users", async () => {
    const state = stateForImport();
    state.snapshot.policyDecisions = [
      {
        action: "resource.generate",
        actorId: state.snapshot.user.id,
        actorName: state.snapshot.user.name,
        allowed: false,
        createdAt: "2026-06-01T09:00:00.000Z",
        effect: "block",
        entityId: "resource_policy_fixture",
        entityType: "resource",
        id: "policy_decision_import_fixture",
        reasons: ["fixture"],
        requiresApproval: false,
        ruleIds: ["rule_fixture"],
        tenantId: state.snapshot.tenant.id
      }
    ];
    state.auditLog = [
      {
        action: "policy.decision.recorded",
        actorId: state.snapshot.user.id,
        actorName: state.snapshot.user.name,
        actorRoles: state.snapshot.user.roles,
        createdAt: "2026-06-01T09:00:01.000Z",
        entityId: "policy_decision_import_fixture",
        entityType: "policy",
        id: "audit_import_fixture",
        tenantId: state.snapshot.tenant.id
      }
    ];

    const { queries } = await runMockedImport(state);
    const policyQuery = queries.find((query) =>
      query.sql.includes("INSERT INTO enterprise_policy_decisions")
    );
    const auditQuery = queries.find((query) =>
      query.sql.includes("INSERT INTO enterprise_audit_log")
    );

    expect(policyQuery).toBeDefined();
    expect(auditQuery).toBeDefined();
    expect(policyQuery && sqlIncludes(policyQuery, "FROM enterprise_users")).toBe(true);
    expect(policyQuery && sqlIncludes(policyQuery, "WHERE tenant_id = $2")).toBe(true);
    expect(policyQuery && sqlIncludes(policyQuery, "AND external_key = $4")).toBe(true);
    expect(policyQuery?.values[3]).toBe(state.snapshot.user.id);
    expect(auditQuery && sqlIncludes(auditQuery, "FROM enterprise_users")).toBe(true);
    expect(auditQuery && sqlIncludes(auditQuery, "WHERE tenant_id = $2")).toBe(true);
    expect(auditQuery && sqlIncludes(auditQuery, "AND external_key = $4")).toBe(true);
    expect(auditQuery?.values[3]).toBe(state.snapshot.user.id);
  });

  it("does not use assignment due dates as placeholder resource creation timestamps", async () => {
    const state = stateForImport();
    const assignment = {
      ...state.snapshot.assignments[0],
      closedAt: undefined,
      deliveredAt: undefined,
      dueAt: "2099-01-01T00:00:00.000Z",
      lastReminderAt: undefined,
      resource: undefined
    };
    state.snapshot.assignments = [assignment];

    const { queries } = await runMockedImport(state);
    const resourceQuery = queries.find((query) =>
      query.sql.includes("INSERT INTO enterprise_resources")
    );

    expect(resourceQuery).toBeDefined();
    expect(resourceQuery?.values[11]).toBe(state.snapshot.tenant.contractStartAt);
    expect(resourceQuery?.values[11]).not.toBe(assignment.dueAt);
  });
});
