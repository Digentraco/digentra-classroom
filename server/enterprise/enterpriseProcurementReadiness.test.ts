import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseAccessibilitySummary,
  EnterpriseContinuitySummary,
  EnterpriseLegalPrivacySummary,
  EnterpriseProcurementEvidenceItem,
  EnterpriseServiceHealthSummary,
  EnterpriseSnapshot,
  EnterpriseSupportSlaSummary,
  EnterpriseTrustEvidencePacket
} from "../../src/features/enterprise/types";
import {
  buildEnterpriseProcurementReadinessPacket,
  procurementEvidenceStatus,
  procurementStatusFromItems,
  type EnterpriseProcurementReadinessDependencies
} from "./enterpriseProcurementReadiness";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function evidenceItem(
  status: EnterpriseProcurementEvidenceItem["status"]
): EnterpriseProcurementEvidenceItem {
  return {
    id: `evidence_${status}`,
    label: `Evidence ${status}`,
    ownerRole: "owner",
    status,
    evidence: [`${status} evidence`]
  };
}

function readySnapshot(): EnterpriseSnapshot {
  const snapshot = clone(enterpriseSnapshot);

  return {
    ...snapshot,
    securityPolicy: {
      ...snapshot.securityPolicy,
      allowedEmailDomains: ["northview.edu"],
      dataRetentionDays: 365
    },
    sso: {
      ...snapshot.sso,
      enforcedForStaff: true,
      status: "connected"
    }
  };
}

function trustPacket(
  overrides: Partial<EnterpriseTrustEvidencePacket> = {}
): EnterpriseTrustEvidencePacket {
  const snapshot = enterpriseSnapshot;

  return {
    tenantId: snapshot.tenant.id,
    tenantName: snapshot.tenant.name,
    generatedAt: "2026-06-14T00:00:00.000Z",
    status: "ready",
    score: 100,
    executiveSummary: [],
    controls: [
      {
        id: "unit_trust_control",
        label: "Unit trust control",
        category: "security",
        status: "met",
        ownerRole: "owner",
        evidence: ["ready"]
      }
    ],
    sections: [],
    recommendedActions: [],
    auditIntegrity: {
      checkedAt: "2026-06-14T00:00:00.000Z",
      latestHash: "unit_hash",
      sealedEntries: 1,
      totalEntries: 1,
      valid: true
    },
    launchReadiness: {
      ...snapshot.launchReadiness,
      ready: true,
      blockers: 0,
      warnings: 0,
      requiredSteps: 1,
      completedRequiredSteps: 1,
      checks: []
    },
    identitySummary: {
      directoryEventsDeadLetter: 0,
      directoryEventsQueued: 0,
      directoryEventsRetrying: 0,
      directorySyncJobs: 1,
      directorySyncRuns: 1,
      enabledClaimMappings: 1,
      enforcedForStaff: true,
      latestDirectorySyncStatus: "completed",
      ssoProvider: snapshot.sso.provider,
      ssoStatus: "connected",
      webhookConfigured: true
    },
    rosterSummary: {
      activeStudents: 20,
      activeTeachers: 2,
      deprovisionedTeachers: 0,
      openImportIssues: 0,
      rosterSyncRuns: 1
    },
    dataGovernanceSummary: {
      dataExports: 0,
      legalHoldEnabled: false,
      openDataSubjectRequests: 0,
      retentionDays: 365,
      retentionRuns: 1
    },
    policySummary: {
      activeWorkOrders: 0,
      completedWorkOrders: 0,
      criticalOpenViolations: 0,
      enabledPolicies: 1,
      openViolations: 0
    },
    accessibilitySummary: {
      artifactsTotal: 1,
      blocked: 0,
      needsReview: 0,
      ready: 1,
      status: "ready"
    },
    operationsSummary: {
      activeIncidents: 0,
      averageServiceUptimePercent: 99.95,
      breachedIncidentSlas: 0,
      continuityStatus: "ready",
      degradedServices: 0,
      downServices: 0,
      failedBackups: 0,
      launchWorkOrdersBreached: 0,
      launchWorkOrdersOpen: 0,
      legalDocumentsExpired: 0,
      legalDocumentsPending: 0,
      legalPrivacyStatus: "ready",
      postmortemRequired: 0,
      serviceHealthStatus: "operational",
      sev1Incidents: 0,
      sev2Incidents: 0,
      supportCasesActive: 0,
      supportCasesBreached: 0,
      supportCasesDueSoon: 0,
      supportSlaStatus: "ready"
    },
    reportExportSummary: {
      total: 0
    },
    ...overrides
  };
}

function readyDependencies(
  overrides: Partial<EnterpriseProcurementReadinessDependencies> = {}
): EnterpriseProcurementReadinessDependencies {
  return {
    buildAccessibilitySummary: (snapshot) => ({
      artifacts: [],
      artifactsTotal: 1,
      blocked: 0,
      generatedAt: "2026-06-14T00:00:00.000Z",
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
      latestRestoreDrillStatus: "passed",
      recommendedActions: [],
      retainedBackups: 1,
      restoreDrills: [],
      status: "ready",
      tenantId: snapshot.tenant.id
    } satisfies EnterpriseContinuitySummary),
    buildLegalPrivacySummary: (snapshot) => ({
      accepted: 1,
      documents: [],
      documentsTotal: 1,
      expired: 0,
      generatedAt: "2026-06-14T00:00:00.000Z",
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
    buildTrustEvidencePacket: () => trustPacket(),
    ...overrides
  };
}

describe("enterprise procurement readiness", () => {
  it("prioritizes blocked procurement evidence over attention and ready states", () => {
    expect(
      procurementStatusFromItems([
        evidenceItem("ready"),
        evidenceItem("needs_attention"),
        evidenceItem("blocked")
      ])
    ).toBe("blocked");
    expect(procurementStatusFromItems([evidenceItem("ready"), evidenceItem("needs_attention")])).toBe(
      "needs_attention"
    );
    expect(procurementEvidenceStatus(false, false)).toBe("ready");
    expect(procurementEvidenceStatus(false, true)).toBe("needs_attention");
    expect(procurementEvidenceStatus(true, true)).toBe("blocked");
  });

  it("builds a ready procurement packet when all evidence dependencies are ready", () => {
    const packet = buildEnterpriseProcurementReadinessPacket(
      readySnapshot(),
      [],
      readyDependencies()
    );

    expect(packet.status).toBe("ready");
    expect(packet.score).toBe(100);
    expect(packet.evidenceItems).toHaveLength(9);
    expect(packet.requiredActions).toEqual([]);
    expect(packet.trustEvidenceScore).toBe(100);
  });

  it("carries blocked trust evidence into procurement readiness actions", () => {
    const packet = buildEnterpriseProcurementReadinessPacket(
      readySnapshot(),
      [],
      readyDependencies({
        buildTrustEvidencePacket: () =>
          trustPacket({
            recommendedActions: ["Resolve blocked trust evidence."],
            score: 70,
            status: "blocked"
          })
      })
    );

    expect(packet.status).toBe("blocked");
    expect(packet.score).toBe(62);
    expect(packet.requiredActions).toContain("Resolve blocked trust evidence.");
    expect(packet.evidenceItems[0]).toMatchObject({
      id: "procurement_trust_evidence",
      status: "blocked"
    });
  });

  it("carries degraded storage ledger evidence into procurement readiness", () => {
    const packet = buildEnterpriseProcurementReadinessPacket(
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
    const serviceHealthEvidence = packet.evidenceItems.find(
      (item) => item.id === "procurement_service_health"
    );

    expect(packet.status).toBe("needs_attention");
    expect(packet.requiredActions).toContain(
      "Migrate enterprise state storage to the current partitioned release format and confirm backups."
    );
    expect(serviceHealthEvidence).toMatchObject({
      action:
        "Migrate enterprise state storage to the current partitioned release format and confirm backups.",
      status: "needs_attention"
    });
    expect(serviceHealthEvidence?.evidence).toContain(
      "Storage ledger: State storage format: legacy_json."
    );
  });
});
