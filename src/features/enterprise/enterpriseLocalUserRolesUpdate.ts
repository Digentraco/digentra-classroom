import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  UpdateUserRolesInput
} from "./types";

export interface RunLocalUserRolesUpdateInput {
  input: UpdateUserRolesInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalUserRolesUpdateResult {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
}

export function runLocalUserRolesUpdate({
  input,
  snapshot,
  auditLog,
  createAuditLogEntry
}: RunLocalUserRolesUpdateInput): RunLocalUserRolesUpdateResult {
  const isOwner = input.userId === snapshot.user.id;
  const isTeacher = snapshot.teachers.some((teacher) => teacher.id === input.userId);
  const hasSession = snapshot.sessions.some((session) => session.userId === input.userId);

  if (!isOwner && !isTeacher && !hasSession) {
    throw new EnterpriseApiError("User was not found.");
  }

  const nextSnapshot = {
    ...snapshot,
    user: isOwner
      ? {
          ...snapshot.user,
          roles: input.roles
        }
      : snapshot.user,
    teachers: snapshot.teachers.map((teacher) =>
      teacher.id === input.userId
        ? {
            ...teacher,
            roles: input.roles
          }
        : teacher
    ),
    sessions: snapshot.sessions.map((session) =>
      session.userId === input.userId
        ? {
            ...session,
            roles: input.roles
          }
        : session
    )
  };

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("rbac.user_roles.updated", "teacher", input.userId, {
        roles: input.roles.join(",")
      }),
      ...auditLog
    ]
  };
}
