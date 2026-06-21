import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditIntegrityReport,
  AuditLogEntry,
  CreateEnterpriseReportExportInput,
  EnterpriseProcurementReadinessPacket,
  EnterpriseReportExport,
  EnterpriseRenewalEvidencePacket,
  EnterpriseRiskRegister,
  EnterpriseRiskRemediationPlan,
  EnterpriseSnapshot,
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

afterEach(() => {
  vi.unstubAllEnvs();
});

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

  it("rejects malformed report export input before state or evidence work", async () => {
    const deps = dependencies();
    const updateState = vi.fn(
      async (
        mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
      ): Promise<EnterpriseStateFile> =>
        mutator({
          auditLog: [],
          schemaVersion: 1,
          snapshot: enterpriseSnapshot,
          updatedAt: now
        })
    );
    const createAuditLogEntry = vi.fn(
      (
        auditActor: typeof actor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId?: string,
        metadata?: AuditLogEntry["metadata"]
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
      })
    );
    const assertTenantScoped = vi.fn();

    await expect(
      runEnterpriseReportExportWorkflow({
        actor,
        dependencies: {
          ...deps,
          assertTenantScoped,
          createAuditLogEntry,
          updateState
        },
        request: {
          format: "xlsx",
          periodEnd: "2026-06-01T00:00:00.000Z",
          periodStart: "2026-06-30T00:00:00.000Z",
          reportType: "raw_database_dump",
          tenantId: "tenant_escape"
        } as unknown as CreateEnterpriseReportExportInput
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise report export input is invalid"),
      status: 400
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(deps.buildUsageReport).not.toHaveBeenCalled();
    expect(deps.buildRenewalEvidencePacket).not.toHaveBeenCalled();
    expect(deps.buildLaunchEvidencePacket).not.toHaveBeenCalled();
    expect(deps.buildTrustEvidencePacket).not.toHaveBeenCalled();
    expect(deps.buildProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(deps.buildRiskRegister).not.toHaveBeenCalled();
    expect(deps.buildRiskRemediationPlanFromAudit).not.toHaveBeenCalled();

    await expect(
      runEnterpriseReportExportWorkflow({
        actor,
        dependencies: {
          ...deps,
          assertTenantScoped,
          createAuditLogEntry,
          updateState
        },
        request: {
          format: "json",
          periodEnd: "2026-06-30T00:00:00.000Z",
          reportType: "trust_evidence"
        } as unknown as CreateEnterpriseReportExportInput
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining(
        "Enterprise report periodStart and periodEnd must be provided together."
      ),
      status: 400
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant report exports before mutation state access", async () => {
    const deps = dependencies();
    const crossTenantSnapshot = {
      ...enterpriseSnapshot,
      reportExports: [],
      tenant: {
        ...enterpriseSnapshot.tenant,
        id: "tenant_escape"
      }
    };
    const assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant report export baseline rejected");
    });
    const createAuditLogEntry = vi.fn(() => {
      throw new Error("createAuditLogEntry should not run for cross-tenant report export.");
    });
    const updateState = vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) =>
      mutator({
        auditLog: [],
        schemaVersion: 1,
        snapshot: enterpriseSnapshot,
        updatedAt: now
      })
    );

    await expect(
      runEnterpriseReportExportWorkflow({
        actor,
        baseSnapshot: crossTenantSnapshot,
        dependencies: {
          ...deps,
          assertTenantScoped,
          createAuditLogEntry,
          updateState
        },
        request: {
          format: "csv",
          reportType: "usage_summary"
        }
      })
    ).rejects.toThrow("cross-tenant report export baseline rejected");

    expect(assertTenantScoped).toHaveBeenCalledWith(actor, "tenant_escape");
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(deps.buildUsageReport).not.toHaveBeenCalled();
    expect(deps.buildRenewalEvidencePacket).not.toHaveBeenCalled();
    expect(deps.buildLaunchEvidencePacket).not.toHaveBeenCalled();
    expect(deps.buildTrustEvidencePacket).not.toHaveBeenCalled();
    expect(deps.buildProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(deps.buildRiskRegister).not.toHaveBeenCalled();
    expect(deps.buildRiskRemediationPlanFromAudit).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant live report export state before evidence or audit work", async () => {
    const deps = dependencies();
    const liveState: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...enterpriseSnapshot,
        reportExports: [],
        tenant: {
          ...enterpriseSnapshot.tenant,
          id: "tenant_escape"
        }
      },
      updatedAt: now
    };
    const assertTenantScoped = vi.fn(() => {
      throw new Error("cross-tenant report export live state rejected");
    });
    const createAuditLogEntry = vi.fn(() => {
      throw new Error(
        "createAuditLogEntry should not run for cross-tenant report export live state."
      );
    });

    await expect(
      runEnterpriseReportExportWorkflow({
        actor,
        dependencies: {
          ...deps,
          assertTenantScoped,
          createAuditLogEntry,
          updateState: async (mutator) => mutator(liveState)
        },
        request: {
          format: "csv",
          reportType: "usage_summary"
        }
      })
    ).rejects.toThrow("cross-tenant report export live state rejected");

    expect(assertTenantScoped).toHaveBeenCalledWith(actor, "tenant_escape");
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(deps.buildUsageReport).not.toHaveBeenCalled();
    expect(deps.buildRenewalEvidencePacket).not.toHaveBeenCalled();
    expect(deps.buildLaunchEvidencePacket).not.toHaveBeenCalled();
    expect(deps.buildTrustEvidencePacket).not.toHaveBeenCalled();
    expect(deps.buildProcurementReadinessPacket).not.toHaveBeenCalled();
    expect(deps.buildRiskRegister).not.toHaveBeenCalled();
    expect(deps.buildRiskRemediationPlanFromAudit).not.toHaveBeenCalled();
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
    const assertTenantScoped = vi.fn();

    deps.buildUsageReport = vi.fn((snapshot) => {
      expect(snapshot.reportExports).toEqual([externalExport]);
      return usageReport();
    });

    const result = await runEnterpriseReportExportWorkflow({
      actor,
      dependencies: {
        ...deps,
        assertTenantScoped,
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

    expect(assertTenantScoped).toHaveBeenCalledWith(actor, enterpriseSnapshot.tenant.id);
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
    const assertTenantScoped = vi.fn();

    deps.buildUsageReport = vi.fn((snapshot) => {
      expect(snapshot.reportExports).toEqual([baseExport]);
      return usageReport();
    });

    const result = await runEnterpriseReportExportWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        ...deps,
        assertTenantScoped,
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

    expect(assertTenantScoped).toHaveBeenNthCalledWith(1, actor, enterpriseSnapshot.tenant.id);
    expect(assertTenantScoped).toHaveBeenNthCalledWith(2, actor, enterpriseSnapshot.tenant.id);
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

  it("persists production report exports through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const deps = dependencies();
    const baseAuditLog: AuditLogEntry[] = [
      {
        action: "report.export.requested",
        actorId: "system",
        actorName: "System",
        actorRoles: ["owner"],
        createdAt: now,
        entityId: enterpriseSnapshot.tenant.id,
        entityType: "report_export",
        id: "audit_existing",
        metadata: {},
        tenantId: enterpriseSnapshot.tenant.id
      }
    ];
    const assertTenantScoped = vi.fn();
    const createAuditLogEntry = vi.fn(
      (
        auditActor: typeof actor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId?: string,
        metadata?: AuditLogEntry["metadata"]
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
      })
    );
    const updateState = vi.fn(async () => {
      throw new Error("production report export must not write file state");
    });
    const persistEnterpriseReportExportToPostgres = vi.fn(
      async ({ snapshot }: { auditLog: AuditLogEntry[]; snapshot: EnterpriseSnapshot }) => ({
      ...snapshot,
      reportExports: snapshot.reportExports.map((report, index) =>
        index === 0
          ? {
              ...report,
              downloadUrl: `${report.downloadUrl}?persisted=postgres`
            }
          : report
      )
    }));

    deps.buildUsageReport = vi.fn((snapshot, auditLog) => {
      expect(snapshot).toBe(enterpriseSnapshot);
      expect(auditLog).toBe(baseAuditLog);
      return usageReport();
    });

    const result = await runEnterpriseReportExportWorkflow({
      actor,
      baseAuditLog,
      baseSnapshot: enterpriseSnapshot,
      dependencies: {
        ...deps,
        assertTenantScoped,
        createAuditLogEntry,
        persistEnterpriseReportExportToPostgres,
        updateState
      },
      request: {
        format: "csv",
        reportType: "usage_summary"
      }
    });

    expect(updateState).not.toHaveBeenCalled();
    expect(deps.buildUsageReport).toHaveBeenCalledOnce();
    expect(persistEnterpriseReportExportToPostgres).toHaveBeenCalledTimes(1);
    expect(persistEnterpriseReportExportToPostgres).toHaveBeenCalledWith({
      auditLog: expect.arrayContaining([
        expect.objectContaining({
          action: "report.export.completed",
          entityType: "report_export",
          tenantId: actor.tenantId
        }),
        expect.objectContaining({
          action: "report.export.requested",
          entityType: "report_export",
          tenantId: actor.tenantId
        })
      ]),
      snapshot: expect.objectContaining({
        reportExports: expect.arrayContaining([
          expect.objectContaining({
            id: "report_unit",
            reportType: "usage_summary"
          })
        ])
      })
    });
    expect(result.reportExports[0].downloadUrl).toContain("persisted=postgres");
    expect(assertTenantScoped).toHaveBeenCalledWith(actor, enterpriseSnapshot.tenant.id);
  });

  it("requires PostgreSQL authority before production report export state access", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const deps = dependencies();
    const assertTenantScoped = vi.fn();
    const createAuditLogEntry = vi.fn(() => {
      throw new Error("createAuditLogEntry should not run without report export authority.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run without report export authority.");
    });

    await expect(
      runEnterpriseReportExportWorkflow({
        actor,
        dependencies: {
          ...deps,
          assertTenantScoped,
          createAuditLogEntry,
          persistEnterpriseReportExportToPostgres: vi.fn(),
          updateState
        },
        request: {
          format: "csv",
          reportType: "usage_summary"
        }
      })
    ).rejects.toMatchObject({
      message:
        "PostgreSQL-authoritative enterprise report export requires a PostgreSQL-backed base snapshot and persistence dependency.",
      status: 503
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(deps.buildUsageReport).not.toHaveBeenCalled();
    expect(deps.buildRiskRegister).not.toHaveBeenCalled();
  });
});
