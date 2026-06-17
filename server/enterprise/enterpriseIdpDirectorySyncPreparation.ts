import { randomUUID } from "crypto";
import type {
  AdminNotification,
  AuditAction,
  AuditLogEntry,
  EnterpriseSession,
  EnterpriseSnapshot,
  IdentityProviderDirectoryAdapter,
  IdentityProviderDirectorySyncIssue,
  IdentityProviderDirectorySyncResult,
  IdentityProviderDirectorySyncRun,
  IdpDirectoryUserRow,
  RunIdentityProviderDirectorySyncInput,
  SsoClaimsEvaluation,
  SsoClaimValue,
  TeacherSeat
} from "../../src/features/enterprise/types";
import {
  buildSsoClaimsEvaluation,
  normalizeDomain,
  uniqueRoles
} from "./enterpriseIdentityNormalization";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

export interface IdentityDirectorySyncActor {
  id: string;
  tenantId: string;
  name: string;
  email?: string;
}

export interface PreparedIdentityDirectorySync {
  run: IdentityProviderDirectorySyncRun;
  teachersToUpsert: TeacherSeat[];
  teacherIdsToDeprovision: Set<string>;
  deprovisionReasons: Map<string, string>;
  sessionsToRevoke: EnterpriseSession[];
}

export interface AppliedIdentityDirectorySync {
  deprovisionAudits: IdentityDirectoryDeprovisionAudit[];
  revokedSessionAudits: IdentityDirectoryRevokedSessionAudit[];
  snapshot: EnterpriseSnapshot;
}

export interface IdentityDirectoryDeprovisionAudit {
  reason: string;
  revokedSessionCount: number;
  syncRunId: string;
  teacherId: string;
}

export interface IdentityDirectoryRevokedSessionAudit {
  deviceName: string;
  sessionId: string;
  syncRunId: string;
  userId: string;
}

export interface PrepareIdentityProviderDirectorySyncDependencies {
  resolveOrganizationUnitId: (
    snapshot: EnterpriseSnapshot,
    organizationUnitId?: string
  ) => string | undefined;
}

export interface IdentityDirectorySyncWorkflowDependencies<
  Actor extends IdentityDirectorySyncActor
> {
  assertStaffSeatCapacity: (
    snapshot: EnterpriseSnapshot,
    actor: Actor,
    projectedAdditionalSeats: number
  ) => Promise<void>;
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  identityProviderDirectoryAdapterFromName: (
    providerName: string
  ) => IdentityProviderDirectoryAdapter;
  loadState: () => Promise<EnterpriseStateFile>;
  normalizeIdentityProviderDirectoryUsers: (
    adapter: IdentityProviderDirectoryAdapter,
    users: IdpDirectoryUserRow[]
  ) => IdpDirectoryUserRow[];
  resolveOrganizationUnitId: (
    snapshot: EnterpriseSnapshot,
    organizationUnitId?: string
  ) => string | undefined;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export function notificationForIdentityDirectorySync(
  run: IdentityProviderDirectorySyncRun
): AdminNotification | undefined {
  if (!run.summary.errors && !run.summary.warnings && !run.summary.staffToDeprovision) {
    return undefined;
  }

  return {
    id: `notification_idp_sync_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: run.tenantId,
    category: "security",
    severity: run.summary.errors ? "critical" : run.summary.staffToDeprovision ? "warning" : "info",
    status: "unread",
    title: run.summary.errors ? "IdP directory sync blocked" : "IdP directory sync completed",
    message: run.summary.errors
      ? `${run.summary.errors} error(s) blocked ${run.providerName} directory ${run.mode}.`
      : `${run.providerName} directory ${run.mode} flagged ${run.summary.staffToDeprovision} staff deprovisioning action(s).`,
    entityType: "idp_directory_sync",
    entityId: run.id,
    createdAt: new Date().toISOString()
  };
}

export function prepareIdentityProviderDirectorySync(
  input: RunIdentityProviderDirectorySyncInput,
  actor: IdentityDirectorySyncActor,
  snapshot: EnterpriseSnapshot,
  dependencies: PrepareIdentityProviderDirectorySyncDependencies
): PreparedIdentityDirectorySync {
  const now = new Date().toISOString();
  const issues: IdentityProviderDirectorySyncIssue[] = [];
  const teachersToUpsert: TeacherSeat[] = [];
  const teacherIdsToDeprovision = new Set<string>();
  const deprovisionReasons = new Map<string, string>();
  const seenActiveEmails = new Set<string>();
  const seenEmails = new Set<string>();
  let staffToCreate = 0;
  let staffToUpdate = 0;
  let staffToDeprovision = 0;
  let skipped = 0;

  const addIssue = (
    rowIndex: number,
    level: IdentityProviderDirectorySyncIssue["level"],
    message: string,
    email?: string
  ) => {
    issues.push({ rowIndex, level, email, message });
  };

  input.users.forEach((user, rowIndex) => {
    const email = user.email.trim().toLowerCase();
    const emailDomain = normalizeDomain(email.split("@")[1]);
    const existingTeacher = snapshot.teachers.find(
      (teacher) => teacher.email.toLowerCase() === email
    );
    const isTenantOwner = snapshot.user.email?.toLowerCase() === email;
    const isActor = actor.email?.toLowerCase() === email;

    seenEmails.add(email);

    if (!emailDomain) {
      addIssue(rowIndex, "error", "A valid email address is required.", email);
      skipped += 1;
      return;
    }

    if (
      snapshot.securityPolicy.allowedEmailDomains.length &&
      !snapshot.securityPolicy.allowedEmailDomains.includes(emailDomain)
    ) {
      addIssue(rowIndex, "error", "Email domain is not allowed for this tenant.", email);
      skipped += 1;
      return;
    }

    if (user.status === "active") {
      seenActiveEmails.add(email);

      let evaluation: SsoClaimsEvaluation;

      try {
        evaluation = buildSsoClaimsEvaluation(snapshot, email, directoryClaimsFromUser(user));
      } catch (error) {
        addIssue(
          rowIndex,
          "error",
          error instanceof Error ? error.message : "SSO claim evaluation failed.",
          email
        );
        skipped += 1;
        return;
      }

      const staffRoles = uniqueRoles(evaluation.assignedRoles.filter((role) => role !== "student"));

      if (!evaluation.allowed || !staffRoles.length) {
        addIssue(
          rowIndex,
          "error",
          evaluation.blockReason ?? "SSO claim mapping did not assign a staff role.",
          email
        );
        skipped += 1;
        return;
      }

      const organizationUnitId = dependencies.resolveOrganizationUnitId(
        snapshot,
        user.organizationUnitId ?? evaluation.organizationUnitId ?? existingTeacher?.organizationUnitId
      );
      const teacherName = user.name?.trim() || existingTeacher?.name || email.split("@")[0] || "Staff user";
      const nextTeacher: TeacherSeat = existingTeacher
        ? {
            ...existingTeacher,
            name: teacherName,
            organizationUnitId,
            roles: staffRoles,
            status: "active",
            lastActiveAt: now,
            deprovisionedAt: undefined,
            deprovisionedByName: undefined,
            deprovisionReason: undefined
          }
        : {
            id: `teacher_idp_${Date.now()}_${rowIndex}_${randomUUID().slice(0, 8)}`,
            tenantId: snapshot.tenant.id,
            name: teacherName,
            email,
            organizationUnitId,
            roles: staffRoles,
            status: "active",
            resourcesCreated: 0,
            lastActiveAt: now
          };

      teachersToUpsert.push(nextTeacher);

      if (!existingTeacher) {
        staffToCreate += 1;
      } else if (
        existingTeacher.status !== "active" ||
        existingTeacher.name !== nextTeacher.name ||
        existingTeacher.organizationUnitId !== nextTeacher.organizationUnitId ||
        !sameRoleSet(existingTeacher.roles, nextTeacher.roles)
      ) {
        staffToUpdate += 1;
      } else {
        skipped += 1;
      }

      return;
    }

    if (isTenantOwner || isActor) {
      addIssue(rowIndex, "warning", "Owner or active actor cannot be deprovisioned by IdP sync.", email);
      skipped += 1;
      return;
    }

    if (!existingTeacher || existingTeacher.status === "deprovisioned") {
      skipped += 1;
      return;
    }

    teacherIdsToDeprovision.add(existingTeacher.id);
    deprovisionReasons.set(
      existingTeacher.id,
      `IdP directory sync marked ${email} as ${user.status}.`
    );
    staffToDeprovision += 1;
  });

  if (input.deprovisionMissingUsers) {
    snapshot.teachers
      .filter((teacher) => teacher.status !== "deprovisioned")
      .forEach((teacher) => {
        const email = teacher.email.toLowerCase();

        if (seenEmails.has(email) || seenActiveEmails.has(email)) {
          return;
        }

        if (snapshot.user.email?.toLowerCase() === email || actor.email?.toLowerCase() === email) {
          addIssue(-1, "warning", "Missing-feed owner or actor was not deprovisioned.", email);
          skipped += 1;
          return;
        }

        teacherIdsToDeprovision.add(teacher.id);
        deprovisionReasons.set(
          teacher.id,
          `IdP directory sync did not include ${email} in the authoritative feed.`
        );
        staffToDeprovision += 1;
      });
  }

  const sessionsToRevoke = snapshot.sessions.filter(
    (session) => teacherIdsToDeprovision.has(session.userId) && session.status === "active"
  );
  const issueCounts = identityDirectoryIssueCounts(issues);
  const status: IdentityProviderDirectorySyncRun["status"] = issueCounts.errors ? "blocked" : "completed";
  const run: IdentityProviderDirectorySyncRun = {
    id: `idp_sync_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: actor.tenantId,
    jobId: input.jobId,
    providerName: input.providerName.trim(),
    mode: input.mode,
    trigger: input.trigger ?? "manual",
    status,
    summary: {
      usersSeen: input.users.length,
      staffToCreate,
      staffToUpdate,
      staffToDeprovision,
      sessionsToRevoke: sessionsToRevoke.length,
      skipped,
      warnings: issueCounts.warnings,
      errors: issueCounts.errors
    },
    issues,
    requestedById: actor.id,
    requestedByName: actor.name,
    createdAt: now,
    appliedAt: input.mode === "apply" && status === "completed" ? now : undefined
  };

  return {
    run,
    teachersToUpsert,
    teacherIdsToDeprovision,
    deprovisionReasons,
    sessionsToRevoke
  };
}

export function applyPreparedIdentityProviderDirectorySync(input: {
  actorName: string;
  notification?: AdminNotification;
  prepared: PreparedIdentityDirectorySync;
  shouldApply: boolean;
  snapshot: EnterpriseSnapshot;
}): AppliedIdentityDirectorySync {
  const upsertById = new Map(
    input.prepared.teachersToUpsert.map((teacher) => [teacher.id, teacher])
  );
  const existingUpsertIds = new Set(
    input.snapshot.teachers
      .filter((teacher) => upsertById.has(teacher.id))
      .map((teacher) => teacher.id)
  );
  const newTeachers = input.prepared.teachersToUpsert.filter(
    (teacher) => !existingUpsertIds.has(teacher.id)
  );
  const deprovisionedTeacherIds = input.shouldApply
    ? input.prepared.teacherIdsToDeprovision
    : new Set<string>();
  const revokedSessionIds = new Set(
    input.shouldApply ? input.prepared.sessionsToRevoke.map((session) => session.id) : []
  );
  const teachers = input.shouldApply
    ? [
        ...newTeachers,
        ...input.snapshot.teachers.map((teacher) => {
          const upsertedTeacher = upsertById.get(teacher.id);

          if (upsertedTeacher) {
            return upsertedTeacher;
          }

          if (deprovisionedTeacherIds.has(teacher.id)) {
            return {
              ...teacher,
              status: "deprovisioned" as const,
              deprovisionedAt: input.prepared.run.appliedAt,
              deprovisionedByName: input.actorName,
              deprovisionReason:
                input.prepared.deprovisionReasons.get(teacher.id) ??
                "IdP directory sync deprovisioned this user."
            };
          }

          return teacher;
        })
      ]
    : input.snapshot.teachers;
  const sessions = input.shouldApply
    ? input.snapshot.sessions.map((session) =>
        revokedSessionIds.has(session.id)
          ? {
              ...session,
              status: "revoked" as const,
              revokedAt: input.prepared.run.appliedAt
            }
          : session
      )
    : input.snapshot.sessions;

  return {
    deprovisionAudits: input.shouldApply
      ? input.snapshot.teachers
          .filter((teacher) => deprovisionedTeacherIds.has(teacher.id))
          .map((teacher) => ({
            teacherId: teacher.id,
            reason:
              input.prepared.deprovisionReasons.get(teacher.id) ??
              "IdP directory sync deprovisioned this user.",
            revokedSessionCount: input.prepared.sessionsToRevoke.filter(
              (session) => session.userId === teacher.id
            ).length,
            syncRunId: input.prepared.run.id
          }))
      : [],
    revokedSessionAudits: input.shouldApply
      ? input.prepared.sessionsToRevoke.map((session) => ({
          sessionId: session.id,
          userId: session.userId,
          deviceName: session.deviceName,
          syncRunId: input.prepared.run.id
        }))
      : [],
    snapshot: {
      ...input.snapshot,
      teachers,
      sessions,
      idpDirectorySyncRuns: [input.prepared.run, ...input.snapshot.idpDirectorySyncRuns],
      adminNotifications: [
        ...(input.notification ? [input.notification] : []),
        ...input.snapshot.adminNotifications
      ]
    }
  };
}

export function identityProviderDirectorySyncRunAuditMetadata(
  run: IdentityProviderDirectorySyncRun
): Record<string, null | number | string> {
  return {
    providerName: run.providerName,
    jobId: run.jobId ?? null,
    trigger: run.trigger ?? "manual",
    mode: run.mode,
    status: run.status,
    usersSeen: run.summary.usersSeen,
    staffToCreate: run.summary.staffToCreate,
    staffToUpdate: run.summary.staffToUpdate,
    staffToDeprovision: run.summary.staffToDeprovision,
    sessionsToRevoke: run.summary.sessionsToRevoke,
    warnings: run.summary.warnings,
    errors: run.summary.errors
  };
}

export async function runIdentityProviderDirectorySyncWorkflow<
  Actor extends IdentityDirectorySyncActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: IdentityDirectorySyncWorkflowDependencies<Actor>;
  request: RunIdentityProviderDirectorySyncInput;
}): Promise<IdentityProviderDirectorySyncResult> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);

  if (!input.request.users.length) {
    throw new EnterpriseRepositoryError(
      400,
      "Identity provider directory sync needs at least one user."
    );
  }

  const adapter =
    input.request.adapter ??
    input.dependencies.identityProviderDirectoryAdapterFromName(input.request.providerName);
  const normalizedInput = {
    ...input.request,
    adapter,
    users: input.dependencies.normalizeIdentityProviderDirectoryUsers(
      adapter,
      input.request.users
    )
  };
  const prepared = prepareIdentityProviderDirectorySync(
    normalizedInput,
    input.actor,
    baselineSnapshot,
    {
      resolveOrganizationUnitId: input.dependencies.resolveOrganizationUnitId
    }
  );
  const shouldApply = input.request.mode === "apply" && prepared.run.status === "completed";

  if (shouldApply && prepared.run.summary.staffToCreate) {
    await input.dependencies.assertStaffSeatCapacity(
      baselineSnapshot,
      input.actor,
      prepared.run.summary.staffToCreate
    );
  }

  const notification = notificationForIdentityDirectorySync(prepared.run);
  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    const appliedSync = applyPreparedIdentityProviderDirectorySync({
      actorName: input.actor.name,
      notification,
      prepared,
      shouldApply,
      snapshot: liveSnapshot
    });

    return {
      ...stateToUpdate,
      snapshot: appliedSync.snapshot,
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "idp.directory_sync.run",
          "idp_directory_sync",
          prepared.run.id,
          identityProviderDirectorySyncRunAuditMetadata(prepared.run)
        ),
        ...appliedSync.deprovisionAudits.map((audit) =>
          input.dependencies.createAuditLogEntry(
            input.actor,
            "teacher.deprovisioned",
            "teacher",
            audit.teacherId,
            {
              reason: audit.reason,
              source: "idp_directory_sync",
              revokedSessionCount: audit.revokedSessionCount,
              syncRunId: audit.syncRunId
            }
          )
        ),
        ...appliedSync.revokedSessionAudits.map((audit) =>
          input.dependencies.createAuditLogEntry(
            input.actor,
            "session.revoked",
            "session",
            audit.sessionId,
            {
              userId: audit.userId,
              deviceName: audit.deviceName,
              source: "idp_directory_sync",
              syncRunId: audit.syncRunId
            }
          )
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return {
    snapshot: state.snapshot,
    syncRun: state.snapshot.idpDirectorySyncRuns.find(
      (item) => item.id === prepared.run.id
    ) ?? prepared.run
  };
}

export function directoryClaimsFromUser(
  user: RunIdentityProviderDirectorySyncInput["users"][number]
): Record<string, SsoClaimValue> {
  return {
    ...(user.claims ?? {}),
    ...(user.groups?.length ? { groups: user.groups } : {})
  };
}

export function identityDirectoryIssueCounts(issues: IdentityProviderDirectorySyncIssue[]) {
  return {
    warnings: issues.filter((issue) => issue.level === "warning").length,
    errors: issues.filter((issue) => issue.level === "error").length
  };
}

function sameRoleSet(left: TeacherSeat["roles"], right: TeacherSeat["roles"]): boolean {
  const leftSet = new Set(left);
  const rightSet = new Set(right);

  return leftSet.size === rightSet.size && [...leftSet].every((role) => rightSet.has(role));
}
