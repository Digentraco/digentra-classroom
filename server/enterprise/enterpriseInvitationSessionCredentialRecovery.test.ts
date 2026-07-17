import { describe, expect, it } from "vitest";
import {
  decryptEnterpriseInvitationSessionCredential,
  encryptEnterpriseInvitationSessionCredential
} from "./enterpriseInvitationSessionCredentialRecovery";

const encryptionKey = "k".repeat(48);
const sessionToken = `dst1.${"a".repeat(32)}.${"b".repeat(43)}`;
const context = {
  idempotencyKey: "invitation-accept:unit:001",
  invitationId: "invitation_001",
  operationKey: "enterprise.invitations.accept",
  recordId: "00000000-0000-4000-8000-000000000001",
  requestHash: "a".repeat(64),
  requestMethod: "POST",
  requestPath: "/api/enterprise/auth/accept-invitation",
  sessionId: "session_001",
  tenantExternalKey: "tenant_northview"
};

describe("enterprise invitation session credential recovery", () => {
  it("round-trips one session credential through an authenticated envelope", () => {
    const encrypted = encryptEnterpriseInvitationSessionCredential({
      context,
      encryptionKey,
      sessionToken
    });

    expect(encrypted).toMatch(/^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22,}$/u);
    expect(encrypted).not.toContain(sessionToken);
    expect(decryptEnterpriseInvitationSessionCredential({
      context,
      encryptedSessionToken: encrypted,
      encryptionKey
    })).toBe(sessionToken);
  });

  it("rejects tampering, context rebinding, and a truncated AES-GCM tag", () => {
    const encrypted = encryptEnterpriseInvitationSessionCredential({
      context,
      encryptionKey,
      sessionToken
    });
    const [version, iv] = encrypted.split(":");

    for (const input of [
      { context: { ...context, sessionId: "session_002" }, encryptedSessionToken: encrypted },
      { context, encryptedSessionToken: encrypted.replace(/.$/u, (value) => value === "A" ? "B" : "A") },
      { context, encryptedSessionToken: `${version}:${iv}:AA` }
    ]) {
      expect(() => decryptEnterpriseInvitationSessionCredential({
        ...input,
        encryptionKey
      })).toThrow("Invitation session credential recovery integrity check failed.");
    }
  });
});
