import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";
import { buildGovernanceMirrorSummary } from "./enterprisePostgresGovernanceWrites";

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
