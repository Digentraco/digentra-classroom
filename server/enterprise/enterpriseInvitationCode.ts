import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { enterpriseInvitationAcceptanceCodeRegex } from "../../src/features/enterprise/enterpriseInvitationCredentialRecoveryContract";

const invitationAcceptanceCodeDigestPattern = /^sha256:[a-f0-9]{64}$/iu;

function normalizedInvitationAcceptanceCode(value: string): string {
  return value.trim().toUpperCase();
}

export function generateEnterpriseInvitationAcceptanceCode(): string {
  return randomBytes(16).toString("hex").toUpperCase();
}

export function invitationAcceptanceCodeHash(code: string): string {
  return `sha256:${createHash("sha256")
    .update(normalizedInvitationAcceptanceCode(code), "utf8")
    .digest("hex")}`;
}

export function invitationAcceptanceCodeHashIsCanonical(value: string): boolean {
  return invitationAcceptanceCodeDigestPattern.test(value.trim());
}

export function invitationAcceptanceCodeMatches(input: {
  providedCode: string;
  storedAuthority: string;
}): boolean {
  if (
    typeof input.providedCode !== "string" ||
    typeof input.storedAuthority !== "string"
  ) {
    return false;
  }

  const storedAuthority = input.storedAuthority.trim();
  const providedCode = normalizedInvitationAcceptanceCode(input.providedCode);

  if (!enterpriseInvitationAcceptanceCodeRegex.test(providedCode)) {
    return false;
  }

  const expectedDigest = invitationAcceptanceCodeHashIsCanonical(storedAuthority)
    ? storedAuthority.toLowerCase()
    : enterpriseInvitationAcceptanceCodeRegex.test(normalizedInvitationAcceptanceCode(storedAuthority))
      ? invitationAcceptanceCodeHash(storedAuthority)
      : undefined;

  if (!expectedDigest) {
    return false;
  }

  const providedDigest = invitationAcceptanceCodeHash(providedCode);

  return timingSafeEqual(
    Buffer.from(providedDigest, "utf8"),
    Buffer.from(expectedDigest, "utf8")
  );
}
