import { evaluateLocalSsoClaims } from "./enterpriseLocalSsoClaims";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  IdentityProviderDirectorySyncIssue,
  IdentityProviderDirectorySyncResult,
  IdentityProviderDirectorySyncRun,
  RunIdentityProviderDirectorySyncInput
} from "./types";

export interface RunLocalIdentityProviderDirectorySyncInput {
  input: RunIdentityProviderDirectorySyncInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalIdentityProviderDirectorySyncResult extends IdentityProviderDirectorySyncResult {
  auditLog: AuditLogEntry[];
}

export function runLocalIdentityProviderDirectorySync({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalIdentityProviderDirectorySyncInput): RunLocalIdentityProviderDirectorySyncResult {
  const issues: IdentityProviderDirectorySyncIssue[] = [];
  const teachersToUpsert: EnterpriseSnapshot["teachers"] = [];
  const teacherIdsToDeprovision = new Set<string>();
  const seenEmails = new Set<string>();
  let staffToCreate = 0;
  let staffToUpdate = 0;
  let skipped = 0;

  input.users.forEach((user, rowIndex) => {
    const email = user.email.trim().toLowerCase();
    const existingTeacher = snapshot.teachers.find(
      (teacher) => teacher.email.toLowerCase() === email
    );

    seenEmails.add(email);

    if (user.status === "active") {
      try {
        const evaluation = evaluateLocalSsoClaims(snapshot, {
          email,
          claims: {
            ...(user.claims ?? {}),
            ...(user.groups?.length ? { groups: user.groups } : {})
          }
        });
        const staffRoles = Array.from(
          new Set(evaluation.assignedRoles.filter((role) => role !== "student"))
        );

        if (!evaluation.allowed || !staffRoles.length) {
          issues.push({
            rowIndex,
            level: "error",
            email,
            message: evaluation.blockReason ?? "SSO claim mapping did not assign a staff role."
          });
          skipped += 1;
          return;
        }

        teachersToUpsert.push(
          existingTeacher
            ? {
                ...existingTeacher,
                name: user.name?.trim() || existingTeacher.name,
                organizationUnitId:
                  user.organizationUnitId ??
                  evaluation.organizationUnitId ??
                  existingTeacher.organizationUnitId,
                roles: staffRoles,
                status: "active",
                lastActiveAt: now,
                deprovisionedAt: undefined,
                deprovisionedByName: undefined,
                deprovisionReason: undefined
              }
            : {
                id: `local_teacher_idp_${Date.now()}_${rowIndex}`,
                tenantId: snapshot.tenant.id,
                name: user.name?.trim() || email.split("@")[0],
                email,
                organizationUnitId: user.organizationUnitId ?? evaluation.organizationUnitId,
                roles: staffRoles,
                status: "active",
                resourcesCreated: 0,
                lastActiveAt: now
              }
        );

        if (existingTeacher) {
          staffToUpdate += 1;
        } else {
          staffToCreate += 1;
        }
      } catch (error) {
        issues.push({
          rowIndex,
          level: "error",
          email,
          message: error instanceof Error ? error.message : "SSO claim evaluation failed."
        });
        skipped += 1;
      }

      return;
    }

    if (snapshot.user.email?.toLowerCase() === email) {
      issues.push({
        rowIndex,
        level: "warning",
        email,
        message: "Owner cannot be deprovisioned by IdP sync."
      });
      skipped += 1;
      return;
    }

    if (existingTeacher && existingTeacher.status !== "deprovisioned") {
      teacherIdsToDeprovision.add(existingTeacher.id);
    } else {
      skipped += 1;
    }
  });

  if (input.deprovisionMissingUsers) {
    snapshot.teachers
      .filter((teacher) => teacher.status !== "deprovisioned")
      .forEach((teacher) => {
        const email = teacher.email.toLowerCase();

        if (seenEmails.has(email) || snapshot.user.email?.toLowerCase() === email) {
          return;
        }

        teacherIdsToDeprovision.add(teacher.id);
      });
  }

  const sessionsToRevoke = snapshot.sessions.filter(
    (session) => teacherIdsToDeprovision.has(session.userId) && session.status === "active"
  );
  const warnings = issues.filter((issue) => issue.level === "warning").length;
  const errors = issues.filter((issue) => issue.level === "error").length;
  const syncRun: IdentityProviderDirectorySyncRun = {
    id: `local_idp_sync_${Date.now()}`,
    tenantId: snapshot.tenant.id,
    jobId: input.jobId,
    providerName: input.providerName.trim(),
    mode: input.mode,
    trigger: input.trigger ?? "manual",
    status: errors ? "blocked" : "completed",
    summary: {
      usersSeen: input.users.length,
      staffToCreate,
      staffToUpdate,
      staffToDeprovision: teacherIdsToDeprovision.size,
      sessionsToRevoke: sessionsToRevoke.length,
      skipped,
      warnings,
      errors
    },
    issues,
    requestedById: snapshot.user.id,
    requestedByName: snapshot.user.name,
    createdAt: now,
    appliedAt: input.mode === "apply" && !errors ? now : undefined
  };
  const shouldApply = input.mode === "apply" && syncRun.status === "completed";
  const nextSnapshot = withEnterpriseSnapshotDefaults({
    ...snapshot,
    teachers: shouldApply
      ? [
          ...teachersToUpsert.filter(
            (teacher) => !snapshot.teachers.some((item) => item.id === teacher.id)
          ),
          ...snapshot.teachers.map((teacher) => {
            const upsertedTeacher = teachersToUpsert.find((item) => item.id === teacher.id);

            if (upsertedTeacher) {
              return upsertedTeacher;
            }

            if (teacherIdsToDeprovision.has(teacher.id)) {
              return {
                ...teacher,
                status: "deprovisioned" as const,
                deprovisionedAt: syncRun.appliedAt,
                deprovisionedByName: snapshot.user.name,
                deprovisionReason: "IdP directory sync deprovisioned this user."
              };
            }

            return teacher;
          })
        ]
      : snapshot.teachers,
    sessions: shouldApply
      ? snapshot.sessions.map((session) =>
          sessionsToRevoke.some((item) => item.id === session.id)
            ? {
                ...session,
                status: "revoked",
                revokedAt: syncRun.appliedAt
              }
            : session
        )
      : snapshot.sessions,
    idpDirectorySyncRuns: [syncRun, ...snapshot.idpDirectorySyncRuns]
  });

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("idp.directory_sync.run", "idp_directory_sync", syncRun.id, {
        providerName: syncRun.providerName,
        mode: syncRun.mode,
        status: syncRun.status,
        usersSeen: syncRun.summary.usersSeen,
        staffToCreate: syncRun.summary.staffToCreate,
        staffToUpdate: syncRun.summary.staffToUpdate,
        staffToDeprovision: syncRun.summary.staffToDeprovision,
        sessionsToRevoke: syncRun.summary.sessionsToRevoke,
        warnings: syncRun.summary.warnings,
        errors: syncRun.summary.errors
      }),
      ...auditLog
    ],
    syncRun
  };
}
