import { describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditIntegrityReport,
  AuditLogEntry,
  EnterpriseProcurementReadinessPacket,
  EnterpriseReportExport,
  EnterpriseRenewalEvidencePacket,
  EnterpriseRiskRegister,
  EnterpriseRiskRemediationPlan,
  EnterpriseTrustEvidencePacket,
  EnterpriseUsageReport,
  LaunchEvidencePacket,
  PlanUsageSnapshot
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  recordCountForAccessReviewEvidence,
  recordCountForEnterpriseEvidenceBundle
} from "./enterpriseEvidenceRecordCounts";
import {
  applyEnterpriseReportExportSnapshotPatch,
  buildEnterpriseReportExportArtifacts,
  reportExportCompletedAuditMetadata,
  reportExportRequestedAuditMetadata,
  runEnterpriseReportExportWorkflow,
  type EnterpriseReportExportDependencies
} from "./enterpriseReportExport";

const now = "2026-06-15T10:00:00.000Z";
const actor = {
  id: "owner_unit",
  tenantId: enterpriseSnapshot.tenant.id,
  name: "Owner Unit"
};

function auditIntegrity(totalEntries: number): AuditIntegrityReport {
  return { totalEntries } as AuditIntegrityReport;
}

function riskRegister(): EnterpriseRiskRegister {
  return {
    critical: 1,
    generatedAt: now,
    info: 1,
    items: [
      {
        category: "launch",
        detectedAt: now,
        id: "risk_critical",
        message: "Critical launch risk",
        recommendedAction: "Resolve before launch",
        severity: "critical",
        status: "open",
        title: "Critical launch risk"
      },
      {
        category: "legal_privacy",
        detectedAt: now,
        id: "risk_warning",
        message: "Warning risk",
        recommendedAction: "Prepare evidence",
        severity: "warning",
        status: "watch",
        title: "Warning risk"
      },
      {
        category: "service_health",
        detectedAt: now,
        id: "risk_info",
        message: "Info risk",
        recommendedAction: "Monitor",
        severity: "info",
        status: "resolved",
        title: "Info risk"
      }
    ],
    open: 1,
    resolved: 1,
    tenantId: enterpriseSnapshot.tenant.id,
    topRisks: [],
    total: 3,
    warning: 1,
    watch: 1
  };
}

function remediationPlan(): EnterpriseRiskRemediationPlan {
  return {
    actions: [
      {
        category: "launch",
        recommendedAction: "Resolve before launch",
        riskId: "risk_critical",
        severity: "critical",
        status: "open",
        title: "Critical launch risk"
      },
      {
        category: "legal_privacy",
        recommendedAction: "Prepare evidence",
        riskId: "risk_warning",
        severity: "warning",
        status: "watch",
        title: "Warning risk"
      }
    ],
    createdById: actor.id,
    createdByName: actor.name,
    critical: 1,
    generatedAt: now,
    info: 0,
    notificationsCreated: 0,
    recommendedSequence: ["risk_critical", "risk_warning"],
    selectedRiskCount: 2,
    tenantId: enterpriseSnapshot.tenant.id,
    warning: 1
  };
}

function renewalEvidence(register = riskRegister()): EnterpriseRenewalEvidencePacket {
  return {
    auditIntegrity: auditIntegrity(5),
    executiveSummary: ["Renewal ready"],
    periodEnd: "2026-06-30T00:00:00.000Z",
    periodStart: "2026-06-01T00:00:00.000Z",
    policyRemediationEvidence: { items: [{ violationId: "policy_1" }] },
    proofPoints: ["Usage healthy"],
    requiredActions: ["Confirm buyer owner"],
    riskRegister: register,
    riskRemediationPlan: remediationPlan(),
    risks: [{ id: "risk_critical", label: "Risk", message: "Fix it", severity: "critical" }],
    sections: [{ heading: "Evidence", items: ["Launch approval", "Trust packet"] }]
  } as EnterpriseRenewalEvidencePacket;
}

function launchEvidence(): LaunchEvidencePacket {
  return {
    approvalGate: { requirements: [{ id: "approval_1" }] },
    auditIntegrity: auditIntegrity(3),
    auditTrail: [{} as AuditLogEntry],
    customerSuccessHandoff: { recommendedActions: ["Schedule handoff"] },
    evidenceItems: [{ id: "launch_1" }, { id: "launch_2" }],
    policyRemediationEvidence: { items: [{ violationId: "policy_1" }] },
    recommendedActions: ["Sign off launch"]
  } as LaunchEvidencePacket;
}

function trustEvidence(): EnterpriseTrustEvidencePacket {
  return {
    auditIntegrity: auditIntegrity(4),
    controls: [{ id: "control_1" }, { id: "control_2" }],
    executiveSummary: ["Trust ready"],
    recommendedActions: ["Share packet"],
    sections: [
      {
        evidence: ["SSO enforced", "Audit sealed"],
        heading: "Identity",
        risks: ["Review admin seats"]
      }
    ]
  } as EnterpriseTrustEvidencePacket;
}

function procurementReadiness(): EnterpriseProcurementReadinessPacket {
  return {
    accessibility: { artifacts: [{ id: "a11y_1" }] },
    auditIntegrity: auditIntegrity(6),
    buyerSummary: ["Ready for procurement"],
    continuity: { backups: [{ id: "backup_1" }], restoreDrills: [{ id: "restore_1" }] },
    evidenceItems: [
      { action: "Send DPA", evidence: ["DPA ready"], id: "proc_1" },
      { evidence: ["SOC notes"], id: "proc_2" }
    ],
    legalPrivacy: { documents: [{ id: "legal_1" }] },
    requiredActions: ["Send buyer packet"],
    serviceHealth: { checks: [{ id: "health_1" }] },
    supportSla: { cases: [{ id: "case_1" }] }
  } as EnterpriseProcurementReadinessPacket;
}

function usageReport(): EnterpriseUsageReport {
  return {
    actionActivity: [{ count: 1, label: "report.export.completed" }],
    capacity: { organizationUsage: [{ id: "unit_1" }] } as unknown as PlanUsageSnapshot,
    generatedAt: now,
    periodEnd: "2026-06-30T00:00:00.000Z",
    periodStart: "2026-06-01T00:00:00.000Z",
    recentAudit: [],
    recentLimitEvents: [],
    recentPolicyViolations: [],
    resourceMix: [{ count: 2, resourceType: "worksheet" }],
    roleActivity: [{ count: 1, label: "owner" }],
    summary: {
      activeStudents: 0,
      activeTeachers: 0,
      approvalQueueCount: 0,
      auditEvents: 2,
      averageGenerationSeconds: 0,
      blockedPlanEvents: 0,
      openPolicyViolations: 0,
      pdfExports: 0,
      resourcesGenerated: 0
    },
    tenantId: enterpriseSnapshot.tenant.id
  } as EnterpriseUsageReport;
}

function dependencies(): EnterpriseReportExportDependencies {
  const register = riskRegister();

  return {
    buildLaunchEvidencePacket: vi.fn(() => launchEvidence()),
    buildProcurementReadinessPacket: vi.fn(() => procurementReadiness()),
    buildRenewalEvidencePacket: vi.fn(() => renewalEvidence(register)),
    buildRiskRegister: vi.fn(() => register),
    buildRiskRemediationPlanFromAudit: vi.fn(() => remediationPlan()),
    buildTrustEvidencePacket: vi.fn(() => trustEvidence()),
    buildUsageReport: vi.fn(() => usageReport()),
    computePlanUsage: vi.fn(() => ({ organizationUsage: [] }) as unknown as PlanUsageSnapshot),
    idSeed: () => "unit",
    now: () => now
  };
}

describe("enterprise report export artifacts", () => {
  it("builds an enterprise evidence bundle export with evidence record counts and audit metadata", () => {
    const deps = dependencies();
    const artifacts = buildEnterpriseReportExportArtifacts(
      enterpriseSnapshot,
      [],
      {
        format: "json",
        reportType: "enterprise_evidence_bundle"
      },
      actor,
      deps
    );
    const expectedRecordCount = recordCountForEnterpriseEvidenceBundle({
      launchEvidence: artifacts.launchEvidence as LaunchEvidencePacket,
      procurementReadiness: artifacts.procurementReadiness as EnterpriseProcurementReadinessPacket,
      renewalEvidence: artifacts.renewalEvidence as EnterpriseRenewalEvidencePacket,
      trustEvidence: artifacts.trustEvidence as EnterpriseTrustEvidencePacket
    });

    expect(deps.buildUsageReport).not.toHaveBeenCalled();
    expect(artifacts.reportExport).toMatchObject({
      completedAt: now,
      createdAt: now,
      criticalRiskCount: 1,
      format: "json",
      id: "report_unit",
      periodEnd: "2026-06-30T00:00:00.000Z",
      periodStart: "2026-06-01T00:00:00.000Z",
      recordCount: expectedRecordCount,
      remediationActionCount: 2,
      reportType: "enterprise_evidence_bundle",
      requestedById: actor.id,
      requestedByName: actor.name,
      riskCount: 3,
      status: "completed",
      tenantId: actor.tenantId
    });
    expect(artifacts.reportExport.downloadUrl).toMatch(/^digentra:\/\/reports\/tenant_northview\/\d+\.json$/);
    expect(reportExportCompletedAuditMetadata(artifacts.reportExport)).toEqual({
      criticalRiskCount: 1,
      format: "json",
      recordCount: expectedRecordCount,
      remediationActionCount: 2,
      reportType: "enterprise_evidence_bundle",
      riskCount: 3
    });
    expect(reportExportRequestedAuditMetadata(artifacts.reportExport)).toEqual({
      format: "json",
      periodEnd: "2026-06-30T00:00:00.000Z",
      periodStart: "2026-06-01T00:00:00.000Z",
      reportType: "enterprise_evidence_bundle"
    });
  });

  it("prepends report exports without mutating the existing snapshot object", () => {
    const deps = dependencies();
    const { reportExport } = buildEnterpriseReportExportArtifacts(
      enterpriseSnapshot,
      [],
      {
        format: "csv",
        reportType: "usage_summary"
      },
      actor,
      deps
    );
    const patched = applyEnterpriseReportExportSnapshotPatch(enterpriseSnapshot, reportExport);

    expect(deps.buildUsageReport).toHaveBeenCalledOnce();
    expect(patched.reportExports[0]).toBe(reportExport);
    expect(patched.reportExports.slice(1)).toEqual(enterpriseSnapshot.reportExports);
    expect(enterpriseSnapshot.reportExports[0]).not.toBe(reportExport);
  });

  it("builds access review evidence exports without invoking heavy packet builders", () => {
    const deps = dependencies();
    const snapshot = {
      ...enterpriseSnapshot,
      accessReviews: [
        {
          id: "access_review_export",
          findings: [
            { id: "finding_device_trust" },
            { id: "finding_reauth" }
          ]
        }
      ],
      reportExports: [
        { id: "report_trust", reportType: "trust_evidence" },
        { id: "report_usage", reportType: "usage_summary" }
      ]
    } as unknown as typeof enterpriseSnapshot;
    const artifacts = buildEnterpriseReportExportArtifacts(
      snapshot,
      [],
      {
        format: "json",
        periodEnd: "2026-06-30T23:59:59.000Z",
        periodStart: "2026-06-01T00:00:00.000Z",
        reportType: "access_review_evidence"
      },
      actor,
      deps
    );

    expect(deps.buildUsageReport).not.toHaveBeenCalled();
    expect(deps.buildRenewalEvidencePacket).not.toHaveBeenCalled();
    expect(deps.buildLaunchEvidencePacket).not.toHaveBeenCalled();
    expect(deps.buildTrustEvidencePacket).not.toHaveBeenCalled();
    expect(artifacts.reportExport).toMatchObject({
      format: "json",
      periodEnd: "2026-06-30T23:59:59.000Z",
      periodStart: "2026-06-01T00:00:00.000Z",
      recordCount: recordCountForAccessReviewEvidence(snapshot),
      reportType: "access_review_evidence"
    });
  });

  it("runs report export workflow against the live persisted snapshot", async () => {
    const deps = dependencies();
    const externalExport = {
      id: "report_external"
    } as EnterpriseReportExport;
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...enterpriseSnapshot,
        reportExports: []
      },
      updatedAt: now
    };
    let firstWrite = true;

    deps.buildUsageReport = vi.fn((snapshot) => {
      expect(snapshot.reportExports).toEqual([externalExport]);
      return usageReport();
    });

    const result = await runEnterpriseReportExportWorkflow({
      actor,
      dependencies: {
        ...deps,
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["owner"],
          createdAt: now,
          entityId,
          entityType,
          id: `audit_${action}_${entityId ?? "none"}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        updateState: async (mutator) => {
          if (firstWrite) {
            firstWrite = false;
            state = {
              ...state,
              snapshot: {
                ...state.snapshot,
                reportExports: [externalExport]
              }
            };
          }

          state = mutator(state);
          return state;
        }
      },
      request: {
        format: "csv",
        reportType: "usage_summary"
      }
    });

    expect(deps.buildUsageReport).toHaveBeenCalledOnce();
    expect(result.reportExports.map((item) => item.id)).toEqual([
      "report_unit",
      "report_external"
    ]);
    expect(state.auditLog.map((entry) => entry.action)).toEqual([
      "report.export.completed",
      "report.export.requested"
    ]);
  });

  it("runs report export workflow against the authoritative base snapshot when file state is stale", async () => {
    const deps = dependencies();
    const baseExport = {
      id: "report_base_existing"
    } as EnterpriseReportExport;
    const baseSnapshot = {
      ...enterpriseSnapshot,
      reportExports: [baseExport]
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...enterpriseSnapshot,
        reportExports: []
      },
      updatedAt: now
    };

    deps.buildUsageReport = vi.fn((snapshot) => {
      expect(snapshot.reportExports).toEqual([baseExport]);
      return usageReport();
    });

    const result = await runEnterpriseReportExportWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        ...deps,
        createAuditLogEntry: (
          auditActor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: auditActor.id,
          actorName: auditActor.name,
          actorRoles: ["owner"],
          createdAt: now,
          entityId,
          entityType,
          id: `audit_${action}_${entityId ?? "none"}`,
          metadata,
          tenantId: auditActor.tenantId
        }),
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        format: "csv",
        reportType: "usage_summary"
      }
    });

    expect(deps.buildUsageReport).toHaveBeenCalledOnce();
    expect(result.reportExports.map((item) => item.id)).toEqual([
      "report_unit",
      "report_base_existing"
    ]);
    expect(state.snapshot.reportExports.map((item) => item.id)).toEqual([
      "report_unit",
      "report_base_existing"
    ]);
  });
});
