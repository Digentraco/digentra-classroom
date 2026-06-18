import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import {
  buildLocalAccessReviewFindings,
  privilegedRolesForSnapshot
} from "./enterpriseLocalAccessReviewFindings";
import type {
  AccessReview,
  AccessReviewResult,
  AdminNotification,
  AuditLogEntry,
  CreateAccessReviewInput,
  EnterpriseSnapshot
} from "./types";

export interface RunLocalAccessReviewCreationInput {
  input?: CreateAccessReviewInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  reviewId?: string;
  notificationId?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalAccessReviewCreationResult extends AccessReviewResult {
  auditLog: AuditLogEntry[];
}

function defaultPeriodStart(now: string): string {
  return new Date(new Date(now).getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();
}

export function runLocalAccessReviewCreation({
  input = {},
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  reviewId = `local_access_review_${Date.now()}`,
  notificationId = `local_notification_access_review_${Date.now()}`,
  createAuditLogEntry
}: RunLocalAccessReviewCreationInput): RunLocalAccessReviewCreationResult {
  const periodEnd = input.periodEnd ?? now;
  const periodStart = input.periodStart ?? defaultPeriodStart(now);
  const findings = buildLocalAccessReviewFindings(snapshot, new Date(now).getTime());
  const privilegedRoles = privilegedRolesForSnapshot(snapshot);
  const privilegedAccounts =
    (snapshot.user.roles.some((role) => privilegedRoles.has(role)) ? 1 : 0) +
    snapshot.teachers.filter(
      (teacher) => teacher.status === "active" && teacher.roles.some((role) => privilegedRoles.has(role))
    ).length;
  const review: AccessReview = {
    id: reviewId,
    tenantId: snapshot.tenant.id,
    status: "open",
    periodStart,
    periodEnd,
    reviewerId: snapshot.user.id,
    reviewerName: snapshot.user.name,
    reviewerRoles: snapshot.user.roles,
    createdAt: now,
    totalStaffAccounts: 1 + snapshot.teachers.length,
    totalStudentAccounts: snapshot.students.length,
    activeSessions: snapshot.sessions.filter((session) => session.status === "active").length,
    privilegedAccounts,
    deprovisionedAccounts:
      snapshot.teachers.filter((teacher) => teacher.status === "deprovisioned").length +
      snapshot.students.filter((student) => student.status === "deprovisioned").length,
    findings
  };
  const criticalFindings = findings.filter((finding) => finding.severity === "critical").length;
  const notification: AdminNotification | undefined = findings.length
    ? {
        id: notificationId,
        tenantId: snapshot.tenant.id,
        category: "security",
        severity: criticalFindings ? "critical" : "warning",
        status: "unread",
        title: "Access review needs attention",
        message: `${findings.length} access review finding(s) require review; ${criticalFindings} critical.`,
        entityType: "enterprise",
        entityId: review.id,
        createdAt: now
      }
    : undefined;
  const nextSnapshot = recomputeApprovalQueue({
    ...snapshot,
    accessReviews: [review, ...snapshot.accessReviews],
    adminNotifications: notification
      ? [notification, ...snapshot.adminNotifications]
      : snapshot.adminNotifications
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("access.review.created", "enterprise", review.id, {
        findingCount: findings.length,
        criticalFindings,
        activeSessions: review.activeSessions,
        privilegedAccounts,
        notificationId: notification?.id ?? null
      }),
      ...auditLog
    ],
    review
  };
}
