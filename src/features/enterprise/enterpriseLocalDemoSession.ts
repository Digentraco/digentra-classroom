import { EnterpriseApiError } from "./enterpriseApiErrors";
import { isActiveStudentAccount } from "./enterpriseLocalLaunchReadiness";
import {
  createLocalSession,
  localSessionPolicyBlockReason,
  recordLocalBlockedSessionAttempt,
  type LocalSessionSubject
} from "./enterpriseLocalSessions";
import {
  AuditLogEntry,
  CreateEnterpriseDemoSessionInput,
  EnterpriseAuthResult,
  EnterpriseSession,
  EnterpriseSnapshot
} from "./types";

export class LocalDemoSessionBlockedError extends EnterpriseApiError {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];

  constructor(message: string, snapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]) {
    super(message);
    this.name = "LocalDemoSessionBlockedError";
    this.snapshot = snapshot;
    this.auditLog = auditLog;
  }
}

export interface RunLocalDemoSessionInput {
  input: CreateEnterpriseDemoSessionInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  sessionId?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalDemoSessionResult extends EnterpriseAuthResult {
  auditLog: AuditLogEntry[];
}

function blockedDemoSession(
  input: {
    subject: LocalSessionSubject;
    reason: string;
  },
  context: RunLocalDemoSessionInput
): never {
  const result = recordLocalBlockedSessionAttempt({
    snapshot: context.snapshot,
    auditLog: context.auditLog,
    subject: input.subject,
    reason: input.reason,
    source: "demo",
    now: context.now,
    createAuditLogEntry: context.createAuditLogEntry
  });

  throw new LocalDemoSessionBlockedError(input.reason, result.snapshot, result.auditLog);
}

export function runLocalDemoSession(context: RunLocalDemoSessionInput): RunLocalDemoSessionResult {
  const { input, snapshot, auditLog, now = new Date().toISOString(), sessionId, createAuditLogEntry } = context;
  const owner = input.userId === snapshot.user.id ? snapshot.user : undefined;
  const teacher = snapshot.teachers.find((item) => item.id === input.userId);
  const student = snapshot.students.find((item) => item.id === input.userId);

  if (teacher && teacher.status !== "active") {
    throw new EnterpriseApiError("Only active staff can create a session.");
  }

  if (student && !isActiveStudentAccount(student)) {
    throw new EnterpriseApiError("Only active students can create a session.");
  }

  const subject = owner
    ? {
        id: owner.id,
        name: owner.name,
        email: owner.email,
        roles: owner.roles
      }
    : teacher
      ? {
          id: teacher.id,
          name: teacher.name,
          email: teacher.email,
          roles: teacher.roles
        }
      : student
        ? {
            id: student.id,
            name: student.name,
            roles: ["student"] as EnterpriseSession["roles"]
          }
        : undefined;

  if (!subject) {
    throw new EnterpriseApiError("User was not found.");
  }

  const blockReason = localSessionPolicyBlockReason(snapshot, subject);

  if (blockReason) {
    blockedDemoSession(
      {
        subject,
        reason: blockReason
      },
      context
    );
  }

  const session = createLocalSession({
    snapshot,
    subject,
    deviceName: input.deviceName,
    now,
    sessionId
  });
  const nextSnapshot = {
    ...snapshot,
    sessions: [session, ...snapshot.sessions]
  };

  return {
    snapshot: nextSnapshot,
    auditLog: [
      createAuditLogEntry("session.created", "session", session.id, {
        demo: true
      }),
      ...auditLog
    ],
    session
  };
}
