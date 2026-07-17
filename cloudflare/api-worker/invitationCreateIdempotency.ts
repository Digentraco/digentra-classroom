import {
  enterpriseInvitationCreateOperationKey,
  enterpriseInvitationCreateRoutePath,
  enterpriseInvitationCreationResponse,
  enterpriseInvitationCreationSafeResponse,
  enterpriseInvitationCredentialRecoveryPurpose,
  enterpriseInvitationCredentialRecoveryWindowSeconds,
  invitationCredentialRecoveryAdditionalData,
  parseEnterpriseInvitationCreationSafeResponse
} from "../../src/features/enterprise/enterpriseInvitationCredentialRecoveryContract";
import type { EnterpriseInvitation } from "../../src/features/enterprise/types";
import type {
  WorkerIdempotencyClaim,
  WorkerIdempotencyClaimInput,
  WorkerIdempotencyRecoveryWrite
} from "./idempotency";
import type { PostgresClientLike } from "./postgresTransaction";
import {
  decryptWorkerSecret,
  encryptWorkerSecret,
  requiredWorkerSecretEnv
} from "./secretPrimitives";

type InvitationCreateAuthorizationErrorFactory = (
  status: 409 | 503,
  code: string
) => Error;

export type WorkerInvitationCreateIdempotencyCompletionInput = {
  client: PostgresClientLike;
  leaseGeneration: string;
  recordId: string;
  recovery?: WorkerIdempotencyRecoveryWrite;
  responseBody: Record<string, unknown>;
  responseStatus: number;
  tenantUuid: string;
};

type CompleteWorkerIdempotencyKey = (
  input: WorkerInvitationCreateIdempotencyCompletionInput
) => Promise<void>;

type InvitationCreateIdempotencyInput<Invitation extends EnterpriseInvitation> = {
  actorExternalKey: string;
  actorUserUuid: string;
  assertReplayInvitationAuthority(input: {
    acceptanceCode: string;
    invitation: Omit<Invitation, "tokenPreview">;
  }): Promise<void>;
  claimWorkerIdempotencyKey(
    input: WorkerIdempotencyClaimInput
  ): Promise<WorkerIdempotencyClaim>;
  client: PostgresClientLike;
  completeWorkerIdempotencyKey: CompleteWorkerIdempotencyKey;
  createAuthorizationError: InvitationCreateAuthorizationErrorFactory;
  createInvitation(): Promise<{
    acceptanceCode: string;
    invitation: Invitation;
  }>;
  encryptionKey?: string;
  now: Date;
  request: Request;
  requestBody: unknown;
  tenantExternalKey: string;
  tenantUuid: string;
  workerEnterpriseRequestHash(input: {
    body: unknown;
    operationKey: string;
    requestMethod: string;
    requestPath: string;
  }): Promise<string>;
  workerIdempotencyKeyFromRequest(request: Request): string;
};

type InvitationCreateIdempotencyResult<Invitation extends EnterpriseInvitation> = {
  replayed: boolean;
  responseBody: {
    result: {
      acceptanceCode: string;
      invitation: Omit<Invitation, "tokenPreview">;
    };
    success: true;
  };
  responseStatus: 201;
};

function safeInvitationResponseFromReplay<Invitation extends EnterpriseInvitation>(
  value: Record<string, unknown>,
  createAuthorizationError: InvitationCreateAuthorizationErrorFactory
): {
  result: {
    invitation: Omit<Invitation, "tokenPreview">;
  };
  success: true;
} {
  try {
    return parseEnterpriseInvitationCreationSafeResponse(value) as {
      result: {
        invitation: Omit<Invitation, "tokenPreview">;
      };
      success: true;
    };
  } catch {
    throw createAuthorizationError(409, "invitation_idempotency_replay_invalid");
  }
}

function invitationRecoveryContext(input: {
  actorExternalKey: string;
  idempotencyKey: string;
  recordId: string;
  requestHash: string;
  tenantExternalKey: string;
}) {
  return {
    actorExternalKey: input.actorExternalKey,
    idempotencyKey: input.idempotencyKey,
    operationKey: enterpriseInvitationCreateOperationKey,
    recordId: input.recordId,
    requestHash: input.requestHash,
    requestMethod: "POST",
    requestPath: enterpriseInvitationCreateRoutePath,
    tenantExternalKey: input.tenantExternalKey
  };
}

export async function runWorkerInvitationCreateIdempotency<
  Invitation extends EnterpriseInvitation
>(
  input: InvitationCreateIdempotencyInput<Invitation>
): Promise<InvitationCreateIdempotencyResult<Invitation>> {
  const encryptionKey = requiredWorkerSecretEnv(
    input.encryptionKey,
    "ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY",
    (code) => input.createAuthorizationError(503, code)
  );
  const idempotencyKey = input.workerIdempotencyKeyFromRequest(input.request);
  const requestHash = await input.workerEnterpriseRequestHash({
    body: input.requestBody,
    operationKey: enterpriseInvitationCreateOperationKey,
    requestMethod: "POST",
    requestPath: enterpriseInvitationCreateRoutePath
  });
  const claim = await input.claimWorkerIdempotencyKey({
    actorUserUuid: input.actorUserUuid,
    client: input.client,
    idempotencyKey,
    operationKey: enterpriseInvitationCreateOperationKey,
    requestHash,
    requestPath: enterpriseInvitationCreateRoutePath,
    tenantUuid: input.tenantUuid
  });
  const context = invitationRecoveryContext({
    actorExternalKey: input.actorExternalKey,
    idempotencyKey,
    recordId: claim.recordId,
    requestHash,
    tenantExternalKey: input.tenantExternalKey
  });

  if (claim.status === "replayed") {
    if (claim.responseStatus !== 201 || !claim.recovery) {
      throw input.createAuthorizationError(409, "invitation_credential_recovery_invalid");
    }

    const safeResponse = safeInvitationResponseFromReplay<Invitation>(
      claim.responseBody,
      input.createAuthorizationError
    );
    const acceptanceCode = await decryptWorkerSecret({
      additionalData: invitationCredentialRecoveryAdditionalData(context),
      createInvalidSecretError: () =>
        input.createAuthorizationError(409, "invitation_credential_recovery_invalid"),
      encryptedSecret: claim.recovery.ciphertext,
      encryptionKey
    });
    await input.assertReplayInvitationAuthority({
      acceptanceCode,
      invitation: safeResponse.result.invitation
    });

    return {
      replayed: true,
      responseBody: enterpriseInvitationCreationResponse<Invitation>({
        acceptanceCode,
        safeResponse
      }),
      responseStatus: 201
    };
  }

  const created = await input.createInvitation();
  const safeResponse = enterpriseInvitationCreationSafeResponse(created.invitation);
  const recovery: WorkerIdempotencyRecoveryWrite = {
    ciphertext: await encryptWorkerSecret({
      additionalData: invitationCredentialRecoveryAdditionalData(context),
      encryptionKey,
      secret: created.acceptanceCode
    }),
    expiresInSeconds: enterpriseInvitationCredentialRecoveryWindowSeconds,
    purpose: enterpriseInvitationCredentialRecoveryPurpose
  };
  await input.completeWorkerIdempotencyKey({
    client: input.client,
    leaseGeneration: claim.leaseGeneration,
    recordId: claim.recordId,
    recovery,
    responseBody: safeResponse,
    responseStatus: 201,
    tenantUuid: input.tenantUuid
  });

  return {
    replayed: false,
    responseBody: enterpriseInvitationCreationResponse<Invitation>({
      acceptanceCode: created.acceptanceCode,
      safeResponse
    }),
    responseStatus: 201
  };
}
