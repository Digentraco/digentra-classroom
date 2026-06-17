import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSession,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface EnterpriseSessionRevocationActor {
  id: string;
  tenantId: string;
}

export interface EnterpriseSessionRevocationWorkflowDependencies<
  Actor extends EnterpriseSessionRevocationActor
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
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function findEnterpriseSessionOrThrow(
  snapshot: EnterpriseSnapshot,
  sessionId: string
): EnterpriseSession {
  const session = snapshot.sessions.find((item) => item.id === sessionId);

  if (!session) {
    throw new EnterpriseRepositoryError(404, "Session was not found.");
  }

  return session;
}

function assertEnterpriseSessionRevocable(session: EnterpriseSession): void {
  if (session.status !== "active") {
    throw new EnterpriseRepositoryError(409, "Only active sessions can be revoked.");
  }
}

export function revokeEnterpriseSessionState(input: {
  revokedAt: string;
  session: EnterpriseSession;
}): EnterpriseSession {
  return {
    ...input.session,
    status: "revoked",
    revokedAt: input.revokedAt
  };
}

export function sessionRevokedAuditMetadata(
  session: EnterpriseSession
): AuditLogEntry["metadata"] {
  return {
    userId: session.userId,
    deviceName: session.deviceName
  };
}

export async function runEnterpriseSessionRevocationWorkflow<
  Actor extends EnterpriseSessionRevocationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: EnterpriseSessionRevocationWorkflowDependencies<Actor>;
  sessionId: string;
}): Promise<EnterpriseSnapshot> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const session = findEnterpriseSessionOrThrow(baselineSnapshot, input.sessionId);

  input.dependencies.assertTenantScoped(input.actor, session.tenantId);
  assertEnterpriseSessionRevocable(session);

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          sessions: input.baseSnapshot.sessions
        }
      : stateToUpdate.snapshot;
    const liveSession = findEnterpriseSessionOrThrow(
      liveSnapshot,
      input.sessionId
    );

    input.dependencies.assertTenantScoped(input.actor, liveSession.tenantId);
    assertEnterpriseSessionRevocable(liveSession);

    const revokedAt = new Date().toISOString();
    const revokedSession = revokeEnterpriseSessionState({
      revokedAt,
      session: liveSession
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        sessions: liveSnapshot.sessions.map((sessionToUpdate) =>
          sessionToUpdate.id === input.sessionId ? revokedSession : sessionToUpdate
        )
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "session.revoked",
          "session",
          input.sessionId,
          sessionRevokedAuditMetadata(liveSession)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
