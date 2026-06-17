import type {
  AuditLogEntry,
  EnterpriseReportPeriodInput,
  EnterpriseSnapshot,
  EnterpriseUsageReport,
  PlanUsageSnapshot
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

type ComputePlanUsage = (snapshot: EnterpriseSnapshot) => PlanUsageSnapshot;

function resolveReportPeriod(input?: EnterpriseReportPeriodInput): {
  periodStart: string;
  periodEnd: string;
  startTime: number;
  endTime: number;
} {
  const endTime = input?.periodEnd ? new Date(input.periodEnd).getTime() : Date.now();
  const startTime = input?.periodStart
    ? new Date(input.periodStart).getTime()
    : endTime - 30 * 24 * 60 * 60 * 1000;

  if (!Number.isFinite(startTime) || !Number.isFinite(endTime)) {
    throw new EnterpriseRepositoryError(400, "Report period dates must be valid ISO dates.");
  }

  if (startTime > endTime) {
    throw new EnterpriseRepositoryError(400, "Report period start must be before period end.");
  }

  return {
    periodStart: new Date(startTime).toISOString(),
    periodEnd: new Date(endTime).toISOString(),
    startTime,
    endTime
  };
}

function isWithinPeriod(value: string | undefined, startTime: number, endTime: number): boolean {
  if (!value) {
    return false;
  }

  const timestamp = new Date(value).getTime();
  return timestamp >= startTime && timestamp <= endTime;
}

function breakdownBy<T>(items: T[], labelFor: (item: T) => string): {
  label: string;
  count: number;
}[] {
  const counts = new Map<string, number>();

  items.forEach((item) => {
    const label = labelFor(item);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  });

  return Array.from(counts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function buildEnterpriseUsageReport(
  snapshot: EnterpriseSnapshot,
  auditLog: AuditLogEntry[],
  input: EnterpriseReportPeriodInput | undefined,
  computePlanUsage: ComputePlanUsage
): EnterpriseUsageReport {
  const period = resolveReportPeriod(input);
  const periodAuditLog = auditLog.filter((entry) =>
    isWithinPeriod(entry.createdAt, period.startTime, period.endTime)
  );
  const periodLimitEvents = snapshot.planLimitEvents.filter((event) =>
    isWithinPeriod(event.createdAt, period.startTime, period.endTime)
  );
  const periodPolicyViolations = snapshot.policyViolations.filter((violation) =>
    isWithinPeriod(violation.createdAt, period.startTime, period.endTime)
  );
  const blockedPlanEvents = periodLimitEvents.filter((event) => event.status === "blocked");
  const openPolicyViolations = snapshot.policyViolations.filter(
    (violation) => violation.status === "open"
  );

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    periodStart: period.periodStart,
    periodEnd: period.periodEnd,
    summary: {
      resourcesGenerated: snapshot.analytics.resourcesGeneratedThisMonth,
      pdfExports: snapshot.analytics.pdfExportsThisMonth,
      activeTeachers: snapshot.analytics.activeTeachers,
      activeStudents: snapshot.analytics.activeStudents,
      approvalQueueCount: snapshot.analytics.approvalQueueCount,
      averageGenerationSeconds: snapshot.analytics.averageGenerationSeconds,
      auditEvents: periodAuditLog.length,
      blockedPlanEvents: blockedPlanEvents.length,
      openPolicyViolations: openPolicyViolations.length
    },
    resourceMix: snapshot.analytics.byResourceType,
    actionActivity: breakdownBy(periodAuditLog, (entry) => entry.action).slice(0, 12),
    roleActivity: breakdownBy(periodAuditLog, (entry) => entry.actorRoles[0] ?? "unknown").slice(0, 8),
    capacity: computePlanUsage(snapshot),
    recentAudit: periodAuditLog.slice(0, 10),
    recentPolicyViolations: periodPolicyViolations.slice(0, 10),
    recentLimitEvents: periodLimitEvents.slice(0, 10)
  };
}

export function recordCountForReport(report: EnterpriseUsageReport): number {
  return (
    report.summary.auditEvents +
    report.resourceMix.length +
    report.actionActivity.length +
    report.roleActivity.length +
    report.capacity.organizationUsage.length +
    report.recentLimitEvents.length
  );
}
