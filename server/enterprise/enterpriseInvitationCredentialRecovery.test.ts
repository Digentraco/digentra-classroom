import { describe, expect, it } from "vitest";
import {
  decryptWorkerSecret,
  encryptWorkerSecret
} from "../../cloudflare/api-worker/secretPrimitives";
import {
  invitationCredentialRecoveryAdditionalData,
  type EnterpriseInvitationCredentialRecoveryContext
} from "../../src/features/enterprise/enterpriseInvitationCredentialRecoveryContract";
import {
  decryptEnterpriseInvitationAcceptanceCode,
  encryptEnterpriseInvitationAcceptanceCode,
  requiredEnterpriseInvitationRecoveryEncryptionKey
} from "./enterpriseInvitationCredentialRecovery";

const context: EnterpriseInvitationCredentialRecoveryContext = {
  actorExternalKey: "user_001",
  idempotencyKey: "invitation-create:unit:001",
  operationKey: "enterprise.invitations.create",
  recordId: "00000000-0000-4000-8000-000000000001",
  requestHash: "a".repeat(64),
  requestMethod: "POST",
  requestPath: "/api/enterprise/invitations",
  tenantExternalKey: "tenant_northview"
};
const encryptionKey = "k".repeat(48);

describe("enterprise invitation credential recovery", () => {
  it("requires a dedicated bounded encryption key", () => {
    expect(requiredEnterpriseInvitationRecoveryEncryptionKey(` ${encryptionKey} `)).toBe(
      encryptionKey
    );
    expect(() => requiredEnterpriseInvitationRecoveryEncryptionKey(undefined)).toThrow(
      "Enterprise invitation recovery encryption key is required."
    );
    expect(() => requiredEnterpriseInvitationRecoveryEncryptionKey("short")).toThrow(
      "Enterprise invitation recovery encryption key is required."
    );
  });

  it("round-trips an acceptance code and rejects a changed authority context", () => {
    const encrypted = encryptEnterpriseInvitationAcceptanceCode({
      acceptanceCode: "00112233445566778899AABBCCDDEEFF",
      context,
      encryptionKey
    });

    expect(encrypted).toMatch(/^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22,}$/);
    expect(
      decryptEnterpriseInvitationAcceptanceCode({
        context,
        encryptedAcceptanceCode: encrypted,
        encryptionKey
      })
    ).toBe("00112233445566778899AABBCCDDEEFF");
    expect(() =>
      decryptEnterpriseInvitationAcceptanceCode({
        context: { ...context, actorExternalKey: "user_002" },
        encryptedAcceptanceCode: encrypted,
        encryptionKey
      })
    ).toThrow("Invitation credential recovery integrity check failed.");
  });

  it("rejects an envelope with a truncated AES-GCM authentication tag", () => {
    const encrypted = encryptEnterpriseInvitationAcceptanceCode({
      acceptanceCode: "00112233445566778899AABBCCDDEEFF",
      context,
      encryptionKey
    });
    const [version, encodedIv, encodedCiphertext] = encrypted.split(":");
    const ciphertextWithTag = Buffer.from(encodedCiphertext!, "base64url");
    const truncatedEnvelope = `${version}:${encodedIv}:${ciphertextWithTag
      .subarray(0, ciphertextWithTag.length - 1)
      .toString("base64url")}`;

    expect(() =>
      decryptEnterpriseInvitationAcceptanceCode({
        context,
        encryptedAcceptanceCode: truncatedEnvelope,
        encryptionKey
      })
    ).toThrow("Invitation credential recovery integrity check failed.");
  });

  it("uses a cross-runtime AES-GCM envelope contract", async () => {
    const additionalData = invitationCredentialRecoveryAdditionalData(context);
    const nodeEnvelope = encryptEnterpriseInvitationAcceptanceCode({
      acceptanceCode: "00112233445566778899AABBCCDDEEFF",
      context,
      encryptionKey
    });
    const workerEnvelope = await encryptWorkerSecret({
      additionalData,
      encryptionKey,
      secret: "FFEEDDCCBBAA99887766554433221100"
    });

    await expect(
      decryptWorkerSecret({
        additionalData,
        encryptedSecret: nodeEnvelope,
        encryptionKey
      })
    ).resolves.toBe("00112233445566778899AABBCCDDEEFF");
    expect(
      decryptEnterpriseInvitationAcceptanceCode({
        context,
        encryptedAcceptanceCode: workerEnvelope,
        encryptionKey
      })
    ).toBe("FFEEDDCCBBAA99887766554433221100");
  });
});
