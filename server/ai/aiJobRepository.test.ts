import { describe, expect, it } from "vitest";
import {
  aiModelPolicyJsonForPersistence,
  costPolicyNumber,
  requiredAiEstimatedCostCents,
  requiredAiTenantBudgetLimitCents,
  sanitizeAiProviderCredentialForResponse,
  sanitizeAiProviderCostCentsForPersistence,
  sanitizeAiProviderLatencyMsForPersistence,
  sanitizeAiProviderMetadataForPersistence,
  sanitizeAiProviderRawForPersistence
} from "./aiJobRepository";
import {
  sanitizeFalResultDataForPersistence,
  sanitizeFalWebhookHeadersForPersistence,
  sanitizeFalWebhookPayloadForPersistence
} from "./providers/falResultSanitizer";
import type { EnterpriseAiProviderCredential } from "../../src/features/enterprise/enterpriseAiJobs";

function credential(
  overrides: Partial<EnterpriseAiProviderCredential> = {}
): EnterpriseAiProviderCredential {
  return {
    id: "credential_unit",
    tenantId: "tenant_unit",
    providerKey: "openai",
    externalKey: "openai-q3",
    displayName: "OpenAI Vault Credential",
    status: "active",
    credentialType: "external_vault",
    secretRef: "vault://openai/prod/q3/raw-secret-path",
    secretHash: "sha256:raw-secret-hash",
    allowedModalities: ["text"],
    metadata: {
      credentialRotation: {
        rotatedAt: "2026-06-18T00:00:00.000Z",
        rotatedFromCredentialId: "credential_old",
        rotatedFromExternalKey: "openai-q2",
        rotatedToCredentialId: "credential_unit",
        rotationDueAt: "2026-09-01T00:00:00.000Z",
        rotationReason: "scheduled_rotation"
      },
      operatorSecretNote: "do-not-return"
    },
    createdAt: "2026-06-18T00:00:00.000Z",
    updatedAt: "2026-06-18T00:00:00.000Z",
    ...overrides
  };
}

describe("AI job repository response DTOs", () => {
  it("redacts provider credential secret material from response DTOs", () => {
    const sanitized = sanitizeAiProviderCredentialForResponse(credential());

    expect(sanitized.secretRef).toMatch(/^vault:configured:[a-f0-9]{12}$/);
    expect(sanitized.secretRef).not.toContain("openai/prod/q3");
    expect("secretHash" in sanitized).toBe(false);
    expect(sanitized.metadata).toEqual({
      credentialRotation: {
        rotatedAt: "2026-06-18T00:00:00.000Z",
        rotatedFromCredentialId: "credential_old",
        rotatedToCredentialId: "credential_unit",
        rotationDueAt: "2026-09-01T00:00:00.000Z",
        rotationReason: "scheduled_rotation"
      }
    });
  });
});

describe("fal.ai webhook repository persistence redaction", () => {
  it("allow-lists fal webhook output, headers, and media asset metadata before DB persistence", () => {
    const inlineImageBytes = Buffer.from("raw fal webhook image bytes").toString("base64");
    const payload = {
      costCents: 12.5,
      data: {
        api_key: "fal-raw-api-key",
        images: [
          {
            b64_json: inlineImageBytes,
            content_type: "image/png",
            height: 768,
            prompt: "student private image prompt",
            url: "https://asset-user:asset-pass@assets.example/generated.png?token=raw-token#frag",
            width: 1024
          }
        ],
        input: {
          prompt: "student private input prompt"
        },
        logs: [{ message: "prompt: student private log" }],
        mediaAssets: [
          {
            contentType: "model/gltf-binary",
            prompt: "student private 3D prompt",
            url: "https://assets.example/generated.glb?X-Amz-Signature=raw-signature"
          }
        ],
        prompt: "student private top-level prompt",
        secret: "fal-raw-secret",
        seed: 42,
        video: {
          content_type: "video/mp4",
          prompt: "student private video prompt",
          url: "https://assets.example/generated.mp4?token=raw-video-token"
        }
      },
      eventId: "evt_fal_webhook_safe",
      eventType: "queue.completed",
      latencyMs: 2048,
      requestId: "fal_req_webhook_safe",
      status: "completed"
    };

    const sanitized = {
      data: sanitizeFalResultDataForPersistence(payload.data),
      headers: sanitizeFalWebhookHeadersForPersistence({
        authorization: "Bearer raw-provider-token",
        "content-type": "application/json",
        "x-digentra-ai-signature": "sha256=raw-webhook-signature",
        "x-digentra-ai-timestamp": "2026-06-22T09:00:00.000Z"
      }),
      payload: sanitizeFalWebhookPayloadForPersistence(payload)
    };
    const serialized = JSON.stringify(sanitized);

    expect(sanitized.payload).toEqual({
      costCents: 12.5,
      data: {
        images: [
          {
            contentType: "image/png",
            height: 768,
            url: "https://assets.example/generated.png",
            width: 1024
          }
        ],
        mediaAssets: [
          {
            contentType: "model/gltf-binary",
            url: "https://assets.example/generated.glb"
          }
        ],
        seed: 42,
        video: {
          contentType: "video/mp4",
          url: "https://assets.example/generated.mp4"
        }
      },
      eventId: "evt_fal_webhook_safe",
      eventType: "queue.completed",
      latencyMs: 2048,
      redacted: true,
      requestId: "fal_req_webhook_safe",
      status: "completed"
    });
    expect(sanitized.headers).toEqual({
      "content-type": "application/json",
      "x-digentra-ai-timestamp": "2026-06-22T09:00:00.000Z",
      redacted: true
    });
    for (const unsafe of [
      inlineImageBytes,
      "asset-user",
      "asset-pass",
      "raw-provider-token",
      "raw-webhook-signature",
      "raw-token",
      "raw-signature",
      "raw-video-token",
      "fal-raw-api-key",
      "fal-raw-secret",
      "student private image prompt",
      "student private input prompt",
      "student private log",
      "student private top-level prompt",
      "student private video prompt",
      "student private 3D prompt",
      "api_key",
      "authorization",
      "b64_json",
      "logs",
      "prompt",
      "secret",
      "x-digentra-ai-signature"
    ]) {
      expect(serialized).not.toContain(unsafe);
    }
  });
});

describe("AI provider repository raw metadata redaction", () => {
  it("redacts raw provider submission, result, and failure metadata at the repository boundary", () => {
    const inlineImageBytes = Buffer.from("raw repository provider image bytes").toString("base64");
    const rawProviderPayload = {
      authorization: "Bearer sk-proj-repository-secret",
      images: [
        {
          b64_json: inlineImageBytes,
          url: "https://asset-user:asset-pass@assets.example/generated.png?token=raw-token#frag"
        }
      ],
      input: {
        prompt: "student private repository prompt"
      },
      logs: [{ message: "student private repository log" }],
      nested: {
        api_key: "raw-repository-api-key",
        base64Content: inlineImageBytes,
        output_text: "student private output"
      },
      secret: "raw-repository-secret"
    };
    const sanitized = {
      failedMetadata: sanitizeAiProviderMetadataForPersistence({
        providerFailover: {
          attempts: [
            {
              errorMessage: "Provider failed with token=raw-failure-token",
              providerKey: "openai",
              status: "failed"
            }
          ]
        },
        providerRawFailure: rawProviderPayload
      }),
      submission: sanitizeAiProviderRawForPersistence(rawProviderPayload),
      result: sanitizeAiProviderRawForPersistence(rawProviderPayload)
    };
    const serialized = JSON.stringify(sanitized);

    expect(serialized).toContain("[redacted]");
    for (const unsafe of [
      inlineImageBytes,
      "asset-user",
      "asset-pass",
      "raw-token",
      "sk-proj-repository-secret",
      "student private repository prompt",
      "student private repository log",
      "student private output",
      "raw-repository-api-key",
      "raw-repository-secret",
      "raw-failure-token"
    ]) {
      expect(serialized).not.toContain(unsafe);
    }
  });
});

describe("AI model config repository persistence redaction", () => {
  it("redacts nested secret-bearing model policy JSON before DB persistence", () => {
    const persisted = aiModelPolicyJsonForPersistence({
      providerRouting: {
        defaultProvider: "fal",
        modelFamily: "video"
      },
      providerRuntime: {
        apiKey: "sk-model-policy-secret",
        clientSecret: "raw-model-policy-client-secret",
        settings: {
          mode: "structured"
        }
      },
      rawClaims: {
        id_token: "raw-model-policy-id-token"
      }
    });

    expect(persisted).toContain("defaultProvider");
    expect(persisted).toContain("structured");
    for (const unsafe of [
      "sk-model-policy-secret",
      "raw-model-policy-client-secret",
      "raw-model-policy-id-token",
      "apiKey",
      "clientSecret",
      "id_token"
    ]) {
      expect(persisted).not.toContain(unsafe);
    }
  });
});

describe("AI provider repository budget accounting guards", () => {
  it("rejects negative or non-finite provider cost and latency before DB persistence", () => {
    expect(sanitizeAiProviderCostCentsForPersistence(12.5)).toBe(12.5);
    expect(sanitizeAiProviderCostCentsForPersistence(12.1234)).toBe(12.1234);
    expect(sanitizeAiProviderCostCentsForPersistence(12.12345)).toBeUndefined();
    expect(sanitizeAiProviderCostCentsForPersistence(99_999_999.9999)).toBe(99_999_999.9999);
    expect(sanitizeAiProviderCostCentsForPersistence(0)).toBe(0);
    expect(sanitizeAiProviderCostCentsForPersistence(100_000_000)).toBeUndefined();
    expect(sanitizeAiProviderCostCentsForPersistence(Number.MAX_SAFE_INTEGER)).toBeUndefined();
    expect(sanitizeAiProviderCostCentsForPersistence(-0.01)).toBeUndefined();
    expect(sanitizeAiProviderCostCentsForPersistence(Number.NaN)).toBeUndefined();
    expect(sanitizeAiProviderCostCentsForPersistence(Number.POSITIVE_INFINITY)).toBeUndefined();

    expect(sanitizeAiProviderLatencyMsForPersistence(2048)).toBe(2048);
    expect(sanitizeAiProviderLatencyMsForPersistence(2_147_483_647)).toBe(2_147_483_647);
    expect(sanitizeAiProviderLatencyMsForPersistence(0)).toBe(0);
    expect(sanitizeAiProviderLatencyMsForPersistence(12.5)).toBeUndefined();
    expect(sanitizeAiProviderLatencyMsForPersistence(2_147_483_648)).toBeUndefined();
    expect(sanitizeAiProviderLatencyMsForPersistence(-1)).toBeUndefined();
    expect(sanitizeAiProviderLatencyMsForPersistence(Number.POSITIVE_INFINITY)).toBeUndefined();
  });

  it("fails closed on malformed model cost policy values before budget reservation", () => {
    expect(costPolicyNumber({}, "estimatedCostCents")).toBeUndefined();
    expect(costPolicyNumber({ estimatedCostCents: 12.1234 }, "estimatedCostCents")).toBe(12.1234);
    expect(costPolicyNumber({ estimatedCostCents: "12.1234" }, "estimatedCostCents")).toBe(12.1234);

    expect(() => costPolicyNumber({ estimatedCostCents: "free" }, "estimatedCostCents")).toThrow(
      "Enterprise AI cost policy estimatedCostCents must be a finite number."
    );
    expect(() => costPolicyNumber({ estimatedCostCents: "1e5" }, "estimatedCostCents")).toThrow(
      "Enterprise AI cost policy estimatedCostCents must fit NUMERIC(12,4) cents storage."
    );
    expect(() => costPolicyNumber({ estimatedCostCents: " 12" }, "estimatedCostCents")).toThrow(
      "Enterprise AI cost policy estimatedCostCents must fit NUMERIC(12,4) cents storage."
    );
    expect(() => costPolicyNumber({ estimatedCostCents: 12.12345 }, "estimatedCostCents")).toThrow(
      "Enterprise AI cost policy estimatedCostCents must fit NUMERIC(12,4) cents storage."
    );
    expect(() => costPolicyNumber({ monthlyBudgetCents: 100_000_000 }, "monthlyBudgetCents")).toThrow(
      "Enterprise AI cost policy monthlyBudgetCents must fit NUMERIC(12,4) cents storage."
    );
  });

  it("requires approved model pricing and tenant quota before budget reservation", () => {
    expect(requiredAiEstimatedCostCents({ estimatedCostCents: 12.1234 })).toBe(12.1234);
    expect(requiredAiEstimatedCostCents({ costCentsPerRun: "10.5" })).toBe(10.5);
    expect(requiredAiTenantBudgetLimitCents({ monthlyBudgetCents: 50_000 })).toBe(50_000);
    expect(requiredAiTenantBudgetLimitCents({ tenantMonthlyBudgetCents: "75000.25" })).toBe(75_000.25);

    expect(() => requiredAiEstimatedCostCents({})).toThrow(
      "Enterprise AI approved model cost policy must define estimatedCostCents or costCentsPerRun."
    );
    expect(() => requiredAiEstimatedCostCents({ estimatedCostCents: 0 })).toThrow(
      "Enterprise AI approved model cost estimate must be greater than zero."
    );
    expect(() => requiredAiEstimatedCostCents({ estimatedCostCents: "0" })).toThrow(
      "Enterprise AI approved model cost estimate must be greater than zero."
    );
    expect(() => requiredAiTenantBudgetLimitCents({})).toThrow(
      "Enterprise AI approved model cost policy must define monthlyBudgetCents or tenantMonthlyBudgetCents."
    );
    expect(() => requiredAiTenantBudgetLimitCents({ monthlyBudgetCents: 0 })).toThrow(
      "Enterprise AI approved model tenant budget must be greater than zero."
    );
    expect(() => requiredAiTenantBudgetLimitCents({ tenantMonthlyBudgetCents: "0" })).toThrow(
      "Enterprise AI approved model tenant budget must be greater than zero."
    );
  });
});
