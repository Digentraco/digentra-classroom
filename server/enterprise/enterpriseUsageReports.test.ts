import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  PlanUsageSnapshot
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  buildEnterpriseUsageReport,
  recordCountForReport
} from "./enterpriseUsageReports";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function auditEntry(
  id: string,
  action: AuditAction,
  role: AuditLogEntry["actorRoles"][number],
  createdAt: string
): AuditLogEntry {
  return {
    id,
    tenantId: enterpriseSnapshot.tenant.id,
    requestId: id,
    actorId: "user_001",
    actorName: "Unit Test Admin",
    actorRoles: [role],
    action,
    entityType: "report_export",
    entityId: `report_${id}`,
    createdAt
  };
}

function snapshotFixture(): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    analytics: {
      ...enterpriseSnapshot.analytics,
      resourcesGeneratedThisMonth: 12,
      pdfExportsThisMonth: 8,
      activeTeachers: 4,
      activeStudents: 90,
      approvalQueueCount: 3,
      averageGenerationSeconds: 7,
      byResourceType: [
        { resourceType: "worksheet", count: 7 },
        { resourceType: "quiz", count: 5 }
      ]
    },
    planLimitEvents: [],
    policyViolations: []
  };
}

function capacityFixture(snapshot: EnterpriseSnapshot): PlanUsageSnapshot {
  return {
    tenantId: snapshot.tenant.id,
    plan: snapshot.tenant.plan,
    billingStatus: snapshot.tenant.billingStatus,
    teacherSeatsUsed: 4,
    activeTeacherSeats: 4,
    invitedTeacherSeats: 0,
    teacherSeatLimit: 20,
    studentsUsed: 90,
    studentLimit: 500,
    organizationUsage: [],
    updatedAt: "2026-06-14T00:00:00.000Z"
  };
}

describe("enterprise usage reports", () => {
  it("builds filtered activity and capacity summaries for a report period", () => {
    const snapshot = snapshotFixture();
    const report = buildEnterpriseUsageReport(
      snapshot,
      [
        auditEntry("a1", "report.export.completed", "owner", "2026-06-10T12:00:00.000Z"),
        auditEntry("a2", "report.export.completed", "teacher", "2026-06-11T12:00:00.000Z"),
        auditEntry("a3", "assignment.created", "teacher", "2026-06-12T12:00:00.000Z"),
        auditEntry("old", "report.export.completed", "owner", "2026-05-01T12:00:00.000Z")
      ],
      {
        periodStart: "2026-06-01T00:00:00.000Z",
        periodEnd: "2026-06-30T23:59:59.000Z"
      },
      capacityFixture
    );

    expect(report.summary).toMatchObject({
      activeStudents: 90,
      activeTeachers: 4,
      auditEvents: 3,
      pdfExports: 8,
      resourcesGenerated: 12
    });
    expect(report.actionActivity[0]).toEqual({
      count: 2,
      label: "report.export.completed"
    });
    expect(report.roleActivity).toEqual([
      { count: 2, label: "teacher" },
      { count: 1, label: "owner" }
    ]);
    expect(report.capacity.teacherSeatLimit).toBe(20);
    expect(report.recentAudit.map((entry) => entry.id)).toEqual(["a1", "a2", "a3"]);
  });

  it("rejects invalid report periods with repository errors", () => {
    expect(() =>
      buildEnterpriseUsageReport(
        snapshotFixture(),
        [],
        {
          periodStart: "2026-07-01T00:00:00.000Z",
          periodEnd: "2026-06-01T00:00:00.000Z"
        },
        capacityFixture
      )
    ).toThrow(EnterpriseRepositoryError);
  });

  it("counts report rows consistently for export metadata", () => {
    const report = buildEnterpriseUsageReport(
      snapshotFixture(),
      [
        auditEntry("a1", "report.export.completed", "owner", "2026-06-10T12:00:00.000Z")
      ],
      {
        periodStart: "2026-06-01T00:00:00.000Z",
        periodEnd: "2026-06-30T23:59:59.000Z"
      },
      capacityFixture
    );

    expect(recordCountForReport(report)).toBe(5);
  });
});
