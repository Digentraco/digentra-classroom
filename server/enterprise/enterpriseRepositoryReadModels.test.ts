import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  PolicyDecision
} from "../../src/features/enterprise/types";
import type { GeneratedResource } from "../../src/features/resource-generation/types";

const postgresReadModelMocks = vi.hoisted(() => ({
  getPostgresEnterpriseAuditLog: vi.fn(),
  getPostgresEnterpriseSnapshot: vi.fn(),
  getPostgresGeneratedResourceHistory: vi.fn()
}));

vi.mock("./enterprisePostgresReadModels", () => postgresReadModelMocks);

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function auditEntry(overrides: Partial<AuditLogEntry> = {}): AuditLogEntry {
  return {
    id: "audit_postgres_read_model_001",
    tenantId: "tenant_postgres_authority",
    requestId: "read-model-test",
    actorId: "user_001",
    actorName: "Read Model Test",
    actorRoles: ["owner"],
    action: "session.blocked",
    entityType: "session",
    entityId: "session_postgres_authority",
    createdAt: "2026-06-17T12:00:00.000Z",
    metadata: {
      reason: "sso claim mismatch"
    },
    ...overrides
  };
}

function postgresSnapshot(): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    tenant: {
      ...enterpriseSnapshot.tenant,
      id: "tenant_postgres_authority"
    },
    analytics: {
      ...enterpriseSnapshot.analytics,
      activeStudents: 321,
      activeTeachers: 54,
      resourcesGeneratedThisMonth: 987
    }
  };
}

function postgresGeneratedResource(): GeneratedResource {
  return {
    id: "resource_postgres_authority",
    title: "Postgres Runtime Resource",
    gradeLevel: "Grade 8",
    subject: "Science",
    resourceType: "Quiz",
    sections: [
      {
        heading: "Evidence",
        body: "Loaded from PostgreSQL resource history."
      }
    ],
    createdAt: "2026-06-17T12:00:00.000Z",
    input: {
      colorMode: "black_white",
      detailLevel: "standard",
      difficulty: "medium",
      gradeLevel: "Grade 8",
      includeAnswerKey: true,
      questionCount: 5,
      resourceType: "quiz",
      subject: "science",
      topic: "Postgres read-model authority",
      visualStyle: "clean"
    }
  };
}

describe("enterprise repository read models", () => {
  let tempDir: string | undefined;
  let previousBackend: string | undefined;
  let previousStateFile: string | undefined;

  beforeEach(async () => {
    vi.resetModules();
    postgresReadModelMocks.getPostgresEnterpriseAuditLog.mockReset();
    postgresReadModelMocks.getPostgresEnterpriseSnapshot.mockReset();
    postgresReadModelMocks.getPostgresGeneratedResourceHistory.mockReset();

    previousBackend = process.env.ENTERPRISE_STATE_BACKEND;
    previousStateFile = process.env.ENTERPRISE_STATE_FILE;
    tempDir = await mkdtemp(path.join(tmpdir(), "digentra-read-models-"));
    process.env.ENTERPRISE_STATE_BACKEND = "postgres";
    process.env.ENTERPRISE_STATE_FILE = path.join(tempDir, "enterprise-state.json");
  });

  afterEach(async () => {
    vi.resetModules();

    if (previousBackend === undefined) {
      delete process.env.ENTERPRISE_STATE_BACKEND;
    } else {
      process.env.ENTERPRISE_STATE_BACKEND = previousBackend;
    }

    if (previousStateFile === undefined) {
      delete process.env.ENTERPRISE_STATE_FILE;
    } else {
      process.env.ENTERPRISE_STATE_FILE = previousStateFile;
    }

    if (tempDir) {
      await rm(tempDir, { force: true, recursive: true });
    }
  });

  it("builds SSO readiness from the authoritative Postgres snapshot and audit log", async () => {
    postgresReadModelMocks.getPostgresEnterpriseSnapshot.mockResolvedValue(postgresSnapshot());
    postgresReadModelMocks.getPostgresEnterpriseAuditLog.mockResolvedValue([
      auditEntry()
    ]);
    const { getEnterpriseSsoReadinessSummary } = await import("./enterpriseRepositoryReadModels");

    const summary = await getEnterpriseSsoReadinessSummary();

    expect(summary.tenantId).toBe("tenant_postgres_authority");
    expect(summary.blockedSessionAttempts).toBe(1);
    expect(postgresReadModelMocks.getPostgresEnterpriseSnapshot).toHaveBeenCalledOnce();
    expect(postgresReadModelMocks.getPostgresEnterpriseAuditLog).toHaveBeenCalledOnce();
  });

  it("loads the enterprise snapshot from PostgreSQL without requiring a JSON state file", async () => {
    postgresReadModelMocks.getPostgresEnterpriseSnapshot.mockResolvedValue(postgresSnapshot());
    const { getEnterpriseSnapshot } = await import("./enterpriseRepositoryReadModels");

    const snapshot = await getEnterpriseSnapshot();

    expect(snapshot.tenant.id).toBe("tenant_postgres_authority");
    expect(postgresReadModelMocks.getPostgresEnterpriseSnapshot).toHaveBeenCalledWith();
  });

  it("keeps invitation credential authority internal while client snapshots stay secret-free", async () => {
    const acceptanceCodeDigest = `sha256:${"a".repeat(64)}`;
    const rawSnapshot = postgresSnapshot();
    rawSnapshot.invitations = rawSnapshot.invitations.map((invitation, index) =>
      index === 0 ? { ...invitation, tokenPreview: acceptanceCodeDigest } : invitation
    );
    postgresReadModelMocks.getPostgresEnterpriseSnapshot.mockResolvedValue(rawSnapshot);
    const {
      getEnterpriseAuthoritativeSnapshot,
      getEnterpriseSnapshot
    } = await import("./enterpriseRepositoryReadModels");

    const authoritativeSnapshot = await getEnterpriseAuthoritativeSnapshot();
    const clientSnapshot = await getEnterpriseSnapshot();

    expect(authoritativeSnapshot.invitations[0]).toHaveProperty(
      "tokenPreview",
      acceptanceCodeDigest
    );
    expect(clientSnapshot.invitations[0]).not.toHaveProperty("tokenPreview");
    expect(postgresReadModelMocks.getPostgresEnterpriseSnapshot).toHaveBeenCalledTimes(2);
  });

  it("builds usage reports from the authoritative Postgres snapshot and audit log", async () => {
    postgresReadModelMocks.getPostgresEnterpriseSnapshot.mockResolvedValue(postgresSnapshot());
    postgresReadModelMocks.getPostgresEnterpriseAuditLog.mockResolvedValue([
      auditEntry({
        action: "report.export.completed",
        entityType: "report_export",
        entityId: "report_postgres_authority"
      })
    ]);
    const { getEnterpriseUsageReport } = await import("./enterpriseRepositoryReadModels");

    const report = await getEnterpriseUsageReport({
      periodStart: "2026-06-17T00:00:00.000Z",
      periodEnd: "2026-06-18T00:00:00.000Z"
    });

    expect(report.tenantId).toBe("tenant_postgres_authority");
    expect(report.summary.resourcesGenerated).toBe(987);
    expect(report.summary.activeStudents).toBe(321);
    expect(report.summary.auditEvents).toBe(1);
  });

  it("builds progress analytics from the authoritative Postgres snapshot", async () => {
    postgresReadModelMocks.getPostgresEnterpriseSnapshot.mockResolvedValue({
      ...postgresSnapshot(),
      assignments: [],
      classrooms: [],
      studentSubmissions: []
    });
    const { getEnterpriseProgressAnalytics } = await import("./enterpriseRepositoryReadModels");

    const analytics = await getEnterpriseProgressAnalytics();

    expect(analytics.visibleAssignments).toBe(0);
    expect(analytics.averageCompletionRate).toBe(0);
    expect(analytics.classroomSummaries).toEqual([]);
    expect(postgresReadModelMocks.getPostgresEnterpriseSnapshot).toHaveBeenCalledOnce();
  });

  it("reads generated resource history from the authoritative Postgres history", async () => {
    const resource = postgresGeneratedResource();
    postgresReadModelMocks.getPostgresGeneratedResourceHistory.mockResolvedValue([resource]);
    const { getGeneratedResourceHistory } = await import("./enterpriseRepositoryReadModels");

    const history = await getGeneratedResourceHistory({ limit: 250 });

    expect(history).toEqual([resource]);
    expect(postgresReadModelMocks.getPostgresGeneratedResourceHistory).toHaveBeenCalledWith(
      undefined,
      { limit: 100 }
    );
  });

  it("records student assignment read audits through PostgreSQL authority without JSON fallback", async () => {
    const snapshot = postgresSnapshot();
    const student = {
      ...snapshot.students[0],
      tenantId: snapshot.tenant.id
    };
    snapshot.students = [student, ...snapshot.students.slice(1)];
    const actor = {
      id: student.id,
      name: student.name,
      roles: ["student" as const],
      tenantId: snapshot.tenant.id
    };
    const createAuditLogEntry = vi.fn(
      (auditActor, action, entityType, entityId, metadata): AuditLogEntry => ({
        action,
        actorId: auditActor.id,
        actorName: auditActor.name,
        actorRoles: auditActor.roles,
        createdAt: "2026-06-17T12:00:00.000Z",
        entityId,
        entityType,
        id: `audit_${action}`,
        metadata,
        tenantId: auditActor.tenantId
      })
    );
    const policyDecision: PolicyDecision = {
      action: "student.access",
      actorId: actor.id,
      actorName: actor.name,
      allowed: true,
      createdAt: "2026-06-17T12:00:00.000Z",
      effect: "allow",
      entityId: student.id,
      entityType: "student",
      id: "policy_decision_student_assignments_read_pg",
      reasons: ["Policy check passed."],
      requiresApproval: false,
      ruleIds: [],
      tenantId: snapshot.tenant.id
    };
    const applyPolicyDecision = vi.fn(async () => policyDecision);
    const assertPolicyAllowed = vi.fn();
    const assertTenantScoped = vi.fn((scopedActor, tenantId?: string) => {
      if (tenantId) {
        expect(tenantId).toBe(scopedActor.tenantId);
      }
    });
    const loadState = vi.fn(async () => {
      throw new Error("JSON loadState should not run for Postgres student assignment reads.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("JSON updateState should not run for Postgres student assignment reads.");
    });
    const mirrorEnterpriseGovernanceStateToPostgres = vi.fn(async () => undefined);

    vi.doMock("./enterpriseRepositoryKernel", () => ({
      applyPolicyDecision,
      assertPolicyAllowed,
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      stateFilePath: path.join(tempDir!, "enterprise-state.json"),
      updateState
    }));
    vi.doMock("./enterprisePostgresGovernanceWrites", () => ({
      mirrorEnterpriseGovernanceStateToPostgres
    }));

    try {
      const { getStudentAssignments } = await import("./enterpriseRepositoryReadModels");

      const assignments = await getStudentAssignments(student.id, actor, snapshot);

      expect(assignments).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            classroomId: student.classroomId,
            studentVisible: true
          })
        ])
      );
      expect(postgresReadModelMocks.getPostgresEnterpriseSnapshot).not.toHaveBeenCalled();
      expect(loadState).not.toHaveBeenCalled();
      expect(updateState).not.toHaveBeenCalled();
      expect(applyPolicyDecision).toHaveBeenCalledWith(
        "student.access",
        actor,
        expect.objectContaining({
          entityId: student.id,
          entityType: "student"
        })
      );
      expect(mirrorEnterpriseGovernanceStateToPostgres).toHaveBeenCalledTimes(1);
      const [persistedSnapshot, persistedAuditLog] = mirrorEnterpriseGovernanceStateToPostgres
        .mock.calls[0] as unknown as [EnterpriseSnapshot, AuditLogEntry[]];
      expect(persistedSnapshot).toMatchObject({
        tenant: {
          id: snapshot.tenant.id
        }
      });
      expect(persistedAuditLog).toEqual([
        expect.objectContaining({
          action: "student.assignments.read",
          entityId: student.id,
          tenantId: snapshot.tenant.id
        })
      ]);
    } finally {
      vi.doUnmock("./enterpriseRepositoryKernel");
      vi.doUnmock("./enterprisePostgresGovernanceWrites");
    }
  });
});
