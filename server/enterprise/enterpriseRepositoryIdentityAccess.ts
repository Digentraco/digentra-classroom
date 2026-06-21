import type {
  AcceptEnterpriseInvitationInput,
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
import { attachEnterpriseSessionToken } from "./enterpriseSessionTokens";
import { runSsoSessionCreationWorkflow } from "./enterpriseSsoSessionPipeline";
import { runEnterpriseUserDeprovisioningWorkflow } from "./enterpriseUserDeprovisioning";
import { isActiveStudentAccount, isBillableSeatStatus } from "./enterprisePlanUsage";
import {
  mirrorEnterpriseIdentityStateToPostgres,
  maybeMirrorEnterpriseIdentityResultToPostgres,
  maybeMirrorEnterpriseIdentitySnapshotToPostgres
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

function shouldUsePostgresAuthoritativeSessionWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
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
        await mirrorEnterpriseIdentityStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      recordBlockedSessionAttempt,
      sessionPolicyBlockReason,
      updateState
    }
  });
  if (shouldUsePostgresAuthoritativeSessionWrites()) {
    return attachEnterpriseSessionToken(result);
  }

  const mirroredResult = await maybeMirrorEnterpriseIdentityResultToPostgres(result);
  return attachEnterpriseSessionToken(mirroredResult);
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
  const mirroredResult = await maybeMirrorEnterpriseIdentityResultToPostgres(result);
  return attachEnterpriseSessionToken(mirroredResult);
}

export async function createEnterpriseSsoSession(
  input: CreateEnterpriseSsoSessionInput,
  context: SessionRequestContext,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseAuthResult> {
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
          await mirrorEnterpriseIdentityStateToPostgres(snapshot, auditLog, client);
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
    return attachEnterpriseSessionToken(result);
  }

  const mirroredResult = await maybeMirrorEnterpriseIdentityResultToPostgres(result);
  return attachEnterpriseSessionToken(mirroredResult);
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
