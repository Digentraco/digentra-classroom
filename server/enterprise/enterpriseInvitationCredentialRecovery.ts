import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes
} from "node:crypto";
import {
  enterpriseInvitationAcceptanceCodeRegex,
  invitationCredentialRecoveryAdditionalData,
  type EnterpriseInvitationCredentialRecoveryContext
} from "../../src/features/enterprise/enterpriseInvitationCredentialRecoveryContract";
import { EnterpriseRepositoryError } from "./enterpriseErrors";

const invitationRecoveryEnvelopePattern = /^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22,}$/u;
const aesGcmAuthenticationTagLength = 16;

function invitationRecoveryKey(encryptionKey: string): Buffer {
  return createHash("sha256").update(encryptionKey, "utf8").digest();
}

function invalidRecoveryError(): EnterpriseRepositoryError {
  return new EnterpriseRepositoryError(
    409,
    "Invitation credential recovery integrity check failed."
  );
}

export function requiredEnterpriseInvitationRecoveryEncryptionKey(
  value: string | undefined
): string {
  const encryptionKey = value?.trim();

  if (!encryptionKey || encryptionKey.length < 32) {
    throw new EnterpriseRepositoryError(
      503,
      "Enterprise invitation recovery encryption key is required."
    );
  }

  return encryptionKey;
}

export function encryptEnterpriseInvitationAcceptanceCode(input: {
  acceptanceCode: string;
  context: EnterpriseInvitationCredentialRecoveryContext;
  encryptionKey: string;
}): string {
  if (!enterpriseInvitationAcceptanceCodeRegex.test(input.acceptanceCode)) {
    throw invalidRecoveryError();
  }

  const iv = randomBytes(12);
  const cipher = createCipheriv(
    "aes-256-gcm",
    invitationRecoveryKey(input.encryptionKey),
    iv,
    { authTagLength: aesGcmAuthenticationTagLength }
  );
  cipher.setAAD(
    Buffer.from(invitationCredentialRecoveryAdditionalData(input.context), "utf8")
  );
  const ciphertext = Buffer.concat([
    cipher.update(input.acceptanceCode, "utf8"),
    cipher.final(),
    cipher.getAuthTag()
  ]);

  return `v1:${iv.toString("base64url")}:${ciphertext.toString("base64url")}`;
}

export function decryptEnterpriseInvitationAcceptanceCode(input: {
  context: EnterpriseInvitationCredentialRecoveryContext;
  encryptedAcceptanceCode: string;
  encryptionKey: string;
}): string {
  if (!invitationRecoveryEnvelopePattern.test(input.encryptedAcceptanceCode)) {
    throw invalidRecoveryError();
  }

  const [version, encodedIv, encodedCiphertext] = input.encryptedAcceptanceCode.split(":");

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
      invitationRecoveryKey(input.encryptionKey),
      iv,
      { authTagLength: aesGcmAuthenticationTagLength }
    );
    decipher.setAAD(
      Buffer.from(invitationCredentialRecoveryAdditionalData(input.context), "utf8")
    );
    decipher.setAuthTag(authenticationTag);
    const acceptanceCode = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final()
    ]).toString("utf8");

    if (!enterpriseInvitationAcceptanceCodeRegex.test(acceptanceCode)) {
      throw invalidRecoveryError();
    }

    return acceptanceCode;
  } catch (error) {
    if (error instanceof EnterpriseRepositoryError) {
      throw error;
    }

    throw invalidRecoveryError();
  }
}
