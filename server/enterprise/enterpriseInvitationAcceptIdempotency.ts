import type { PoolClient } from "pg";
import {
  enterpriseInvitationAcceptanceIdempotencySafeResponse,
  enterpriseInvitationAcceptOperationKey,
  enterpriseInvitationAcceptRoutePath,
  enterpriseInvitationSessionCredentialRecoveryPurpose,
  enterpriseInvitationSessionCredentialRecoveryWindowSeconds,
  parseEnterpriseInvitationAcceptanceIdempotencySafeResponse,
  type EnterpriseInvitationAcceptanceIdempotencyContext
} from "../../src/features/enterprise/enterpriseInvitationAcceptanceIdempotencyContract";
import type {
  AcceptEnterpriseInvitationInput,
  EnterpriseSession,
  EnterpriseSessionIssuanceResult,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type {
  EnterpriseIdempotencyClaim,
  EnterpriseIdempotencyClaimInput,
  EnterpriseIdempotencyCompletionInput,
  EnterpriseIdempotencyFailureInput
} from "./enterpriseApiIdempotency";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  decryptEnterpriseInvitationSessionCredential,
  encryptEnterpriseInvitationSessionCredential
} from "./enterpriseInvitationSessionCredentialRecovery";
import { requiredEnterpriseInvitationRecoveryEncryptionKey } from "./enterpriseInvitationCredentialRecovery";

type InvitationAcceptanceRequestContext = {
  ipAddress?: string;
  requestId?: string;
  tenantId: string;
  userAgent?: string;
};

export type InvitationAcceptRepository = (
  input: AcceptEnterpriseInvitationInput,
  context: InvitationAcceptanceRequestContext,
  baseSnapshot: EnterpriseSnapshot,
  options?: {
    afterPersist?: (input: {
      client: PoolClient;
      session: EnterpriseSession;
      sessionToken: string;
      snapshot: EnterpriseSnapshot;
      tenantId: string;
    }) => Promise<void>;
  }
) => Promise<EnterpriseSessionIssuanceResult>;

export type EnterpriseInvitationAcceptIdempotencyInput = {
  acceptInvitation: InvitationAcceptRepository;
  baseSnapshot: EnterpriseSnapshot;
  claimEnterpriseIdempotencyKey(
    input: EnterpriseIdempotencyClaimInput
  ): Promise<EnterpriseIdempotencyClaim>;
  completeEnterpriseIdempotencyKeyInTransaction(
    client: PoolClient,
    input: Omit<EnterpriseIdempotencyCompletionInput, "tenantExternalKey"> & {
      tenantId: string;
    }
  ): Promise<void>;
  context: InvitationAcceptanceRequestContext;
  encryptionKey?: string;
  enterpriseIdempotencyRequestHash(input: {
    body: unknown;
    operationKey: string;
    requestMethod: string;
    requestPath: string;
  }): string;
  failEnterpriseIdempotencyKey(input: EnterpriseIdempotencyFailureInput): Promise<void>;
  idempotencyKeyFromRequest(request: {
    header(name: string): string | undefined;
  }): string;
  loadReplaySnapshot(): Promise<EnterpriseSnapshot>;
  request: {
    header(name: string): string | undefined;
  };
  requestBody: AcceptEnterpriseInvitationInput;
  usePostgres: boolean;
  validateRecoveredSessionCredential(input: {
    baseSnapshot: EnterpriseSnapshot;
    invitationId: string;
    sessionId: string;
    sessionToken: string;
    tenantExternalKey: string;
  }): Promise<EnterpriseSessionIssuanceResult>;
};

export type EnterpriseInvitationAcceptIdempotencyResult = {
  auth: EnterpriseSessionIssuanceResult;
  replayed: boolean;
};

function replayResponse(value: Record<string, unknown>) {
  try {
    return parseEnterpriseInvitationAcceptanceIdempotencySafeResponse(value);
  } catch {
    throw new EnterpriseRepositoryError(
      409,
      "Invitation acceptance idempotency replay is invalid."
    );
  }
}

function recoveryContext(input: {
  idempotencyKey: string;
  invitationId: string;
  recordId: string;
  requestHash: string;
  sessionId: string;
  tenantExternalKey: string;
}): EnterpriseInvitationAcceptanceIdempotencyContext {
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

export async function runEnterpriseInvitationAcceptIdempotency(
  input: EnterpriseInvitationAcceptIdempotencyInput
): Promise<EnterpriseInvitationAcceptIdempotencyResult> {
  if (!input.usePostgres) {
    return {
      auth: await input.acceptInvitation(
        input.requestBody,
        input.context,
        input.baseSnapshot
      ),
      replayed: false
    };
  }

  const encryptionKey = requiredEnterpriseInvitationRecoveryEncryptionKey(
    input.encryptionKey
  );
  const idempotencyKey = input.idempotencyKeyFromRequest(input.request);
  const requestHash = input.enterpriseIdempotencyRequestHash({
    body: input.requestBody,
    operationKey: enterpriseInvitationAcceptOperationKey,
    requestMethod: "POST",
    requestPath: enterpriseInvitationAcceptRoutePath
  });
  const claim = await input.claimEnterpriseIdempotencyKey({
    actorExternalKey: undefined,
    idempotencyKey,
    operationKey: enterpriseInvitationAcceptOperationKey,
    requestHash,
    requestMethod: "POST",
    requestPath: enterpriseInvitationAcceptRoutePath,
    tenantExternalKey: input.context.tenantId
  });

  if (claim.status === "replayed") {
    if (
      claim.responseStatus !== 200 ||
      claim.recovery?.purpose !== enterpriseInvitationSessionCredentialRecoveryPurpose
    ) {
      throw new EnterpriseRepositoryError(
        409,
        "Invitation acceptance session credential recovery is unavailable."
      );
    }

    const safeResponse = replayResponse(claim.responseBody);

    if (safeResponse.result.invitationId !== input.requestBody.invitationId) {
      throw new EnterpriseRepositoryError(
        409,
        "Invitation acceptance replay authority does not match."
      );
    }

    const sessionToken = decryptEnterpriseInvitationSessionCredential({
      context: recoveryContext({
        idempotencyKey,
        invitationId: safeResponse.result.invitationId,
        recordId: claim.recordId,
        requestHash,
        sessionId: safeResponse.result.sessionId,
        tenantExternalKey: input.context.tenantId
      }),
      encryptedSessionToken: claim.recovery.ciphertext,
      encryptionKey
    });
    const replaySnapshot = await input.loadReplaySnapshot();
    const auth = await input.validateRecoveredSessionCredential({
      baseSnapshot: replaySnapshot,
      invitationId: safeResponse.result.invitationId,
      sessionId: safeResponse.result.sessionId,
      sessionToken,
      tenantExternalKey: input.context.tenantId
    });

    if (
      auth.session.id !== safeResponse.result.sessionId ||
      auth.sessionToken !== sessionToken
    ) {
      throw new EnterpriseRepositoryError(
        409,
        "Invitation acceptance replay session authority does not match."
      );
    }

    return { auth, replayed: true };
  }

  let sealed:
    | {
        sessionId: string;
        sessionToken: string;
      }
    | undefined;

  try {
    const auth = await input.acceptInvitation(
      input.requestBody,
      input.context,
      input.baseSnapshot,
      {
        afterPersist: async ({ client, session, sessionToken, tenantId }) => {
          const safeResponse = enterpriseInvitationAcceptanceIdempotencySafeResponse({
            invitationId: input.requestBody.invitationId,
            sessionId: session.id
          });
          const context = recoveryContext({
            idempotencyKey,
            invitationId: input.requestBody.invitationId,
            recordId: claim.recordId,
            requestHash,
            sessionId: session.id,
            tenantExternalKey: input.context.tenantId
          });

          await input.completeEnterpriseIdempotencyKeyInTransaction(client, {
            leaseGeneration: claim.leaseGeneration,
            recordId: claim.recordId,
            recovery: {
              ciphertext: encryptEnterpriseInvitationSessionCredential({
                context,
                encryptionKey,
                sessionToken
              }),
              expiresInSeconds: enterpriseInvitationSessionCredentialRecoveryWindowSeconds,
              purpose: enterpriseInvitationSessionCredentialRecoveryPurpose
            },
            responseBody: safeResponse,
            responseStatus: 200,
            tenantId
          });
          sealed = { sessionId: session.id, sessionToken };
        }
      }
    );

    if (
      !sealed ||
      auth.session.id !== sealed.sessionId ||
      auth.sessionToken !== sealed.sessionToken
    ) {
      throw new EnterpriseRepositoryError(
        409,
        "Invitation acceptance idempotency completion did not commit atomically."
      );
    }

    return { auth, replayed: false };
  } catch (error) {
    await input.failEnterpriseIdempotencyKey({
      error,
      leaseGeneration: claim.leaseGeneration,
      recordId: claim.recordId,
      tenantExternalKey: input.context.tenantId
    });
    throw error;
  }
}
