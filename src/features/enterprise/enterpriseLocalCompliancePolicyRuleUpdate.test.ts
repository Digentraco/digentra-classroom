import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  normalizePolicyOrganizationUnitIds,
  runLocalCompliancePolicyRuleUpdate
} from "./enterpriseLocalCompliancePolicyRuleUpdate";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-17T12:00:00.000Z";

function snapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function auditEntry(
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    id: `audit_${action}_${entityId ?? "none"}`,
    tenantId: enterpriseSnapshot.tenant.id,
    actorId: enterpriseSnapshot.user.id,
    actorName: enterpriseSnapshot.user.name,
    actorRoles: enterpriseSnapshot.user.roles,
    action,
    entityType,
    entityId,
    createdAt: now,
    metadata
  };
}

describe("enterprise local compliance policy rule update", () => {
  it("normalizes scoped organization unit ids", () => {
    expect(normalizePolicyOrganizationUnitIds(["org_a", "", "org_b", "org_a"])).toEqual([
      "org_a",
      "org_b"
    ]);
    expect(normalizePolicyOrganizationUnitIds([])).toBeUndefined();
  });

  it("updates compliance policy rules with scoped units and audit evidence", () => {
    const result = runLocalCompliancePolicyRuleUpdate({
      input: {
        id: "policy_share_requires_review",
        status: "disabled",
        effect: "block",
        severity: "critical",
        organizationUnitIds: [
          "org_school_northview_elementary",
          "org_school_northview_middle",
          "org_school_northview_elementary"
        ]
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.rule).toMatchObject({
      id: "policy_share_requires_review",
      status: "disabled",
      effect: "block",
      severity: "critical",
      organizationUnitIds: ["org_school_northview_elementary", "org_school_northview_middle"],
      updatedAt: now
    });
    expect(result.snapshot.compliancePolicies.find((rule) => rule.id === "policy_share_requires_review")).toEqual(
      result.rule
    );
    expect(result.auditLog[0]).toMatchObject({
      action: "policy.rule.updated",
      entityType: "policy",
      entityId: "policy_share_requires_review",
      metadata: {
        status: "disabled",
        effect: "block",
        severity: "critical",
        organizationUnitIds: "org_school_northview_elementary,org_school_northview_middle"
      }
    });
  });

  it("rejects missing compliance policy rules", () => {
    expect(() =>
      runLocalCompliancePolicyRuleUpdate({
        input: {
          id: "missing_policy",
          status: "enabled",
          effect: "allow",
          severity: "info"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
  });
});
