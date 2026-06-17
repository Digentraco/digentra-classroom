import { EnterpriseApiError } from "./enterpriseApiErrors";
import { normalizeLocalReviewTasks, recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import type {
  AuditIntegrityReport,
  AuditLogEntry,
  EnterpriseReportPeriodInput,
  EnterpriseSnapshot,
  EnterpriseUsageReport,
  ReviewTaskQueueSummary
} from "./types";

export function resolveLocalReportPeriod(input?: EnterpriseReportPeriodInput) {
  const endTime = input?.periodEnd ? new Date(input.periodEnd).getTime() : Date.now();
  const startTime = input?.periodStart
    ? new Date(input.periodStart).getTime()
    : endTime - 30 * 24 * 60 * 60 * 1000;

  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || startTime > endTime) {
    throw new EnterpriseApiError("Report period must use valid ISO dates.");
  }

  return {
    periodStart: new Date(startTime).toISOString(),
    periodEnd: new Date(endTime).toISOString(),
    startTime,
    endTime
  };
}

export function countBy<T>(items: T[], labelFor: (item: T) => string) {
  const counts = new Map<string, number>();
  items.forEach((item) => {
    const label = labelFor(item);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  });

  return Array.from(counts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function buildLocalAuditIntegrityReport(
  auditEntries: AuditLogEntry[]
): AuditIntegrityReport {
  return {
    checkedAt: new Date().toISOString(),
    valid: true,
    totalEntries: auditEntries.length,
    sealedEntries: auditEntries.length,
    latestHash: auditEntries[0]?.hash
  };
}

export function buildLocalReviewTaskQueueSummary(
  snapshot: EnterpriseSnapshot
): ReviewTaskQueueSummary {
  const generatedAt = new Date().toISOString();
  const now = new Date(generatedAt).getTime();
  const tasks = normalizeLocalReviewTasks(snapshot.reviewTasks, snapshot.approvals, snapshot.tenant.id);
  const activeTasks = tasks.filter((task) => !["completed", "blocked"].includes(task.status));
  const totalHoursOpen = activeTasks.reduce((total, task) => {
    const createdAt = new Date(task.createdAt).getTime();
    return total + (Number.isFinite(createdAt) ? Math.max(0, now - createdAt) : 0) / (60 * 60 * 1000);
  }, 0);

  return {
    tenantId: snapshot.tenant.id,
    generatedAt,
    open: tasks.filter((task) => task.status === "open").length,
    inProgress: tasks.filter((task) => task.status === "in_progress").length,
    overdue: tasks.filter((task) => task.status === "overdue").length,
    urgent: tasks.filter((task) => task.priority === "urgent" && task.status !== "completed").length,
    completed: tasks.filter((task) => task.status === "completed").length,
    averageHoursOpen: activeTasks.length ? Math.round(totalHoursOpen / activeTasks.length) : 0,
    tasks
  };
}

export function buildLocalUsageReport(
  snapshot: EnterpriseSnapshot,
  auditEntries: AuditLogEntry[],
  input?: EnterpriseReportPeriodInput
): EnterpriseUsageReport {
  const normalizedSnapshot = recomputeApprovalQueue(snapshot);
  const period = resolveLocalReportPeriod(input);
  const auditLog = auditEntries.filter((entry) => {
    const createdAt = new Date(entry.createdAt).getTime();
    return createdAt >= period.startTime && createdAt <= period.endTime;
  });
  const limitEvents = normalizedSnapshot.planLimitEvents.filter((event) => {
    const createdAt = new Date(event.createdAt).getTime();
    return createdAt >= period.startTime && createdAt <= period.endTime;
  });

  return {
    tenantId: normalizedSnapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    periodStart: period.periodStart,
    periodEnd: period.periodEnd,
    summary: {
      resourcesGenerated: normalizedSnapshot.analytics.resourcesGeneratedThisMonth,
      pdfExports: normalizedSnapshot.analytics.pdfExportsThisMonth,
      activeTeachers: normalizedSnapshot.analytics.activeTeachers,
      activeStudents: normalizedSnapshot.analytics.activeStudents,
      approvalQueueCount: normalizedSnapshot.analytics.approvalQueueCount,
      averageGenerationSeconds: normalizedSnapshot.analytics.averageGenerationSeconds,
      auditEvents: auditLog.length,
      blockedPlanEvents: limitEvents.filter((event) => event.status === "blocked").length,
      openPolicyViolations: normalizedSnapshot.policyViolations.filter(
        (violation) => violation.status === "open"
      ).length
    },
    resourceMix: normalizedSnapshot.analytics.byResourceType,
    actionActivity: countBy(auditLog, (entry) => entry.action).slice(0, 12),
    roleActivity: countBy(auditLog, (entry) => entry.actorRoles[0] ?? "unknown").slice(0, 8),
    capacity: normalizedSnapshot.planUsage,
    recentAudit: auditLog.slice(0, 10),
    recentPolicyViolations: normalizedSnapshot.policyViolations.slice(0, 10),
    recentLimitEvents: limitEvents.slice(0, 10)
  };
}
