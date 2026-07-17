import {
  enterpriseSsoSessionCreateOperationKey,
  enterpriseSsoSessionCreateRoutePath,
  enterpriseSsoSessionCredentialRecoveryPurpose,
  enterpriseSsoSessionCredentialRecoveryWindowSeconds,
  enterpriseSsoSessionRecoveryAdditionalData,
  enterpriseSsoSessionRecoverySafeResponse,
  parseEnterpriseSsoSessionRecoverySafeResponse,
  type EnterpriseSsoSessionCredentialCustody
} from "./ssoSessionCredentialRecoveryContract";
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
import {
  enterpriseSessionProofPattern,
  workerSessionTokenHash
} from "./sessionPrimitives";
import { timingSafeTokenMatch } from "./cryptoPrimitives";

type SsoSessionRecoveryErrorFactory = (
  status: 409 | 503,
  code: string
) => Error;

type SsoSessionRecoveryAuthority = {
  expiresAt: string;
  sessionId: string;
  sessionStatus: "active" | "expired" | "revoked";
  sessionTokenHash: string;
  tenantExternalKey: string;
  userId: string;
};

type SsoSessionRecoveryCommonInput = {
  actorUserUuid: string;
  claimWorkerIdempotencyKey(
    input: WorkerIdempotencyClaimInput
  ): Promise<WorkerIdempotencyClaim>;
  client: PostgresClientLike;
  createAuthorizationError: SsoSessionRecoveryErrorFactory;
  credentialCustody: EnterpriseSsoSessionCredentialCustody;
  deviceName: string;
  encryptionKey?: string;
  now: Date;
  session: SsoSessionRecoveryAuthority;
  tenantUuid: string;
  verifiedIdentityProofDigest: string;
  workerEnterpriseRequestHash(input: {
    body: unknown;
    operationKey: string;
    requestMethod: string;
    requestPath: string;
  }): Promise<string>;
};

type SsoSessionRecoveryContext = {
  idempotencyKey: string;
  requestHash: string;
};

const sha256DigestPattern = /^sha256:[a-f0-9]{64}$/u;
const internalSsoSessionIdPattern = /^[A-Za-z0-9._:-]{8,120}$/u;

function assertRecoveryAuthority(
  input: SsoSessionRecoveryCommonInput
): void {
  if (
    !internalSsoSessionIdPattern.test(input.session.sessionId) ||
    !input.session.userId.trim() ||
    !input.session.tenantExternalKey.trim() ||
    input.session.sessionStatus !== "active" ||
    !sha256DigestPattern.test(input.session.sessionTokenHash) ||
    !sha256DigestPattern.test(input.verifiedIdentityProofDigest) ||
    !Number.isFinite(Date.parse(input.session.expiresAt)) ||
    Date.parse(input.session.expiresAt) <= input.now.getTime()
  ) {
    throw input.createAuthorizationError(
      409,
      "sso_session_credential_recovery_authority_mismatch"
    );
  }
}

async function recoveryContext(
  input: SsoSessionRecoveryCommonInput
): Promise<SsoSessionRecoveryContext> {
  assertRecoveryAuthority(input);
  const idempotencyKey = `sso-session:${input.session.sessionId}`;
  const requestHash = await input.workerEnterpriseRequestHash({
    body: {
      credentialCustody: input.credentialCustody,
      deviceName: input.deviceName,
      sessionId: input.session.sessionId,
      tenantExternalKey: input.session.tenantExternalKey,
      userId: input.session.userId,
      verifiedIdentityProofDigest: input.verifiedIdentityProofDigest
    },
    operationKey: enterpriseSsoSessionCreateOperationKey,
    requestMethod: "POST",
    requestPath: enterpriseSsoSessionCreateRoutePath
  });

  if (!requestHash.trim()) {
    throw input.createAuthorizationError(
      409,
      "sso_session_credential_recovery_authority_mismatch"
    );
  }

  return { idempotencyKey, requestHash };
}

function additionalData(input: {
  common: SsoSessionRecoveryCommonInput;
  recordId: string;
  requestHash: string;
}): string {
  return enterpriseSsoSessionRecoveryAdditionalData({
    actorUserUuid: input.common.actorUserUuid,
    credentialCustody: input.common.credentialCustody,
    deviceName: input.common.deviceName,
    recordId: input.recordId,
    requestHash: input.requestHash,
    sessionId: input.common.session.sessionId,
    tenantExternalKey: input.common.session.tenantExternalKey,
    tenantUuid: input.common.tenantUuid,
    userId: input.common.session.userId,
    verifiedIdentityProofDigest: input.common.verifiedIdentityProofDigest
  });
}

async function claimRecovery(
  input: SsoSessionRecoveryCommonInput,
  context: SsoSessionRecoveryContext
): Promise<WorkerIdempotencyClaim> {
  return input.claimWorkerIdempotencyKey({
    actorUserUuid: input.actorUserUuid,
    client: input.client,
    idempotencyKey: context.idempotencyKey,
    operationKey: enterpriseSsoSessionCreateOperationKey,
    requestHash: context.requestHash,
    requestPath: enterpriseSsoSessionCreateRoutePath,
    tenantUuid: input.tenantUuid
  });
}

export async function persistWorkerSsoSessionCredentialRecovery(
  input: SsoSessionRecoveryCommonInput & {
    completeWorkerIdempotencyKey(input: {
      client: PostgresClientLike;
      leaseGeneration: string;
      recordId: string;
      recovery?: WorkerIdempotencyRecoveryWrite;
      responseBody: Record<string, unknown>;
      responseStatus: number;
      tenantUuid: string;
    }): Promise<void>;
    sessionToken: string;
  }
): Promise<void> {
  const encryptionKey = requiredWorkerSecretEnv(
    input.encryptionKey,
    "ENTERPRISE_SSO_SESSION_RECOVERY_ENCRYPTION_KEY",
    (code) => input.createAuthorizationError(503, code)
  );
  const context = await recoveryContext(input);
  const claim = await claimRecovery(input, context);

  if (claim.status !== "started") {
    throw input.createAuthorizationError(
      409,
      "sso_session_credential_recovery_conflict"
    );
  }

  if (
    !enterpriseSessionProofPattern.test(input.sessionToken) ||
    !await timingSafeTokenMatch(
      await workerSessionTokenHash(input.sessionToken),
      input.session.sessionTokenHash
    )
  ) {
    throw input.createAuthorizationError(
      409,
      "sso_session_credential_recovery_authority_mismatch"
    );
  }

  await input.completeWorkerIdempotencyKey({
    client: input.client,
    leaseGeneration: claim.leaseGeneration,
    recordId: claim.recordId,
    recovery: {
      ciphertext: await encryptWorkerSecret({
        additionalData: additionalData({
          common: input,
          recordId: claim.recordId,
          requestHash: context.requestHash
        }),
        encryptionKey,
        secret: input.sessionToken
      }),
      expiresInSeconds: enterpriseSsoSessionCredentialRecoveryWindowSeconds,
      purpose: enterpriseSsoSessionCredentialRecoveryPurpose
    },
    responseBody: enterpriseSsoSessionRecoverySafeResponse({
      sessionId: input.session.sessionId,
      userId: input.session.userId
    }),
    responseStatus: 201,
    tenantUuid: input.tenantUuid
  });
}

export async function recoverWorkerSsoSessionCredential(
  input: SsoSessionRecoveryCommonInput
): Promise<string> {
  const encryptionKey = requiredWorkerSecretEnv(
    input.encryptionKey,
    "ENTERPRISE_SSO_SESSION_RECOVERY_ENCRYPTION_KEY",
    (code) => input.createAuthorizationError(503, code)
  );
  const context = await recoveryContext(input);
  let claim: WorkerIdempotencyClaim;

  try {
    claim = await claimRecovery(input, context);
  } catch {
    throw input.createAuthorizationError(
      409,
      "sso_session_credential_recovery_unavailable"
    );
  }

  if (
    claim.status !== "replayed" ||
    claim.responseStatus !== 201 ||
    claim.recovery?.purpose !== enterpriseSsoSessionCredentialRecoveryPurpose
  ) {
    throw input.createAuthorizationError(
      409,
      "sso_session_credential_recovery_unavailable"
    );
  }

  let safeResponse;

  try {
    safeResponse = parseEnterpriseSsoSessionRecoverySafeResponse(
      claim.responseBody
    );
  } catch {
    throw input.createAuthorizationError(
      409,
      "sso_session_credential_recovery_invalid"
    );
  }

  if (
    safeResponse.result.sessionId !== input.session.sessionId ||
    safeResponse.result.userId !== input.session.userId
  ) {
    throw input.createAuthorizationError(
      409,
      "sso_session_credential_recovery_authority_mismatch"
    );
  }

  const sessionToken = await decryptWorkerSecret({
    additionalData: additionalData({
      common: input,
      recordId: claim.recordId,
      requestHash: context.requestHash
    }),
    createInvalidSecretError: () => input.createAuthorizationError(
      409,
      "sso_session_credential_recovery_invalid"
    ),
    encryptedSecret: claim.recovery.ciphertext,
    encryptionKey
  });

  if (
    !enterpriseSessionProofPattern.test(sessionToken) ||
    !await timingSafeTokenMatch(
      await workerSessionTokenHash(sessionToken),
      input.session.sessionTokenHash
    )
  ) {
    throw input.createAuthorizationError(
      409,
      "sso_session_credential_recovery_authority_mismatch"
    );
  }

  return sessionToken;
}
