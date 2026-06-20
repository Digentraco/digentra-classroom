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
import { validateTenantAdminActor } from "./enterpriseTenantAdminValidation";

export interface EnterpriseSessionRevocationActor {
  id: string;
  name: string;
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

function validateEnterpriseSessionRevocationActor<
  Actor extends EnterpriseSessionRevocationActor
>(actor: Actor): Actor {
  const validatedActor = validateTenantAdminActor(
    actor,
    "Enterprise session revocation actor is invalid"
  );

  return {
    ...actor,
    id: validatedActor.id,
    name: validatedActor.name,
    tenantId: validatedActor.tenantId
  };
}

function assertEnterpriseSessionRevocationSnapshotTenantScoped(input: {
  actor: EnterpriseSessionRevocationActor;
  label: string;
  snapshot: EnterpriseSnapshot;
}): void {
  if (input.snapshot.tenant.id !== input.actor.tenantId) {
    throw new EnterpriseRepositoryError(
      403,
      `${input.label} is not scoped to the acting tenant.`
    );
  }
}

function assertEnterpriseSessionRevocationRecordTenantScoped(input: {
  actor: EnterpriseSessionRevocationActor;
  label: string;
  session: EnterpriseSession;
  tenantId: string;
}): void {
  if ((input.session.tenantId ?? input.tenantId) !== input.actor.tenantId) {
    throw new EnterpriseRepositoryError(
      403,
      `${input.label} is not scoped to the acting tenant.`
    );
  }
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
  const actor = validateEnterpriseSessionRevocationActor(input.actor);

  if (input.baseSnapshot) {
    assertEnterpriseSessionRevocationSnapshotTenantScoped({
      actor,
      label: "Session revocation base snapshot",
      snapshot: input.baseSnapshot
    });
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
  assertEnterpriseSessionRevocationSnapshotTenantScoped({
    actor,
    label: "Session revocation baseline snapshot",
    snapshot: baselineSnapshot
  });
  input.dependencies.assertTenantScoped(actor, baselineSnapshot.tenant.id);

  const session = findEnterpriseSessionOrThrow(baselineSnapshot, sessionId);

  assertEnterpriseSessionRevocationRecordTenantScoped({
    actor,
    label: "Session revocation baseline session",
    session,
    tenantId: baselineSnapshot.tenant.id
  });
  input.dependencies.assertTenantScoped(actor, session.tenantId);
  assertEnterpriseSessionRevocable(session);

  if (usePostgresAuthoritativePersistence) {
    const artifacts = buildEnterpriseSessionRevocationArtifacts({
      actor,
      dependencies: input.dependencies,
      session,
      sessionId,
      snapshot: baselineSnapshot
    });

    assertEnterpriseSessionRevocationSnapshotTenantScoped({
      actor,
      label: "Session revocation persistence snapshot",
      snapshot: artifacts.snapshot
    });
    assertEnterpriseSessionRevocationRecordTenantScoped({
      actor,
      label: "Session revocation persistence session",
      session: findEnterpriseSessionOrThrow(artifacts.snapshot, sessionId),
      tenantId: artifacts.snapshot.tenant.id
    });

    const persistedSnapshot =
      await input.dependencies.persistEnterpriseSessionRevocationToPostgres!({
        auditLog: [artifacts.auditEntry],
        snapshot: artifacts.snapshot
      });

    assertEnterpriseSessionRevocationSnapshotTenantScoped({
      actor,
      label: "Persisted session revocation snapshot",
      snapshot: persistedSnapshot
    });
    assertEnterpriseSessionRevocationRecordTenantScoped({
      actor,
      label: "Persisted session revocation record",
      session: findEnterpriseSessionOrThrow(persistedSnapshot, sessionId),
      tenantId: persistedSnapshot.tenant.id
    });
    input.dependencies.assertTenantScoped(actor, persistedSnapshot.tenant.id);

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          sessions: input.baseSnapshot.sessions
        }
      : stateToUpdate.snapshot;
    assertEnterpriseSessionRevocationSnapshotTenantScoped({
      actor,
      label: "Session revocation live snapshot",
      snapshot: liveSnapshot
    });
    input.dependencies.assertTenantScoped(actor, liveSnapshot.tenant.id);

    const liveSession = findEnterpriseSessionOrThrow(
      liveSnapshot,
      sessionId
    );

    assertEnterpriseSessionRevocationRecordTenantScoped({
      actor,
      label: "Session revocation live session",
      session: liveSession,
      tenantId: liveSnapshot.tenant.id
    });
    input.dependencies.assertTenantScoped(actor, liveSession.tenantId);
    assertEnterpriseSessionRevocable(liveSession);

    const artifacts = buildEnterpriseSessionRevocationArtifacts({
      actor,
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

    assertEnterpriseSessionRevocationSnapshotTenantScoped({
      actor,
      label: "Session revocation next snapshot",
      snapshot: nextState.snapshot
    });
    assertEnterpriseSessionRevocationRecordTenantScoped({
      actor,
      label: "Session revocation next record",
      session: findEnterpriseSessionOrThrow(nextState.snapshot, sessionId),
      tenantId: nextState.snapshot.tenant.id
    });

    return nextState;
  });

  assertEnterpriseSessionRevocationSnapshotTenantScoped({
    actor,
    label: "Session revocation final snapshot",
    snapshot: state.snapshot
  });
  assertEnterpriseSessionRevocationRecordTenantScoped({
    actor,
    label: "Session revocation final record",
    session: findEnterpriseSessionOrThrow(state.snapshot, sessionId),
    tenantId: state.snapshot.tenant.id
  });
  input.dependencies.assertTenantScoped(actor, state.snapshot.tenant.id);

  return state.snapshot;
}
