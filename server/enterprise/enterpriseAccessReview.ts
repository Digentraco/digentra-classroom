import { randomUUID } from "crypto";
import type {
  AccessReview,
  AccessReviewFinding,
  AccessReviewResult,
  AdminNotification,
  AuditAction,
  AuditLogEntry,
  CompleteAccessReviewInput,
  CreateAccessReviewInput,
  EnterpriseProcurementReadinessPacket,
  EnterpriseRole,
  EnterpriseSession,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  HardenEnterpriseAccessReviewInput,
  HardenEnterpriseAccessReviewResult
} from "../../src/features/enterprise/types";
import {
  accessReviewWasCreatedForReadiness,
  buildAccessReviewReadinessCompletionInput,
  buildAccessReviewReadinessCreationInput,
  defaultEnterpriseAccessReviewCompletionNote,
  selectCompletedAccessReview,
  selectOpenAccessReview
} from "../../src/features/enterprise/enterpriseAccessReviewReadiness";
import {
  enterpriseSessionDeviceTrustLevel,
  enterpriseSessionNeedsDeviceTrustReview,
  enterpriseSessionRequiresReauth
} from "../../src/features/enterprise/enterpriseSessionSecurityPolicy";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import {
  validateCompleteAccessReviewInput,
  validateCreateAccessReviewInput,
  validateHardenEnterpriseAccessReviewInput
} from "./enterpriseIdentityAccessValidation";

export const privilegedReviewPermissions = new Set([
  "security.manage",
  "data.manage",
  "billing.manage",
  "implementation.manage",
  "reports.export"
]);

export interface AccessReviewWorkflowActor {
  id: string;
  name: string;
  tenantId: string;
}

export interface AccessReviewCreationWorkflowActor extends AccessReviewWorkflowActor {
  roles: EnterpriseRole[];
}

export interface AccessReviewCompletionWorkflowDependencies<
  Actor extends AccessReviewWorkflowActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  persistAccessReviewMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface AccessReviewCreationWorkflowDependencies<
  Actor extends AccessReviewCreationWorkflowActor
> extends AccessReviewCompletionWorkflowDependencies<Actor> {
  notificationIdFactory?: () => string;
  reviewIdFactory?: () => string;
}

export interface AccessReviewReadinessHardeningWorkflowDependencies<
  Actor extends AccessReviewCreationWorkflowActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  buildEnterpriseProcurementReadinessPacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => EnterpriseProcurementReadinessPacket;
  buildEnterpriseTrustEvidencePacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => EnterpriseTrustEvidencePacket;
  completeAccessReview: (
    request: CompleteAccessReviewInput,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<AccessReviewResult>;
  createAccessReview: (
    request: CreateAccessReviewInput,
    actor: Actor,
    baseSnapshot?: EnterpriseSnapshot
  ) => Promise<AccessReviewResult>;
  loadState: () => Promise<EnterpriseStateFile>;
}

function shouldUsePostgresAuthoritativeAccessReviewMutation(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertAccessReviewMutationAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  operation: "creation" | "completion";
  persistAccessReviewMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeAccessReviewMutation()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistAccessReviewMutationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      `PostgreSQL-authoritative access review ${input.operation} requires a PostgreSQL-backed base snapshot and persistence dependency.`
    );
  }

  return true;
}

function shouldUsePostgresAuthoritativeAccessReviewReadinessHardening(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertAccessReviewReadinessHardeningAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
}): boolean {
  if (!shouldUsePostgresAuthoritativeAccessReviewReadinessHardening()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative access review readiness hardening requires a PostgreSQL-backed base snapshot."
    );
  }

  return true;
}

export interface AccessReviewCreationArtifacts {
  criticalFindings: number;
  notification?: AdminNotification;
  review: AccessReview;
}

type AccessReviewTenantScopeDependency<Actor extends AccessReviewWorkflowActor> = Pick<
  AccessReviewCompletionWorkflowDependencies<Actor>,
  "assertTenantScoped"
>;

function assertAccessReviewSnapshotTenantScoped<
  Actor extends AccessReviewWorkflowActor
>(
  dependencies: AccessReviewTenantScopeDependency<Actor>,
  actor: Actor,
  snapshot: EnterpriseSnapshot
): void {
  dependencies.assertTenantScoped(actor, snapshot.tenant.id);
}

function assertAccessReviewRecordTenantScoped<
  Actor extends AccessReviewWorkflowActor
>(
  dependencies: AccessReviewTenantScopeDependency<Actor>,
  actor: Actor,
  review: Pick<AccessReview, "tenantId">
): void {
  dependencies.assertTenantScoped(actor, review.tenantId);
}

export function privilegedRolesForSnapshot(snapshot: EnterpriseSnapshot): Set<EnterpriseRole> {
  return new Set(
    snapshot.rolePermissions
      .filter((item) => item.permissions.some((permission) => privilegedReviewPermissions.has(permission)))
      .map((item) => item.role)
  );
}

function accessReviewFinding(input: Omit<AccessReviewFinding, "id" | "status">): AccessReviewFinding {
  return {
    id: `access_finding_${Date.now()}_${randomUUID().slice(0, 8)}`,
    status: "open",
    ...input
  };
}

export function buildAccessReviewFindings(
  snapshot: EnterpriseSnapshot,
  nowMs = Date.now()
): AccessReviewFinding[] {
  const findings: AccessReviewFinding[] = [];
  const privilegedRoles = privilegedRolesForSnapshot(snapshot);
  const activeSessions = snapshot.sessions.filter((session) => session.status === "active");
  const sessionsByUserId = new Map<string, EnterpriseSession[]>();

  activeSessions.forEach((session) => {
    sessionsByUserId.set(session.userId, [...(sessionsByUserId.get(session.userId) ?? []), session]);

    const isExpired = new Date(session.expiresAt).getTime() <= nowMs;

    if (isExpired) {
      findings.push(
        accessReviewFinding({
          severity: "warning",
          userId: session.userId,
          userName: session.userName,
          userType: "session",
          issue: "Active session has passed its expiration time.",
          recommendedAction: "Revoke or expire the stale session before completing access review."
        })
      );
    }

    if (!isExpired && enterpriseSessionRequiresReauth(session, nowMs)) {
      findings.push(
        accessReviewFinding({
          severity: "warning",
          userId: session.userId,
          userName: session.userName,
          userType: "session",
          issue: "Active session is due for enterprise re-authentication.",
          recommendedAction: "Force IdP re-authentication before completing access review."
        })
      );
    }

    if (!isExpired && enterpriseSessionNeedsDeviceTrustReview(session)) {
      findings.push(
        accessReviewFinding({
          severity: session.roles.some((role) => role !== "student") ? "critical" : "warning",
          userId: session.userId,
          userName: session.userName,
          userType: "session",
          issue: `Active session is on an ${enterpriseSessionDeviceTrustLevel(session)} device.`,
          recommendedAction: "Require device trust attestation or revoke the session before access review attestation."
        })
      );
    }
  });

  snapshot.teachers.forEach((teacher) => {
    const teacherSessions = sessionsByUserId.get(teacher.id) ?? [];

    if (teacher.status !== "active" && teacherSessions.length) {
      findings.push(
        accessReviewFinding({
          severity: "critical",
          userId: teacher.id,
          userName: teacher.name,
          userType: "teacher",
          issue: "Inactive staff account still has active sessions.",
          recommendedAction: "Revoke active sessions or deprovision the account before attestation."
        })
      );
    }

    if (teacher.status === "active" && teacher.roles.some((role) => privilegedRoles.has(role))) {
      findings.push(
        accessReviewFinding({
          severity:
            teacher.roles.includes("school_admin") || teacher.roles.includes("curriculum_lead")
              ? "info"
              : "warning",
          userId: teacher.id,
          userName: teacher.name,
          userType: "teacher",
          issue: `Staff account holds privileged role(s): ${teacher.roles
            .filter((role) => privilegedRoles.has(role))
            .join(", ")}.`,
          recommendedAction: "Confirm privileged access is still needed for this review period."
        })
      );
    }
  });

  snapshot.students.forEach((student) => {
    const studentSessions = sessionsByUserId.get(student.id) ?? [];

    if (student.status !== "active" && studentSessions.length) {
      findings.push(
        accessReviewFinding({
          severity: "critical",
          userId: student.id,
          userName: student.name,
          userType: "student",
          issue: "Inactive student account still has active sessions.",
          recommendedAction: "Revoke active sessions before completing access review."
        })
      );
    }
  });

  snapshot.rolePermissions.forEach((roleItem) => {
    if (
      ["teacher", "student", "reviewer"].includes(roleItem.role) &&
      roleItem.permissions.some((permission) => privilegedReviewPermissions.has(permission))
    ) {
      findings.push(
        accessReviewFinding({
          severity: "critical",
          userType: "role",
          issue: `${roleItem.role} role includes privileged enterprise permission(s).`,
          recommendedAction: "Remove privileged permissions from broad or student-facing roles."
        })
      );
    }
  });

  snapshot.invitations.forEach((invitation) => {
    if (invitation.status === "pending" && new Date(invitation.expiresAt).getTime() <= Date.now()) {
      findings.push(
        accessReviewFinding({
          severity: "warning",
          userName: invitation.name || invitation.email,
          userType: "teacher",
          issue: "Pending staff invitation is expired but still open.",
          recommendedAction: "Revoke the expired invitation or issue a new invitation."
        })
      );
    }
  });

  return findings;
}

export function privilegedAccountCount(snapshot: EnterpriseSnapshot): number {
  const privilegedRoles = privilegedRolesForSnapshot(snapshot);
  const ownerCount = snapshot.user.roles.some((role) => privilegedRoles.has(role)) ? 1 : 0;

  return (
    ownerCount +
    snapshot.teachers.filter((teacher) =>
      teacher.status === "active" && teacher.roles.some((role) => privilegedRoles.has(role))
    ).length
  );
}

export function buildAccessReviewCreationArtifacts(input: {
  actor: AccessReviewCreationWorkflowActor;
  notificationIdFactory?: () => string;
  now: string;
  request: CreateAccessReviewInput;
  reviewIdFactory?: () => string;
  snapshot: EnterpriseSnapshot;
}): AccessReviewCreationArtifacts {
  const periodEnd = input.request.periodEnd ?? input.now;
  const periodStart =
    input.request.periodStart ??
    new Date(new Date(input.now).getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();
  const findings = buildAccessReviewFindings(input.snapshot, new Date(input.now).getTime());
  const activeSessions = input.snapshot.sessions.filter((session) => session.status === "active");
  const deprovisionedAccounts =
    input.snapshot.teachers.filter((teacher) => teacher.status === "deprovisioned").length +
    input.snapshot.students.filter((student) => student.status === "deprovisioned").length;
  const review: AccessReview = {
    id: input.reviewIdFactory?.() ?? `access_review_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: input.actor.tenantId,
    status: "open",
    periodStart,
    periodEnd,
    reviewerId: input.actor.id,
    reviewerName: input.actor.name,
    reviewerRoles: input.actor.roles,
    createdAt: input.now,
    totalStaffAccounts: 1 + input.snapshot.teachers.length,
    totalStudentAccounts: input.snapshot.students.length,
    activeSessions: activeSessions.length,
    privilegedAccounts: privilegedAccountCount(input.snapshot),
    deprovisionedAccounts,
    findings
  };
  const criticalFindings = findings.filter((finding) => finding.severity === "critical").length;
  const notification: AdminNotification | undefined = findings.length
    ? {
        id:
          input.notificationIdFactory?.() ??
          `notification_access_review_${Date.now()}_${randomUUID().slice(0, 8)}`,
        tenantId: input.actor.tenantId,
        category: "security",
        severity: criticalFindings ? "critical" : "warning",
        status: "unread",
        title: "Access review needs attention",
        message: `${findings.length} access review finding(s) require review; ${criticalFindings} critical.`,
        entityType: "enterprise",
        entityId: review.id,
        createdAt: input.now
      }
    : undefined;

  return {
    criticalFindings,
    notification,
    review
  };
}

export function accessReviewCreatedAuditMetadata(input: {
  criticalFindings: number;
  notification?: AdminNotification;
  review: AccessReview;
}): Record<string, number | string | null> {
  return {
    findingCount: input.review.findings.length,
    criticalFindings: input.criticalFindings,
    activeSessions: input.review.activeSessions,
    privilegedAccounts: input.review.privilegedAccounts,
    notificationId: input.notification?.id ?? null
  };
}

export function applyAccessReviewCreationStatePatch(input: {
  auditEntry: AuditLogEntry;
  notification?: AdminNotification;
  review: AccessReview;
  state: EnterpriseStateFile;
}): EnterpriseStateFile {
  return {
    ...input.state,
    snapshot: {
      ...input.state.snapshot,
      accessReviews: [input.review, ...input.state.snapshot.accessReviews],
      adminNotifications: input.notification
        ? [input.notification, ...input.state.snapshot.adminNotifications]
        : input.state.snapshot.adminNotifications
    },
    auditLog: [input.auditEntry, ...input.state.auditLog]
  };
}

export function accessReviewFindingsWithResolvedIds(input: {
  review: AccessReview;
  resolvedFindingIds: Set<string>;
}): AccessReviewFinding[] {
  return input.review.findings.map((finding) =>
    input.resolvedFindingIds.has(finding.id)
      ? {
          ...finding,
          status: "resolved" as const
        }
      : finding
  );
}

export function assertAccessReviewCompletionAllowed(input: {
  completionNote: string;
  review: AccessReview;
  nextFindings: AccessReviewFinding[];
}): void {
  if (input.review.status === "completed") {
    throw new EnterpriseRepositoryError(409, "Access review is already completed.");
  }

  if (!input.completionNote) {
    throw new EnterpriseRepositoryError(400, "Completion note is required.");
  }

  const openCriticalFindings = input.nextFindings.filter(
    (finding) => finding.status === "open" && finding.severity === "critical"
  );

  if (openCriticalFindings.length) {
    throw new EnterpriseRepositoryError(
      409,
      "Critical access review findings must be resolved before completion."
    );
  }
}

export function accessReviewCompletedAuditMetadata(input: {
  completionNote: string;
  nextFindings: AccessReviewFinding[];
}): Record<string, number | string> {
  return {
    completionNote: input.completionNote,
    findingCount: input.nextFindings.length,
    resolvedFindingCount: input.nextFindings.filter((finding) => finding.status === "resolved").length,
    openFindingCount: input.nextFindings.filter((finding) => finding.status === "open").length
  };
}

export function applyAccessReviewCompletionStatePatch(input: {
  auditEntry: AuditLogEntry;
  completedAt: string;
  completionNote: string;
  nextFindings: AccessReviewFinding[];
  reviewId: string;
  state: EnterpriseStateFile;
}): EnterpriseStateFile {
  return {
    ...input.state,
    snapshot: {
      ...input.state.snapshot,
      accessReviews: input.state.snapshot.accessReviews.map((item) =>
        item.id === input.reviewId
          ? {
              ...item,
              status: "completed",
              completedAt: input.completedAt,
              completionNote: input.completionNote,
              findings: input.nextFindings,
              resolvedFindingCount: input.nextFindings.filter(
                (finding) => finding.status === "resolved"
              ).length
            }
          : item
      )
    },
    auditLog: [input.auditEntry, ...input.state.auditLog]
  };
}

export function defaultAccessReviewCompletionNote(actor: { name: string }): string {
  return defaultEnterpriseAccessReviewCompletionNote(actor.name);
}

export async function runAccessReviewCreationWorkflow<
  Actor extends AccessReviewCreationWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: AccessReviewCreationWorkflowDependencies<Actor>;
  request: CreateAccessReviewInput;
}): Promise<AccessReviewResult> {
  const request = validateCreateAccessReviewInput(input.request);
  const usePostgresAuthoritativePersistence =
    assertAccessReviewMutationAuthority({
      baseSnapshot: input.baseSnapshot,
      operation: "creation",
      persistAccessReviewMutationToPostgres:
        input.dependencies.persistAccessReviewMutationToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence || input.baseSnapshot
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  assertAccessReviewSnapshotTenantScoped(
    input.dependencies,
    input.actor,
    baselineSnapshot
  );

  const now = new Date().toISOString();
  if (usePostgresAuthoritativePersistence) {
    const artifacts = buildAccessReviewCreationArtifacts({
      actor: input.actor,
      notificationIdFactory: input.dependencies.notificationIdFactory,
      now,
      request,
      reviewIdFactory: input.dependencies.reviewIdFactory,
      snapshot: baselineSnapshot
    });
    const auditEntry = input.dependencies.createAuditLogEntry(
      input.actor,
      "access.review.created",
      "enterprise",
      artifacts.review.id,
      accessReviewCreatedAuditMetadata(artifacts)
    );
    const persistedSnapshot =
      await input.dependencies.persistAccessReviewMutationToPostgres!({
        auditLog: [auditEntry],
        snapshot: {
          ...baselineSnapshot,
          accessReviews: [artifacts.review, ...baselineSnapshot.accessReviews],
          adminNotifications: artifacts.notification
            ? [artifacts.notification, ...baselineSnapshot.adminNotifications]
            : baselineSnapshot.adminNotifications
        }
      });
    assertAccessReviewSnapshotTenantScoped(
      input.dependencies,
      input.actor,
      persistedSnapshot
    );
    const createdReview = persistedSnapshot.accessReviews.find((item) =>
      item.id === artifacts.review.id
    ) ?? artifacts.review;
    assertAccessReviewRecordTenantScoped(
      input.dependencies,
      input.actor,
      createdReview
    );

    return {
      snapshot: persistedSnapshot,
      review: createdReview
    };
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          accessReviews: input.baseSnapshot.accessReviews,
          adminNotifications: input.baseSnapshot.adminNotifications,
          invitations: input.baseSnapshot.invitations,
          rolePermissions: input.baseSnapshot.rolePermissions,
          sessions: input.baseSnapshot.sessions,
          students: input.baseSnapshot.students,
          teachers: input.baseSnapshot.teachers,
          tenant: input.baseSnapshot.tenant,
          user: input.baseSnapshot.user
        }
      : stateToUpdate.snapshot;

    assertAccessReviewSnapshotTenantScoped(
      input.dependencies,
      input.actor,
      liveSnapshot
    );

    const artifacts = buildAccessReviewCreationArtifacts({
      actor: input.actor,
      notificationIdFactory: input.dependencies.notificationIdFactory,
      now,
      request,
      reviewIdFactory: input.dependencies.reviewIdFactory,
      snapshot: liveSnapshot
    });

    return applyAccessReviewCreationStatePatch({
      auditEntry: input.dependencies.createAuditLogEntry(
        input.actor,
        "access.review.created",
        "enterprise",
        artifacts.review.id,
        accessReviewCreatedAuditMetadata(artifacts)
      ),
      notification: artifacts.notification,
      review: artifacts.review,
      state: {
        ...stateToUpdate,
        snapshot: liveSnapshot
      }
    });
  });
  assertAccessReviewSnapshotTenantScoped(
    input.dependencies,
    input.actor,
    state.snapshot
  );
  const review = state.snapshot.accessReviews.find((item) =>
    item.reviewerId === input.actor.id && item.createdAt === now
  );
  const createdReview = review ?? state.snapshot.accessReviews[0];

  if (createdReview) {
    assertAccessReviewRecordTenantScoped(
      input.dependencies,
      input.actor,
      createdReview
    );
  }

  return {
    snapshot: state.snapshot,
    review: createdReview
  };
}

export async function runAccessReviewCompletionWorkflow<
  Actor extends AccessReviewWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: AccessReviewCompletionWorkflowDependencies<Actor>;
  request: CompleteAccessReviewInput;
}): Promise<AccessReviewResult> {
  const request = validateCompleteAccessReviewInput(input.request);
  const usePostgresAuthoritativePersistence =
    assertAccessReviewMutationAuthority({
      baseSnapshot: input.baseSnapshot,
      operation: "completion",
      persistAccessReviewMutationToPostgres:
        input.dependencies.persistAccessReviewMutationToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence || input.baseSnapshot
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  assertAccessReviewSnapshotTenantScoped(
    input.dependencies,
    input.actor,
    baselineSnapshot
  );
  const review = baselineSnapshot.accessReviews.find(
    (item) => item.id === request.id
  );
  const completionNote = request.completionNote.trim();

  if (!review) {
    throw new EnterpriseRepositoryError(404, "Access review was not found.");
  }

  assertAccessReviewRecordTenantScoped(
    input.dependencies,
    input.actor,
    review
  );

  const nextFindings = accessReviewFindingsWithResolvedIds({
    review,
    resolvedFindingIds: new Set(request.resolvedFindingIds ?? [])
  });
  assertAccessReviewCompletionAllowed({
    completionNote,
    review,
    nextFindings
  });

  const completedAt = new Date().toISOString();
  let completedReviewId = review.id;
  if (usePostgresAuthoritativePersistence) {
    const snapshot = {
      ...baselineSnapshot,
      accessReviews: baselineSnapshot.accessReviews.map((item) =>
        item.id === review.id
          ? {
              ...item,
              status: "completed" as const,
              completedAt,
              completionNote,
              findings: nextFindings,
              resolvedFindingCount: nextFindings.filter(
                (finding) => finding.status === "resolved"
              ).length
            }
          : item
      )
    };
    const auditEntry = input.dependencies.createAuditLogEntry(
      input.actor,
      "access.review.completed",
      "enterprise",
      review.id,
      accessReviewCompletedAuditMetadata({
        completionNote,
        nextFindings
      })
    );
    const persistedSnapshot =
      await input.dependencies.persistAccessReviewMutationToPostgres!({
        auditLog: [auditEntry],
        snapshot
      });
    assertAccessReviewSnapshotTenantScoped(
      input.dependencies,
      input.actor,
      persistedSnapshot
    );
    const completedReview = persistedSnapshot.accessReviews.find((item) => item.id === review.id);

    if (completedReview) {
      assertAccessReviewRecordTenantScoped(
        input.dependencies,
        input.actor,
        completedReview
      );
    }

    return {
      snapshot: persistedSnapshot,
      review: completedReview ?? {
        ...review,
        status: "completed",
        completedAt,
        completionNote,
        findings: nextFindings,
        resolvedFindingCount: nextFindings.filter(
          (finding) => finding.status === "resolved"
        ).length
      }
    };
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          accessReviews: input.baseSnapshot.accessReviews,
          tenant: input.baseSnapshot.tenant
        }
      : stateToUpdate.snapshot;
    const liveReview = liveSnapshot.accessReviews.find(
      (item) => item.id === request.id
    );

    if (!liveReview) {
      throw new EnterpriseRepositoryError(404, "Access review was not found.");
    }

    assertAccessReviewSnapshotTenantScoped(
      input.dependencies,
      input.actor,
      liveSnapshot
    );
    assertAccessReviewRecordTenantScoped(
      input.dependencies,
      input.actor,
      liveReview
    );

    const liveNextFindings = accessReviewFindingsWithResolvedIds({
      review: liveReview,
      resolvedFindingIds: new Set(request.resolvedFindingIds ?? [])
    });
    assertAccessReviewCompletionAllowed({
      completionNote,
      review: liveReview,
      nextFindings: liveNextFindings
    });
    completedReviewId = liveReview.id;

    return applyAccessReviewCompletionStatePatch({
      auditEntry: input.dependencies.createAuditLogEntry(
        input.actor,
        "access.review.completed",
        "enterprise",
        liveReview.id,
        accessReviewCompletedAuditMetadata({
          completionNote,
          nextFindings: liveNextFindings
        })
      ),
      completedAt,
      completionNote,
      nextFindings: liveNextFindings,
      reviewId: liveReview.id,
      state: {
        ...stateToUpdate,
        snapshot: liveSnapshot
      }
    });
  });
  assertAccessReviewSnapshotTenantScoped(
    input.dependencies,
    input.actor,
    state.snapshot
  );
  const completedReview = state.snapshot.accessReviews.find((item) => item.id === completedReviewId);

  if (completedReview) {
    assertAccessReviewRecordTenantScoped(
      input.dependencies,
      input.actor,
      completedReview
    );
  }

  return {
    snapshot: state.snapshot,
    review: completedReview ?? review
  };
}

export async function runAccessReviewReadinessHardeningWorkflow<
  Actor extends AccessReviewCreationWorkflowActor
>(input: {
  actor: Actor;
  baseAuditLog?: AuditLogEntry[];
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: AccessReviewReadinessHardeningWorkflowDependencies<Actor>;
  request: HardenEnterpriseAccessReviewInput;
}): Promise<HardenEnterpriseAccessReviewResult> {
  const request = validateHardenEnterpriseAccessReviewInput(input.request);
  const usePostgresAuthoritativePersistence =
    assertAccessReviewReadinessHardeningAuthority({
      baseSnapshot: input.baseSnapshot
    });
  const currentState = usePostgresAuthoritativePersistence || input.baseSnapshot
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  let evidenceAuditLog = input.baseAuditLog ?? currentState?.auditLog ?? [];
  assertAccessReviewSnapshotTenantScoped(
    input.dependencies,
    input.actor,
    baselineSnapshot
  );

  const completedReview = selectCompletedAccessReview(baselineSnapshot.accessReviews);

  if (completedReview) {
    assertAccessReviewRecordTenantScoped(
      input.dependencies,
      input.actor,
      completedReview
    );

    return {
      snapshot: baselineSnapshot,
      review: completedReview,
      createdReview: false,
      completedReview: false,
      procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
        baselineSnapshot,
        evidenceAuditLog
      ),
      trustEvidence: input.dependencies.buildEnterpriseTrustEvidencePacket(
        baselineSnapshot,
        evidenceAuditLog
      )
    };
  }

  let openReview = selectOpenAccessReview(baselineSnapshot.accessReviews);

  if (!openReview) {
    const createdAccessReview = await input.dependencies.createAccessReview(
      buildAccessReviewReadinessCreationInput(request),
      input.actor,
      baselineSnapshot
    );
    assertAccessReviewSnapshotTenantScoped(
      input.dependencies,
      input.actor,
      createdAccessReview.snapshot
    );
    assertAccessReviewRecordTenantScoped(
      input.dependencies,
      input.actor,
      createdAccessReview.review
    );
    openReview = createdAccessReview.review;
  } else {
    assertAccessReviewRecordTenantScoped(
      input.dependencies,
      input.actor,
      openReview
    );
  }

  const createdReview = accessReviewWasCreatedForReadiness({
    existingReviews: baselineSnapshot.accessReviews,
    review: openReview
  });
  const completion = await input.dependencies.completeAccessReview(
    buildAccessReviewReadinessCompletionInput({
      actorName: input.actor.name,
      completionNote: request.completionNote,
      review: openReview
    }),
    input.actor,
    createdReview ? {
      ...baselineSnapshot,
      accessReviews: [openReview, ...baselineSnapshot.accessReviews]
    } : baselineSnapshot
  );
  assertAccessReviewSnapshotTenantScoped(
    input.dependencies,
    input.actor,
    completion.snapshot
  );
  assertAccessReviewRecordTenantScoped(
    input.dependencies,
    input.actor,
    completion.review
  );
  let evidenceSnapshot = completion.snapshot;

  if (!usePostgresAuthoritativePersistence) {
    const nextState = await input.dependencies.loadState();
    assertAccessReviewSnapshotTenantScoped(
      input.dependencies,
      input.actor,
      nextState.snapshot
    );
    evidenceSnapshot = nextState.snapshot;
    evidenceAuditLog = nextState.auditLog;
  }

  return {
    snapshot: completion.snapshot,
    review: completion.review,
    createdReview,
    completedReview: true,
    procurementReadiness: input.dependencies.buildEnterpriseProcurementReadinessPacket(
      evidenceSnapshot,
      evidenceAuditLog
    ),
    trustEvidence: input.dependencies.buildEnterpriseTrustEvidencePacket(
      evidenceSnapshot,
      evidenceAuditLog
    )
  };
}
