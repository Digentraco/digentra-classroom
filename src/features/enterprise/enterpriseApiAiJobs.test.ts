import { beforeEach, describe, expect, it, vi } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  deleteEnterpriseAiMediaAsset,
  dispatchEnterpriseAiOutbox,
  listEnterpriseAiProviderCredentials,
  quarantineEnterpriseAiMediaAsset,
  retryEnterpriseAiOutboxEvent,
  sanitizeEnterpriseAiProviderCredentialResponse,
  upsertEnterpriseAiProviderCredential
} from "./enterpriseApiAiJobs";

const mocks = vi.hoisted(() => ({
  enterpriseFetch: vi.fn(),
  enterpriseHeaders: vi.fn(() => ({
    "x-digentra-test": "enterprise"
  })),
  enterpriseIdempotencyKey: vi.fn((scope: string) => `${scope}:unit`)
}));

vi.mock("@/config/appConfig", () => ({
  API_BASE_URL: "https://api.digentra.example"
}));

vi.mock("./enterpriseApiRuntime", () => ({
  enterpriseFetch: mocks.enterpriseFetch,
  enterpriseHeaders: mocks.enterpriseHeaders,
  enterpriseIdempotencyKey: mocks.enterpriseIdempotencyKey
}));

const credentialResponse = {
  allowedModalities: ["text", "image", "model3d", "unsafe_modality"],
  apiKey: "raw-extra-api-key",
  createdAt: "2026-06-18T00:00:00.000Z",
  credentialType: "external_vault",
  displayName: "OpenAI Vault Credential",
  externalKey: "openai-current",
  id: "credential_secret",
  metadata: {
    credentialRotation: {
      rotationReason: "quarterly",
      rotatedAt: "2026-06-18T00:00:00.000Z"
    },
    operatorSecretNote: "raw-client-secret-note"
  },
  providerKey: "openai",
  secretHash: "sha256:raw-client-secret-hash",
  secretRef: "vault://openai/raw-client-secret-ref",
  status: "active",
  tenantId: "tenant_prod",
  updatedAt: "2026-06-18T00:00:00.000Z"
};

describe("enterprise AI API credential responses", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allow-lists provider credential fields before they enter frontend or mobile state", async () => {
    mocks.enterpriseFetch.mockResolvedValueOnce(
      Response.json({
        success: true,
        providerCredentials: [credentialResponse]
      })
    );

    const credentials = await listEnterpriseAiProviderCredentials();
    const serialized = JSON.stringify(credentials);

    expect(mocks.enterpriseFetch).toHaveBeenCalledWith(
      "https://api.digentra.example/api/enterprise/ai/provider-credentials",
      {
        headers: {
          "x-digentra-test": "enterprise"
        }
      }
    );
    expect(credentials).toEqual([
      expect.objectContaining({
        allowedModalities: ["text", "image", "model3d"],
        id: "credential_secret",
        metadata: {},
        providerKey: "openai",
        secretRef: "vault:configured:redacted"
      })
    ]);
    expect(credentials[0]).not.toHaveProperty("secretHash");
    expect(credentials[0]).not.toHaveProperty("apiKey");
    for (const unsafe of [
      "raw-client-secret-ref",
      "raw-client-secret-hash",
      "raw-client-secret-note",
      "raw-extra-api-key",
      "operatorSecretNote",
      "secretHash"
    ]) {
      expect(serialized).not.toContain(unsafe);
    }
  });

  it("sanitizes provider credential upsert responses before returning to the UI", async () => {
    mocks.enterpriseFetch.mockResolvedValueOnce(
      Response.json({
        success: true,
        providerCredential: {
          ...credentialResponse,
          secretRef: "external_vault:configured:route-safe-preview"
        }
      })
    );

    const credential = await upsertEnterpriseAiProviderCredential({
      credentialType: "external_vault",
      displayName: "OpenAI Vault Credential",
      providerKey: "openai",
      secretHash: "sha256:raw-request-secret-hash",
      secretRef: "vault://openai/raw-request-secret-ref",
      status: "active"
    });
    const serialized = JSON.stringify(credential);

    expect(mocks.enterpriseFetch).toHaveBeenCalledWith(
      "https://api.digentra.example/api/enterprise/ai/provider-credentials",
      expect.objectContaining({
        body: JSON.stringify({
          credentialType: "external_vault",
          displayName: "OpenAI Vault Credential",
          providerKey: "openai",
          secretHash: "sha256:raw-request-secret-hash",
          secretRef: "vault://openai/raw-request-secret-ref",
          status: "active"
        }),
        method: "PUT"
      })
    );
    expect(credential.secretRef).toBe("external_vault:configured:route-safe-preview");
    expect(credential.metadata).toEqual({});
    expect(credential).not.toHaveProperty("secretHash");
    expect(serialized).not.toContain("raw-client-secret");
    expect(serialized).not.toContain("operatorSecretNote");
  });

  it("fails closed when provider credential responses are malformed", () => {
    expect(() =>
      sanitizeEnterpriseAiProviderCredentialResponse({
        ...credentialResponse,
        providerKey: "unsafe-provider"
      })
    ).toThrow(new EnterpriseApiError("Enterprise AI provider credential response used unsupported providerKey."));

    expect(() =>
      sanitizeEnterpriseAiProviderCredentialResponse({
        ...credentialResponse,
        secretRef: ""
      })
    ).toThrow(new EnterpriseApiError("Enterprise AI provider credential response omitted secretRef."));
  });

  it("sends Idempotency-Key for AI operations lifecycle mutations", async () => {
    mocks.enterpriseFetch
      .mockResolvedValueOnce(
        Response.json({
          success: true,
          mediaAsset: {
            id: "media_001",
            status: "quarantined"
          }
        })
      )
      .mockResolvedValueOnce(
        Response.json({
          success: true,
          mediaAsset: {
            id: "media_001",
            status: "deleted"
          }
        })
      )
      .mockResolvedValueOnce(
        Response.json({
          success: true,
          result: {
            sent: 1
          }
        })
      )
      .mockResolvedValueOnce(
        Response.json({
          success: true,
          outboxEvent: {
            id: "outbox_001",
            status: "pending"
          }
        })
      );

    await quarantineEnterpriseAiMediaAsset("media_001", { reason: "policy review" });
    await deleteEnterpriseAiMediaAsset("media_001", { reason: "retention" });
    await dispatchEnterpriseAiOutbox({ limit: 10 });
    await retryEnterpriseAiOutboxEvent("outbox_001");

    expect(mocks.enterpriseFetch).toHaveBeenNthCalledWith(
      1,
      "https://api.digentra.example/api/enterprise/ai/media-assets/media_001/quarantine",
      expect.objectContaining({
        headers: expect.objectContaining({
          "Idempotency-Key": "ai-media-quarantine:unit"
        }),
        method: "POST"
      })
    );
    expect(mocks.enterpriseFetch).toHaveBeenNthCalledWith(
      2,
      "https://api.digentra.example/api/enterprise/ai/media-assets/media_001",
      expect.objectContaining({
        headers: expect.objectContaining({
          "Idempotency-Key": "ai-media-delete:unit"
        }),
        method: "DELETE"
      })
    );
    expect(mocks.enterpriseFetch).toHaveBeenNthCalledWith(
      3,
      "https://api.digentra.example/api/enterprise/ai/outbox-events/dispatch",
      expect.objectContaining({
        headers: expect.objectContaining({
          "Idempotency-Key": "ai-outbox-dispatch:unit"
        }),
        method: "POST"
      })
    );
    expect(mocks.enterpriseFetch).toHaveBeenNthCalledWith(
      4,
      "https://api.digentra.example/api/enterprise/ai/outbox-events/outbox_001/retry",
      expect.objectContaining({
        headers: expect.objectContaining({
          "Idempotency-Key": "ai-outbox-retry:unit"
        }),
        method: "POST"
      })
    );
  });
});
