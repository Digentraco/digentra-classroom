import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import type { PoolClient } from "pg";
import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";
import type { GeneratedResource } from "../../src/features/resource-generation/types";
import {
  buildGeneratedResourceMirrorRow,
  buildLearningMirrorSummary,
  collectLearningResourceMirrorRows,
  upsertResourceMirrorRow
} from "./enterprisePostgresLearningWrites";

function createCapturingClient() {
  const queries: { sql: string; values: unknown[] }[] = [];
  const client = {
    query: async (sql: string, values: unknown[] = []) => {
      queries.push({ sql, values });
      return { rowCount: 1, rows: [] };
    }
  } as unknown as PoolClient;

  return { client, queries };
}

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

  it("soft-deletes missing submissions instead of hard-deleting learning evidence", () => {
    const source = readFileSync(
      new URL("./enterprisePostgresLearningWrites.ts", import.meta.url),
      "utf8"
    );

    expect(source).not.toContain("DELETE FROM enterprise_student_submissions");
    expect(source).toContain("deleted_at = NULL");
    expect(source).toContain("UPDATE enterprise_student_submissions");
    expect(source).toContain("SET deleted_at = now(), updated_at = now()");
    expect(source).toContain("AND deleted_at IS NULL");
  });

  it("passes the active transaction client to nested learning projections", () => {
    const source = readFileSync(
      new URL("./enterprisePostgresLearningWrites.ts", import.meta.url),
      "utf8"
    );

    expect(source).toContain("mirrorEnterpriseIdentityStateToPostgres(snapshot, auditLog, client)");
    expect(source).toContain("syncLearningSnapshot(snapshot, tenantId, client)");
    expect(source).toContain("syncEnterpriseGovernanceSnapshotToPostgres(snapshot, client)");
    expect(source).toContain("syncEnterpriseOperationalRecordsSnapshotToPostgres(snapshot, client)");
    expect(source).not.toContain("mirrorEnterpriseIdentityStateToPostgres(snapshot, auditLog);");
    expect(source).not.toContain("syncEnterpriseOperationalRecordsSnapshotToPostgres(snapshot);");
  });

  it("keeps runtime generated-resource persistence narrow instead of replaying full mirrors", () => {
    const source = readFileSync(
      new URL("./enterprisePostgresLearningWrites.ts", import.meta.url),
      "utf8"
    );
    const start = source.indexOf("export async function maybeMirrorGeneratedResourceToPostgres");
    const end = source.indexOf("export async function maybeMirrorEnterpriseLearningResultToPostgres");
    const runtimeMirrorSource = source.slice(start, end);

    expect(runtimeMirrorSource).toContain("const auditLogForMirror = auditLog ?? []");
    expect(runtimeMirrorSource).toContain("syncAuditLog(client, tenantId, auditLogForMirror)");
    expect(runtimeMirrorSource).toContain("upsertResourceMirrorRow(");
    expect(runtimeMirrorSource).toContain("syncAiSafetyEvaluations(client, tenantId, [evaluation])");
    expect(runtimeMirrorSource).not.toContain("mirrorEnterpriseIdentityStateToPostgres");
    expect(runtimeMirrorSource).not.toContain("syncEnterpriseOperationalRecordsSnapshotToPostgres");
    expect(runtimeMirrorSource).not.toContain("loadState({ bypassCache: true })");
  });
});
