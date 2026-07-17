import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes
} from "node:crypto";
import {
  enterpriseInvitationAcceptanceIdempotencyAdditionalData,
  type EnterpriseInvitationAcceptanceIdempotencyContext
} from "../../src/features/enterprise/enterpriseInvitationAcceptanceIdempotencyContract";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

const recoveryEnvelopePattern = /^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22,}$/u;
const enterpriseSessionProofPattern =
  /^dst1\.[A-Za-z0-9_-]{16,768}\.[A-Za-z0-9_-]{32,128}$/u;
const aesGcmAuthenticationTagLength = 16;

function recoveryKey(encryptionKey: string): Buffer {
  return createHash("sha256").update(encryptionKey, "utf8").digest();
}

function invalidRecoveryError(): EnterpriseRepositoryError {
  return new EnterpriseRepositoryError(
    409,
    "Invitation session credential recovery integrity check failed."
  );
}

export function encryptEnterpriseInvitationSessionCredential(input: {
  context: EnterpriseInvitationAcceptanceIdempotencyContext;
  encryptionKey: string;
  sessionToken: string;
}): string {
  if (!enterpriseSessionProofPattern.test(input.sessionToken)) {
    throw invalidRecoveryError();
  }

  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", recoveryKey(input.encryptionKey), iv, {
    authTagLength: aesGcmAuthenticationTagLength
  });
  cipher.setAAD(Buffer.from(
    enterpriseInvitationAcceptanceIdempotencyAdditionalData(input.context),
    "utf8"
  ));
  const ciphertext = Buffer.concat([
    cipher.update(input.sessionToken, "utf8"),
    cipher.final(),
    cipher.getAuthTag()
  ]);

  return `v1:${iv.toString("base64url")}:${ciphertext.toString("base64url")}`;
}

export function decryptEnterpriseInvitationSessionCredential(input: {
  context: EnterpriseInvitationAcceptanceIdempotencyContext;
  encryptedSessionToken: string;
  encryptionKey: string;
}): string {
  if (!recoveryEnvelopePattern.test(input.encryptedSessionToken)) {
    throw invalidRecoveryError();
  }

  const [version, encodedIv, encodedCiphertext] = input.encryptedSessionToken.split(":");

  if (version !== "v1" || !encodedIv || !encodedCiphertext) {
    throw invalidRecoveryError();
  }

  try {
    const iv = Buffer.from(encodedIv, "base64url");
    const ciphertextWithTag = Buffer.from(encodedCiphertext, "base64url");

    if (
      iv.length !== 12 ||
      ciphertextWithTag.length <= aesGcmAuthenticationTagLength ||
      iv.toString("base64url") !== encodedIv ||
      ciphertextWithTag.toString("base64url") !== encodedCiphertext
    ) {
      throw invalidRecoveryError();
    }

    const ciphertext = ciphertextWithTag.subarray(
      0,
      ciphertextWithTag.length - aesGcmAuthenticationTagLength
    );
    const authenticationTag = ciphertextWithTag.subarray(
      ciphertextWithTag.length - aesGcmAuthenticationTagLength
    );
    const decipher = createDecipheriv(
      "aes-256-gcm",
      recoveryKey(input.encryptionKey),
      iv,
      { authTagLength: aesGcmAuthenticationTagLength }
    );
    decipher.setAAD(Buffer.from(
      enterpriseInvitationAcceptanceIdempotencyAdditionalData(input.context),
      "utf8"
    ));
    decipher.setAuthTag(authenticationTag);
    const sessionToken = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final()
    ]).toString("utf8");

    if (!enterpriseSessionProofPattern.test(sessionToken)) {
      throw invalidRecoveryError();
    }

    return sessionToken;
  } catch (error) {
    if (error instanceof EnterpriseRepositoryError) {
      throw error;
    }
    throw invalidRecoveryError();
  }
}
