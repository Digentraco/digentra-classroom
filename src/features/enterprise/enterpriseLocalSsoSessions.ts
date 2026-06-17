import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  createLocalSession,
  localSessionPolicyBlockReason,
  recordLocalBlockedSessionAttempt,
  type LocalSessionSubject
} from "./enterpriseLocalSessions";
import { evaluateLocalSsoClaims } from "./enterpriseLocalSsoClaims";
import {
  AuditLogEntry,
  CreateEnterpriseSsoSessionInput,
  EnterpriseAuthResult,
  EnterpriseSession,
  EnterpriseSnapshot
} from "./types";

export class LocalEnterpriseSessionBlockedError extends EnterpriseApiError {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];

  constructor(message: string, snapshot: EnterpriseSnapshot, auditLog: AuditLogEntry[]) {
    super(message);
    this.name = "LocalEnterpriseSessionBlockedError";
    this.snapshot = snapshot;
    this.auditLog = auditLog;
  }
}

export interface RunLocalEnterpriseSsoSessionInput {
  input: CreateEnterpriseSsoSessionInput;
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

export interface RunLocalEnterpriseSsoSessionResult extends EnterpriseAuthResult {
  auditLog: AuditLogEntry[];
}

function blockedSsoSession(
  input: {
    subject: LocalSessionSubject;
    reason: string;
  },
  context: RunLocalEnterpriseSsoSessionInput
): never {
  const result = recordLocalBlockedSessionAttempt({
    snapshot: context.snapshot,
    auditLog: context.auditLog,
    subject: input.subject,
    reason: input.reason,
    source: "sso",
    now: context.now,
    createAuditLogEntry: context.createAuditLogEntry
  });

  throw new LocalEnterpriseSessionBlockedError(input.reason, result.snapshot, result.auditLog);
}

export function runLocalEnterpriseSsoSession(
  context: RunLocalEnterpriseSsoSessionInput
): RunLocalEnterpriseSsoSessionResult {
  const { input, snapshot, auditLog, now = new Date().toISOString(), createAuditLogEntry } = context;
  const evaluation = evaluateLocalSsoClaims(snapshot, {
    email: input.email,
    claims: input.claims
  });
  const existingTeacher = snapshot.teachers.find(
    (teacher) => teacher.email.toLowerCase() === evaluation.email
  );
  const staffRoles = Array.from(
    new Set(evaluation.assignedRoles.filter((role) => role !== "student"))
  );
  const blockedSubject: LocalSessionSubject = {
    id: existingTeacher?.id ?? evaluation.email,
    name: input.name?.trim() || existingTeacher?.name || evaluation.email.split("@")[0],
    email: evaluation.email,
    roles: staffRoles.length ? staffRoles : (["teacher"] as EnterpriseSession["roles"])
  };

  if (snapshot.sso.status !== "connected") {
    blockedSsoSession(
      {
        subject: blockedSubject,
        reason: "SSO provider is not connected."
      },
      context
    );
  }

  if (!evaluation.allowed || !staffRoles.length) {
    blockedSsoSession(
      {
        subject: blockedSubject,
        reason: evaluation.blockReason ?? "SSO claim mapping did not assign a staff role."
      },
      context
    );
  }

  if (existingTeacher?.status === "deprovisioned") {
    blockedSsoSession(
      {
        subject: blockedSubject,
        reason: "Deprovisioned staff cannot create an SSO session."
      },
      context
    );
  }

  const teacher = existingTeacher
    ? {
        ...existingTeacher,
        name: input.name?.trim() || existingTeacher.name,
        roles: staffRoles,
        organizationUnitId: evaluation.organizationUnitId ?? existingTeacher.organizationUnitId,
        status: "active" as const,
        lastActiveAt: now,
        deprovisionedAt: undefined,
        deprovisionedByName: undefined,
        deprovisionReason: undefined
      }
    : {
        id: `local_teacher_sso_${Date.now()}`,
        tenantId: snapshot.tenant.id,
        name: input.name?.trim() || evaluation.email.split("@")[0],
        email: evaluation.email,
        organizationUnitId: evaluation.organizationUnitId,
        roles: staffRoles,
        status: "active" as const,
        resourcesCreated: 0,
        lastActiveAt: now
      };
  const subject: LocalSessionSubject = {
    id: teacher.id,
    name: teacher.name,
    email: teacher.email,
    roles: teacher.roles
  };
  const blockReason = localSessionPolicyBlockReason(snapshot, subject);

  if (blockReason) {
    blockedSsoSession(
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
    now
  });
  const nextSnapshot = {
    ...snapshot,
    teachers: existingTeacher
      ? snapshot.teachers.map((item) => (item.id === teacher.id ? teacher : item))
      : [teacher, ...snapshot.teachers],
    sessions: [session, ...snapshot.sessions]
  };
  const nextAuditLog = [
    createAuditLogEntry("session.created", "session", session.id, {
      source: "sso",
      jitProvisioned: !existingTeacher,
      matchedMappingCount: evaluation.matchedMappingIds.length,
      assignedRoles: teacher.roles.join(",")
    }),
    createAuditLogEntry(
      "sso.claims.evaluated",
      "sso_claim_mapping",
      evaluation.matchedMappingIds[0] ?? "unmatched",
      {
        emailDomain: evaluation.email.split("@")[1] ?? "unknown",
        allowed: evaluation.allowed,
        matchedMappingCount: evaluation.matchedMappingIds.length,
        assignedRoles: evaluation.assignedRoles.join(","),
        blockReason: evaluation.blockReason ?? null
      }
    ),
    ...auditLog
  ];

  return {
    snapshot: nextSnapshot,
    auditLog: nextAuditLog,
    session,
    ssoEvaluation: evaluation
  };
}
