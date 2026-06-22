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
});
