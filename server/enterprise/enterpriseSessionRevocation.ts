import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSession,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { validateEnterpriseSessionId } from "./enterpriseIdentityAccessValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface EnterpriseSessionRevocationActor {
  id: string;
  tenantId: string;
}

export interface EnterpriseSessionRevocationAuthoritativePersistenceInput {
  auditLog: AuditLogEntry[];
  snapshot: EnterpriseSnapshot;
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
  persistEnterpriseSessionRevocationToPostgres?: (
    input: EnterpriseSessionRevocationAuthoritativePersistenceInput
  ) => Promise<EnterpriseSnapshot>;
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

function assertEnterpriseSessionRevocationSnapshotTenantScoped<
  Actor extends EnterpriseSessionRevocationActor
>(
  dependencies: Pick<
    EnterpriseSessionRevocationWorkflowDependencies<Actor>,
    "assertTenantScoped"
  >,
  actor: Actor,
  snapshot: EnterpriseSnapshot
): void {
  dependencies.assertTenantScoped(actor, snapshot.tenant.id);
}

function shouldUsePostgresAuthoritativeSessionRevocationPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertEnterpriseSessionRevocationPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistEnterpriseSessionRevocationToPostgres?: (
    input: EnterpriseSessionRevocationAuthoritativePersistenceInput
  ) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeSessionRevocationPersistence()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative session revocation requires a PostgreSQL-backed base snapshot."
    );
  }

  if (!input.persistEnterpriseSessionRevocationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative session revocation persistence is required before revoking enterprise sessions in production."
    );
  }

  return true;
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

function buildEnterpriseSessionRevocationArtifacts<
  Actor extends EnterpriseSessionRevocationActor
>(input: {
  actor: Actor;
  dependencies: Pick<
    EnterpriseSessionRevocationWorkflowDependencies<Actor>,
    "createAuditLogEntry"
  >;
  session: EnterpriseSession;
  sessionId: string;
  snapshot: EnterpriseSnapshot;
}): {
  auditEntry: AuditLogEntry;
  snapshot: EnterpriseSnapshot;
} {
  const revokedAt = new Date().toISOString();
  const revokedSession = revokeEnterpriseSessionState({
    revokedAt,
    session: input.session
  });

  return {
    auditEntry: input.dependencies.createAuditLogEntry(
      input.actor,
      "session.revoked",
      "session",
      input.sessionId,
      sessionRevokedAuditMetadata(input.session)
    ),
    snapshot: {
      ...input.snapshot,
      sessions: input.snapshot.sessions.map((sessionToUpdate) =>
        sessionToUpdate.id === input.sessionId ? revokedSession : sessionToUpdate
      )
    }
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
  const sessionId = validateEnterpriseSessionId(input.sessionId);

  if (input.baseSnapshot) {
    assertEnterpriseSessionRevocationSnapshotTenantScoped(
      input.dependencies,
      input.actor,
      input.baseSnapshot
    );
  }

  const usePostgresAuthoritativePersistence =
    assertEnterpriseSessionRevocationPersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      persistEnterpriseSessionRevocationToPostgres:
        input.dependencies.persistEnterpriseSessionRevocationToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  assertEnterpriseSessionRevocationSnapshotTenantScoped(
    input.dependencies,
    input.actor,
    baselineSnapshot
  );

  const session = findEnterpriseSessionOrThrow(baselineSnapshot, sessionId);

  input.dependencies.assertTenantScoped(input.actor, session.tenantId);
  assertEnterpriseSessionRevocable(session);

  if (usePostgresAuthoritativePersistence) {
    const artifacts = buildEnterpriseSessionRevocationArtifacts({
      actor: input.actor,
      dependencies: input.dependencies,
      session,
      sessionId,
      snapshot: baselineSnapshot
    });

    assertEnterpriseSessionRevocationSnapshotTenantScoped(
      input.dependencies,
      input.actor,
      artifacts.snapshot
    );

    const persistedSnapshot =
      await input.dependencies.persistEnterpriseSessionRevocationToPostgres!({
        auditLog: [artifacts.auditEntry],
        snapshot: artifacts.snapshot
      });

    assertEnterpriseSessionRevocationSnapshotTenantScoped(
      input.dependencies,
      input.actor,
      persistedSnapshot
    );

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          sessions: input.baseSnapshot.sessions
        }
      : stateToUpdate.snapshot;
    assertEnterpriseSessionRevocationSnapshotTenantScoped(
      input.dependencies,
      input.actor,
      liveSnapshot
    );

    const liveSession = findEnterpriseSessionOrThrow(
      liveSnapshot,
      sessionId
    );

    input.dependencies.assertTenantScoped(input.actor, liveSession.tenantId);
    assertEnterpriseSessionRevocable(liveSession);

    const artifacts = buildEnterpriseSessionRevocationArtifacts({
      actor: input.actor,
      dependencies: input.dependencies,
      session: liveSession,
      sessionId,
      snapshot: liveSnapshot
    });

    const nextState = {
      ...stateToUpdate,
      snapshot: artifacts.snapshot,
      auditLog: [
        artifacts.auditEntry,
        ...stateToUpdate.auditLog
      ]
    };

    assertEnterpriseSessionRevocationSnapshotTenantScoped(
      input.dependencies,
      input.actor,
      nextState.snapshot
    );

    return nextState;
  });

  assertEnterpriseSessionRevocationSnapshotTenantScoped(
    input.dependencies,
    input.actor,
    state.snapshot
  );

  return state.snapshot;
}
