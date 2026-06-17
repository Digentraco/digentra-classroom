import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalPolicyViolationStatusUpdate } from "./enterpriseLocalPolicyViolationStatusUpdate";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  PolicyViolation
} from "./types";

const now = "2026-06-17T06:00:00.000Z";

function policyViolation(overrides?: Partial<PolicyViolation>): PolicyViolation {
  return {
    id: "violation_policy_export_001",
    tenantId: enterpriseSnapshot.tenant.id,
    decisionId: "decision_policy_export_001",
    action: "resource.share",
    severity: "critical",
    status: "open",
    actorId: enterpriseSnapshot.user.id,
    actorName: enterpriseSnapshot.user.name,
    entityType: "resource",
    entityId: "res_template_water_cycle",
    reasons: ["Resource export requires approval."],
    createdAt: "2026-06-01T00:00:00.000Z",
    ...overrides
  };
}

function snapshotWithViolation(violation: PolicyViolation = policyViolation()): EnterpriseSnapshot {
  const base = structuredClone(enterpriseSnapshot);
  return {
    ...base,
    policyViolations: [violation, ...base.policyViolations]
  };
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

describe("enterprise local policy violation status update", () => {
  it("acknowledges policy violations with timestamp, actor, and audit evidence", () => {
    const result = runLocalPolicyViolationStatusUpdate({
      violationId: "violation_policy_export_001",
      input: {
        status: "acknowledged"
      },
      snapshot: snapshotWithViolation(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.violation).toMatchObject({
      id: "violation_policy_export_001",
      status: "acknowledged",
      acknowledgedAt: now,
      acknowledgedBy: enterpriseSnapshot.user.name
    });
    expect(result.snapshot.policyViolations[0]).toEqual(result.violation);
    expect(result.auditLog[0]).toMatchObject({
      action: "policy.violation.acknowledged",
      entityType: "policy_violation",
      entityId: "violation_policy_export_001",
      metadata: {
        status: "acknowledged",
        resolutionNote: null
      }
    });
  });

  it("resolves policy violations only when a resolution note is provided", () => {
    expect(() =>
      runLocalPolicyViolationStatusUpdate({
        violationId: "violation_policy_export_001",
        input: {
          status: "resolved"
        },
        snapshot: snapshotWithViolation(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Resolution note is required.");

    const result = runLocalPolicyViolationStatusUpdate({
      violationId: "violation_policy_export_001",
      input: {
        status: "resolved",
        resolutionNote: "  Approval workflow evidence attached.  "
      },
      snapshot: snapshotWithViolation(
        policyViolation({
          status: "acknowledged",
          acknowledgedAt: "2026-06-10T00:00:00.000Z",
          acknowledgedBy: "Prior Reviewer"
        })
      ),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.violation).toMatchObject({
      status: "resolved",
      acknowledgedAt: "2026-06-10T00:00:00.000Z",
      acknowledgedBy: "Prior Reviewer",
      resolvedAt: now,
      resolvedBy: enterpriseSnapshot.user.name,
      resolutionNote: "Approval workflow evidence attached."
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "policy.violation.resolved",
      metadata: {
        status: "resolved",
        resolutionNote: "Approval workflow evidence attached."
      }
    });
  });

  it("rejects missing policy violations without writing audit evidence", () => {
    expect(() =>
      runLocalPolicyViolationStatusUpdate({
        violationId: "missing_violation",
        input: {
          status: "acknowledged"
        },
        snapshot: snapshotWithViolation(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
  });
});
