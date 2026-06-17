import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  createLocalSession,
  localSessionPolicyBlockReason,
  recordLocalBlockedSessionAttempt,
  type LocalSessionSubject
} from "./enterpriseLocalSessions";
import {
  AuditLogEntry,
  AcceptEnterpriseInvitationInput,
  EnterpriseAuthResult,
  EnterpriseSnapshot
} from "./types";

export class LocalInvitationSessionBlockedError extends EnterpriseApiError {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];

  constructor(message: string, snapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]) {
    super(message);
    this.name = "LocalInvitationSessionBlockedError";
    this.snapshot = snapshot;
    this.auditLog = auditLog;
  }
}

export interface RunLocalInvitationAcceptanceInput {
  input: AcceptEnterpriseInvitationInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  teacherId?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalInvitationAcceptanceResult extends EnterpriseAuthResult {
  auditLog: AuditLogEntry[];
}

function blockedInvitationSession(
  input: {
    subject: LocalSessionSubject;
    reason: string;
  },
  context: RunLocalInvitationAcceptanceInput
): never {
  const result = recordLocalBlockedSessionAttempt({
    snapshot: context.snapshot,
    auditLog: context.auditLog,
    subject: input.subject,
    reason: input.reason,
    source: "invitation",
    now: context.now,
    createAuditLogEntry: context.createAuditLogEntry
  });

  throw new LocalInvitationSessionBlockedError(input.reason, result.snapshot, result.auditLog);
}

export function runLocalInvitationAcceptance(
  context: RunLocalInvitationAcceptanceInput
): RunLocalInvitationAcceptanceResult {
  const {
    input,
    snapshot,
    auditLog,
    now = new Date().toISOString(),
    teacherId = `local_teacher_${Date.now()}`,
    createAuditLogEntry
  } = context;
  const invitation = snapshot.invitations.find((item) => item.id === input.invitationId);

  if (!invitation || invitation.status !== "pending") {
    throw new EnterpriseApiError("Pending invitation is required.");
  }

  if (input.acceptanceCode.trim().toUpperCase() !== invitation.tokenPreview.toUpperCase()) {
    throw new EnterpriseApiError("Invitation code is invalid.");
  }

  const existingTeacher = snapshot.teachers.find(
    (teacher) => teacher.email.toLowerCase() === invitation.email
  );
  const teacher = existingTeacher
    ? {
        ...existingTeacher,
        name: invitation.name || existingTeacher.name,
        roles: invitation.roles,
        organizationUnitId: invitation.organizationUnitId || existingTeacher.organizationUnitId,
        status: "active" as const,
        lastActiveAt: now,
        deprovisionedAt: undefined,
        deprovisionedByName: undefined,
        deprovisionReason: undefined
      }
    : {
        id: teacherId,
        tenantId: snapshot.tenant.id,
        name: invitation.name || invitation.email.split("@")[0],
        email: invitation.email,
        organizationUnitId: invitation.organizationUnitId,
        roles: invitation.roles,
        status: "active" as const,
        resourcesCreated: 0,
        lastActiveAt: now
      };
  const teacherSubject: LocalSessionSubject = {
    id: teacher.id,
    name: teacher.name,
    email: teacher.email,
    roles: teacher.roles
  };
  const blockReason = localSessionPolicyBlockReason(snapshot, teacherSubject);

  if (blockReason) {
    blockedInvitationSession(
      {
        subject: teacherSubject,
        reason: blockReason
      },
      context
    );
  }

  const session = createLocalSession({
    snapshot,
    subject: teacherSubject,
    deviceName: input.deviceName,
    now
  });
  const nextSnapshot = {
    ...snapshot,
    invitations: snapshot.invitations.map((item) =>
      item.id === invitation.id
        ? {
            ...item,
            status: "accepted" as const,
            acceptedAt: now,
            acceptedByUserId: teacher.id
          }
        : item
    ),
    teachers: existingTeacher
      ? snapshot.teachers.map((item) => (item.id === teacher.id ? teacher : item))
      : [teacher, ...snapshot.teachers],
    sessions: [session, ...snapshot.sessions]
  };
  const nextAuditLog = [
    createAuditLogEntry("session.created", "session", session.id),
    createAuditLogEntry("invitation.accepted", "invitation", invitation.id),
    ...auditLog
  ];

  return {
    snapshot: nextSnapshot,
    auditLog: nextAuditLog,
    session
  };
}
