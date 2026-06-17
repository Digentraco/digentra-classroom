import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseRiskRegister,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import { buildEnterpriseRenewalEvidencePacket } from "./enterpriseRenewalEvidence";

const now = new Date("2026-06-15T12:00:00.000Z");

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function riskRegister(overrides: Partial<EnterpriseRiskRegister> = {}): EnterpriseRiskRegister {
  return {
    critical: 1,
    generatedAt: now.toISOString(),
    info: 0,
    items: [
      {
        category: "security",
        detectedAt: "2026-06-14T00:00:00.000Z",
        evidence: "SSO enforcement is not complete.",
        id: "risk_sso",
        message: "Identity controls need owner review.",
        recommendedAction: "Assign owner review for SSO enforcement.",
        severity: "critical",
        status: "open",
        title: "SSO enforcement gap"
      }
    ],
    open: 1,
    resolved: 0,
    tenantId: "tenant_unit",
    topRisks: [
      {
        category: "security",
        detectedAt: "2026-06-14T00:00:00.000Z",
        evidence: "SSO enforcement is not complete.",
        id: "risk_sso",
        message: "Identity controls need owner review.",
        recommendedAction: "Assign owner review for SSO enforcement.",
        severity: "critical",
        status: "open",
        title: "SSO enforcement gap"
      }
    ],
    total: 1,
    warning: 0,
    watch: 0,
    ...overrides
  };
}

function snapshot(): EnterpriseSnapshot {
  return clone(enterpriseSnapshot);
}

describe("enterprise renewal evidence", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("builds a blocked renewal packet from critical risk evidence", () => {
    const packet = buildEnterpriseRenewalEvidencePacket(
      snapshot(),
      [],
      undefined,
      () => riskRegister()
    );

    expect(packet.generatedAt).toBe(now.toISOString());
    expect(packet.readinessStatus).toBe("blocked");
    expect(packet.riskRegister.critical).toBe(1);
    expect(packet.risks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "enterprise_risk_sso",
          label: "SSO enforcement gap",
          severity: "critical"
        })
      ])
    );
    expect(packet.requiredActions).toContain("Assign owner review for SSO enforcement.");
    expect(packet.sections.map((section) => section.heading)).toEqual([
      "Enterprise Risk Register",
      "Risk Remediation Evidence",
      "Adoption Evidence",
      "Governance Evidence",
      "Implementation Evidence",
      "Customer Success Evidence"
    ]);
  });

  it("passes report period input through to the usage summary window", () => {
    const packet = buildEnterpriseRenewalEvidencePacket(
      snapshot(),
      [],
      {
        periodEnd: "2026-06-15T23:59:59.000Z",
        periodStart: "2026-06-01T00:00:00.000Z"
      },
      () => riskRegister({ critical: 0, topRisks: [] })
    );

    expect(packet.periodStart).toBe("2026-06-01T00:00:00.000Z");
    expect(packet.periodEnd).toBe("2026-06-15T23:59:59.000Z");
    expect(packet.usageSummary).toEqual(
      expect.objectContaining({
        activeStudents: expect.any(Number),
        activeTeachers: expect.any(Number),
        resourcesGenerated: expect.any(Number)
      })
    );
  });
});
