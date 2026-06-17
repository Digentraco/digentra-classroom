import { describe, expect, it } from "vitest";
import {
  buildLocalAuditIntegrityReport,
  buildLocalReviewTaskQueueSummary,
  buildLocalUsageReport,
  countBy,
  resolveLocalReportPeriod
} from "./enterpriseLocalReports";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  PlanLimitEvent,
  PolicyViolation
} from "./types";

function cloneEnterpriseSnapshot(): EnterpriseSnapshot {
  return JSON.parse(JSON.stringify(enterpriseSnapshot)) as EnterpriseSnapshot;
}

describe("enterprise local reports", () => {
  it("resolves valid report windows and rejects invalid windows", () => {
    const period = resolveLocalReportPeriod({
      periodStart: "2026-06-01T00:00:00.000Z",
      periodEnd: "2026-06-15T00:00:00.000Z"
    });

    expect(period.periodStart).toBe("2026-06-01T00:00:00.000Z");
    expect(period.periodEnd).toBe("2026-06-15T00:00:00.000Z");
    expect(() =>
      resolveLocalReportPeriod({
        periodStart: "2026-06-15T00:00:00.000Z",
        periodEnd: "2026-06-01T00:00:00.000Z"
      })
    ).toThrow("Report period must use valid ISO dates.");
  });

  it("counts labels by frequency and uses stable alphabetical tie breaks", () => {
    expect(countBy(["quiz", "worksheet", "quiz", "exit_ticket"], (item) => item)).toEqual([
      { label: "quiz", count: 2 },
      { label: "exit_ticket", count: 1 },
      { label: "worksheet", count: 1 }
    ]);
  });

  it("builds audit integrity evidence from explicit audit entries", () => {
    const auditEntries: AuditLogEntry[] = [
      {
        id: "audit_hash_latest",
        tenantId: enterpriseSnapshot.tenant.id,
        actorId: "user_owner",
        actorName: "Owner",
        actorRoles: ["owner"],
        action: "workspace.mode.updated",
        entityType: "workspace",
        createdAt: "2026-06-15T12:00:00.000Z",
        hash: "hash_latest"
      },
      {
        id: "audit_hash_previous",
        tenantId: enterpriseSnapshot.tenant.id,
        actorId: "user_owner",
        actorName: "Owner",
        actorRoles: ["owner"],
        action: "tenant.health.reviewed",
        entityType: "tenant_health",
        createdAt: "2026-06-14T12:00:00.000Z",
        hash: "hash_previous"
      }
    ];

    expect(buildLocalAuditIntegrityReport(auditEntries)).toMatchObject({
      valid: true,
      totalEntries: 2,
      sealedEntries: 2,
      latestHash: "hash_latest"
    });
  });

  it("summarizes review task queues from a normalized snapshot", () => {
    const snapshot = cloneEnterpriseSnapshot();
    const summary = buildLocalReviewTaskQueueSummary(snapshot);

    expect(summary.tenantId).toBe(snapshot.tenant.id);
    expect(summary.generatedAt).toEqual(expect.any(String));
    expect(summary.tasks.length).toBeGreaterThanOrEqual(snapshot.reviewTasks.length);
    expect(summary.open + summary.inProgress + summary.overdue + summary.completed).toBeGreaterThanOrEqual(0);
    expect(summary.averageHoursOpen).toBeGreaterThanOrEqual(0);
  });

  it("builds usage reports from explicit snapshot and audit inputs", () => {
    const snapshot = cloneEnterpriseSnapshot();
    const tenantId = snapshot.tenant.id;
    const insideBlockedLimit: PlanLimitEvent = {
      id: "limit_inside_blocked",
      tenantId,
      metric: "teacher_seats",
      status: "blocked",
      message: "Teacher seat limit reached.",
      currentValue: 26,
      limitValue: 25,
      createdAt: "2026-06-10T10:00:00.000Z"
    };
    const insideWarningLimit: PlanLimitEvent = {
      id: "limit_inside_warning",
      tenantId,
      metric: "students",
      status: "warning",
      message: "Student usage is approaching plan capacity.",
      currentValue: 930,
      limitValue: 1000,
      createdAt: "2026-06-11T10:00:00.000Z"
    };
    const outsideBlockedLimit: PlanLimitEvent = {
      ...insideBlockedLimit,
      id: "limit_outside_blocked",
      createdAt: "2026-05-01T10:00:00.000Z"
    };
    const openPolicyViolation: PolicyViolation = {
      id: "violation_open",
      tenantId,
      decisionId: "decision_open",
      action: "source.import",
      severity: "critical",
      status: "open",
      actorId: "user_teacher",
      actorName: "Teacher",
      entityType: "source",
      entityId: "source_1",
      reasons: ["Source import requires admin review."],
      createdAt: "2026-06-12T10:00:00.000Z"
    };
    const resolvedPolicyViolation: PolicyViolation = {
      ...openPolicyViolation,
      id: "violation_resolved",
      decisionId: "decision_resolved",
      status: "resolved",
      resolvedAt: "2026-06-13T10:00:00.000Z",
      resolvedBy: "user_owner"
    };
    const auditLog: AuditLogEntry[] = [
      {
        id: "audit_assignment_inside",
        tenantId,
        actorId: "user_owner",
        actorName: "Owner",
        actorRoles: ["owner"],
        action: "assignment.created",
        entityType: "assignment",
        entityId: "assignment_1",
        createdAt: "2026-06-10T12:00:00.000Z"
      },
      {
        id: "audit_policy_inside",
        tenantId,
        actorId: "user_teacher",
        actorName: "Teacher",
        actorRoles: ["teacher"],
        action: "policy.rule.updated",
        entityType: "policy",
        entityId: "policy_1",
        createdAt: "2026-06-11T12:00:00.000Z"
      },
      {
        id: "audit_assignment_outside",
        tenantId,
        actorId: "user_owner",
        actorName: "Owner",
        actorRoles: ["owner"],
        action: "assignment.created",
        entityType: "assignment",
        entityId: "assignment_2",
        createdAt: "2026-05-01T12:00:00.000Z"
      }
    ];
    snapshot.planLimitEvents = [insideBlockedLimit, insideWarningLimit, outsideBlockedLimit];
    snapshot.policyViolations = [openPolicyViolation, resolvedPolicyViolation];

    const report = buildLocalUsageReport(snapshot, auditLog, {
      periodStart: "2026-06-01T00:00:00.000Z",
      periodEnd: "2026-06-15T00:00:00.000Z"
    });

    expect(report.tenantId).toBe(tenantId);
    expect(report.periodStart).toBe("2026-06-01T00:00:00.000Z");
    expect(report.periodEnd).toBe("2026-06-15T00:00:00.000Z");
    expect(report.summary.auditEvents).toBe(2);
    expect(report.summary.blockedPlanEvents).toBe(1);
    expect(report.summary.openPolicyViolations).toBe(1);
    expect(report.actionActivity).toEqual([
      { label: "assignment.created", count: 1 },
      { label: "policy.rule.updated", count: 1 }
    ]);
    expect(report.roleActivity).toEqual([
      { label: "owner", count: 1 },
      { label: "teacher", count: 1 }
    ]);
    expect(report.recentAudit.map((entry) => entry.id)).toEqual([
      "audit_assignment_inside",
      "audit_policy_inside"
    ]);
    expect(report.recentLimitEvents.map((event) => event.id)).toEqual([
      "limit_inside_blocked",
      "limit_inside_warning"
    ]);
    expect(report.recentPolicyViolations.map((violation) => violation.id)).toEqual([
      "violation_open",
      "violation_resolved"
    ]);
  });
});
