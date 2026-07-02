import { describe, expect, it } from "vitest";
import {
  canonicalWebhookJson,
  hexBytes,
  hmacSha256,
  requiredWorkerSignedWebhookHeader,
  verifyWorkerAiWebhookSignature,
  verifyWorkerIdpDirectoryWebhookSignature,
  workerIdpDirectoryWebhookReplayKey
} from "./webhookPrimitives";

const createWebhookError = (status: 400 | 401 | 409, code: string): Error =>
  new Error(`${status}:${code}`);

async function signedWebhookMessage(secret: string, timestamp: string, payload: string): Promise<string> {
  return `sha256=${hexBytes(await hmacSha256(secret, `${timestamp}.${payload}`))}`;
}

function tamperWebhookSignature(signature: string): string {
  return signature.endsWith("0")
    ? `${signature.slice(0, -1)}1`
    : `${signature.slice(0, -1)}0`;
}

describe("Worker webhook primitives", () => {
  it("creates HMAC-SHA256 signatures with deterministic hex encoding", async () => {
    const signature = await hmacSha256("key", "The quick brown fox jumps over the lazy dog");

    expect(hexBytes(signature)).toBe(
      "f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8"
    );
  });

  it("canonicalizes webhook JSON with stable key ordering and undefined filtering", () => {
    expect(
      canonicalWebhookJson({
        z: undefined,
        b: 2,
        a: {
          d: "value",
          c: null
        }
      })
    ).toBe('{"a":{"c":null,"d":"value"},"b":2}');
  });

  it("requires signed webhook headers with caller-owned error semantics", () => {
    const request = new Request("https://api.digentra.test/webhook", {
      headers: {
        "x-digentra-signature": "sha256=abcdef"
      }
    });

    expect(
      requiredWorkerSignedWebhookHeader(
        request,
        "x-digentra-signature",
        /^sha256=[a-f0-9]+$/,
        "signature_required",
        "signature_invalid",
        createWebhookError
      )
    ).toBe("sha256=abcdef");
    expect(() =>
      requiredWorkerSignedWebhookHeader(
        request,
        "x-digentra-missing",
        /^sha256=[a-f0-9]+$/,
        "signature_required",
        "signature_invalid",
        createWebhookError
      )
    ).toThrow("400:signature_required");
    expect(() =>
      requiredWorkerSignedWebhookHeader(
        request,
        "x-digentra-signature",
        /^sha256=[0-9]+$/,
        "signature_required",
        "signature_invalid",
        createWebhookError
      )
    ).toThrow("400:signature_invalid");

    const controlCharacterRequest = {
      headers: {
        get: () => "sha256=abc\u0001def"
      }
    } as unknown as Request;

    expect(() =>
      requiredWorkerSignedWebhookHeader(
        controlCharacterRequest,
        "x-digentra-signature",
        /^sha256=[a-f0-9]+$/,
        "signature_required",
        "signature_invalid",
        createWebhookError
      )
    ).toThrow("400:signature_invalid");
  });

  it("verifies IdP directory webhook signatures and replay keys", async () => {
    const timestamp = new Date().toISOString();
    const payload = '{"deprovisionMissingUsers":false,"users":[]}';
    const signature = await signedWebhookMessage("idp-webhook-secret", timestamp, payload);

    await expect(
      verifyWorkerIdpDirectoryWebhookSignature({
        createError: createWebhookError,
        payload,
        secret: "idp-webhook-secret",
        signature,
        timestamp
      })
    ).resolves.toBeUndefined();

    await expect(
      verifyWorkerIdpDirectoryWebhookSignature({
        createError: createWebhookError,
        payload,
        secret: "idp-webhook-secret",
        signature: tamperWebhookSignature(signature),
        timestamp
      })
    ).rejects.toThrow("401:idp_directory_webhook_signature_invalid");

    await expect(
      verifyWorkerIdpDirectoryWebhookSignature({
        createError: createWebhookError,
        payload,
        secret: "idp-webhook-secret",
        signature,
        timestamp: new Date(Date.now() - 11 * 60 * 1000).toISOString()
      })
    ).rejects.toThrow("401:idp_directory_webhook_timestamp_outside_replay_window");

    await expect(
      workerIdpDirectoryWebhookReplayKey({
        jobId: "job_123",
        payload,
        signature,
        timestamp
      })
    ).resolves.toBe(
      await workerIdpDirectoryWebhookReplayKey({
        jobId: "job_123",
        payload,
        signature: signature.toUpperCase(),
        timestamp
      })
    );
  });

  it("verifies AI provider webhook signatures with canonical payloads", async () => {
    const timestamp = new Date().toISOString();
    const payload = {
      status: "completed",
      output: {
        url: "https://assets.example/result.png",
        ignored: undefined
      }
    };
    const signature = await signedWebhookMessage(
      "ai-webhook-secret",
      timestamp,
      canonicalWebhookJson(payload)
    );

    await expect(
      verifyWorkerAiWebhookSignature({
        createError: createWebhookError,
        payload,
        secret: "ai-webhook-secret",
        signature,
        timestamp
      })
    ).resolves.toBeUndefined();
    await expect(
      verifyWorkerAiWebhookSignature({
        createError: createWebhookError,
        payload,
        secret: undefined,
        signature,
        timestamp
      })
    ).rejects.toThrow("409:ai_provider_webhook_secret_not_configured");
    await expect(
      verifyWorkerAiWebhookSignature({
        createError: createWebhookError,
        payload,
        secret: "ai-webhook-secret",
        signature: tamperWebhookSignature(signature),
        timestamp
      })
    ).rejects.toThrow("401:ai_provider_webhook_signature_invalid");
  });
});
