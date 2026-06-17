import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseAccessibilitySummary,
  EnterpriseContinuitySummary,
  EnterpriseIncident,
  EnterpriseLegalPrivacySummary,
  EnterpriseSnapshot,
  EnterpriseSupportSlaSummary,
  PolicyViolation
} from "../../src/features/enterprise/types";
import {
  buildEnterpriseRiskRegister,
  type EnterpriseRiskRegisterDependencies
} from "./enterpriseRiskRegister";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function healthySnapshot(): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    aiSafetyEvaluations: [],
    dataSubjectRequests: [],
    enterpriseIncidents: [],
    launchSlaDigests: [],
    launchWorkOrders: [],
    launchReadiness: {
      ...enterpriseSnapshot.launchReadiness,
      checks: []
    },
    planLimitEvents: [],
    policyViolations: [],
    serviceHealthChecks: [],
    sso: {
      ...enterpriseSnapshot.sso,
      enforcedForStaff: true,
      status: "connected"
    },
    tenant: {
      ...enterpriseSnapshot.tenant,
      billingStatus: "active"
    },
    tenantHealth: {
      ...enterpriseSnapshot.tenantHealth,
      recommendedActions: [],
      score: 100,
      status: "healthy"
    }
  };
}

function readyDependencies(
  overrides: Partial<EnterpriseRiskRegisterDependencies> = {}
): EnterpriseRiskRegisterDependencies {
  return {
    buildAccessibilitySummary: (snapshot) =>
      ({
        artifacts: [],
        artifactsTotal: 0,
        blocked: 0,
        generatedAt: "2026-06-14T00:00:00.000Z",
        needsReview: 0,
        ready: 0,
        recommendedActions: [],
        status: "ready",
        tenantId: snapshot.tenant.id
      }) as unknown as EnterpriseAccessibilitySummary,
    buildContinuitySummary: (snapshot) =>
      ({
        completedBackups: 1,
        failedBackups: 0,
        generatedAt: "2026-06-14T00:00:00.000Z",
        latestRestoreDrillStatus: "passed",
        recommendedActions: [],
        status: "ready",
        tenantId: snapshot.tenant.id
      }) as unknown as EnterpriseContinuitySummary,
    buildLegalPrivacySummary: (snapshot) =>
      ({
        accepted: 1,
        documentsTotal: 1,
        expired: 0,
        generatedAt: "2026-06-14T00:00:00.000Z",
        pending: 0,
        recommendedActions: [],
        status: "ready",
        tenantId: snapshot.tenant.id
      }) as unknown as EnterpriseLegalPrivacySummary,
    buildSupportSlaSummary: (snapshot) =>
      ({
        active: 0,
        breached: 0,
        cases: [],
        dueSoon: 0,
        generatedAt: "2026-06-14T00:00:00.000Z",
        recommendedActions: [],
        status: "ready",
        tenantId: snapshot.tenant.id
      }) as unknown as EnterpriseSupportSlaSummary,
    incidentSlaStatus: (incident: EnterpriseIncident) => incident.slaStatus,
    ...overrides
  };
}

function policyViolation(input: Partial<PolicyViolation> & Pick<PolicyViolation, "id" | "severity" | "status">): PolicyViolation {
  return {
    tenantId: enterpriseSnapshot.tenant.id,
    decisionId: `decision_${input.id}`,
    action: "resource.generate",
    actorId: "user_001",
    actorName: "Unit Test Admin",
    entityType: "resource",
    entityId: `resource_${input.id}`,
    reasons: [`Policy risk ${input.id}`],
    createdAt: input.createdAt ?? "2026-06-14T00:00:00.000Z",
    ...input
  };
}

describe("enterprise risk register", () => {
  it("sorts critical open risks above warnings and exposes counts", () => {
    const snapshot = {
      ...healthySnapshot(),
      policyViolations: [
        policyViolation({
          createdAt: "2026-06-13T00:00:00.000Z",
          id: "warning_acknowledged",
          severity: "warning",
          status: "acknowledged"
        }),
        policyViolation({
          createdAt: "2026-06-14T00:00:00.000Z",
          id: "critical_open",
          severity: "critical",
          status: "open"
        })
      ]
    };

    const register = buildEnterpriseRiskRegister(snapshot, readyDependencies());

    expect(register.total).toBe(2);
    expect(register.critical).toBe(1);
    expect(register.warning).toBe(1);
    expect(register.open).toBe(1);
    expect(register.watch).toBe(1);
    expect(register.topRisks[0]).toMatchObject({
      category: "policy",
      entityId: "critical_open",
      severity: "critical",
      status: "open"
    });
  });

  it("adds dependency-driven readiness risks", () => {
    const register = buildEnterpriseRiskRegister(
      healthySnapshot(),
      readyDependencies({
        buildContinuitySummary: (snapshot) =>
          ({
            completedBackups: 0,
            failedBackups: 1,
            generatedAt: "2026-06-14T00:00:00.000Z",
            latestRestoreDrillStatus: "failed",
            recommendedActions: ["Run a successful restore drill."],
            status: "blocked",
            tenantId: snapshot.tenant.id
          }) as unknown as EnterpriseContinuitySummary
      })
    );

    expect(register.total).toBe(1);
    expect(register.topRisks[0]).toMatchObject({
      category: "continuity",
      recommendedAction: "Run a successful restore drill.",
      severity: "critical",
      status: "open"
    });
  });

  it("promotes degraded storage ledger health into an actionable service risk", () => {
    const register = buildEnterpriseRiskRegister(
      {
        ...healthySnapshot(),
        serviceHealthChecks: [
          {
            id: "svc_storage",
            tenantId: enterpriseSnapshot.tenant.id,
            name: "Local Storage Ledger",
            category: "storage",
            status: "degraded",
            uptimePercent: 99.9,
            latencyMs: 95,
            checkedAt: "2026-06-14T00:00:00.000Z",
            ownerRole: "owner",
            evidence: [
              "State storage format: legacy_json.",
              "Active state write release: unavailable.",
              "State manifest backup is not available yet."
            ],
            action:
              "Migrate enterprise state storage to the current partitioned release format and confirm backups."
          }
        ]
      },
      readyDependencies()
    );

    expect(register.total).toBe(1);
    expect(register.topRisks[0]).toMatchObject({
      category: "service_health",
      entityId: "svc_storage",
      recommendedAction:
        "Migrate enterprise state storage to the current partitioned release format and confirm backups.",
      severity: "warning",
      status: "watch"
    });
    expect(register.topRisks[0]?.evidence).toContain("State storage format: legacy_json.");
    expect(register.topRisks[0]?.evidence).toContain("State manifest backup is not available yet.");
  });
});
