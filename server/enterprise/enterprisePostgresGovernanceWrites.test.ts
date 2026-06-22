import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import type { PoolClient } from "pg";
import type {
  AiSafetyEvaluation,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import {
  buildGovernanceMirrorSummary,
  syncAiSafetyEvaluations
} from "./enterprisePostgresGovernanceWrites";

function createCapturingGovernanceClient() {
  const queries: { text: string; values: unknown[] }[] = [];

  const client = {
    query: async (textOrConfig: string | { text?: string }, values?: unknown[]) => {
      const text = typeof textOrConfig === "string" ? textOrConfig : textOrConfig.text ?? "";
      queries.push({ text, values: values ?? [] });
      return { rowCount: 0, rows: [] };
    }
  } as unknown as PoolClient;

  return { client, queries };
}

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

  it("soft-deletes missing integrations instead of hard-deleting integration state", () => {
    const source = readFileSync(
      new URL("./enterprisePostgresGovernanceWrites.ts", import.meta.url),
      "utf8"
    );

    expect(source).not.toContain("DELETE FROM enterprise_integrations");
    expect(source).not.toContain("DELETE FROM enterprise_policy_decisions");
    expect(source).toContain("deleted_at = NULL");
    expect(source).toContain("UPDATE enterprise_integrations");
    expect(source).toContain("SET deleted_at = now(), updated_at = now()");
    expect(source).toContain("AND deleted_at IS NULL");
  });

  it("passes the active transaction client to nested identity and governance projections", () => {
    const source = readFileSync(
      new URL("./enterprisePostgresGovernanceWrites.ts", import.meta.url),
      "utf8"
    );

    expect(source).toContain("mirrorEnterpriseIdentityStateToPostgres(snapshot, auditLog, client)");
    expect(source).toContain("syncEnterpriseGovernanceSnapshotToPostgres(snapshot, client)");
    expect(source).not.toContain("mirrorEnterpriseIdentityStateToPostgres(snapshot, auditLog);");
    expect(source).not.toContain("syncEnterpriseGovernanceSnapshotToPostgres(snapshot);");
  });
});
