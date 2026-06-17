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
  return runEnterpriseInvitationCreationWorkflow({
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
}

export async function revokeEnterpriseInvitation(
  invitationId: string,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  return runEnterpriseInvitationRevocationWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    },
    invitationId
  });
}

export async function acceptEnterpriseInvitation(
  input: AcceptEnterpriseInvitationInput,
  context: SessionRequestContext
): Promise<EnterpriseAuthResult> {
  return runInvitationAcceptanceWorkflow({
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
}

export async function createEnterpriseDemoSession(
  input: CreateEnterpriseDemoSessionInput,
  context: SessionRequestContext
): Promise<EnterpriseAuthResult> {
  return runEnterpriseDemoSessionCreationWorkflow({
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
}

export async function createEnterpriseSsoSession(
  input: CreateEnterpriseSsoSessionInput,
  context: SessionRequestContext
): Promise<EnterpriseAuthResult> {
  return runSsoSessionCreationWorkflow({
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
}

export async function deprovisionEnterpriseUser(
  input: DeprovisionEnterpriseUserInput,
  actor: EnterpriseActor
): Promise<DeprovisionEnterpriseUserResult> {
  return runEnterpriseUserDeprovisioningWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    },
    request: input
  });
}

export async function revokeEnterpriseSession(
  sessionId: string,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  return runEnterpriseSessionRevocationWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    },
    sessionId
  });
}
