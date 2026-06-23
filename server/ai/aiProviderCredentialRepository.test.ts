import { afterEach, describe, expect, it, vi } from "vitest";

interface CapturedQuery {
  text: string;
  values: unknown[];
}

function createCapturingClient() {
  const queries: CapturedQuery[] = [];
  const client = {
    async query(queryText: unknown, values: unknown[] = []) {
      const text = typeof queryText === "string" ? queryText : JSON.stringify(queryText);

      queries.push({ text, values });

      if (text.includes("FROM enterprise_tenants")) {
        return {
          rows: [
            {
              external_key: values[1],
              id: values[0]
            }
          ]
        };
      }

      if (text.includes("INSERT INTO enterprise_ai_provider_credentials")) {
        return {
          rows: [
            {
              allowed_modalities: JSON.parse(String(values[8])),
              created_at: "2026-06-22T00:00:00.000Z",
              credential_type: values[5],
              disabled_at: null,
              display_name: values[3],
              external_key: values[2],
              id: "credential_secure_metadata",
              last_used_at: null,
              metadata: JSON.parse(String(values[9])),
              provider_key: values[1],
              rotated_at: null,
              rotated_from_credential_id: null,
              rotation_due_at: null,
              rotation_reason: null,
              secret_hash: values[7],
              secret_ref: values[6],
              status: values[4],
              tenant_external_key: values[14],
              updated_at: "2026-06-22T00:00:00.000Z"
            }
          ]
        };
      }

      return { rows: [] };
    }
  };

  return { client, queries };
}

describe("AI provider credential repository persistence", () => {
  afterEach(() => {
    delete process.env.TENANT_OPENAI_API_KEY;
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("redacts secret-bearing credential metadata before PostgreSQL persistence", async () => {
    const { client, queries } = createCapturingClient();
    const withPostgresTransaction = vi.fn(async (callback) => callback(client));

    vi.doMock("../db/pool", async (importOriginal) => {
      const original = await importOriginal<typeof import("../db/pool")>();

      return {
        ...original,
        getPostgresPool: vi.fn(),
        withPostgresTransaction
      };
    });

    const { upsertEnterpriseAiProviderCredential } = await import("./aiJobRepository");

    await upsertEnterpriseAiProviderCredential({
      allowedModalities: ["text"],
      credentialType: "external_vault",
      displayName: "OpenAI production vault",
      externalKey: "openai-prod",
      metadata: {
        apiKey: "sk-provider-metadata-secret",
        changeTicket: "CHG-1001",
        nested: {
          clientSecret: "provider-client-secret",
          rawClaims: {
            id_token: "raw-id-token"
          },
          sessionToken: "provider-session-token"
        },
        webhookSecret: "provider-webhook-secret"
      },
      providerKey: "openai",
      secretRef: "vault://openai/prod",
      status: "active",
      tenantExternalKey: "tenant_northview"
    });

    const persisted = JSON.stringify(queries);

    expect(withPostgresTransaction).toHaveBeenCalledTimes(1);
    expect(persisted).toContain("CHG-1001");
    for (const unsafe of [
      "sk-provider-metadata-secret",
      "provider-client-secret",
      "provider-session-token",
      "provider-webhook-secret",
      "raw-id-token",
      "apiKey",
      "clientSecret",
      "sessionToken",
      "webhookSecret"
    ]) {
      expect(persisted).not.toContain(unsafe);
    }
  });

  it("resolves active tenant runtime credentials from env refs and audits last use without serializing the raw secret", async () => {
    process.env.TENANT_OPENAI_API_KEY = "tenant-openai-secret";
    const queries: CapturedQuery[] = [];
    const client = {
      async query(queryText: unknown, values: unknown[] = []) {
        const text = typeof queryText === "string" ? queryText : JSON.stringify(queryText);

        queries.push({ text, values });

        if (text.includes("FROM enterprise_tenants")) {
          return {
            rows: [
              {
                external_key: values[1],
                id: values[0]
              }
            ]
          };
        }

        if (text.includes("FROM enterprise_ai_model_configs")) {
          return {
            rows: [
              {
                capabilities: {},
                cost_policy: {},
                created_at: "2026-06-23T00:00:00.000Z",
                display_name: "GPT 5.4",
                id: "model_config_openai_text",
                modality: "text",
                model_id: "gpt-5.4",
                provider_key: "openai",
                safety_policy: {},
                status: "approved",
                tenant_external_key: "tenant_northview",
                updated_at: "2026-06-23T00:00:00.000Z"
              }
            ]
          };
        }

        if (text.includes("FROM enterprise_ai_provider_credentials")) {
          return {
            rows: [
              {
                allowed_modalities: ["text"],
                created_at: "2026-06-23T00:00:00.000Z",
                credential_type: "env",
                disabled_at: null,
                display_name: "Tenant OpenAI Runtime Key",
                external_key: "openai-runtime",
                id: "credential_active_openai",
                last_used_at: null,
                metadata: {},
                provider_key: "openai",
                rotated_at: null,
                rotated_from_credential_id: null,
                rotation_due_at: null,
                rotation_reason: null,
                secret_hash: null,
                secret_ref: "TENANT_OPENAI_API_KEY",
                status: "active",
                tenant_external_key: "tenant_northview",
                updated_at: "2026-06-23T00:00:00.000Z"
              }
            ]
          };
        }

        return { rows: [] };
      }
    };
    const withPostgresTransaction = vi.fn(async (callback) => callback(client));

    vi.doMock("../db/pool", async (importOriginal) => {
      const original = await importOriginal<typeof import("../db/pool")>();

      return {
        ...original,
        getPostgresPool: vi.fn(),
        withPostgresTransaction
      };
    });

    const { resolveEnterpriseAiProviderRuntimeCredential } = await import("./aiJobRepository");
    const credential = await resolveEnterpriseAiProviderRuntimeCredential({
      modelId: "gpt-5.4",
      modality: "text",
      providerKey: "openai",
      tenantExternalKey: "tenant_northview"
    });

    expect(credential).toMatchObject({
      credentialExternalKey: "openai-runtime",
      credentialId: "credential_active_openai",
      credentialSecretRefPreview: expect.stringMatching(/^env:configured:[a-f0-9]{12}$/),
      credentialType: "env",
      providerKey: "openai"
    });
    expect(credential.credentials()).toBe("tenant-openai-secret");
    expect(JSON.stringify(credential)).not.toContain("tenant-openai-secret");
    expect(queries.some((query) => query.text.includes("SET last_used_at = now()"))).toBe(true);
  });
});
