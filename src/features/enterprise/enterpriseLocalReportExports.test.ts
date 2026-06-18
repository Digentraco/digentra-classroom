import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { buildLocalUsageReport } from "./enterpriseLocalReports";
import { buildLocalEnterpriseRiskRegister } from "./enterpriseLocalRiskRegister";
import { buildEnterpriseDeviceRevocationQueue } from "./enterpriseSessionSecurityPolicy";
import {
  LocalReportExportBuilders,
  runLocalReportExport
} from "./enterpriseLocalReportExports";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-16T12:00:00.000Z";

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

function builders(inputSnapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]): LocalReportExportBuilders {
  return {
    buildUsageReport: (input) => buildLocalUsageReport(inputSnapshot, auditLog, input),
    buildRenewalEvidencePacket: () => {
      throw new Error("Renewal evidence builder should not be called by this test.");
    },
    buildLaunchEvidencePacket: () => {
      throw new Error("Launch evidence builder should not be called by this test.");
    },
    buildTrustEvidencePacket: () => {
      throw new Error("Trust evidence builder should not be called by this test.");
    },
    buildProcurementReadinessPacket: () => {
      throw new Error("Procurement readiness builder should not be called by this test.");
    },
    buildRiskRegister: () => buildLocalEnterpriseRiskRegister(inputSnapshot),
    buildRiskRemediationPlanFromAudit: () => undefined
  };
}

describe("enterprise local report exports", () => {
  it("creates a usage report export with report-derived counts and audit evidence", () => {
    const initialSnapshot = snapshot();
    const auditLog = [
      auditEntry("assignment.created", "assignment", "assign_001"),
      auditEntry("report.export.requested", "report_export", "existing_report")
    ];
    const usageReport = buildLocalUsageReport(initialSnapshot, auditLog, {
      periodStart: "2026-06-01T00:00:00.000Z",
      periodEnd: "2026-06-30T23:59:59.000Z"
    });
    const expectedRecordCount =
      usageReport.summary.auditEvents +
      usageReport.resourceMix.length +
      usageReport.actionActivity.length +
      usageReport.roleActivity.length +
      usageReport.capacity.organizationUsage.length;
    const riskRegister = buildLocalEnterpriseRiskRegister(initialSnapshot);

    const result = runLocalReportExport({
      input: {
        reportType: "usage_summary",
        format: "json",
        periodStart: "2026-06-01T00:00:00.000Z",
        periodEnd: "2026-06-30T23:59:59.000Z"
      },
      snapshot: initialSnapshot,
      auditLog,
      now,
      builders: builders(initialSnapshot, auditLog),
      createAuditLogEntry: auditEntry
    });
    const reportExport = result.snapshot.reportExports[0];

    expect(result.reportExport).toStrictEqual(reportExport);
    expect(reportExport).toMatchObject({
      tenantId: enterpriseSnapshot.tenant.id,
      reportType: "usage_summary",
      format: "json",
      status: "completed",
      requestedById: enterpriseSnapshot.user.id,
      requestedByName: enterpriseSnapshot.user.name,
      periodStart: "2026-06-01T00:00:00.000Z",
      periodEnd: "2026-06-30T23:59:59.000Z",
      recordCount: expectedRecordCount,
      riskCount: riskRegister.total,
      criticalRiskCount: riskRegister.critical,
      remediationActionCount: 0,
      createdAt: now,
      completedAt: now
    });
    expect(reportExport.downloadUrl).toMatch(/^digentra:\/\/reports\/local_\d+\.json$/);
    expect(result.auditLog.map((entry) => entry.action).slice(0, 2)).toEqual([
      "report.export.completed",
      "report.export.requested"
    ]);
  });

  it("counts launch operations records from SLA digests, work orders, and histories", () => {
    const initialSnapshot = snapshot();
    initialSnapshot.launchSlaDigests = [
      {
        id: "launch_sla_digest_001",
        tenantId: enterpriseSnapshot.tenant.id,
        trigger: "manual",
        status: "completed",
        actorId: enterpriseSnapshot.user.id,
        actorName: enterpriseSnapshot.user.name,
        policy: enterpriseSnapshot.launchOperationsPolicy,
        dueSoon: 1,
        overdue: 1,
        breached: 0,
        eventsCreated: 2,
        notificationsCreated: 1,
        escalated: 0,
        workOrderIds: ["launch_work_order_review_triage_001"],
        recommendedActions: ["Resolve launch review triage."],
        createdAt: "2026-06-15T12:00:00.000Z"
      }
    ];
    initialSnapshot.launchWorkOrders = initialSnapshot.launchWorkOrders.map((workOrder, index) =>
      index === 0
        ? {
            ...workOrder,
            assignmentHistory: [
              {
                id: "launch_assignment_001",
                actorId: enterpriseSnapshot.user.id,
                actorName: enterpriseSnapshot.user.name,
                nextOwnerUserId: enterpriseSnapshot.user.id,
                nextOwnerName: enterpriseSnapshot.user.name,
                createdAt: "2026-06-15T12:05:00.000Z"
              }
            ],
            escalationHistory: [
              {
                id: "launch_escalation_001",
                level: 1,
                actorId: enterpriseSnapshot.user.id,
                actorName: enterpriseSnapshot.user.name,
                reason: "Launch work order blocked.",
                createdAt: "2026-06-15T12:10:00.000Z"
              }
            ],
            slaEvents: [
              {
                id: "launch_sla_event_001",
                type: "overdue",
                actorId: enterpriseSnapshot.user.id,
                actorName: enterpriseSnapshot.user.name,
                message: "Work order is overdue.",
                createdAt: "2026-06-15T12:15:00.000Z"
              }
            ]
          }
        : workOrder
    );
    const expectedRecordCount =
      1 +
      initialSnapshot.launchSlaDigests.length +
      initialSnapshot.launchWorkOrders.reduce(
        (total, workOrder) =>
          total +
          1 +
          (workOrder.assignmentHistory?.length ?? 0) +
          (workOrder.escalationHistory?.length ?? 0) +
          (workOrder.slaEvents?.length ?? 0),
        0
      );

    const result = runLocalReportExport({
      input: {
        reportType: "launch_operations",
        format: "csv",
        periodStart: "2026-06-01T00:00:00.000Z",
        periodEnd: "2026-06-30T23:59:59.000Z"
      },
      snapshot: initialSnapshot,
      auditLog: [],
      now,
      builders: builders(initialSnapshot, []),
      createAuditLogEntry: auditEntry
    });

    expect(result.reportExport).toMatchObject({
      reportType: "launch_operations",
      format: "csv",
      periodStart: "2026-06-01T00:00:00.000Z",
      periodEnd: "2026-06-30T23:59:59.000Z",
      recordCount: expectedRecordCount
    });
    expect(result.reportExport.downloadUrl).toMatch(/^digentra:\/\/reports\/local_\d+\.csv$/);
    expect(result.snapshot.reportExports).toHaveLength(1);
  });

  it("creates access review evidence exports from reviews, findings, and handoff records", () => {
    const initialSnapshot = snapshot();
    initialSnapshot.accessReviews = [
      {
        id: "access_review_export",
        tenantId: enterpriseSnapshot.tenant.id,
        status: "open",
        periodStart: "2026-06-01T00:00:00.000Z",
        periodEnd: "2026-06-30T23:59:59.000Z",
        reviewerId: enterpriseSnapshot.user.id,
        reviewerName: enterpriseSnapshot.user.name,
        reviewerRoles: enterpriseSnapshot.user.roles,
        createdAt: now,
        totalStaffAccounts: 2,
        totalStudentAccounts: 12,
        activeSessions: 3,
        privilegedAccounts: 1,
        deprovisionedAccounts: 0,
        findings: [
          {
            id: "finding_device_trust",
            issue: "Active session is on an untrusted device.",
            recommendedAction: "Require device trust attestation.",
            severity: "critical",
            status: "open",
            userType: "session"
          },
          {
            id: "finding_reauth",
            issue: "Active session is due for enterprise re-authentication.",
            recommendedAction: "Force IdP re-authentication.",
            severity: "warning",
            status: "open",
            userType: "session"
          }
        ]
      }
    ];
    initialSnapshot.reportExports = [
      {
        id: "report_existing_trust",
        tenantId: enterpriseSnapshot.tenant.id,
        reportType: "trust_evidence",
        format: "json",
        status: "completed",
        requestedById: enterpriseSnapshot.user.id,
        requestedByName: enterpriseSnapshot.user.name,
        periodStart: now,
        periodEnd: now,
        recordCount: 10,
        createdAt: now,
        completedAt: now
      }
    ];
    const expectedRecordCount =
      1 +
      1 +
      2 +
      buildEnterpriseDeviceRevocationQueue(initialSnapshot.sessions).length +
      1;

    const result = runLocalReportExport({
      input: {
        reportType: "access_review_evidence",
        format: "json",
        periodStart: "2026-06-01T00:00:00.000Z",
        periodEnd: "2026-06-30T23:59:59.000Z"
      },
      snapshot: initialSnapshot,
      auditLog: [],
      now,
      builders: builders(initialSnapshot, []),
      createAuditLogEntry: auditEntry
    });

    expect(result.reportExport).toMatchObject({
      reportType: "access_review_evidence",
      format: "json",
      periodStart: "2026-06-01T00:00:00.000Z",
      periodEnd: "2026-06-30T23:59:59.000Z",
      recordCount: expectedRecordCount
    });
    expect(result.auditLog.map((entry) => entry.action).slice(0, 2)).toEqual([
      "report.export.completed",
      "report.export.requested"
    ]);
  });
});
