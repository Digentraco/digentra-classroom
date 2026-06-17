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
import type { EnterpriseActor } from "./enterpriseActor";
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
  maybeMirrorEnterpriseIdentityResultToPostgres,
  maybeMirrorEnterpriseIdentitySnapshotToPostgres
} from "./enterprisePostgresIdentityWrites";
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

export async function createEnterpriseInvitation(
  input: CreateEnterpriseInvitationInput,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  const snapshot = await runEnterpriseInvitationCreationWorkflow({
    actor,
    dependencies: {
      assertStaffSeatCapacity,
      assertTenantScoped,
      createAuditLogEntry,
      isBillableSeatStatus,
      loadState,
      resolveOrganizationUnitId,
      updateState
    },
    request: input
  });
  return maybeMirrorEnterpriseIdentitySnapshotToPostgres(snapshot);
}

export async function revokeEnterpriseInvitation(
  invitationId: string,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  const snapshot = await runEnterpriseInvitationRevocationWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    },
    invitationId
  });
  return maybeMirrorEnterpriseIdentitySnapshotToPostgres(snapshot);
}

export async function acceptEnterpriseInvitation(
  input: AcceptEnterpriseInvitationInput,
  context: SessionRequestContext
): Promise<EnterpriseAuthResult> {
  const result = await runInvitationAcceptanceWorkflow({
    acceptance: input,
    context,
    dependencies: {
      actorFromSessionSubject,
      createAuditLogEntry,
      createSessionRecord,
      loadState,
      recordBlockedSessionAttempt,
      sessionPolicyBlockReason,
      updateState
    }
  });
  return maybeMirrorEnterpriseIdentityResultToPostgres(result);
}

export async function createEnterpriseDemoSession(
  input: CreateEnterpriseDemoSessionInput,
  context: SessionRequestContext
): Promise<EnterpriseAuthResult> {
  const result = await runEnterpriseDemoSessionCreationWorkflow({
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
  return maybeMirrorEnterpriseIdentityResultToPostgres(result);
}

export async function createEnterpriseSsoSession(
  input: CreateEnterpriseSsoSessionInput,
  context: SessionRequestContext
): Promise<EnterpriseAuthResult> {
  const result = await runSsoSessionCreationWorkflow({
    context,
    dependencies: {
      actorFromSessionSubject,
      assertStaffSeatCapacity,
      createAuditLogEntry,
      createSessionRecord,
      loadState,
      recordBlockedSessionAttempt,
      resolveOrganizationUnitId,
      sessionPolicyBlockReason,
      updateState
    },
    request: input
  });
  return maybeMirrorEnterpriseIdentityResultToPostgres(result);
}

export async function deprovisionEnterpriseUser(
  input: DeprovisionEnterpriseUserInput,
  actor: EnterpriseActor
): Promise<DeprovisionEnterpriseUserResult> {
  const result = await runEnterpriseUserDeprovisioningWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    },
    request: input
  });
  return maybeMirrorEnterpriseIdentityResultToPostgres(result);
}

export async function revokeEnterpriseSession(
  sessionId: string,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  const snapshot = await runEnterpriseSessionRevocationWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    },
    sessionId
  });
  return maybeMirrorEnterpriseIdentitySnapshotToPostgres(snapshot);
}
