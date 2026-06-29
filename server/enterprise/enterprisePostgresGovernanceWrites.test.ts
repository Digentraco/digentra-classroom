import type { PoolClient } from "pg";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AiSafetyEvaluation,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import {
  buildGovernanceMirrorSummary,
  mirrorEnterpriseGovernanceStateToPostgres,
  persistAiSafetyEvaluationRecordToPostgres,
  persistAiGenerationPolicyPreflightToPostgres,
  syncEnterpriseGovernanceSnapshotToPostgres,
  syncAiSafetyEvaluations
} from "./enterprisePostgresGovernanceWrites";

const mirrorIdentityStateToPostgres = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("./enterprisePostgresIdentityWrites", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("./enterprisePostgresIdentityWrites")>();

  return {
    ...actual,
    mirrorEnterpriseIdentityStateToPostgres: mirrorIdentityStateToPostgres
  };
});

function createCapturingGovernanceClient() {
  const queries: { text: string; values: unknown[] }[] = [];

  const client = {
    query: async (textOrConfig: string | { text?: string }, values?: unknown[]) => {
      const text = typeof textOrConfig === "string" ? textOrConfig : textOrConfig.text ?? "";
      queries.push({ text, values: values ?? [] });

      if (text.includes("FROM enterprise_tenants")) {
        return {
          rowCount: 1,
          rows: [
            {
              id: "tenant-northview-uuid"
            }
          ]
        };
      }

      return { rowCount: 0, rows: [] };
    }
  } as unknown as PoolClient;

  return { client, queries };
}

function sqlIncludes(query: { text: string }, fragment: string): boolean {
  return query.text.replace(/\s+/g, " ").includes(fragment.replace(/\s+/g, " "));
}

beforeEach(() => {
  mirrorIdentityStateToPostgres.mockClear();
});

describe("buildGovernanceMirrorSummary", () => {
  it("summarizes governance and operations records mirrored to PostgreSQL", () => {
    const snapshot = {
      aiSafetyEvaluations: [{ id: "eval_001" }, { id: "eval_002" }],
      integrations: [{ id: "lms_google" }],
      policyDecisions: [
        { id: "policy_decision_001" },
        { id: "policy_decision_002" },
        { id: "policy_decision_003" }
      ]
    } as unknown as EnterpriseSnapshot;

    expect(buildGovernanceMirrorSummary(snapshot)).toEqual({
      aiSafetyEvaluations: 2,
      integrations: 1,
      policyDecisions: 3
    });
  });
});

describe("governance PostgreSQL mirror lifecycle", () => {
  it("redacts secret-bearing AI generation job JSON before PostgreSQL persistence", async () => {
    const { client, queries } = createCapturingGovernanceClient();

    await syncAiSafetyEvaluations(client, "tenant-northview-uuid", [
      {
        id: "eval_secret_boundary",
        checkedAt: "2026-06-22T03:57:00.000Z",
        generatedById: "user_001",
        inputFingerprint: "fingerprint-secret-boundary",
        modelProvider: "fal",
        resourceId: "resource_001",
        resourceTitle: {
          rawClaims: {
            id_token: "raw-governance-id-token"
          },
          webhookSecret: "raw-governance-webhook-secret"
        },
        sourceTopic: {
          apiKey: "sk-governance-input-secret",
          clientSecret: "raw-governance-client-secret"
        },
        sessionToken: "raw-governance-session-token"
      } as unknown as AiSafetyEvaluation
    ]);

    const persisted = JSON.stringify(queries);

    expect(persisted).toContain("eval_secret_boundary");
    expect(persisted).toContain("fingerprint-secret-boundary");
    expect(persisted).not.toContain("sk-governance-input-secret");
    expect(persisted).not.toContain("raw-governance-client-secret");
    expect(persisted).not.toContain("raw-governance-session-token");
    expect(persisted).not.toContain("raw-governance-webhook-secret");
    expect(persisted).not.toContain("raw-governance-id-token");
  });

  it("redacts secret-bearing policy decision JSON before PostgreSQL persistence", async () => {
    const { client, queries } = createCapturingGovernanceClient();
    const snapshot = {
      aiSafetyEvaluations: [],
      integrations: [],
      policyDecisions: [
        {
          id: "policy_decision_secret_boundary",
          tenantId: "tenant_northview",
          action: "student.access",
          effect: "block",
          allowed: false,
          requiresApproval: false,
          actorId: "user_001",
          actorName: "Security Reviewer",
          entityType: "student",
          entityId: "student_001",
          ruleIds: ["policy_student_access_toggle"],
          reasons: [
            {
              apiKey: "sk-policy-reason-secret",
              message: "Student self-access is disabled for this tenant."
            }
          ],
          rawClaims: {
            id_token: "raw-policy-id-token"
          },
          sessionToken: "raw-policy-session-token",
          clientSecret: "raw-policy-client-secret",
          createdAt: "2026-06-22T05:30:00.000Z"
        }
      ],
      tenant: {
        id: "tenant_northview"
      }
    } as unknown as EnterpriseSnapshot;

    await syncEnterpriseGovernanceSnapshotToPostgres(snapshot, client);

    const persisted = JSON.stringify(queries);

    expect(persisted).toContain("policy_decision_secret_boundary");
    expect(persisted).toContain("Student self-access is disabled for this tenant.");
    for (const unsafe of [
      "sk-policy-reason-secret",
      "raw-policy-id-token",
      "raw-policy-session-token",
      "raw-policy-client-secret",
      "apiKey",
      "id_token",
      "sessionToken",
      "clientSecret"
    ]) {
      expect(persisted).not.toContain(unsafe);
    }
  });

  it("persists AI generation preflight with a narrow policy-decision and audit write", async () => {
    const { client, queries } = createCapturingGovernanceClient();
    const snapshot = {
      aiSafetyEvaluations: [{ id: "eval_should_not_sync" }],
      integrations: [{ id: "integration_should_not_sync" }],
      policyDecisions: [
        {
          id: "policy_decision_ai_preflight_target",
          tenantId: "tenant_northview",
          action: "resource.generate",
          effect: "allow",
          allowed: true,
          requiresApproval: false,
          actorId: "user_001",
          actorName: "Owner",
          entityType: "resource",
          entityId: "fingerprint_001",
          ruleIds: [],
          reasons: ["AI generation preflight passed."],
          createdAt: "2026-06-26T01:00:00.000Z"
        },
        {
          id: "policy_decision_unrelated",
          tenantId: "tenant_northview",
          action: "student.access",
          effect: "block",
          allowed: false,
          requiresApproval: false,
          actorId: "user_001",
          actorName: "Owner",
          entityType: "student",
          entityId: "student_001",
          ruleIds: ["policy_student_access_toggle"],
          reasons: ["Unrelated decision should not be rewritten."],
          createdAt: "2026-06-26T01:00:00.000Z"
        }
      ],
      tenant: {
        id: "tenant_northview"
      }
    } as unknown as EnterpriseSnapshot;

    await persistAiGenerationPolicyPreflightToPostgres({
      auditLog: [
        {
          id: "audit_ai_preflight_target",
          tenantId: "tenant_northview",
          actorId: "user_001",
          actorName: "Owner",
          actorRoles: ["owner"],
          action: "policy.decision.recorded",
          entityType: "policy",
          entityId: "policy_decision_ai_preflight_target",
          createdAt: "2026-06-26T01:00:00.000Z"
        }
      ],
      client,
      snapshot
    });

    const persisted = JSON.stringify(queries);

    expect(persisted).toContain("policy_decision_ai_preflight_target");
    expect(persisted).toContain("audit_ai_preflight_target");
    expect(persisted).not.toContain("policy_decision_unrelated");
    expect(persisted).not.toContain("eval_should_not_sync");
    expect(persisted).not.toContain("integration_should_not_sync");
    expect(persisted).not.toContain("UPDATE enterprise_integrations");
  });

  it("persists AI safety evaluation records without replaying identity and governance mirrors", async () => {
    const { client, queries } = createCapturingGovernanceClient();
    const snapshot = {
      aiSafetyEvaluations: [
        {
          id: "eval_runtime_target",
          checkedAt: "2026-06-26T01:10:00.000Z",
          generatedById: "user_001",
          inputFingerprint: "fingerprint-runtime-target",
          modelProvider: "demo",
          resourceId: "resource_runtime_target",
          resourceTitle: "Runtime Target",
          sourceTopic: "Runtime target"
        },
        {
          id: "eval_unrelated",
          checkedAt: "2026-06-26T01:10:00.000Z",
          generatedById: "user_001",
          inputFingerprint: "fingerprint-unrelated",
          modelProvider: "demo",
          resourceId: "resource_unrelated",
          resourceTitle: "Unrelated",
          sourceTopic: "Unrelated"
        }
      ],
      integrations: [{ id: "integration_should_not_sync" }],
      policyDecisions: [{ id: "policy_decision_should_not_sync" }],
      tenant: {
        id: "tenant_northview"
      }
    } as unknown as EnterpriseSnapshot;

    await persistAiSafetyEvaluationRecordToPostgres({
      auditLog: [
        {
          id: "audit_ai_safety_target",
          tenantId: "tenant_northview",
          actorId: "user_001",
          actorName: "Owner",
          actorRoles: ["owner"],
          action: "ai.safety.evaluated",
          entityType: "ai_safety_evaluation",
          entityId: "eval_runtime_target",
          createdAt: "2026-06-26T01:10:00.000Z"
        }
      ],
      client,
      snapshot
    });

    const persisted = JSON.stringify(queries);

    expect(persisted).toContain("eval_runtime_target");
    expect(persisted).toContain("audit_ai_safety_target");
    expect(persisted).not.toContain("eval_unrelated");
    expect(persisted).not.toContain("integration_should_not_sync");
    expect(persisted).not.toContain("policy_decision_should_not_sync");
    expect(persisted).not.toContain("UPDATE enterprise_integrations");
  });

  it("redacts secret-bearing integration config JSON before PostgreSQL persistence", async () => {
    const { client, queries } = createCapturingGovernanceClient();
    const snapshot = {
      aiSafetyEvaluations: [],
      integrations: [
        {
          id: "lms_secret_boundary",
          name: "District LMS",
          status: "connected",
          oauth: {
            clientSecret: "raw-integration-client-secret",
            refreshToken: "raw-integration-refresh-token"
          },
          rawClaims: {
            id_token: "raw-integration-id-token"
          },
          safeConfig: {
            syncMode: "nightly"
          }
        }
      ],
      policyDecisions: [],
      tenant: {
        id: "tenant_northview"
      }
    } as unknown as EnterpriseSnapshot;

    await syncEnterpriseGovernanceSnapshotToPostgres(snapshot, client);

    const persisted = JSON.stringify(queries);

    expect(persisted).toContain("lms_secret_boundary");
    expect(persisted).toContain("District LMS");
    expect(persisted).toContain("nightly");
    for (const unsafe of [
      "raw-integration-client-secret",
      "raw-integration-refresh-token",
      "raw-integration-id-token",
      "clientSecret",
      "refreshToken",
      "id_token"
    ]) {
      expect(persisted).not.toContain(unsafe);
    }
  });

  it("soft-deletes missing integrations instead of hard-deleting integration state", async () => {
    const { client, queries } = createCapturingGovernanceClient();
    const snapshot = {
      aiSafetyEvaluations: [],
      integrations: [],
      policyDecisions: [],
      tenant: {
        id: "tenant_northview"
      }
    } as unknown as EnterpriseSnapshot;

    await syncEnterpriseGovernanceSnapshotToPostgres(snapshot, client);

    const persistedSql = queries.map((query) => query.text).join("\n");
    const integrationSoftDelete = queries.find((query) =>
      sqlIncludes(query, "UPDATE enterprise_integrations")
    );

    expect(persistedSql).not.toContain("DELETE FROM enterprise_integrations");
    expect(persistedSql).not.toContain("DELETE FROM enterprise_policy_decisions");
    expect(integrationSoftDelete).toBeDefined();
    expect(integrationSoftDelete && sqlIncludes(
      integrationSoftDelete,
      "SET deleted_at = now(), updated_at = now()"
    )).toBe(true);
    expect(integrationSoftDelete && sqlIncludes(
      integrationSoftDelete,
      "AND deleted_at IS NULL"
    )).toBe(true);
  });

  it("passes the active transaction client to nested identity and governance projections", async () => {
    const { client, queries } = createCapturingGovernanceClient();
    const snapshot = {
      aiSafetyEvaluations: [],
      integrations: [
        {
          id: "lms_active_client_fixture",
          name: "District LMS",
          status: "connected"
        }
      ],
      policyDecisions: [],
      tenant: {
        id: "tenant_northview"
      }
    } as unknown as EnterpriseSnapshot;

    await mirrorEnterpriseGovernanceStateToPostgres(snapshot, [], client);

    expect(mirrorIdentityStateToPostgres).toHaveBeenCalledOnce();
    expect(mirrorIdentityStateToPostgres).toHaveBeenCalledWith(snapshot, [], client);
    expect(queries.some((query) =>
      sqlIncludes(query, "SELECT set_config('app.tenant_id', $1, true)")
    )).toBe(true);
    expect(queries.some((query) =>
      sqlIncludes(query, "INSERT INTO enterprise_integrations")
    )).toBe(true);
  });
});
