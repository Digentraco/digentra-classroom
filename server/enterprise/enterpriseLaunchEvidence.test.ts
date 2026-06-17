import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseRiskRegister,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import {
  buildEnterpriseLaunchEvidencePacket,
  buildLaunchApprovalGate
} from "./enterpriseLaunchEvidence";

const now = new Date("2026-06-15T12:00:00.000Z");

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function snapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    ...overrides
  };
}

function riskRegister(overrides: Partial<EnterpriseRiskRegister> = {}): EnterpriseRiskRegister {
  return {
    critical: 0,
    generatedAt: now.toISOString(),
    info: 0,
    items: [],
    open: 0,
    resolved: 0,
    tenantId: "tenant_unit",
    topRisks: [],
    total: 0,
    warning: 0,
    watch: 0,
    ...overrides
  };
}

function auditEntry(action: AuditAction, overrides: Partial<AuditLogEntry> = {}): AuditLogEntry {
  return {
    action,
    actorId: "owner_unit",
    actorName: "Owner User",
    actorRoles: ["owner"],
    createdAt: now.toISOString(),
    entityId: "tenant_unit",
    entityType: "enterprise",
    id: `audit_${action}`,
    tenantId: "tenant_unit",
    ...overrides
  };
}

describe("enterprise launch evidence", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("blocks launch approval when tenant activation and critical-risk remediation are missing", () => {
    const gate = buildLaunchApprovalGate(
      snapshot({
        tenant: {
          ...enterpriseSnapshot.tenant,
          status: "implementation"
        }
      }),
      [],
      () =>
        riskRegister({
          critical: 1,
          open: 1,
          total: 1,
          topRisks: [
            {
              category: "security",
              detectedAt: now.toISOString(),
              id: "risk_sso",
              message: "SSO owner approval is missing.",
              recommendedAction: "Assign SSO owner approval before launch.",
              severity: "critical",
              status: "open",
              title: "SSO launch risk"
            }
          ]
        })
    );

    expect(gate.status).toBe("blocked");
    expect(gate.criticalRisks).toBe(1);
    expect(gate.requiredApproverRoles).toContain("owner");
    expect(gate.requirements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "tenant_activation",
          status: "blocked"
        }),
        expect.objectContaining({
          id: "risk_remediation_plan",
          status: "blocked"
        })
      ])
    );
    expect(gate.recommendedActions).toContain("Assign SSO owner approval before launch.");
  });

  it("marks launch evidence signed off when owner sign-off audit exists", () => {
    const packet = buildEnterpriseLaunchEvidencePacket(
      snapshot({
        tenant: {
          ...enterpriseSnapshot.tenant,
          status: "active"
        }
      }),
      [
        auditEntry("tenant.launch.signed_off", {
          actorId: "owner_1",
          actorName: "District Owner",
          metadata: {
            criticalRisksAcknowledged: true,
            note: "Approved for rollout.",
            warningsAcknowledged: true
          }
        })
      ],
      () => riskRegister()
    );

    expect(packet.generatedAt).toBe(now.toISOString());
    expect(packet.launchStatus).toBe("signed_off");
    expect(packet.ownerSignOff).toMatchObject({
      criticalRisksAcknowledged: true,
      note: "Approved for rollout.",
      signedOffById: "owner_1",
      signedOffByName: "District Owner",
      status: "signed_off",
      warningsAcknowledged: true
    });
    expect(packet.auditTrail).toHaveLength(1);
    expect(packet.evidenceItems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "owner_signoff",
          status: "complete"
        })
      ])
    );
  });
});
