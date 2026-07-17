import {
  enterpriseInvitationAcceptanceIdempotencyAdditionalData,
  enterpriseInvitationAcceptanceIdempotencySafeResponse,
  enterpriseInvitationAcceptOperationKey,
  enterpriseInvitationAcceptRoutePath,
  enterpriseInvitationSessionCredentialRecoveryPurpose,
  enterpriseInvitationSessionCredentialRecoveryWindowSeconds,
  parseEnterpriseInvitationAcceptanceIdempotencySafeResponse
} from "../../src/features/enterprise/enterpriseInvitationAcceptanceIdempotencyContract";
import type {
  WorkerIdempotencyClaim,
  WorkerIdempotencyClaimInput,
  WorkerIdempotencyRecoveryWrite
} from "./idempotency";
import {
  WorkerPostgresCommittedTransactionError,
  type PostgresClientLike
} from "./postgresTransaction";
import {
  decryptWorkerSecret,
  encryptWorkerSecret,
  requiredWorkerSecretEnv
} from "./secretPrimitives";
import { enterpriseSessionProofPattern } from "./sessionPrimitives";

type InvitationAcceptAuthorizationErrorFactory = (
  status: 409 | 503,
  code: string
) => Error;

type InvitationAcceptResult = {
  invitation: { id: string };
  session: { id: string };
  sessionToken: string;
};

type WorkerInvitationAcceptIdempotencyInput<Accepted extends InvitationAcceptResult> = {
  acceptInvitation(): Promise<Accepted>;
  claimWorkerIdempotencyKey(
    input: WorkerIdempotencyClaimInput
  ): Promise<WorkerIdempotencyClaim>;
  client: PostgresClientLike;
  completeWorkerIdempotencyKey(input: {
    client: PostgresClientLike;
    leaseGeneration: string;
    recordId: string;
    recovery?: WorkerIdempotencyRecoveryWrite;
    responseBody: Record<string, unknown>;
    responseStatus: number;
    tenantUuid: string;
  }): Promise<void>;
  createAuthorizationError: InvitationAcceptAuthorizationErrorFactory;
  encryptionKey?: string;
  failWorkerIdempotencyKey(input: {
    client: PostgresClientLike;
    error: unknown;
    leaseGeneration: string;
    recordId: string;
    tenantUuid: string;
  }): Promise<void>;
  request: Request;
  requestBody: {
    invitationId: string;
  };
  tenantExternalKey: string;
  tenantUuid: string;
  validateRecoveredSessionCredential(input: {
    invitationId: string;
    sessionId: string;
    sessionToken: string;
  }): Promise<Accepted>;
  workerEnterpriseRequestHash(input: {
    body: unknown;
    operationKey: string;
    requestMethod: string;
    requestPath: string;
  }): Promise<string>;
  workerIdempotencyKeyFromRequest(request: Request): string;
};

export type WorkerInvitationAcceptIdempotencyResult<
  Accepted extends InvitationAcceptResult
> = {
  accepted: Accepted;
  replayed: boolean;
};

function recoveryContext(input: {
  idempotencyKey: string;
  invitationId: string;
  recordId: string;
  requestHash: string;
  sessionId: string;
  tenantExternalKey: string;
}) {
  return {
    idempotencyKey: input.idempotencyKey,
    invitationId: input.invitationId,
    operationKey: enterpriseInvitationAcceptOperationKey,
    recordId: input.recordId,
    requestHash: input.requestHash,
    requestMethod: "POST",
    requestPath: enterpriseInvitationAcceptRoutePath,
    sessionId: input.sessionId,
    tenantExternalKey: input.tenantExternalKey
  };
}

function replayResponse(
  value: Record<string, unknown>,
  createAuthorizationError: InvitationAcceptAuthorizationErrorFactory
) {
  try {
    return parseEnterpriseInvitationAcceptanceIdempotencySafeResponse(value);
  } catch {
    throw createAuthorizationError(409, "invitation_accept_idempotency_replay_invalid");
  }
}

export async function runWorkerInvitationAcceptIdempotency<
  Accepted extends InvitationAcceptResult
>(
  input: WorkerInvitationAcceptIdempotencyInput<Accepted>
): Promise<WorkerInvitationAcceptIdempotencyResult<Accepted>> {
  const encryptionKey = requiredWorkerSecretEnv(
    input.encryptionKey,
    "ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY",
    (code) => input.createAuthorizationError(503, code)
  );
  const idempotencyKey = input.workerIdempotencyKeyFromRequest(input.request);
  const requestHash = await input.workerEnterpriseRequestHash({
    body: input.requestBody,
    operationKey: enterpriseInvitationAcceptOperationKey,
    requestMethod: "POST",
    requestPath: enterpriseInvitationAcceptRoutePath
  });
  const claim = await input.claimWorkerIdempotencyKey({
    actorUserUuid: undefined,
    client: input.client,
    idempotencyKey,
    operationKey: enterpriseInvitationAcceptOperationKey,
    requestHash,
    requestPath: enterpriseInvitationAcceptRoutePath,
    tenantUuid: input.tenantUuid
  });

  if (claim.status === "replayed") {
    if (
      claim.responseStatus !== 200 ||
      claim.recovery?.purpose !== enterpriseInvitationSessionCredentialRecoveryPurpose
    ) {
      throw input.createAuthorizationError(
        409,
        "invitation_accept_session_recovery_unavailable"
      );
    }

    const safeResponse = replayResponse(
      claim.responseBody,
      input.createAuthorizationError
    );

    if (safeResponse.result.invitationId !== input.requestBody.invitationId) {
      throw input.createAuthorizationError(
        409,
        "invitation_accept_replay_authority_mismatch"
      );
    }

    const sessionToken = await decryptWorkerSecret({
      additionalData: enterpriseInvitationAcceptanceIdempotencyAdditionalData(
        recoveryContext({
          idempotencyKey,
          invitationId: safeResponse.result.invitationId,
          recordId: claim.recordId,
          requestHash,
          sessionId: safeResponse.result.sessionId,
          tenantExternalKey: input.tenantExternalKey
        })
      ),
      createInvalidSecretError: () => input.createAuthorizationError(
        409,
        "invitation_accept_session_recovery_invalid"
      ),
      encryptedSecret: claim.recovery.ciphertext,
      encryptionKey
    });

    if (!enterpriseSessionProofPattern.test(sessionToken)) {
      throw input.createAuthorizationError(
        409,
        "invitation_accept_session_recovery_invalid"
      );
    }

    const accepted = await input.validateRecoveredSessionCredential({
      invitationId: safeResponse.result.invitationId,
      sessionId: safeResponse.result.sessionId,
      sessionToken
    });

    if (
      accepted.invitation.id !== safeResponse.result.invitationId ||
      accepted.session.id !== safeResponse.result.sessionId ||
      accepted.sessionToken !== sessionToken
    ) {
      throw input.createAuthorizationError(
        409,
        "invitation_accept_replay_authority_mismatch"
      );
    }

    return { accepted, replayed: true };
  }

  let accepted: Accepted;

  try {
    accepted = await input.acceptInvitation();
  } catch (error) {
    if (error instanceof WorkerPostgresCommittedTransactionError) {
      await input.failWorkerIdempotencyKey({
        client: input.client,
        error: error.cause,
        leaseGeneration: claim.leaseGeneration,
        recordId: claim.recordId,
        tenantUuid: input.tenantUuid
      });
    }

    throw error;
  }

  if (
    accepted.invitation.id !== input.requestBody.invitationId ||
    !enterpriseSessionProofPattern.test(accepted.sessionToken)
  ) {
    throw input.createAuthorizationError(
      409,
      "invitation_accept_persistence_authority_mismatch"
    );
  }

  const safeResponse = enterpriseInvitationAcceptanceIdempotencySafeResponse({
    invitationId: accepted.invitation.id,
    sessionId: accepted.session.id
  });
  const context = recoveryContext({
    idempotencyKey,
    invitationId: accepted.invitation.id,
    recordId: claim.recordId,
    requestHash,
    sessionId: accepted.session.id,
    tenantExternalKey: input.tenantExternalKey
  });
  await input.completeWorkerIdempotencyKey({
    client: input.client,
    leaseGeneration: claim.leaseGeneration,
    recordId: claim.recordId,
    recovery: {
      ciphertext: await encryptWorkerSecret({
        additionalData: enterpriseInvitationAcceptanceIdempotencyAdditionalData(context),
        encryptionKey,
        secret: accepted.sessionToken
      }),
      expiresInSeconds: enterpriseInvitationSessionCredentialRecoveryWindowSeconds,
      purpose: enterpriseInvitationSessionCredentialRecoveryPurpose
    },
    responseBody: safeResponse,
    responseStatus: 200,
    tenantUuid: input.tenantUuid
  });

  return { accepted, replayed: false };
}
