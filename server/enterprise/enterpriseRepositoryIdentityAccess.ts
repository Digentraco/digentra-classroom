import type {
  AcceptEnterpriseInvitationInput,
  AuditLogEntry,
  CreateEnterpriseDemoSessionInput,
  CreateEnterpriseInvitationInput,
  CreateEnterpriseSsoSessionInput,
  DeprovisionEnterpriseUserInput,
  DeprovisionEnterpriseUserResult,
  EnterpriseAuthResult,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import { withPostgresTransaction } from "../db/pool";
import type { EnterpriseActor } from "./enterpriseActor";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { runEnterpriseDemoSessionCreationWorkflow } from "./enterpriseDemoSession";
import {
  runEnterpriseInvitationCreationWorkflow,
  runEnterpriseInvitationRevocationWorkflow,
  runInvitationAcceptanceWorkflow
} from "./enterpriseInvitationAcceptance";
import { runEnterpriseSessionRevocationWorkflow } from "./enterpriseSessionRevocation";
import { runSsoSessionCreationWorkflow } from "./enterpriseSsoSessionPipeline";
import { runEnterpriseUserDeprovisioningWorkflow } from "./enterpriseUserDeprovisioning";
import { isActiveStudentAccount, isBillableSeatStatus } from "./enterprisePlanUsage";
import {
  mirrorEnterpriseIdentityStateToPostgres,
  maybeMirrorEnterpriseIdentityResultToPostgres,
  maybeMirrorEnterpriseIdentitySnapshotToPostgres,
  type EnterpriseIdentityPostgresMirrorOptions
} from "./enterprisePostgresIdentityWrites";
import {
  mirrorEnterpriseOperationalStateToPostgres,
  maybeMirrorEnterpriseOperationalResultToPostgres
} from "./enterprisePostgresOperationalRecords";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import {
  actorFromSessionSubject,
  assertStaffSeatCapacity,
  assertTenantScoped,
  createAuditLogEntry,
  createSessionRecord,
  loadState,
  recordBlockedSessionAttempt,
  sessionPolicyBlockReason,
  updateState,
  type EnterpriseSessionRequestContext as SessionRequestContext
} from "./enterpriseRepositoryKernel";
import { resolveOrganizationUnitId } from "./enterpriseSnapshotScope";
import {
  issueEnterpriseSessionToken,
  type IssuedEnterpriseSessionToken
} from "./enterpriseSessionTokens";

function shouldUsePostgresAuthoritativeSessionWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function sessionTokenMirrorOptions(input: {
  issued: IssuedEnterpriseSessionToken;
  sessionId: string;
}): EnterpriseIdentityPostgresMirrorOptions {
  return {
    sessionTokenHashes: new Map([[input.sessionId, input.issued.sessionTokenHash]])
  };
}

function issueCreatedSessionToken(input: {
  auditLog: AuditLogEntry[];
  snapshot: EnterpriseSnapshot;
}): { issued: IssuedEnterpriseSessionToken; sessionId: string } | undefined {
  const createdSessionIds = input.auditLog
    .filter((entry) => entry.action === "session.created" && entry.entityId)
    .map((entry) => entry.entityId!);

  if (createdSessionIds.length === 0) {
    return undefined;
  }

  if (createdSessionIds.length > 1) {
    throw new EnterpriseRepositoryError(500, "Multiple sessions were created in one auth mutation.");
  }

  const sessionId = createdSessionIds[0]!;
  const session = input.snapshot.sessions.find((item) => item.id === sessionId);

  if (!session) {
    throw new EnterpriseRepositoryError(500, "Created session was not present in the persisted snapshot.");
  }

  return {
    issued: issueEnterpriseSessionToken(session),
    sessionId
  };
}

function attachIssuedSessionToken<Result extends EnterpriseAuthResult>(
  result: Result,
  issued: { issued: IssuedEnterpriseSessionToken; sessionId: string } | undefined
): Result & { sessionToken: string } {
  if (!issued || issued.sessionId !== result.session.id) {
    throw new EnterpriseRepositoryError(500, "Issued session token does not match the created session.");
  }

  return {
    ...result,
    sessionToken: issued.issued.sessionToken
  };
}

async function mirrorIssuedSessionResultToPostgres<Result extends EnterpriseAuthResult>(
  result: Result
): Promise<Result & { sessionToken: string }> {
  const issued = issueEnterpriseSessionToken(result.session);
  const resultWithToken = {
    ...result,
    sessionToken: issued.sessionToken
  };

  return maybeMirrorEnterpriseIdentityResultToPostgres(
    resultWithToken,
    sessionTokenMirrorOptions({
      issued,
      sessionId: result.session.id
    })
  );
}

export async function createEnterpriseInvitation(
  input: CreateEnterpriseInvitationInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runEnterpriseInvitationCreationWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertStaffSeatCapacity,
      assertTenantScoped,
      createAuditLogEntry,
      isBillableSeatStatus,
      loadState,
      persistEnterpriseInvitationMutationToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseIdentityStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      resolveOrganizationUnitId,
      updateState
    },
    request: input
  });
  if (shouldUsePostgresAuthoritativeSessionWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseIdentitySnapshotToPostgres(snapshot);
}

export async function revokeEnterpriseInvitation(
  invitationId: string,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runEnterpriseInvitationRevocationWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      persistEnterpriseInvitationMutationToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseIdentityStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    invitationId
  });
  if (shouldUsePostgresAuthoritativeSessionWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseIdentitySnapshotToPostgres(snapshot);
}

export async function acceptEnterpriseInvitation(
  input: AcceptEnterpriseInvitationInput,
  context: SessionRequestContext,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseAuthResult> {
  let issuedSessionToken: { issued: IssuedEnterpriseSessionToken; sessionId: string } | undefined;
  const result = await runInvitationAcceptanceWorkflow({
    acceptance: input,
    baseSnapshot,
    context,
    dependencies: {
      actorFromSessionSubject,
      createAuditLogEntry,
      createSessionRecord,
      loadState,
      persistEnterpriseInvitationMutationToPostgres: async ({ auditLog, snapshot }) => {
        issuedSessionToken = issueCreatedSessionToken({ auditLog, snapshot });
        await mirrorEnterpriseIdentityStateToPostgres(
          snapshot,
          auditLog,
          undefined,
          issuedSessionToken
            ? sessionTokenMirrorOptions(issuedSessionToken)
            : undefined
        );
        return snapshot;
      },
      recordBlockedSessionAttempt,
      sessionPolicyBlockReason,
      updateState
    }
  });
  if (shouldUsePostgresAuthoritativeSessionWrites()) {
    return attachIssuedSessionToken(result, issuedSessionToken);
  }

  return mirrorIssuedSessionResultToPostgres(result);
}

export async function createEnterpriseDemoSession(
  input: CreateEnterpriseDemoSessionInput,
  context: SessionRequestContext,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseAuthResult> {
  if (shouldUsePostgresAuthoritativeSessionWrites()) {
    throw new EnterpriseRepositoryError(403, "Demo session creation is disabled.");
  }

  const result = await runEnterpriseDemoSessionCreationWorkflow({
    baseSnapshot,
    context,
    dependencies: {
      actorFromSessionSubject,
      createAuditLogEntry,
      createSessionRecord,
      isActiveStudentAccount,
      loadState,
      recordBlockedSessionAttempt,
      sessionPolicyBlockReason,
      updateState
    },
    request: input
  });
  return mirrorIssuedSessionResultToPostgres(result);
}

export async function createEnterpriseSsoSession(
  input: CreateEnterpriseSsoSessionInput,
  context: SessionRequestContext,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseAuthResult> {
  let issuedSessionToken: { issued: IssuedEnterpriseSessionToken; sessionId: string } | undefined;
  const result = await runSsoSessionCreationWorkflow({
    baseSnapshot,
    context,
    dependencies: {
      actorFromSessionSubject,
      assertStaffSeatCapacity,
      createAuditLogEntry,
      createSessionRecord,
      loadState,
      persistSsoSessionCreationToPostgres: async ({ auditLog, snapshot }) => {
        return withPostgresTransaction(async (client) => {
          issuedSessionToken = issueCreatedSessionToken({ auditLog, snapshot });
          await mirrorEnterpriseIdentityStateToPostgres(
            snapshot,
            auditLog,
            client,
            issuedSessionToken
              ? sessionTokenMirrorOptions(issuedSessionToken)
              : undefined
          );
          return snapshot;
        });
      },
      recordBlockedSessionAttempt,
      resolveOrganizationUnitId,
      sessionPolicyBlockReason,
      updateState
    },
    request: input
  });
  if (shouldUsePostgresAuthoritativeSessionWrites()) {
    return attachIssuedSessionToken(result, issuedSessionToken);
  }

  return mirrorIssuedSessionResultToPostgres(result);
}

export async function deprovisionEnterpriseUser(
  input: DeprovisionEnterpriseUserInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<DeprovisionEnterpriseUserResult> {
  const result = await runEnterpriseUserDeprovisioningWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      persistEnterpriseUserDeprovisioningToPostgres: async ({ auditLog, snapshot }) =>
        withPostgresTransaction(async (client) => {
          await mirrorEnterpriseIdentityStateToPostgres(snapshot, auditLog, client);
          await mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog, client);
          return snapshot;
        }),
      updateState
    },
    request: input
  });
  if (shouldUsePostgresAuthoritativeSessionWrites()) {
    return result;
  }

  return maybeMirrorEnterpriseOperationalResultToPostgres(result);
}

export async function revokeEnterpriseSession(
  sessionId: string,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runEnterpriseSessionRevocationWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      persistEnterpriseSessionRevocationToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseIdentityStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    sessionId
  });
  if (shouldUsePostgresAuthoritativeSessionWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseIdentitySnapshotToPostgres(snapshot);
}
