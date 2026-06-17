import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseAccessibilitySummary,
  EnterpriseContinuitySummary,
  EnterpriseLegalPrivacySummary,
  EnterpriseServiceHealthSummary,
  EnterpriseSnapshot,
  EnterpriseSupportSlaSummary,
  EnterpriseTrustEvidenceControl
} from "../../src/features/enterprise/types";
import {
  buildEnterpriseTrustEvidencePacket,
  trustStatusFromControls,
  type EnterpriseTrustEvidenceDependencies
} from "./enterpriseTrustEvidence";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function trustControl(
  status: EnterpriseTrustEvidenceControl["status"]
): EnterpriseTrustEvidenceControl {
  return {
    id: `control_${status}`,
    label: `Control ${status}`,
    category: "security",
    status,
    ownerRole: "owner",
    evidence: [`${status} evidence`]
  };
}

function readySnapshot(): EnterpriseSnapshot {
  const snapshot = clone(enterpriseSnapshot);

  return {
    ...snapshot,
    accessReviews: [
      {
        id: "access_review_unit",
        tenantId: snapshot.tenant.id,
        status: "completed",
        periodStart: "2026-06-01T00:00:00.000Z",
        periodEnd: "2026-06-30T23:59:59.000Z",
        reviewerId: "user_001",
        reviewerName: "Unit Test Admin",
        reviewerRoles: ["owner"],
        createdAt: "2026-06-14T00:00:00.000Z",
        completedAt: "2026-06-14T01:00:00.000Z",
        totalStaffAccounts: 2,
        totalStudentAccounts: 20,
        activeSessions: 0,
        privilegedAccounts: 1,
        deprovisionedAccounts: 0,
        findings: [],
        resolvedFindingCount: 0
      }
    ],
    aiSafetyEvaluations: [],
    dataSubjectRequests: [],
    enterpriseIncidents: [],
    idpDirectoryEventQueue: [],
    idpDirectorySyncRuns: [
      {
        id: "idp_run_unit",
        tenantId: snapshot.tenant.id,
        providerName: "Google Workspace",
        mode: "dry_run",
        status: "completed",
        summary: {
          usersSeen: 22,
          staffToCreate: 0,
          staffToUpdate: 0,
          staffToDeprovision: 0,
          sessionsToRevoke: 0,
          skipped: 0,
          warnings: 0,
          errors: 0
        },
        issues: [],
        requestedById: "user_001",
        requestedByName: "Unit Test Admin",
        createdAt: "2026-06-14T00:00:00.000Z"
      }
    ],
    launchReadiness: {
      ...snapshot.launchReadiness,
      ready: true,
      blockers: 0,
      warnings: 0,
      requiredSteps: 1,
      completedRequiredSteps: 1,
      checks: []
    },
    launchWorkOrders: [],
    policyViolations: [],
    rosterImportIssueQueue: [],
    sessions: [],
    sso: {
      ...snapshot.sso,
      enforcedForStaff: true,
      status: "connected"
    }
  };
}

function readyDependencies(
  overrides: Partial<EnterpriseTrustEvidenceDependencies> = {}
): EnterpriseTrustEvidenceDependencies {
  return {
    buildAccessibilitySummary: (snapshot) => ({
      artifacts: [],
      artifactsTotal: 1,
      blocked: 0,
      generatedAt: "2026-06-14T00:00:00.000Z",
      latestReviewAt: "2026-06-14T00:00:00.000Z",
      needsReview: 0,
      ready: 1,
      recommendedActions: [],
      status: "ready",
      tenantId: snapshot.tenant.id
    } satisfies EnterpriseAccessibilitySummary),
    buildContinuitySummary: (snapshot) => ({
      backupRuns: 1,
      backups: [],
      completedBackups: 1,
      encryptedBackups: 1,
      failedBackups: 0,
      generatedAt: "2026-06-14T00:00:00.000Z",
      latestBackupAt: "2026-06-14T00:00:00.000Z",
      latestRestoreDrillAt: "2026-06-14T00:00:00.000Z",
      latestRestoreDrillStatus: "passed",
      recommendedActions: [],
      retainedBackups: 1,
      restoreDrills: [],
      rpoMinutes: 60,
      rtoMinutes: 90,
      status: "ready",
      tenantId: snapshot.tenant.id
    } satisfies EnterpriseContinuitySummary),
    buildLegalPrivacySummary: (snapshot) => ({
      accepted: 1,
      documents: [],
      documentsTotal: 1,
      expired: 0,
      generatedAt: "2026-06-14T00:00:00.000Z",
      latestAcceptedAt: "2026-06-14T00:00:00.000Z",
      needsReview: 0,
      pending: 0,
      recommendedActions: [],
      status: "ready",
      tenantId: snapshot.tenant.id
    } satisfies EnterpriseLegalPrivacySummary),
    buildServiceHealthSummary: (snapshot) => ({
      averageUptimePercent: 99.95,
      checks: [],
      degraded: 0,
      down: 0,
      generatedAt: "2026-06-14T00:00:00.000Z",
      maintenance: 0,
      operational: 1,
      p95LatencyMs: 120,
      recommendedActions: [],
      servicesTotal: 1,
      status: "operational",
      tenantId: snapshot.tenant.id
    } satisfies EnterpriseServiceHealthSummary),
    buildSupportSlaSummary: (snapshot) => ({
      active: 0,
      averageFirstResponseMinutes: 20,
      breached: 0,
      cases: [],
      casesTotal: 0,
      dueSoon: 0,
      generatedAt: "2026-06-14T00:00:00.000Z",
      p1: 0,
      p2: 0,
      recommendedActions: [],
      resolved: 0,
      status: "ready",
      tenantId: snapshot.tenant.id
    } satisfies EnterpriseSupportSlaSummary),
    getIncidentSlaStatus: () => "on_track",
    ...overrides
  };
}

describe("enterprise trust evidence", () => {
  it("prioritizes blocked controls above attention and ready states", () => {
    expect(
      trustStatusFromControls([
        trustControl("met"),
        trustControl("needs_attention"),
        trustControl("blocked")
      ])
    ).toBe("blocked");
    expect(trustStatusFromControls([trustControl("met"), trustControl("needs_attention")])).toBe(
      "needs_attention"
    );
    expect(trustStatusFromControls([trustControl("met")])).toBe("ready");
  });

  it("builds a ready trust packet from classroom, governance, and operations evidence", () => {
    const packet = buildEnterpriseTrustEvidencePacket(readySnapshot(), [], readyDependencies());

    expect(packet.status).toBe("ready");
    expect(packet.score).toBe(100);
    expect(packet.identitySummary.latestDirectorySyncStatus).toBe("completed");
    expect(packet.auditIntegrity.valid).toBe(true);
    expect(packet.recommendedActions).toEqual([]);
  });

  it("marks service health dependency failures as blocked enterprise trust evidence", () => {
    const packet = buildEnterpriseTrustEvidencePacket(
      readySnapshot(),
      [],
      readyDependencies({
        buildServiceHealthSummary: (snapshot) => ({
          averageUptimePercent: 91,
          checks: [],
          degraded: 0,
          down: 1,
          generatedAt: "2026-06-14T00:00:00.000Z",
          maintenance: 0,
          operational: 0,
          p95LatencyMs: 800,
          recommendedActions: ["Open an incident for down services."],
          servicesTotal: 1,
          status: "down",
          tenantId: snapshot.tenant.id
        } satisfies EnterpriseServiceHealthSummary)
      })
    );

    expect(packet.status).toBe("blocked");
    expect(packet.score).toBeLessThan(100);
    expect(packet.operationsSummary.downServices).toBe(1);
    expect(packet.controls.find((control) => control.id === "platform_service_health")).toMatchObject({
      status: "blocked"
    });
  });

  it("carries storage ledger evidence into degraded service health controls", () => {
    const packet = buildEnterpriseTrustEvidencePacket(
      readySnapshot(),
      [],
      readyDependencies({
        buildServiceHealthSummary: (snapshot) => ({
          averageUptimePercent: 99.4,
          checks: [
            {
              id: "svc_storage",
              tenantId: snapshot.tenant.id,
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
          ],
          degraded: 1,
          down: 0,
          generatedAt: "2026-06-14T00:00:00.000Z",
          maintenance: 0,
          operational: 0,
          p95LatencyMs: 95,
          recommendedActions: [
            "Migrate enterprise state storage to the current partitioned release format and confirm backups."
          ],
          servicesTotal: 1,
          status: "degraded",
          tenantId: snapshot.tenant.id
        } satisfies EnterpriseServiceHealthSummary)
      })
    );
    const serviceHealthControl = packet.controls.find(
      (control) => control.id === "platform_service_health"
    );
    const operationsSection = packet.sections.find(
      (section) => section.heading === "Operations and Incident Response"
    );

    expect(serviceHealthControl).toMatchObject({
      action:
        "Migrate enterprise state storage to the current partitioned release format and confirm backups.",
      status: "needs_attention"
    });
    expect(serviceHealthControl?.evidence).toContain(
      "Storage ledger: State storage format: legacy_json."
    );
    expect(operationsSection?.evidence).toContain(
      "Storage ledger: State storage format: legacy_json."
    );
    expect(packet.recommendedActions).toContain(
      "Migrate enterprise state storage to the current partitioned release format and confirm backups."
    );
  });
});
