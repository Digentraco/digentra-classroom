import { describe, expect, it } from "vitest";
import {
  decryptWorkerSecret,
  encryptWorkerSecret,
  requiredWorkerSecretEnv
} from "./secretPrimitives";

describe("Worker secret primitives", () => {
  it("requires bounded secret env values with caller-owned error semantics", () => {
    expect(requiredWorkerSecretEnv(` ${"a".repeat(32)} `, "TEST_SECRET")).toBe("a".repeat(32));

    expect(() =>
      requiredWorkerSecretEnv(
        "too-short",
        "TEST_SECRET",
        (code) => new Error(`factory:${code}`)
      )
    ).toThrow("factory:test_secret_required");
  });

  it("encrypts and decrypts Worker secrets with AES-GCM envelopes", async () => {
    const encryptedSecret = await encryptWorkerSecret({
      encryptionKey: "k".repeat(48),
      secret: "webhook-secret-value"
    });

    expect(encryptedSecret).toMatch(/^v1:[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/);
    await expect(
      decryptWorkerSecret({
        encryptedSecret,
        encryptionKey: "k".repeat(48)
      })
    ).resolves.toBe("webhook-secret-value");
  });

  it("cryptographically binds an envelope to caller-owned additional data", async () => {
    const encryptedSecret = await encryptWorkerSecret({
      additionalData: "tenant=tenant_northview&actor=user_001&record=idem_001",
      encryptionKey: "k".repeat(48),
      secret: "invitation-acceptance-code"
    });

    await expect(
      decryptWorkerSecret({
        additionalData: "tenant=tenant_northview&actor=user_001&record=idem_001",
        encryptedSecret,
        encryptionKey: "k".repeat(48)
      })
    ).resolves.toBe("invitation-acceptance-code");
    await expect(
      decryptWorkerSecret({
        additionalData: "tenant=tenant_southridge&actor=user_001&record=idem_001",
        encryptedSecret,
        encryptionKey: "k".repeat(48)
      })
    ).rejects.toThrow("worker_secret_invalid");
    await expect(
      decryptWorkerSecret({
        encryptedSecret,
        encryptionKey: "k".repeat(48)
      })
    ).rejects.toThrow("worker_secret_invalid");
  });

  it("rejects malformed or tampered Worker secret envelopes through caller errors", async () => {
    const encryptedSecret = await encryptWorkerSecret({
      encryptionKey: "k".repeat(48),
      secret: "webhook-secret-value"
    });
    const tamperedSecret = encryptedSecret.replace(/.$/, (last) => (last === "A" ? "B" : "A"));
    const createInvalidSecretError = () => new Error("idp_directory_webhook_secret_invalid");

    await expect(
      decryptWorkerSecret({
        createInvalidSecretError,
        encryptedSecret: "v2:bad:secret",
        encryptionKey: "k".repeat(48)
      })
    ).rejects.toThrow("idp_directory_webhook_secret_invalid");
    await expect(
      decryptWorkerSecret({
        createInvalidSecretError,
        encryptedSecret: tamperedSecret,
        encryptionKey: "k".repeat(48)
      })
    ).rejects.toThrow("idp_directory_webhook_secret_invalid");
  });
});
