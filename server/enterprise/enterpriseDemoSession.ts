import type {
  AuditAction,
  AuditLogEntry,
  CreateEnterpriseDemoSessionInput,
  EnterpriseAuthResult,
  EnterpriseRole,
  EnterpriseSession,
  EnterpriseSnapshot,
  StudentAccount
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { validateCreateEnterpriseDemoSessionInput } from "./enterpriseIdentityAccessValidation";
import { isEnterpriseProductionRuntime } from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface EnterpriseDemoSessionSubject {
  email?: string;
  id: string;
  name: string;
  organizationUnitId?: string;
  roles: EnterpriseRole[];
}

export interface EnterpriseDemoSessionRequestContext {
  tenantId: string;
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface EnterpriseDemoSessionActor extends EnterpriseDemoSessionSubject {
  tenantId: string;
  sessionId?: string;
  requestId?: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface EnterpriseDemoSessionWorkflowDependencies<
  Actor extends EnterpriseDemoSessionActor
> {
  actorFromSessionSubject: (
    context: EnterpriseDemoSessionRequestContext,
    subject: EnterpriseDemoSessionSubject,
    sessionId?: string
  ) => Actor;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  createSessionRecord: (
    context: EnterpriseDemoSessionRequestContext,
    subject: EnterpriseDemoSessionSubject,
    deviceName: string
  ) => EnterpriseSession;
  isActiveStudentAccount: (student: StudentAccount) => boolean;
  loadState: () => Promise<EnterpriseStateFile>;
  recordBlockedSessionAttempt: (input: {
    snapshot: EnterpriseSnapshot;
    context: EnterpriseDemoSessionRequestContext;
    subject: EnterpriseDemoSessionSubject;
    reason: string;
    source: "demo";
  }) => Promise<void>;
  sessionPolicyBlockReason: (
    snapshot: EnterpriseSnapshot,
    subject: Pick<EnterpriseDemoSessionSubject, "email" | "roles">
  ) => string | undefined;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export function resolveEnterpriseDemoSessionSubject(input: {
  contextTenantId: string;
  request: CreateEnterpriseDemoSessionInput;
  snapshot: EnterpriseSnapshot;
  isActiveStudentAccount: (student: StudentAccount) => boolean;
}): EnterpriseDemoSessionSubject {
  const owner =
    input.request.userId === input.snapshot.user.id
      ? input.snapshot.user
      : undefined;
  const teacher = input.snapshot.teachers.find((item) => item.id === input.request.userId);
  const student = input.snapshot.students.find((item) => item.id === input.request.userId);

  if (owner?.tenantId && owner.tenantId !== input.contextTenantId) {
    throw new EnterpriseRepositoryError(403, "Requested user does not belong to this tenant.");
  }

  if (teacher) {
    if (teacher.tenantId && teacher.tenantId !== input.contextTenantId) {
      throw new EnterpriseRepositoryError(403, "Requested user does not belong to this tenant.");
    }

    if (teacher.status !== "active") {
      throw new EnterpriseRepositoryError(409, "Only active staff can create a session.");
    }
  }

  if (student) {
    if (student.tenantId && student.tenantId !== input.contextTenantId) {
      throw new EnterpriseRepositoryError(403, "Requested user does not belong to this tenant.");
    }

    if (!input.isActiveStudentAccount(student)) {
      throw new EnterpriseRepositoryError(409, "Only active students can create a session.");
    }
  }

  const subject = owner
    ? {
        id: owner.id,
        name: owner.name,
        email: owner.email,
        roles: owner.roles,
        organizationUnitId: undefined
      }
    : teacher
      ? {
          id: teacher.id,
          name: teacher.name,
          email: teacher.email,
          roles: teacher.roles,
          organizationUnitId: teacher.organizationUnitId
        }
      : student
        ? {
            id: student.id,
            name: student.name,
            roles: ["student"] as EnterpriseRole[],
            organizationUnitId: student.organizationUnitId
          }
        : undefined;

  if (!subject) {
    throw new EnterpriseRepositoryError(404, "User was not found.");
  }

  return subject;
}

function assertEnterpriseDemoSessionSnapshotTenantScoped(
  context: EnterpriseDemoSessionRequestContext,
  snapshot: EnterpriseSnapshot
): void {
  if (snapshot.tenant.id !== context.tenantId) {
    throw new EnterpriseRepositoryError(
      403,
      "Demo session snapshot is not scoped to the request tenant."
    );
  }
}

function assertEnterpriseDemoSessionRecordTenantScoped(
  context: EnterpriseDemoSessionRequestContext,
  record: Pick<EnterpriseSession, "tenantId">,
  message: string
): void {
  if (record.tenantId !== context.tenantId) {
    throw new EnterpriseRepositoryError(403, message);
  }
}

function assertEnterpriseDemoSessionActorTenantScoped(
  context: EnterpriseDemoSessionRequestContext,
  actor: EnterpriseDemoSessionActor
): void {
  if (actor.tenantId !== context.tenantId) {
    throw new EnterpriseRepositoryError(
      403,
      "Demo session actor is not scoped to the request tenant."
    );
  }
}

export function applyEnterpriseDemoSessionSnapshotPatch(
  snapshot: EnterpriseSnapshot,
  session: EnterpriseSession
): EnterpriseSnapshot {
  return {
    ...snapshot,
    sessions: [session, ...snapshot.sessions]
  };
}

export function enterpriseDemoSessionCreatedAuditMetadata(input: {
  session: EnterpriseSession;
  subject: EnterpriseDemoSessionSubject;
}): Record<string, boolean | string> {
  return {
    demo: true,
    deviceName: input.session.deviceName,
    userId: input.subject.id
  };
}

function isEnterpriseDemoSessionCreationDisabled(): boolean {
  return (
    isEnterpriseProductionRuntime() ||
    process.env.NODE_ENV === "production" ||
    process.env.ALLOW_DEMO_GENERATION === "false"
  );
}

export async function runEnterpriseDemoSessionCreationWorkflow<
  Actor extends EnterpriseDemoSessionActor
>(input: {
  baseSnapshot?: EnterpriseSnapshot;
  context: EnterpriseDemoSessionRequestContext;
  dependencies: EnterpriseDemoSessionWorkflowDependencies<Actor>;
  request: CreateEnterpriseDemoSessionInput;
}): Promise<EnterpriseAuthResult> {
  if (isEnterpriseDemoSessionCreationDisabled()) {
    throw new EnterpriseRepositoryError(403, "Demo session creation is disabled.");
  }

  const request = validateCreateEnterpriseDemoSessionInput(input.request);
  if (input.baseSnapshot) {
    assertEnterpriseDemoSessionSnapshotTenantScoped(input.context, input.baseSnapshot);
  }
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  assertEnterpriseDemoSessionSnapshotTenantScoped(input.context, baselineSnapshot);
  const subject = resolveEnterpriseDemoSessionSubject({
    contextTenantId: input.context.tenantId,
    isActiveStudentAccount: input.dependencies.isActiveStudentAccount,
    request,
    snapshot: baselineSnapshot
  });
  const blockReason = input.dependencies.sessionPolicyBlockReason(baselineSnapshot, subject);

  if (blockReason) {
    await input.dependencies.recordBlockedSessionAttempt({
      snapshot: baselineSnapshot,
      context: input.context,
      subject,
      reason: blockReason,
      source: "demo"
    });
    throw new EnterpriseRepositoryError(409, blockReason);
  }

  let createdSession: EnterpriseSession | undefined;
  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          sessions: input.baseSnapshot.sessions,
          students: input.baseSnapshot.students,
          teachers: input.baseSnapshot.teachers,
          tenant: input.baseSnapshot.tenant,
          user: input.baseSnapshot.user
        }
      : stateToUpdate.snapshot;
    assertEnterpriseDemoSessionSnapshotTenantScoped(input.context, liveSnapshot);
    const liveSubject = resolveEnterpriseDemoSessionSubject({
      contextTenantId: input.context.tenantId,
      isActiveStudentAccount: input.dependencies.isActiveStudentAccount,
      request,
      snapshot: liveSnapshot
    });
    const liveBlockReason = input.dependencies.sessionPolicyBlockReason(
      liveSnapshot,
      liveSubject
    );

    if (liveBlockReason) {
      throw new EnterpriseRepositoryError(409, liveBlockReason);
    }

    const session = input.dependencies.createSessionRecord(
      input.context,
      liveSubject,
      request.deviceName
    );
    assertEnterpriseDemoSessionRecordTenantScoped(
      input.context,
      session,
      "Demo session record is not scoped to the request tenant."
    );
    const actor = input.dependencies.actorFromSessionSubject(
      input.context,
      liveSubject,
      session.id
    );
    assertEnterpriseDemoSessionActorTenantScoped(input.context, actor);
    createdSession = session;

    return {
      ...stateToUpdate,
      snapshot: applyEnterpriseDemoSessionSnapshotPatch(liveSnapshot, session),
      auditLog: [
        input.dependencies.createAuditLogEntry(
          actor,
          "session.created",
          "session",
          session.id,
          enterpriseDemoSessionCreatedAuditMetadata({
            session,
            subject: liveSubject
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  if (!createdSession) {
    throw new EnterpriseRepositoryError(500, "Demo session was not created.");
  }
  assertEnterpriseDemoSessionRecordTenantScoped(
    input.context,
    createdSession,
    "Demo session record is not scoped to the request tenant."
  );
  assertEnterpriseDemoSessionSnapshotTenantScoped(input.context, state.snapshot);

  return {
    snapshot: state.snapshot,
    session: createdSession
  };
}
