import type { PoolClient } from "pg";
import {
  enterpriseInvitationCreateOperationKey,
  enterpriseInvitationCreateRoutePath,
  enterpriseInvitationCreationResponse,
  enterpriseInvitationCreationSafeResponse,
  enterpriseInvitationCredentialRecoveryWindowSeconds,
  parseEnterpriseInvitationCreationSafeResponse,
  type EnterpriseInvitationCreationSafeResponse,
  type EnterpriseInvitationCreationResponse
} from "../../src/features/enterprise/enterpriseInvitationCredentialRecoveryContract";
import type {
  CreateEnterpriseInvitationInput,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { EnterpriseActor } from "./enterpriseActor";
import type {
  EnterpriseIdempotencyClaim,
  EnterpriseIdempotencyClaimInput,
  EnterpriseIdempotencyCompletionInput,
  EnterpriseIdempotencyFailureInput
} from "./enterpriseApiIdempotency";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  decryptEnterpriseInvitationAcceptanceCode,
  encryptEnterpriseInvitationAcceptanceCode,
  requiredEnterpriseInvitationRecoveryEncryptionKey
} from "./enterpriseInvitationCredentialRecovery";
import {
  generateEnterpriseInvitationAcceptanceCode,
  invitationAcceptanceCodeMatches
} from "./enterpriseInvitationCode";

export type InvitationCreateRepository = (
  input: CreateEnterpriseInvitationInput,
  actor: EnterpriseActor,
  baseSnapshot: EnterpriseSnapshot,
  options?: {
    afterPersist?: (input: {
      client: PoolClient;
      snapshot: EnterpriseSnapshot;
      tenantId: string;
    }) => Promise<void>;
    beforePersist?: (input: {
      client: PoolClient;
      tenantId: string;
    }) => Promise<void>;
    codeFactory?: () => string;
  }
) => Promise<EnterpriseSnapshot>;

export type EnterpriseInvitationCreateIdempotencyInput = {
  actor: EnterpriseActor;
  authorizeCreateInTransaction(input: {
    actor: EnterpriseActor;
    client: PoolClient;
    tenantId: string;
  }): Promise<void>;
  authorizeCreateReplay(input: { actor: EnterpriseActor }): Promise<void>;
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
  createInvitation: InvitationCreateRepository;
  encryptionKey?: string;
  enterpriseIdempotencyRequestHash(input: {
    body: unknown;
    operationKey: string;
    requestMethod: string;
    requestPath: string;
  }): string;
  failEnterpriseIdempotencyKey(input: EnterpriseIdempotencyFailureInput): Promise<void>;
  generateAcceptanceCode?: () => string;
  idempotencyKeyFromRequest(request: {
    header(name: string): string | undefined;
  }): string;
  loadReplaySnapshot(): Promise<EnterpriseSnapshot>;
  now?: Date;
  request: {
    header(name: string): string | undefined;
  };
  requestBody: CreateEnterpriseInvitationInput;
  usePostgres: boolean;
};

export type EnterpriseInvitationCreateIdempotencyResult = {
  replayed: boolean;
  responseBody: EnterpriseInvitationCreationResponse;
  responseStatus: 201;
};

function safeInvitationResponseFromReplay(
  value: Record<string, unknown>
): EnterpriseInvitationCreationSafeResponse {
  try {
    return parseEnterpriseInvitationCreationSafeResponse(value);
  } catch {
    throw new EnterpriseRepositoryError(409, "Invitation idempotency replay is invalid.");
  }
}

function recoveryContext(input: {
  actor: EnterpriseActor;
  idempotencyKey: string;
  recordId: string;
  requestHash: string;
}) {
  return {
    actorExternalKey: input.actor.id,
    idempotencyKey: input.idempotencyKey,
    operationKey: enterpriseInvitationCreateOperationKey,
    recordId: input.recordId,
    requestHash: input.requestHash,
    requestMethod: "POST",
    requestPath: enterpriseInvitationCreateRoutePath,
    tenantExternalKey: input.actor.tenantId
  };
}

function invitationFromCreatedSnapshot(
  snapshot: EnterpriseSnapshot,
  acceptanceCode: string,
  actor: EnterpriseActor
) {
  const matches = snapshot.invitations.filter((invitation) =>
    invitation.tenantId === actor.tenantId &&
    invitation.invitedById === actor.id &&
    invitation.tokenPreview === acceptanceCode
  );

  if (matches.length !== 1) {
    throw new EnterpriseRepositoryError(
      409,
      "Created invitation credential authority is ambiguous or missing."
    );
  }

  return matches[0]!;
}

function assertReplayInvitationAuthority(input: {
  acceptanceCode: string;
  baseSnapshot: EnterpriseSnapshot;
  safeResponse: EnterpriseInvitationCreationSafeResponse;
}): void {
  const publicInvitation = input.safeResponse.result.invitation;
  const authority = input.baseSnapshot.invitations.find(
    (invitation) => invitation.id === publicInvitation.id
  );

  if (
    !authority ||
    authority.tenantId !== publicInvitation.tenantId ||
    authority.email !== publicInvitation.email ||
    authority.name !== publicInvitation.name ||
    authority.organizationUnitId !== publicInvitation.organizationUnitId ||
    authority.status !== "pending" ||
    publicInvitation.status !== "pending" ||
    authority.createdAt !== publicInvitation.createdAt ||
    authority.expiresAt !== publicInvitation.expiresAt ||
    authority.invitedById !== publicInvitation.invitedById ||
    authority.invitedByName !== publicInvitation.invitedByName ||
    authority.acceptedAt !== undefined ||
    authority.acceptedByUserId !== undefined ||
    authority.revokedAt !== undefined ||
    authority.revokedByName !== undefined ||
    authority.roles.length !== publicInvitation.roles.length ||
    authority.roles.some((role, index) => role !== publicInvitation.roles[index]) ||
    !invitationAcceptanceCodeMatches({
      providedCode: input.acceptanceCode,
      storedAuthority: authority.tokenPreview
    })
  ) {
    throw new EnterpriseRepositoryError(
      409,
      "Invitation credential recovery authority does not match."
    );
  }
}

export async function runEnterpriseInvitationCreateIdempotency(
  input: EnterpriseInvitationCreateIdempotencyInput
): Promise<EnterpriseInvitationCreateIdempotencyResult> {
  const idempotencyKey = input.idempotencyKeyFromRequest(input.request);
  const requestHash = input.enterpriseIdempotencyRequestHash({
    body: input.requestBody,
    operationKey: enterpriseInvitationCreateOperationKey,
    requestMethod: "POST",
    requestPath: enterpriseInvitationCreateRoutePath
  });
  const acceptanceCode = (input.generateAcceptanceCode ??
    generateEnterpriseInvitationAcceptanceCode)();

  if (!input.usePostgres) {
    const snapshot = await input.createInvitation(
      input.requestBody,
      input.actor,
      input.baseSnapshot,
      { codeFactory: () => acceptanceCode }
    );
    const safeResponse = enterpriseInvitationCreationSafeResponse(
      invitationFromCreatedSnapshot(snapshot, acceptanceCode, input.actor)
    );

    return {
      replayed: false,
      responseBody: enterpriseInvitationCreationResponse({
        acceptanceCode,
        safeResponse
      }),
      responseStatus: 201
    };
  }

  const encryptionKey = requiredEnterpriseInvitationRecoveryEncryptionKey(
    input.encryptionKey
  );
  const claim = await input.claimEnterpriseIdempotencyKey({
    actorExternalKey: input.actor.id,
    idempotencyKey,
    operationKey: enterpriseInvitationCreateOperationKey,
    requestHash,
    requestMethod: "POST",
    requestPath: enterpriseInvitationCreateRoutePath,
    tenantExternalKey: input.actor.tenantId
  });
  const context = recoveryContext({
    actor: input.actor,
    idempotencyKey,
    recordId: claim.recordId,
    requestHash
  });

  if (claim.status === "replayed") {
    if (claim.responseStatus !== 201 || !claim.recovery) {
      throw new EnterpriseRepositoryError(409, "Invitation credential recovery is unavailable.");
    }

    await input.authorizeCreateReplay({ actor: input.actor });
    const safeResponse = safeInvitationResponseFromReplay(claim.responseBody);
    const recoveredCode = decryptEnterpriseInvitationAcceptanceCode({
      context,
      encryptedAcceptanceCode: claim.recovery.ciphertext,
      encryptionKey
    });
    const replaySnapshot = await input.loadReplaySnapshot();
    assertReplayInvitationAuthority({
      acceptanceCode: recoveredCode,
      baseSnapshot: replaySnapshot,
      safeResponse
    });

    return {
      replayed: true,
      responseBody: enterpriseInvitationCreationResponse({
        acceptanceCode: recoveredCode,
        safeResponse
      }),
      responseStatus: 201
    };
  }

  let responseBody: EnterpriseInvitationCreationResponse | undefined;
  let authorizationRevalidated = false;

  try {
    await input.createInvitation(
      input.requestBody,
      input.actor,
      input.baseSnapshot,
      {
        beforePersist: async ({ client, tenantId }) => {
          await input.authorizeCreateInTransaction({
            actor: input.actor,
            client,
            tenantId
          });
          authorizationRevalidated = true;
        },
        afterPersist: async ({ client, snapshot, tenantId }) => {
          if (!authorizationRevalidated) {
            throw new EnterpriseRepositoryError(
              409,
              "Invitation creation transaction authorization was not revalidated."
            );
          }

          const invitation = invitationFromCreatedSnapshot(
            snapshot,
            acceptanceCode,
            input.actor
          );
          const safeResponse = enterpriseInvitationCreationSafeResponse(invitation);
          const recovery = {
            ciphertext: encryptEnterpriseInvitationAcceptanceCode({
              acceptanceCode,
              context,
              encryptionKey
            }),
            expiresInSeconds: enterpriseInvitationCredentialRecoveryWindowSeconds,
            purpose: "invitation_acceptance_code" as const
          };
          await input.completeEnterpriseIdempotencyKeyInTransaction(client, {
            leaseGeneration: claim.leaseGeneration,
            recordId: claim.recordId,
            recovery,
            responseBody: safeResponse,
            responseStatus: 201,
            tenantId
          });
          responseBody = enterpriseInvitationCreationResponse({
            acceptanceCode,
            safeResponse
          });
        },
        codeFactory: () => acceptanceCode
      }
    );

    if (!responseBody) {
      throw new EnterpriseRepositoryError(
        409,
        "Invitation idempotency completion did not commit atomically."
      );
    }

    return {
      replayed: false,
      responseBody,
      responseStatus: 201
    };
  } catch (error) {
    await input.failEnterpriseIdempotencyKey({
      error,
      leaseGeneration: claim.leaseGeneration,
      recordId: claim.recordId,
      tenantExternalKey: input.actor.tenantId
    });
    throw error;
  }
}
