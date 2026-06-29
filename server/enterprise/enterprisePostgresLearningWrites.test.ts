import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PoolClient } from "pg";
import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";
import type { GeneratedResource } from "../../src/features/resource-generation/types";
import {
  buildGeneratedResourceMirrorRow,
  buildLearningMirrorSummary,
  collectLearningResourceMirrorRows,
  maybeMirrorGeneratedResourceToPostgres,
  mirrorEnterpriseLearningStateToPostgres,
  upsertResourceMirrorRow
} from "./enterprisePostgresLearningWrites";

const mirrorIdentityStateToPostgres = vi.hoisted(() => vi.fn(async () => undefined));
const syncAuditLog = vi.hoisted(() => vi.fn(async () => undefined));
const syncAiSafetyEvaluations = vi.hoisted(() => vi.fn(async () => undefined));
const syncGovernanceSnapshotToPostgres = vi.hoisted(() => vi.fn(async () => undefined));
const syncOperationalSnapshotToPostgres = vi.hoisted(() => vi.fn(async () => undefined));
const loadState = vi.hoisted(() => vi.fn(async () => ({ auditLog: [] })));
const shouldUsePostgresEnterpriseState = vi.hoisted(() => vi.fn(() => true));
const divergenceGuard = vi.hoisted(() =>
  vi.fn(async ({ operation }: { operation: () => Promise<unknown> }) => operation())
);
const postgresHarness = vi.hoisted(() => {
  let transactionClient: unknown;

  return {
    getPostgresPool: vi.fn(() => ({ kind: "postgres-pool" })),
    setTransactionClient: (client: unknown) => {
      transactionClient = client;
    },
    withPostgresTransaction: vi.fn(async (callback: (client: unknown) => Promise<unknown>) => {
      if (!transactionClient) {
        throw new Error("Test transaction client was not configured.");
      }

      return callback(transactionClient);
    })
  };
});

vi.mock("../db/pool", () => ({
  getPostgresPool: postgresHarness.getPostgresPool,
  withPostgresTransaction: postgresHarness.withPostgresTransaction
}));

vi.mock("./enterprisePostgresIdentityWrites", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./enterprisePostgresIdentityWrites")>();

  return {
    ...actual,
    mirrorEnterpriseIdentityStateToPostgres: mirrorIdentityStateToPostgres,
    syncAuditLog
  };
});

vi.mock("./enterprisePostgresGovernanceWrites", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./enterprisePostgresGovernanceWrites")>();

  return {
    ...actual,
    syncAiSafetyEvaluations,
    syncEnterpriseGovernanceSnapshotToPostgres: syncGovernanceSnapshotToPostgres
  };
});

vi.mock("./enterprisePostgresOperationalRecords", () => ({
  syncEnterpriseOperationalRecordsSnapshotToPostgres: syncOperationalSnapshotToPostgres
}));

vi.mock("./enterprisePostgresMirrorDivergence", () => ({
  withEnterprisePostgresMirrorDivergenceGuard: divergenceGuard
}));

vi.mock("./enterpriseRepositoryKernel", () => ({
  loadState
}));

vi.mock("./enterpriseRuntimeBackend", () => ({
  shouldUsePostgresEnterpriseState
}));

function createCapturingClient() {
  const queries: { sql: string; values: unknown[] }[] = [];
  const client = {
    query: async (sql: string, values: unknown[] = []) => {
      queries.push({ sql, values });

      if (sql.includes("FROM enterprise_tenants")) {
        return {
          rowCount: 1,
          rows: [
            {
              id: "tenant-northview-uuid"
            }
          ]
        };
      }

      return { rowCount: 1, rows: [] };
    }
  } as unknown as PoolClient;

  return { client, queries };
}

function sqlIncludes(query: { sql: string }, fragment: string): boolean {
  return query.sql.replace(/\s+/g, " ").includes(fragment.replace(/\s+/g, " "));
}

function createLearningSnapshot(
  overrides: Partial<EnterpriseSnapshot> = {}
): EnterpriseSnapshot {
  return {
    aiSafetyEvaluations: [],
    approvals: [],
    assignments: [],
    classrooms: [],
    integrations: [],
    policyDecisions: [],
    studentSubmissions: [],
    templates: [],
    tenant: {
      contractStartAt: "2026-06-01T00:00:00.000Z",
      id: "tenant_northview"
    },
    user: {
      id: "user_001"
    },
    ...overrides
  } as unknown as EnterpriseSnapshot;
}

beforeEach(() => {
  mirrorIdentityStateToPostgres.mockClear();
  syncAuditLog.mockClear();
  syncAiSafetyEvaluations.mockClear();
  syncGovernanceSnapshotToPostgres.mockClear();
  syncOperationalSnapshotToPostgres.mockClear();
  loadState.mockClear();
  shouldUsePostgresEnterpriseState.mockClear();
  shouldUsePostgresEnterpriseState.mockReturnValue(true);
  divergenceGuard.mockClear();
  postgresHarness.getPostgresPool.mockClear();
  postgresHarness.withPostgresTransaction.mockClear();
});

describe("collectLearningResourceMirrorRows", () => {
  it("collects assignment placeholders and de-duplicates approval/template resources", () => {
    const sharedResource = {
      id: "resource_shared",
      title: "Shared Quiz",
      gradeLevel: "Grade 5",
      subject: "Science",
      resourceType: "Quiz",
      sections: [],
      createdAt: "2026-06-17T00:00:00.000Z",
      input: {
        colorMode: "black_white",
        detailLevel: "standard",
        difficulty: "medium",
        gradeLevel: "Grade 5",
        includeAnswerKey: true,
        questionCount: 10,
        resourceType: "quiz",
        subject: "science",
        topic: "Shared quiz",
        visualStyle: "clean"
      }
    };
    const snapshot = {
      approvals: [
        {
          id: "approval_001",
          requesterId: "teacher_001",
          resource: sharedResource
        }
      ],
      assignments: [
        {
          id: "assignment_without_resource",
          dueAt: "2026-06-20T00:00:00.000Z",
          resourceType: "worksheet",
          title: "Placeholder Worksheet"
        }
      ],
      classrooms: [
        {
          gradeLevel: "Grade 4",
          id: "class_001"
        }
      ],
      studentSubmissions: [{ id: "submission_001" }],
      tenant: {
        contractStartAt: "2026-06-01T00:00:00.000Z"
      },
      templates: [
        {
          id: "template_001",
          resource: sharedResource
        }
      ],
      user: {
        id: "user_001"
      }
    } as unknown as EnterpriseSnapshot;

    const rows = collectLearningResourceMirrorRows(snapshot);

    expect(rows.map((row) => row.resource.id).sort()).toEqual([
      "assignment_resource_assignment_without_resource",
      "resource_shared"
    ]);
    expect(
      rows.find((row) => row.resource.id === "assignment_resource_assignment_without_resource")
        ?.resource.createdAt
    ).toBe("2026-06-01T00:00:00.000Z");
    expect(buildLearningMirrorSummary(snapshot)).toMatchObject({
      assignments: 1,
      resources: 2,
      studentSubmissions: 1,
      templates: 1
    });
  });

  it("marks runtime generated resources as actor-owned Postgres rows", () => {
    const resource: GeneratedResource = {
      id: "resource_runtime_001",
      title: "Runtime Resource",
      gradeLevel: "Grade 6",
      subject: "Science",
      resourceType: "Quiz",
      sections: [],
      createdAt: "2026-06-17T00:00:00.000Z",
      governance: {
        evaluationId: "eval_runtime_001",
        status: "cleared",
        riskLevel: "low",
        checkedAt: "2026-06-17T00:00:00.000Z",
        modelProvider: "demo",
        teacherReviewRequired: true,
        flags: [],
        provenance: {
          promptPolicyVersion: "digentra-resource-policy-2026-06",
          source: "structured_prompt",
          inputFingerprint: "fingerprint_runtime"
        },
        safetyNotice: "Teacher review required.",
        copyrightNotice: "Use within classroom policy."
      },
      input: {
        colorMode: "black_white",
        detailLevel: "standard",
        difficulty: "medium",
        gradeLevel: "Grade 6",
        includeAnswerKey: true,
        questionCount: 10,
        resourceType: "quiz",
        subject: "science",
        topic: "Runtime resource",
        visualStyle: "clean"
      }
    };

    expect(buildGeneratedResourceMirrorRow(resource, { id: "teacher_001" })).toMatchObject({
      ownerId: "teacher_001",
      resource,
      source: "runtime:generation"
    });
  });
});

describe("learning PostgreSQL mirror lifecycle", () => {
  it("redacts secret-bearing generated resource JSON before PostgreSQL persistence", async () => {
    const { client, queries } = createCapturingClient();
    const resource = {
      id: "resource_secret_boundary",
      title: "Secret Boundary Resource",
      gradeLevel: "Grade 6",
      subject: "science",
      resourceType: "quiz",
      sections: [
        {
          heading: "Safe section",
          sessionToken: "raw-section-session-token"
        }
      ],
      createdAt: "2026-06-17T00:00:00.000Z",
      governance: {
        status: "cleared",
        rawClaims: {
          id_token: "raw-governance-id-token"
        },
        webhookSecret: "raw-governance-webhook-secret"
      },
      input: {
        apiKey: "sk-learning-input-secret",
        clientSecret: "raw-learning-client-secret",
        colorMode: "black_white",
        detailLevel: "standard",
        difficulty: "medium",
        gradeLevel: "Grade 6",
        includeAnswerKey: true,
        questionCount: 10,
        resourceType: "quiz",
        sessionToken: "raw-learning-session-token",
        subject: "science",
        topic: "Safe topic",
        visualStyle: "clean"
      }
    } as unknown as GeneratedResource;

    await upsertResourceMirrorRow(client, "00000000-0000-4000-8000-000000000001", {
      ownerId: "teacher_001",
      resource,
      source: "runtime:generation"
    });

    const persisted = JSON.stringify(queries);
    expect(persisted).toContain("Secret Boundary Resource");
    expect(persisted).toContain("Safe topic");
    expect(persisted).not.toContain("sk-learning-input-secret");
    expect(persisted).not.toContain("raw-learning-client-secret");
    expect(persisted).not.toContain("raw-learning-session-token");
    expect(persisted).not.toContain("raw-section-session-token");
    expect(persisted).not.toContain("raw-governance-id-token");
    expect(persisted).not.toContain("raw-governance-webhook-secret");
  });

  it("soft-deletes missing submissions instead of hard-deleting learning evidence", async () => {
    const { client, queries } = createCapturingClient();
    postgresHarness.setTransactionClient(client);

    await mirrorEnterpriseLearningStateToPostgres(createLearningSnapshot(), []);

    const persistedSql = queries.map((query) => query.sql).join("\n");
    const submissionSoftDelete = queries.find((query) =>
      sqlIncludes(query, "UPDATE enterprise_student_submissions")
    );

    expect(persistedSql).not.toContain("DELETE FROM enterprise_student_submissions");
    expect(submissionSoftDelete).toBeDefined();
    expect(submissionSoftDelete && sqlIncludes(
      submissionSoftDelete,
      "SET deleted_at = now(), updated_at = now()"
    )).toBe(true);
    expect(submissionSoftDelete && sqlIncludes(
      submissionSoftDelete,
      "WHERE tenant_id = $1 AND deleted_at IS NULL"
    )).toBe(true);
  });

  it("passes the active transaction client to nested learning projections", async () => {
    const { client, queries } = createCapturingClient();
    const snapshot = createLearningSnapshot({
      assignments: [
        {
          id: "assignment_active_client_fixture",
          dueAt: "2026-06-20T00:00:00.000Z",
          resourceType: "worksheet",
          status: "assigned",
          title: "Active Client Fixture"
        }
      ]
    } as unknown as Partial<EnterpriseSnapshot>);
    const auditLog = [
      {
        id: "audit_active_client_fixture"
      }
    ];
    postgresHarness.setTransactionClient(client);

    await mirrorEnterpriseLearningStateToPostgres(snapshot, auditLog as never);

    expect(postgresHarness.withPostgresTransaction).toHaveBeenCalledTimes(1);
    expect(mirrorIdentityStateToPostgres).toHaveBeenCalledWith(snapshot, auditLog, client);
    expect(syncGovernanceSnapshotToPostgres).toHaveBeenCalledWith(snapshot, client);
    expect(syncOperationalSnapshotToPostgres).toHaveBeenCalledWith(snapshot, client);
    expect(queries.some((query) =>
      sqlIncludes(query, "INSERT INTO enterprise_assignments")
    )).toBe(true);
  });

  it("keeps runtime generated-resource persistence narrow instead of replaying full mirrors", async () => {
    const { client, queries } = createCapturingClient();
    postgresHarness.setTransactionClient(client);

    const resource = {
      id: "resource_runtime_target",
      title: "Runtime Target",
      gradeLevel: "Grade 6",
      subject: "science",
      resourceType: "quiz",
      sections: [],
      createdAt: "2026-06-17T00:00:00.000Z",
      governance: {
        evaluationId: "eval_runtime_target",
        status: "cleared"
      },
      input: {
        colorMode: "black_white",
        detailLevel: "standard",
        difficulty: "medium",
        gradeLevel: "Grade 6",
        includeAnswerKey: true,
        questionCount: 10,
        resourceType: "quiz",
        subject: "science",
        topic: "Runtime target",
        visualStyle: "clean"
      }
    } as unknown as GeneratedResource;
    const evaluation = {
      id: "eval_runtime_target"
    };
    const auditLog = [
      {
        id: "audit_runtime_target"
      }
    ];
    const snapshot = createLearningSnapshot({
      aiSafetyEvaluations: [evaluation],
      tenant: {
        contractStartAt: "2026-06-01T00:00:00.000Z",
        id: "tenant_northview"
      }
    } as unknown as Partial<EnterpriseSnapshot>);

    await maybeMirrorGeneratedResourceToPostgres(
      snapshot,
      resource,
      { id: "teacher_001" },
      auditLog as never
    );

    expect(divergenceGuard).toHaveBeenCalledTimes(1);
    expect(syncAuditLog).toHaveBeenCalledWith(client, "tenant-northview-uuid", auditLog);
    expect(syncAiSafetyEvaluations).toHaveBeenCalledWith(
      client,
      "tenant-northview-uuid",
      [evaluation]
    );
    expect(queries.some((query) =>
      sqlIncludes(query, "INSERT INTO enterprise_resources")
    )).toBe(true);
    expect(mirrorIdentityStateToPostgres).not.toHaveBeenCalled();
    expect(syncGovernanceSnapshotToPostgres).not.toHaveBeenCalled();
    expect(syncOperationalSnapshotToPostgres).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
  });
});
