import { describe, expect, it } from "vitest";
import { sha256Hex } from "./cryptoPrimitives";
import {
  falCanonicalSha256Checksum,
  falWebhookContentTypeForAsset,
  falWebhookData,
  falWebhookExternalRequestId,
  falWebhookMediaAssetInputRows,
  falWebhookPayloadFromRequest,
  falWebhookStatus,
  falWebhookStorageKeyForAsset,
  optionalWorkerNumber,
  redactWorkerAiProviderErrorMessage,
  safeFalResultUrl,
  sanitizeAiProviderCostCentsForWebhook,
  sanitizeAiProviderLatencyMsForWebhook,
  sanitizeFalMediaAssetForPersistence,
  sanitizeFalResultDataForPersistence,
  sanitizeFalWebhookHeadersForPersistence,
  sanitizeFalWebhookPayloadForPersistence,
  workerSignedWebhookSignaturePattern,
  workerSignedWebhookTimestampPattern
} from "./falWebhookPayloadPrimitives";

const payloadError = (): Error => new Error("invalid_ai_webhook_payload");

function falRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("https://api.digentra.test/api/enterprise/ai/webhooks/fal", {
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: {
      "content-type": "application/json",
      ...headers
    },
    method: "POST"
  });
}

describe("Worker fal webhook payload primitives", () => {
  it("parses bounded JSON webhook payloads and fails closed for invalid bodies", async () => {
    await expect(
      falWebhookPayloadFromRequest(
        falRequest({
          request_id: "req_001",
          status: "completed"
        }),
        payloadError
      )
    ).resolves.toEqual({
      request_id: "req_001",
      status: "completed"
    });

    await expect(
      falWebhookPayloadFromRequest(
        falRequest("{}", {
          "content-length": "1048577"
        }),
        payloadError
      )
    ).rejects.toThrow("invalid_ai_webhook_payload");
    await expect(
      falWebhookPayloadFromRequest(
        new Request("https://api.digentra.test/webhook", {
          body: "{}",
          headers: {
            "content-type": "text/plain"
          },
          method: "POST"
        }),
        payloadError
      )
    ).rejects.toThrow("invalid_ai_webhook_payload");
    await expect(
      falWebhookPayloadFromRequest(falRequest("{not-json"), payloadError)
    ).rejects.toThrow("invalid_ai_webhook_payload");
    await expect(
      falWebhookPayloadFromRequest(
        falRequest({
          a: {
            b: {
              c: {
                d: {
                  e: {
                    f: {
                      g: {
                        h: {
                          i: "too-deep"
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }),
        payloadError
      )
    ).rejects.toThrow("invalid_ai_webhook_payload");
    await expect(
      falWebhookPayloadFromRequest(
        falRequest(Object.fromEntries(
          Array.from({ length: 1_001 }, (_, index) => [`field_${index}`, index])
        )),
        payloadError
      )
    ).rejects.toThrow("invalid_ai_webhook_payload");
  });

  it("sanitizes fal payloads and headers before persistence", () => {
    expect(
      safeFalResultUrl("https://user:pass@assets.example/result.png?token=raw#secret")
    ).toBe("https://assets.example/result.png");
    expect(safeFalResultUrl("javascript:alert(1)")).toBeUndefined();

    expect(
      sanitizeFalMediaAssetForPersistence({
        authorization: "Bearer raw",
        byte_size: 42,
        checksum: "ABCDEF",
        file_name: "worksheet.png",
        height: 512,
        url: "https://user:pass@assets.example/worksheet.png?secret=raw#hash",
        width: 1024
      })
    ).toEqual({
      byteSize: 42,
      checksum: "ABCDEF",
      fileName: "worksheet.png",
      height: 512,
      url: "https://assets.example/worksheet.png",
      width: 1024
    });

    expect(
      sanitizeFalWebhookPayloadForPersistence({
        apiKey: "raw-secret",
        cost_cents: 12.25,
        data: {
          image: "https://assets.example/result.png?token=raw",
          prompt: "must not persist"
        },
        error: {
          code: "provider_timeout",
          message: "Bearer raw"
        },
        event_id: "evt_001",
        latency_ms: 1200,
        request_id: "req_001",
        status: "completed"
      })
    ).toEqual({
      costCents: 12.25,
      data: {
        image: {
          url: "https://assets.example/result.png"
        }
      },
      errorCode: "provider_timeout",
      eventId: "evt_001",
      latencyMs: 1200,
      redacted: true,
      requestId: "req_001",
      status: "completed"
    });

    expect(
      sanitizeFalWebhookHeadersForPersistence({
        Authorization: "Bearer raw",
        "Content-Type": "application/json",
        "X-Digentra-Ai-Signature": "sha256=raw",
        "X-Digentra-Ai-Timestamp": "2026-07-02T10:00:00Z",
        "X-Fal-Request-Id": "req_001"
      })
    ).toEqual({
      "content-type": "application/json",
      "x-digentra-ai-timestamp": "2026-07-02T10:00:00Z",
      "x-fal-request-id": "req_001",
      redacted: true
    });
  });

  it("derives media asset rows, content types, storage keys, and checksums deterministically", async () => {
    const data = sanitizeFalResultDataForPersistence({
      audio: "https://assets.example/narration.mp3?signature=raw",
      images: [
        {
          url: "https://assets.example/page.png?token=raw"
        }
      ],
      model3d: "https://assets.example/model.glb?token=raw",
      seed: 123
    });
    const rows = falWebhookMediaAssetInputRows({
      data,
      payload: {}
    });

    expect(rows).toEqual([
      {
        contentType: "image/png",
        url: "https://assets.example/page.png"
      },
      {
        url: "https://assets.example/narration.mp3"
      },
      {
        url: "https://assets.example/model.glb"
      }
    ]);
    expect(falWebhookContentTypeForAsset(rows[1] ?? {})).toBe("audio/mpeg");
    expect(falWebhookContentTypeForAsset(rows[2] ?? {})).toBe("model/gltf-binary");

    const asset = rows[2] ?? {};
    const expectedHash = (await sha256Hex(JSON.stringify(asset))).slice(0, 16);

    await expect(
      falWebhookStorageKeyForAsset({
        asset,
        contentType: "model/gltf-binary",
        externalRequestId: "req_001",
        index: 1
      })
    ).resolves.toBe(`ai/fal/req_001/2-${expectedHash}.glb`);
    await expect(
      falWebhookStorageKeyForAsset({
        asset: {
          storage_key: "tenant/asset.glb"
        },
        contentType: "model/gltf-binary",
        externalRequestId: "req_001",
        index: 0
      })
    ).resolves.toBe("tenant/asset.glb");

    await expect(
      falCanonicalSha256Checksum("A".repeat(64), asset)
    ).resolves.toBe("a".repeat(64));
    await expect(falCanonicalSha256Checksum("not-a-checksum", asset)).resolves.toMatch(/^[a-f0-9]{64}$/);
  });

  it("normalizes status, request ids, cost, latency, and provider errors", () => {
    expect(falWebhookExternalRequestId({ externalRequestId: "req_ext" })).toBe("req_ext");
    expect(() => falWebhookExternalRequestId({}, () => new Error("missing_request_id"))).toThrow(
      "missing_request_id"
    );
    expect(falWebhookStatus({ status: "completed" })).toBe("succeeded");
    expect(falWebhookStatus({ status: "error" })).toBe("failed");
    expect(falWebhookStatus({ status: "in_progress" })).toBe("running");
    expect(falWebhookStatus({ status: "unknown" })).toBe("queued");
    expect(falWebhookData({
      output: {
        video: "https://assets.example/result.mp4?token=raw"
      }
    })).toEqual({
      video: {
        url: "https://assets.example/result.mp4"
      }
    });
    expect(optionalWorkerNumber(12.5)).toBe(12.5);
    expect(optionalWorkerNumber(Number.NaN)).toBeUndefined();
    expect(sanitizeAiProviderCostCentsForWebhook(12.3456)).toBe(12.3456);
    expect(sanitizeAiProviderCostCentsForWebhook(12.34567)).toBeUndefined();
    expect(sanitizeAiProviderLatencyMsForWebhook(2500)).toBe(2500);
    expect(sanitizeAiProviderLatencyMsForWebhook(25.5)).toBeUndefined();

    const redacted = redactWorkerAiProviderErrorMessage(
      "Bearer abc.def token=raw sk-proj-1234567890 vault://secret/path postgres://user:pass@example/db"
    );

    expect(redacted).toContain("Bearer [redacted]");
    expect(redacted).toContain("token=[redacted]");
    expect(redacted).toContain("[redacted]");
    expect(redacted).toContain("vault://[redacted]");
    expect(redacted).toContain("postgres://[redacted]@example/db");
    expect(redacted).not.toContain("sk-proj-1234567890");
    expect(redacted).not.toContain("user:pass");
  });

  it("exports signed webhook header patterns used by the Worker route", () => {
    expect(workerSignedWebhookTimestampPattern.test("2026-07-02T10:00:00.123456Z")).toBe(true);
    expect(workerSignedWebhookTimestampPattern.test("2026-07-02T10:00:00+03:00")).toBe(false);
    expect(workerSignedWebhookSignaturePattern.test("sha256=" + "a".repeat(64))).toBe(true);
    expect(workerSignedWebhookSignaturePattern.test("sha256=not-hex")).toBe(false);
  });
});
