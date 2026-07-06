import { describe, expect, it, vi } from "vitest";
import {
  aiModelProviderDefaults,
  createAiProviderConfigWriteModel,
  type AiProviderConfigWriteModelDependencies
} from "./aiProviderConfigWriteModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
};

class TestAuthorizationError extends Error {
  constructor(
    public readonly status: 400 | 404 | 409,
    public readonly code: string
  ) {
    super(code);
    this.name = "TestAuthorizationError";
  }
}

const now = new Date("2024-01-01T00:00:00.000Z");
const tenantUuid = "11111111-1111-1111-1111-111111111111";
const tenantExternalKey = "tenant_northview";
const userExternalKey = "user_001";
const modelConfigId = "model_config_001";

function modelConfigRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    capabilities: {},
    cost_policy: {},
    created_at: now.toISOString(),
    display_name: "GPT-5",
    id: modelConfigId,
    modality: "text",
    model_id: "gpt-5",
    provider_key: "openai",
    safety_policy: {},
    status: "sandbox",
    tenant_external_key: tenantExternalKey,
    updated_at: now.toISOString(),
    ...overrides
  };
}

function providerCredentialRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    allowed_modalities: [],
    created_at: now.toISOString(),
    credential_type: "env",
    disabled_at: null,
    display_name: "OpenAI Default",
    external_key: "default_openai",
    id: "credential_001",
    last_used_at: null,
    metadata: {},
    provider_key: "openai",
    rotated_at: null,
    rotated_from_credential_id: null,
    rotation_due_at: null,
    rotation_reason: null,
    secret_ref: "env://OPENAI_API_KEY",
    status: "active",
    tenant_external_key: tenantExternalKey,
    updated_at: now.toISOString(),
    ...overrides
  };
}

type FakeClientOptions = {
  credentialUpsertThrows?: Error;
  disablePreviousCredentialThrows?: Error;
  modelConfigProviderUpsertThrows?: Error;
  modelConfigReadbackRow?: Record<string, unknown> | null;
  modelConfigRollbackReadbackRow?: Record<string, unknown> | null;
  modelConfigRollbackUpdateThrows?: Error;
  modelConfigRow?: Record<string, unknown> | null;
  modelConfigUpsertThrows?: Error;
  onQuery?(call: QueryCall): void;
  previousCredentialRow?: Record<string, unknown> | null;
  providerCredentialRow?: Record<string, unknown> | null;
};

function createFakeClient(
  options: FakeClientOptions = {}
): PostgresClientLike & { queries: QueryCall[] } {
  const queries: QueryCall[] = [];

  return {
    queries,
    async connect() {
      return undefined;
    },
    async end() {
      return undefined;
    },
    async query(text: string, values?: readonly unknown[]): Promise<PostgresQueryResult> {
      const call = { text, values };
      queries.push(call);
      options.onQuery?.(call);

      if (text === "BEGIN" || text === "COMMIT" || text === "ROLLBACK") {
        return { rows: [] };
      }

      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        return { rows: [] };
      }

      if (text.includes("INSERT INTO enterprise_ai_providers")) {
        if (options.modelConfigProviderUpsertThrows) {
          throw options.modelConfigProviderUpsertThrows;
        }

        return { rows: [] };
      }

      if (text.includes("INSERT INTO enterprise_ai_model_configs")) {
        if (options.modelConfigUpsertThrows) {
          throw options.modelConfigUpsertThrows;
        }

        return { rows: [] };
      }

      if (text.includes("FROM enterprise_ai_model_configs configs") && text.includes("configs.provider_key = $2")) {
        return {
          rows:
            options.modelConfigReadbackRow === undefined
              ? [modelConfigRow()]
              : options.modelConfigReadbackRow
                ? [options.modelConfigReadbackRow]
                : []
        };
      }

      if (text.includes("FOR UPDATE") && text.includes("configs.id::text = $2")) {
        return {
          rows:
            options.modelConfigRow === undefined
              ? [modelConfigRow()]
              : options.modelConfigRow
                ? [options.modelConfigRow]
                : []
        };
      }

      if (text.includes("UPDATE enterprise_ai_model_configs")) {
        if (options.modelConfigRollbackUpdateThrows) {
          throw options.modelConfigRollbackUpdateThrows;
        }

        return { rows: [{}] };
      }

      if (text.includes("FROM enterprise_ai_model_configs configs") && text.includes("LIMIT 1") && text.includes("configs.id::text = $2")) {
        return {
          rows:
            options.modelConfigRollbackReadbackRow === undefined
              ? [modelConfigRow({ status: "approved" })]
              : options.modelConfigRollbackReadbackRow
                ? [options.modelConfigRollbackReadbackRow]
                : []
        };
      }

      if (text.includes("FOR UPDATE") && text.includes("credentials.provider_key = $3")) {
        return {
          rows:
            options.previousCredentialRow === undefined
              ? [providerCredentialRow({ external_key: "old_key", id: "credential_previous" })]
              : options.previousCredentialRow
                ? [options.previousCredentialRow]
                : []
        };
      }

      if (text.includes("INSERT INTO enterprise_ai_provider_credentials")) {
        if (options.credentialUpsertThrows) {
          throw options.credentialUpsertThrows;
        }

        return {
          rows:
            options.providerCredentialRow === undefined
              ? [providerCredentialRow()]
              : options.providerCredentialRow
                ? [options.providerCredentialRow]
                : []
        };
      }

      if (text.includes("UPDATE enterprise_ai_provider_credentials")) {
        if (options.disablePreviousCredentialThrows) {
          throw options.disablePreviousCredentialThrows;
        }

        return { rows: [{}] };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  };
}

function createHarness(overrides: Partial<AiProviderConfigWriteModelDependencies<TestConfig>> = {}) {
  const authorizeWorkerSessionForRoute = vi.fn(async () => ({ userExternalKey }));
  const dependencies: AiProviderConfigWriteModelDependencies<TestConfig> = {
    authorizeWorkerSessionForRoute,
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    requiredSessionProof: vi.fn(() => "session_proof_001"),
    serviceName: "digentra-classroom-api-test",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid),
    ...overrides
  };

  return {
    authorizeWorkerSessionForRoute,
    dependencies,
    ...createAiProviderConfigWriteModel(dependencies)
  };
}

function modelConfigInput(overrides: Record<string, unknown> = {}) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    modelConfig: {
      displayName: "GPT-5",
      modality: "text" as const,
      modelId: "gpt-5",
      providerKey: "openai" as const
    },
    now,
    request: new Request("https://worker.test/api/enterprise/ai/model-configs", { method: "POST" }),
    tenantExternalKey,
    ...overrides
  };
}

function rollbackInput(overrides: Record<string, unknown> = {}) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    modelConfigId,
    now,
    request: new Request(
      `https://worker.test/api/enterprise/ai/model-configs/${modelConfigId}/rollback`,
      { method: "POST" }
    ),
    rollback: {
      rollbackReason: "policy regression"
    },
    tenantExternalKey,
    ...overrides
  };
}

function providerCredentialInput(overrides: Record<string, unknown> = {}) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" },
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: vi.fn(),
    now,
    providerCredential: {
      displayName: "OpenAI Default",
      providerKey: "openai" as const,
      secretRef: "env://OPENAI_API_KEY"
    },
    request: new Request("https://worker.test/api/enterprise/ai/provider-credentials", {
      method: "POST"
    }),
    tenantExternalKey,
    ...overrides
  };
}

describe("aiModelProviderDefaults", () => {
  it("returns fal.ai defaults", () => {
    expect(aiModelProviderDefaults("fal")).toEqual({
      baseUrl: "https://fal.ai",
      config: { recommendedMode: "queue", secretEnv: "FAL_KEY" },
      displayName: "fal.ai"
    });
  });

  it("returns Google Generative AI defaults", () => {
    expect(aiModelProviderDefaults("google")).toEqual({
      baseUrl: "https://generativelanguage.googleapis.com",
      config: { secretEnv: "GOOGLE_GENERATIVE_AI_API_KEY" },
      displayName: "Google Generative AI"
    });
  });

  it("returns OpenAI defaults for any other provider key", () => {
    expect(aiModelProviderDefaults("openai")).toEqual({
      baseUrl: "https://api.openai.com",
      config: { secretEnv: "OPENAI_API_KEY" },
      displayName: "OpenAI"
    });
  });
});

describe("upsertAiModelConfigInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { upsertAiModelConfigInPostgres } = createHarness();

    await upsertAiModelConfigInPostgres({
      ...modelConfigInput(),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with security.manage before upserting the provider row", async () => {
    const client = createFakeClient();
    const { authorizeWorkerSessionForRoute, upsertAiModelConfigInPostgres } = createHarness();

    await upsertAiModelConfigInPostgres({
      ...modelConfigInput(),
      createPostgresClient: () => client
    });

    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage", tenantUuid })
    );
    const providerUpsertIndex = client.queries.findIndex((call) =>
      call.text.includes("INSERT INTO enterprise_ai_providers")
    );
    expect(providerUpsertIndex).toBeGreaterThan(1);
  });

  it("upserts the provider row with defaults derived from the provider key", async () => {
    const client = createFakeClient();
    const { upsertAiModelConfigInPostgres } = createHarness();

    await upsertAiModelConfigInPostgres({
      ...modelConfigInput({ modelConfig: { displayName: "fal video", modality: "video", modelId: "fal-video", providerKey: "fal" } }),
      createPostgresClient: () => client
    });

    const providerCall = client.queries.find((call) => call.text.includes("INSERT INTO enterprise_ai_providers"));
    expect(providerCall?.values).toEqual([
      "fal",
      "fal.ai",
      "https://fal.ai",
      { recommendedMode: "queue", secretEnv: "FAL_KEY" }
    ]);
  });

  it("upserts the model config row with tenant scoping and default status", async () => {
    const client = createFakeClient();
    const { upsertAiModelConfigInPostgres } = createHarness();

    await upsertAiModelConfigInPostgres({
      ...modelConfigInput(),
      createPostgresClient: () => client
    });

    const configCall = client.queries.find((call) => call.text.includes("INSERT INTO enterprise_ai_model_configs"));
    expect(configCall?.values).toEqual([
      tenantUuid,
      "openai",
      "gpt-5",
      "GPT-5",
      "text",
      "sandbox",
      {},
      {},
      {}
    ]);
  });

  it("returns the readback row shaped by aiModelConfigFromRow", async () => {
    const client = createFakeClient({ modelConfigReadbackRow: modelConfigRow({ status: "approved" }) });
    const { upsertAiModelConfigInPostgres } = createHarness();

    const result = await upsertAiModelConfigInPostgres({
      ...modelConfigInput(),
      createPostgresClient: () => client
    });

    expect(result.status).toBe("approved");
    expect(result.id).toBe(modelConfigId);
  });

  it("rejects with 404 when the readback returns no row", async () => {
    const client = createFakeClient({ modelConfigReadbackRow: null });
    const { upsertAiModelConfigInPostgres } = createHarness();

    await expect(
      upsertAiModelConfigInPostgres({
        ...modelConfigInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "ai_model_config_not_found", status: 404 });
  });

  it("rolls back the transaction when the provider upsert throws", async () => {
    const client = createFakeClient({ modelConfigProviderUpsertThrows: new Error("provider_upsert_failed") });
    const { upsertAiModelConfigInPostgres } = createHarness();

    await expect(
      upsertAiModelConfigInPostgres({
        ...modelConfigInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("provider_upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the model config upsert throws", async () => {
    const client = createFakeClient({ modelConfigUpsertThrows: new Error("upsert_failed") });
    const { upsertAiModelConfigInPostgres } = createHarness();

    await expect(
      upsertAiModelConfigInPostgres({
        ...modelConfigInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ modelConfigReadbackRow: null });
    const { upsertAiModelConfigInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await upsertAiModelConfigInPostgres({
        ...modelConfigInput({ connectionString: secretConnectionString }),
        createPostgresClient: () => client
      });
      throw new Error("expected upsertAiModelConfigInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });
});

describe("rollbackAiModelConfigPolicyInPostgres", () => {
  it("sets the tenant RLS GUC as the first statement after BEGIN", async () => {
    const client = createFakeClient();
    const { rollbackAiModelConfigPolicyInPostgres } = createHarness();

    await rollbackAiModelConfigPolicyInPostgres({
      ...rollbackInput(),
      createPostgresClient: () => client
    });

    expect(client.queries[0]?.text).toBe("BEGIN");
    expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(client.queries[1]?.values).toEqual([tenantUuid]);
  });

  it("authorizes with security.manage before reading the current config", async () => {
    const client = createFakeClient();
    const { authorizeWorkerSessionForRoute, rollbackAiModelConfigPolicyInPostgres } = createHarness();

    await rollbackAiModelConfigPolicyInPostgres({
      ...rollbackInput(),
      createPostgresClient: () => client
    });

    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage", tenantUuid })
    );
  });

  it("rejects with 404 when the model config does not exist", async () => {
    const client = createFakeClient({ modelConfigRow: null });
    const { rollbackAiModelConfigPolicyInPostgres } = createHarness();

    await expect(
      rollbackAiModelConfigPolicyInPostgres({
        ...rollbackInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "ai_model_config_not_found", status: 404 });
  });

  it("keeps the current status when no target status is provided and records rollback metadata", async () => {
    const client = createFakeClient({
      modelConfigRow: modelConfigRow({ status: "approved" }),
      modelConfigRollbackReadbackRow: modelConfigRow({ status: "approved" })
    });
    const { rollbackAiModelConfigPolicyInPostgres } = createHarness();

    const result = await rollbackAiModelConfigPolicyInPostgres({
      ...rollbackInput({ rollback: { rollbackReason: "policy regression", rollbackTicket: "TCK-1" } }),
      createPostgresClient: () => client
    });

    expect(result.rollback).toMatchObject({
      modelConfigId,
      previousStatus: "approved",
      rollbackReason: "policy regression",
      rollbackTicket: "TCK-1",
      rolledBackByExternalKey: userExternalKey,
      targetStatus: "approved"
    });
    const updateCall = client.queries.find((call) => call.text.includes("UPDATE enterprise_ai_model_configs"));
    expect(updateCall?.values?.[2]).toBe("approved");
  });

  it("applies an explicit target status override", async () => {
    const client = createFakeClient({
      modelConfigRow: modelConfigRow({ status: "approved" }),
      modelConfigRollbackReadbackRow: modelConfigRow({ status: "disabled" })
    });
    const { rollbackAiModelConfigPolicyInPostgres } = createHarness();

    const result = await rollbackAiModelConfigPolicyInPostgres({
      ...rollbackInput({ rollback: { rollbackReason: "security incident", status: "disabled" } }),
      createPostgresClient: () => client
    });

    expect(result.rollback.targetStatus).toBe("disabled");
    const updateCall = client.queries.find((call) => call.text.includes("UPDATE enterprise_ai_model_configs"));
    expect(updateCall?.values?.[2]).toBe("disabled");
  });

  it("rejects with 404 when the readback after rollback returns no row", async () => {
    const client = createFakeClient({ modelConfigRollbackReadbackRow: null });
    const { rollbackAiModelConfigPolicyInPostgres } = createHarness();

    await expect(
      rollbackAiModelConfigPolicyInPostgres({
        ...rollbackInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "ai_model_config_not_found", status: 404 });
  });

  it("rolls back the transaction when the current config is not found", async () => {
    const client = createFakeClient({ modelConfigRow: null });
    const { rollbackAiModelConfigPolicyInPostgres } = createHarness();

    await expect(
      rollbackAiModelConfigPolicyInPostgres({
        ...rollbackInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "ai_model_config_not_found" });
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the policy rollback update throws", async () => {
    const client = createFakeClient({
      modelConfigRollbackUpdateThrows: new Error("rollback_update_failed")
    });
    const { rollbackAiModelConfigPolicyInPostgres } = createHarness();

    await expect(
      rollbackAiModelConfigPolicyInPostgres({
        ...rollbackInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("rollback_update_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ modelConfigRow: null });
    const { rollbackAiModelConfigPolicyInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await rollbackAiModelConfigPolicyInPostgres({
        ...rollbackInput({ connectionString: secretConnectionString }),
        createPostgresClient: () => client
      });
      throw new Error("expected rollbackAiModelConfigPolicyInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });
});

describe("upsertAiProviderCredentialInPostgres", () => {
  it("authorizes with security.manage before touching credential rows", async () => {
    const client = createFakeClient();
    const { authorizeWorkerSessionForRoute, upsertAiProviderCredentialInPostgres } = createHarness();

    await upsertAiProviderCredentialInPostgres({
      ...providerCredentialInput(),
      createPostgresClient: () => client
    });

    expect(authorizeWorkerSessionForRoute).toHaveBeenCalledWith(
      expect.objectContaining({ permission: "security.manage", tenantUuid })
    );
  });

  it("defaults status to active and external key to the provider default when omitted", async () => {
    const client = createFakeClient();
    const { upsertAiProviderCredentialInPostgres } = createHarness();

    await upsertAiProviderCredentialInPostgres({
      ...providerCredentialInput(),
      createPostgresClient: () => client
    });

    const upsertCall = client.queries.find((call) => call.text.includes("INSERT INTO enterprise_ai_provider_credentials"));
    expect(upsertCall?.values?.[2]).toBe("default_openai");
    expect(upsertCall?.values?.[4]).toBe("active");
  });

  it("returns the credential shaped by aiProviderCredentialFromRow", async () => {
    const client = createFakeClient();
    const { upsertAiProviderCredentialInPostgres } = createHarness();

    const result = await upsertAiProviderCredentialInPostgres({
      ...providerCredentialInput(),
      createPostgresClient: () => client
    });

    expect(result.providerKey).toBe("openai");
    expect(result.status).toBe("active");
  });

  it("rejects with 404 when the upsert returns no row", async () => {
    const client = createFakeClient({ providerCredentialRow: null });
    const { upsertAiProviderCredentialInPostgres } = createHarness();

    await expect(
      upsertAiProviderCredentialInPostgres({
        ...providerCredentialInput(),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "ai_provider_credential_not_found", status: 404 });
  });

  it("rejects rotation with 400 when the new status is not active", async () => {
    const client = createFakeClient();
    const { upsertAiProviderCredentialInPostgres } = createHarness();

    await expect(
      upsertAiProviderCredentialInPostgres({
        ...providerCredentialInput({
          providerCredential: {
            displayName: "Rotated",
            externalKey: "new_key",
            providerKey: "openai",
            rotateFromCredentialId: "credential_previous",
            secretRef: "env://OPENAI_API_KEY",
            status: "disabled"
          }
        }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "rotated_provider_credential_must_be_active", status: 400 });
  });

  it("rejects rotation with 400 when no new external key is provided", async () => {
    const client = createFakeClient();
    const { upsertAiProviderCredentialInPostgres } = createHarness();

    await expect(
      upsertAiProviderCredentialInPostgres({
        ...providerCredentialInput({
          providerCredential: {
            displayName: "Rotated",
            providerKey: "openai",
            rotateFromCredentialId: "credential_previous",
            secretRef: "env://OPENAI_API_KEY"
          }
        }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "rotated_provider_credential_requires_external_key", status: 400 });
  });

  it("rejects rotation with 404 when the previous credential is not found", async () => {
    const client = createFakeClient({ previousCredentialRow: null });
    const { upsertAiProviderCredentialInPostgres } = createHarness();

    await expect(
      upsertAiProviderCredentialInPostgres({
        ...providerCredentialInput({
          providerCredential: {
            displayName: "Rotated",
            externalKey: "new_key",
            providerKey: "openai",
            rotateFromCredentialId: "credential_previous",
            secretRef: "env://OPENAI_API_KEY"
          }
        }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "provider_credential_to_rotate_not_found", status: 404 });
  });

  it("rejects rotation with 409 when the previous credential is already disabled", async () => {
    const client = createFakeClient({
      previousCredentialRow: providerCredentialRow({
        disabled_at: now.toISOString(),
        external_key: "old_key",
        id: "credential_previous",
        status: "disabled"
      })
    });
    const { upsertAiProviderCredentialInPostgres } = createHarness();

    await expect(
      upsertAiProviderCredentialInPostgres({
        ...providerCredentialInput({
          providerCredential: {
            displayName: "Rotated",
            externalKey: "new_key",
            providerKey: "openai",
            rotateFromCredentialId: "credential_previous",
            secretRef: "env://OPENAI_API_KEY"
          }
        }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "disabled_provider_credential_cannot_be_rotated", status: 409 });
  });

  it("rejects rotation with 409 when the new external key matches the previous one", async () => {
    const client = createFakeClient({
      previousCredentialRow: providerCredentialRow({ external_key: "same_key", id: "credential_previous" })
    });
    const { upsertAiProviderCredentialInPostgres } = createHarness();

    await expect(
      upsertAiProviderCredentialInPostgres({
        ...providerCredentialInput({
          providerCredential: {
            displayName: "Rotated",
            externalKey: "same_key",
            providerKey: "openai",
            rotateFromCredentialId: "credential_previous",
            secretRef: "env://OPENAI_API_KEY"
          }
        }),
        createPostgresClient: () => client
      })
    ).rejects.toMatchObject({ code: "rotated_provider_credential_requires_new_external_key", status: 409 });
  });

  it("disables the previous credential after a successful rotation", async () => {
    const client = createFakeClient({
      previousCredentialRow: providerCredentialRow({ external_key: "old_key", id: "credential_previous" }),
      providerCredentialRow: providerCredentialRow({ external_key: "new_key", id: "credential_new" })
    });
    const { upsertAiProviderCredentialInPostgres } = createHarness();

    await upsertAiProviderCredentialInPostgres({
      ...providerCredentialInput({
        providerCredential: {
          displayName: "Rotated",
          externalKey: "new_key",
          providerKey: "openai",
          rotateFromCredentialId: "credential_previous",
          secretRef: "env://OPENAI_API_KEY"
        }
      }),
      createPostgresClient: () => client
    });

    const disableCall = client.queries.find((call) => call.text.includes("UPDATE enterprise_ai_provider_credentials"));
    expect(disableCall?.values).toEqual([
      tenantUuid,
      "credential_previous",
      expect.stringContaining("credential_new"),
      "credential_new"
    ]);
  });

  it("rolls back the transaction when the provider upsert throws", async () => {
    const client = createFakeClient({ modelConfigProviderUpsertThrows: new Error("provider_upsert_failed") });
    const { upsertAiProviderCredentialInPostgres } = createHarness();

    await expect(
      upsertAiProviderCredentialInPostgres({
        ...providerCredentialInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("provider_upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when the credential upsert throws", async () => {
    const client = createFakeClient({ credentialUpsertThrows: new Error("credential_upsert_failed") });
    const { upsertAiProviderCredentialInPostgres } = createHarness();

    await expect(
      upsertAiProviderCredentialInPostgres({
        ...providerCredentialInput(),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("credential_upsert_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("rolls back the transaction when disabling the previous credential throws", async () => {
    const client = createFakeClient({
      disablePreviousCredentialThrows: new Error("disable_previous_credential_failed")
    });
    const { upsertAiProviderCredentialInPostgres } = createHarness();

    await expect(
      upsertAiProviderCredentialInPostgres({
        ...providerCredentialInput({
          providerCredential: {
            displayName: "OpenAI Rotated",
            externalKey: "credential_new",
            providerKey: "openai",
            rotateFromCredentialId: "credential_previous",
            secretRef: "env://OPENAI_API_KEY"
          }
        }),
        createPostgresClient: () => client
      })
    ).rejects.toThrow("disable_previous_credential_failed");
    expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ providerCredentialRow: null });
    const { upsertAiProviderCredentialInPostgres } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await upsertAiProviderCredentialInPostgres({
        ...providerCredentialInput({ connectionString: secretConnectionString }),
        createPostgresClient: () => client
      });
      throw new Error("expected upsertAiProviderCredentialInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });
});

describe("createAiProviderConfigWriteModel", () => {
  it("builds the write model purely from injected dependencies with no external module state", () => {
    const dependencies: AiProviderConfigWriteModelDependencies<TestConfig> = {
      authorizeWorkerSessionForRoute: vi.fn(),
      createAuthorizationError: (status, code) => new TestAuthorizationError(status, code),
      requiredSessionProof: vi.fn(),
      serviceName: "isolated-test-service",
      tenantExternalKeyToUuid: vi.fn()
    };

    expect(() => createAiProviderConfigWriteModel(dependencies)).not.toThrow();
  });
});
