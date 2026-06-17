import { describe, expect, it } from "vitest";
import type {
  AdminNotification,
  DataExportRequest,
  DataRetentionRun,
  EnterpriseReportExport,
  PlanLimitEvent
} from "../../src/features/enterprise/types";
import {
  normalizeAdminNotifications,
  normalizeDataExports,
  normalizePlanLimitEvents,
  normalizeReportExports,
  normalizeRetentionRuns
} from "./enterpriseOperationalRecordsNormalization";

const now = "2026-06-15T14:00:00.000Z";

function dataExport(overrides: Partial<DataExportRequest> = {}): DataExportRequest {
  return {
    createdAt: "2026-06-14T00:00:00.000Z",
    format: "json",
    id: "data_export_unit",
    recordCount: 3,
    requestedById: "user_unit",
    requestedByName: "Unit Admin",
    scope: "students",
    status: "queued",
    tenantId: undefined as unknown as string,
    ...overrides
  };
}

function reportExport(overrides: Partial<EnterpriseReportExport> = {}): EnterpriseReportExport {
  return {
    createdAt: "2026-06-14T00:00:00.000Z",
    format: "json",
    id: "report_export_unit",
    periodEnd: "2026-06-15T00:00:00.000Z",
    periodStart: "2026-06-01T00:00:00.000Z",
    recordCount: 5,
    reportType: "usage_summary",
    requestedById: "user_unit",
    requestedByName: "Unit Admin",
    status: "completed",
    tenantId: undefined as unknown as string,
    ...overrides
  };
}

function retentionRun(overrides: Partial<DataRetentionRun> = {}): DataRetentionRun {
  return {
    completedAt: "2026-06-14T00:00:00.000Z",
    createdAt: "2026-06-14T00:00:00.000Z",
    cutoffDate: "2025-06-14T00:00:00.000Z",
    id: "retention_run_unit",
    mode: "dry_run",
    removed: {
      auditLog: 0,
      expiredInvitations: 0,
      expiredSessions: 0,
      policyDecisions: 0,
      policyViolations: 0
    },
    retentionDays: 365,
    startedById: "user_unit",
    startedByName: "Unit Admin",
    status: "completed",
    summary: {
      auditLog: 0,
      expiredInvitations: 0,
      expiredSessions: 0,
      policyDecisions: 0,
      policyViolations: 0
    },
    tenantId: undefined as unknown as string,
    ...overrides
  };
}

function notification(overrides: Partial<AdminNotification> = {}): AdminNotification {
  return {
    category: "security",
    createdAt: "",
    id: "notification_unit",
    message: "Security review needed.",
    severity: "critical",
    status: undefined as unknown as AdminNotification["status"],
    tenantId: undefined as unknown as string,
    title: "Security review",
    ...overrides
  };
}

function planLimitEvent(overrides: Partial<PlanLimitEvent> = {}): PlanLimitEvent {
  return {
    createdAt: "",
    currentValue: 11,
    id: "limit_unit",
    limitValue: 10,
    message: "Teacher seat limit reached.",
    metric: "organization_teacher_seats",
    organizationUnitId: "school_unit",
    status: "blocked",
    tenantId: undefined as unknown as string,
    ...overrides
  };
}

describe("enterprise operational records normalization", () => {
  it("normalizes tenant ids for data, report, and retention records", () => {
    expect(
      normalizeDataExports({
        dataExports: [dataExport()],
        tenantId: "tenant_unit"
      })[0]?.tenantId
    ).toBe("tenant_unit");
    expect(
      normalizeReportExports({
        reportExports: [reportExport()],
        tenantId: "tenant_unit"
      })[0]?.tenantId
    ).toBe("tenant_unit");
    expect(
      normalizeRetentionRuns({
        retentionRuns: [retentionRun()],
        tenantId: "tenant_unit"
      })[0]?.tenantId
    ).toBe("tenant_unit");
  });

  it("defaults admin notification status and created timestamp", () => {
    const [normalized] = normalizeAdminNotifications({
      notifications: [notification()],
      now,
      tenantId: "tenant_unit"
    });

    expect(normalized).toMatchObject({
      createdAt: now,
      status: "unread",
      tenantId: "tenant_unit"
    });
  });

  it("fills plan limit organization names and created timestamps", () => {
    const [normalized] = normalizePlanLimitEvents({
      events: [planLimitEvent()],
      now,
      organizationUnits: [
        {
          adminUserIds: [],
          createdAt: "2026-06-01T00:00:00.000Z",
          gradeBands: ["Grade 4"],
          id: "school_unit",
          name: "Northview School",
          status: "active",
          studentLimit: 100,
          teacherSeatLimit: 10,
          tenantId: "tenant_unit",
          type: "school"
        }
      ],
      tenantId: "tenant_unit"
    });

    expect(normalized).toMatchObject({
      createdAt: now,
      organizationUnitName: "Northview School",
      tenantId: "tenant_unit"
    });
  });
});
