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
        approvalStatus: "approved",
        effectiveAt: "2026-06-20T09:00:00.000Z",
        changeSummary: "Escalate sharing policy.",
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
      version: 2,
      previousVersion: 1,
      approvalStatus: "approved",
      effectiveAt: "2026-06-20T09:00:00.000Z",
      approvedAt: now,
      approvedByName: enterpriseSnapshot.user.name,
      changeSummary: "Escalate sharing policy.",
      organizationUnitIds: ["org_school_northview_elementary", "org_school_northview_middle"],
      updatedAt: now
    });
    expect(result.rule.versionHistory).toEqual([
      expect.objectContaining({
        effect: "require_approval",
        severity: "warning",
        status: "enabled",
        version: 1
      })
    ]);
    expect(result.snapshot.compliancePolicies.find((rule) => rule.id === "policy_share_requires_review")).toEqual(
      result.rule
    );
    expect(result.auditLog[0]).toMatchObject({
      action: "policy.rule.updated",
      entityType: "policy",
      entityId: "policy_share_requires_review",
      metadata: {
        approvalStatus: "approved",
        approvedByName: enterpriseSnapshot.user.name,
        changeSummary: "Escalate sharing policy.",
        status: "disabled",
        effect: "block",
        severity: "critical",
        effectiveAt: "2026-06-20T09:00:00.000Z",
        previousVersion: "1",
        version: "2",
        organizationUnitIds: "org_school_northview_elementary,org_school_northview_middle"
      }
    });
  });

  it("restores a retained policy version as a new version", () => {
    const baseSnapshot = snapshot();
    const policy = baseSnapshot.compliancePolicies.find(
      (rule) => rule.id === "policy_share_requires_review"
    );

    if (!policy) {
      throw new Error("Expected policy fixture.");
    }

    policy.version = 3;
    policy.effect = "block";
    policy.severity = "critical";
    policy.organizationUnitIds = ["org_school_northview_middle"];
    policy.versionHistory = [
      {
        approvalStatus: "approved",
        createdAt: "2026-06-13T12:00:00.000Z",
        effect: "require_approval",
        organizationUnitIds: ["org_school_northview_elementary"],
        severity: "warning",
        status: "enabled",
        version: 1
      }
    ];

    const result = runLocalCompliancePolicyRuleUpdate({
      input: {
        id: "policy_share_requires_review",
        status: "enabled",
        effect: "block",
        severity: "critical",
        approvalStatus: "approved",
        rollbackVersion: 1,
        changeSummary: "Restore school sharing v1."
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.rule).toMatchObject({
      effect: "require_approval",
      organizationUnitIds: ["org_school_northview_elementary"],
      previousVersion: 3,
      rollbackVersion: 1,
      severity: "warning",
      version: 4
    });
    expect(result.rule.versionHistory).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ version: 1, effect: "require_approval" }),
        expect.objectContaining({ version: 3, effect: "block" })
      ])
    );
    expect(result.auditLog[0]).toMatchObject({
      metadata: {
        changeSummary: "Restore school sharing v1.",
        effect: "require_approval",
        rollbackTargetStatus: "enabled",
        rollbackVersion: "1",
        version: "4"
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
