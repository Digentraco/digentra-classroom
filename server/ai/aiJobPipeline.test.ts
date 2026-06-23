import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  completeAiGenerationJob,
  createQueuedAiGenerationJob,
  markAiGenerationJobFailed,
  markAiGenerationJobSubmitted,
  resolveEnterpriseAiProviderRuntimeCredential
} from "./aiJobRepository";
import {
  runSynchronousEnterpriseAiGenerationJob,
  submitEnterpriseAiGenerationJob
} from "./aiJobPipeline";
import type { EnterpriseActor } from "../enterprise/enterpriseActor";
import type { AiProviderAdapter, AiProviderRequest } from "./providers/types";

vi.mock("./aiJobRepository", () => ({
  completeAiGenerationJob: vi.fn(),
  createQueuedAiGenerationJob: vi.fn(),
  markAiGenerationJobFailed: vi.fn(),
  markAiGenerationJobSubmitted: vi.fn(),
  resolveEnterpriseAiProviderRuntimeCredential: vi.fn()
}));

const actor: EnterpriseActor = {
  id: "user_001",
  name: "Aylin Demir",
  roles: ["owner"],
  tenantId: "tenant_northview"
};

const runtimeCredential = {
  credentialExternalKey: "openai-prod",
  credentialId: "credential_runtime_openai",
  credentialSecretRefPreview: "env:configured:0f4a5d2e9c1b",
  credentialType: "env" as const,
  credentials: () => "tenant-provider-secret",
  providerKey: "openai" as const
};

function readTestCredentials(credentials: AiProviderRequest["credentials"]): string | undefined {
  return typeof credentials === "function" ? credentials() : credentials;
}

describe("AI job pipeline", () => {
  const originalFailoverEnabled = process.env.AI_PROVIDER_FAILOVER_ENABLED;
  const originalFailoverMaxAttempts = process.env.AI_PROVIDER_FAILOVER_MAX_ATTEMPTS;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.AI_PROVIDER_FAILOVER_ENABLED;
    delete process.env.AI_PROVIDER_FAILOVER_MAX_ATTEMPTS;
    vi.mocked(createQueuedAiGenerationJob).mockResolvedValue({
      id: "job_001",
      tenantId: "tenant_northview",
      requestedByUserId: "user_001",
      providerKey: "openai",
      modelId: "demo-resource-generator",
      modality: "text",
      status: "queued",
      input: {},
      metadata: {},
      createdAt: "2026-06-17T00:00:00.000Z",
      updatedAt: "2026-06-17T00:00:00.000Z"
    });
    vi.mocked(completeAiGenerationJob).mockResolvedValue({
      id: "job_001",
      tenantId: "tenant_northview",
      requestedByUserId: "user_001",
      providerKey: "openai",
      modelId: "demo-resource-generator",
      modality: "text",
      status: "succeeded",
      input: {},
      output: { id: "res_001" },
      metadata: {},
      createdAt: "2026-06-17T00:00:00.000Z",
      updatedAt: "2026-06-17T00:00:01.000Z",
      completedAt: "2026-06-17T00:00:01.000Z"
    });
    vi.mocked(markAiGenerationJobFailed).mockResolvedValue({
      id: "job_001",
      tenantId: "tenant_northview",
      requestedByUserId: "user_001",
      providerKey: "openai",
      modelId: "demo-resource-generator",
      modality: "text",
      status: "failed",
      input: {},
      metadata: {},
      createdAt: "2026-06-17T00:00:00.000Z",
      updatedAt: "2026-06-17T00:00:01.000Z",
      completedAt: "2026-06-17T00:00:01.000Z"
    });
    vi.mocked(markAiGenerationJobSubmitted).mockResolvedValue({
      id: "job_001",
      tenantId: "tenant_northview",
      requestedByUserId: "user_001",
      providerKey: "openai",
      modelId: "gpt-5.4",
      modality: "text",
      status: "succeeded",
      input: {},
      metadata: {},
      createdAt: "2026-06-17T00:00:00.000Z",
      updatedAt: "2026-06-17T00:00:01.000Z"
    });
    vi.mocked(resolveEnterpriseAiProviderRuntimeCredential).mockImplementation(async (input) => ({
      ...runtimeCredential,
      credentialExternalKey: `${input.providerKey}-prod`,
      credentialId: `credential_runtime_${input.providerKey}`,
      providerKey: input.providerKey
    }));
  });

  afterEach(() => {
    if (originalFailoverEnabled === undefined) {
      delete process.env.AI_PROVIDER_FAILOVER_ENABLED;
    } else {
      process.env.AI_PROVIDER_FAILOVER_ENABLED = originalFailoverEnabled;
    }

    if (originalFailoverMaxAttempts === undefined) {
      delete process.env.AI_PROVIDER_FAILOVER_MAX_ATTEMPTS;
    } else {
      process.env.AI_PROVIDER_FAILOVER_MAX_ATTEMPTS = originalFailoverMaxAttempts;
    }
  });

  it("records synchronous generation jobs with tenant, requester, and completion metadata", async () => {
    const result = await runSynchronousEnterpriseAiGenerationJob(
      {
        providerKey: "openai",
        modelId: "demo-resource-generator",
        modality: "text",
        input: { resourceInput: { topic: "Water cycle" } },
        metadata: { workflow: "resource.generate" }
      },
      actor,
      async () => ({
        raw: { id: "res_001" },
        value: { id: "res_001" }
      })
    );

    expect(result.value).toEqual({ id: "res_001" });
    expect(createQueuedAiGenerationJob).toHaveBeenCalledWith(
      expect.objectContaining({
        modelId: "demo-resource-generator",
        providerKey: "openai",
        requestedByExternalKey: "user_001",
        tenantExternalKey: "tenant_northview"
      })
    );
    expect(resolveEnterpriseAiProviderRuntimeCredential).toHaveBeenCalledWith({
      modelId: "demo-resource-generator",
      modality: "text",
      providerKey: "openai",
      secretResolver: undefined,
      tenantExternalKey: "tenant_northview"
    });
    expect(completeAiGenerationJob).toHaveBeenCalledWith(
      "job_001",
      expect.objectContaining({
        credentialId: "credential_runtime_openai",
        credentialSecretRefPreview: "env:configured:0f4a5d2e9c1b",
        credentialType: "env",
        data: { id: "res_001" },
        externalRequestId: "job_001",
        providerKey: "openai",
        raw: { id: "res_001" },
        status: "succeeded"
      }),
      "tenant_northview"
    );
  });

  it("passes tenant runtime credentials into synchronous executors without queueing unresolved provider calls", async () => {
    const executor = vi.fn(async (credential) => ({
      raw: { id: "res_credential" },
      value: {
        credentialId: credential?.credentialId,
        secret: credential?.credentials()
      }
    }));

    const result = await runSynchronousEnterpriseAiGenerationJob(
      {
        providerKey: "google",
        modelId: "gemini-3.5-flash",
        modality: "text",
        input: { resourceInput: { topic: "Cells" } }
      },
      actor,
      executor
    );

    expect(executor).toHaveBeenCalledWith(
      expect.objectContaining({
        credentialId: "credential_runtime_google",
        credentialSecretRefPreview: "env:configured:0f4a5d2e9c1b",
        providerKey: "google"
      })
    );
    expect(result.value).toEqual({
      credentialId: "credential_runtime_google",
      secret: "tenant-provider-secret"
    });
  });

  it("fails closed before synchronous job queueing when tenant runtime credentials are unavailable", async () => {
    vi.mocked(resolveEnterpriseAiProviderRuntimeCredential).mockRejectedValueOnce(
      new Error("Enterprise AI provider credential secret resolver is not configured for this credential.")
    );

    await expect(
      runSynchronousEnterpriseAiGenerationJob(
        {
          providerKey: "google",
          modelId: "gemini-3.5-flash",
          modality: "text",
          input: { resourceInput: { topic: "Cells" } }
        },
        actor,
        async () => ({
          raw: {},
          value: {}
        })
      )
    ).rejects.toThrow("Enterprise AI provider credential secret resolver is not configured");

    expect(createQueuedAiGenerationJob).not.toHaveBeenCalled();
    expect(markAiGenerationJobFailed).not.toHaveBeenCalled();
  });

  it("marks synchronous jobs failed when generation fails", async () => {
    await expect(
      runSynchronousEnterpriseAiGenerationJob(
        {
          providerKey: "openai",
          modelId: "demo-resource-generator",
          modality: "text",
          input: { resourceInput: { topic: "Water cycle" } }
        },
        actor,
        async () => {
          throw new Error("model unavailable");
        }
      )
    ).rejects.toThrow("model unavailable");

    expect(markAiGenerationJobFailed).toHaveBeenCalledWith(
      "job_001",
      expect.objectContaining({ message: "model unavailable" }),
      {},
      "tenant_northview"
    );
  });

  it("completes submitted jobs when the provider returns an immediate result", async () => {
    const openAiSubmit = vi.fn(async (request: AiProviderRequest) => ({
      externalRequestId: "resp_001",
      providerKey: "openai" as const,
      raw: { id: "resp_001" },
      result: {
        data: { outputText: "ready" },
        externalRequestId: "resp_001",
        providerKey: "openai" as const,
        raw: { id: "resp_001" },
        status: "succeeded" as const
      },
      status: "succeeded" as const
    }));
    const openAiAdapter: AiProviderAdapter = {
      providerKey: "openai",
      result: async () => ({
        data: { outputText: "ready" },
        externalRequestId: "resp_001",
        providerKey: "openai",
        raw: {},
        status: "succeeded"
      }),
      status: async () => ({
        externalRequestId: "resp_001",
        providerKey: "openai",
        raw: {},
        status: "succeeded"
      }),
      submit: openAiSubmit
    };

    await submitEnterpriseAiGenerationJob(
      {
        modelId: "gpt-5.4",
        modality: "text",
        input: { prompt: "Create an exit ticket." }
      },
      actor,
      {
        registry: {
          get: () => openAiAdapter,
          getDefaultProvider: () => openAiAdapter,
          list: () => ["openai"]
        }
      }
    );

    expect(openAiSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        credentials: expect.any(Function)
      })
    );
    expect(readTestCredentials(openAiSubmit.mock.calls[0]?.[0].credentials)).toBe(
      "tenant-provider-secret"
    );
    expect(markAiGenerationJobSubmitted).toHaveBeenCalledWith(
      "job_001",
      expect.objectContaining({
        credentialId: "credential_runtime_openai",
        credentialSecretRefPreview: "env:configured:0f4a5d2e9c1b",
        credentialType: "env",
        externalRequestId: "resp_001",
        providerKey: "openai",
        status: "succeeded"
      }),
      "tenant_northview"
    );
    expect(completeAiGenerationJob).toHaveBeenCalledWith(
      "job_001",
      expect.objectContaining({
        credentialId: "credential_runtime_openai",
        credentialSecretRefPreview: "env:configured:0f4a5d2e9c1b",
        credentialType: "env",
        data: { outputText: "ready" },
        externalRequestId: "resp_001",
        providerKey: "openai",
        status: "succeeded"
      }),
      "tenant_northview"
    );
  });

  it("rejects disallowed job webhook URLs before queueing jobs", async () => {
    const openAiSubmit = vi.fn();
    const openAiAdapter: AiProviderAdapter = {
      providerKey: "openai",
      result: async () => ({
        data: {},
        externalRequestId: "openai_result",
        providerKey: "openai",
        raw: {},
        status: "succeeded"
      }),
      status: async () => ({
        externalRequestId: "openai_status",
        providerKey: "openai",
        raw: {},
        status: "queued"
      }),
      submit: openAiSubmit
    };

    await expect(
      submitEnterpriseAiGenerationJob(
        {
          modelId: "gpt-5.4",
          modality: "text",
          input: { prompt: "Create an exit ticket." },
          webhookUrl: "https://169.254.169.254/latest/meta-data"
        },
        actor,
        {
          registry: {
            get: () => openAiAdapter,
            getDefaultProvider: () => openAiAdapter,
            list: () => ["openai"]
          }
        }
      )
    ).rejects.toThrow("Outbound integration destination is not allowlisted.");

    expect(createQueuedAiGenerationJob).not.toHaveBeenCalled();
    expect(openAiSubmit).not.toHaveBeenCalled();
    expect(markAiGenerationJobFailed).not.toHaveBeenCalled();
  });

  it("fails over to the next compatible provider and records redacted attempt metadata", async () => {
    const openAiSubmit = vi.fn(async () => {
      throw new Error("OpenAI timeout with token sk-secret-value");
    });
    const falSubmit = vi.fn(async (_request: AiProviderRequest) => ({
      externalRequestId: "fal_queued_001",
      providerKey: "fal" as const,
      raw: { request_id: "fal_queued_001" },
      result: {
        data: { outputText: "fallback ready" },
        externalRequestId: "fal_queued_001",
        providerKey: "fal" as const,
        raw: { request_id: "fal_queued_001" },
        status: "succeeded" as const
      },
      status: "succeeded" as const
    }));
    const openAiAdapter: AiProviderAdapter = {
      providerKey: "openai",
      supportedModalities: ["multimodal"],
      result: async () => ({
        data: {},
        externalRequestId: "openai_result",
        providerKey: "openai",
        raw: {},
        status: "succeeded"
      }),
      status: async () => ({
        externalRequestId: "openai_status",
        providerKey: "openai",
        raw: {},
        status: "queued"
      }),
      submit: openAiSubmit
    };
    const falAdapter: AiProviderAdapter = {
      providerKey: "fal",
      supportedModalities: ["multimodal"],
      result: async () => ({
        data: {},
        externalRequestId: "fal_result",
        providerKey: "fal",
        raw: {},
        status: "succeeded"
      }),
      status: async () => ({
        externalRequestId: "fal_status",
        providerKey: "fal",
        raw: {},
        status: "queued"
      }),
      submit: falSubmit
    };

    await submitEnterpriseAiGenerationJob(
      {
        input: { prompt: "Create a multimodal lesson." },
        modality: "multimodal",
        modelId: "digentra-multimodal"
      },
      actor,
      {
        registry: {
          get: (providerKey) => providerKey === "openai" ? openAiAdapter : falAdapter,
          getDefaultProvider: () => openAiAdapter,
          list: () => ["openai", "fal"]
        }
      }
    );

    expect(openAiSubmit).toHaveBeenCalledTimes(1);
    expect(falSubmit).toHaveBeenCalledTimes(1);
    expect(readTestCredentials(falSubmit.mock.calls[0]?.[0].credentials)).toBe(
      "tenant-provider-secret"
    );
    expect(markAiGenerationJobSubmitted).toHaveBeenCalledWith(
      "job_001",
      expect.objectContaining({
        credentialId: "credential_runtime_fal",
        credentialSecretRefPreview: "env:configured:0f4a5d2e9c1b",
        credentialType: "env",
        providerKey: "fal",
        raw: expect.objectContaining({
          providerFailover: expect.objectContaining({
            attempts: [
              expect.objectContaining({
                errorMessage: expect.stringContaining("[redacted]"),
                providerKey: "openai",
                status: "failed"
              }),
              expect.objectContaining({
                providerKey: "fal",
                status: "succeeded"
              })
            ],
            failoverUsed: true,
            selectedProviderKey: "fal"
          })
        })
      }),
      "tenant_northview"
    );
    expect(completeAiGenerationJob).toHaveBeenCalledWith(
      "job_001",
      expect.objectContaining({
        providerKey: "fal",
        raw: expect.objectContaining({
          providerFailover: expect.objectContaining({
            failoverUsed: true
          })
        })
      }),
      "tenant_northview"
    );
    expect(markAiGenerationJobFailed).not.toHaveBeenCalled();
  });

  it("does not fail over when the request explicitly pins a provider", async () => {
    const openAiSubmit = vi.fn(async () => {
      throw new Error("OpenAI unavailable");
    });
    const falSubmit = vi.fn();
    const openAiAdapter: AiProviderAdapter = {
      providerKey: "openai",
      supportedModalities: ["text"],
      result: async () => ({
        data: {},
        externalRequestId: "openai_result",
        providerKey: "openai",
        raw: {},
        status: "succeeded"
      }),
      status: async () => ({
        externalRequestId: "openai_status",
        providerKey: "openai",
        raw: {},
        status: "queued"
      }),
      submit: openAiSubmit
    };
    const falAdapter: AiProviderAdapter = {
      providerKey: "fal",
      supportedModalities: ["text"],
      result: async () => ({
        data: {},
        externalRequestId: "fal_result",
        providerKey: "fal",
        raw: {},
        status: "succeeded"
      }),
      status: async () => ({
        externalRequestId: "fal_status",
        providerKey: "fal",
        raw: {},
        status: "queued"
      }),
      submit: falSubmit
    };

    await expect(
      submitEnterpriseAiGenerationJob(
        {
          input: { prompt: "Pinned provider." },
          modality: "text",
          modelId: "gpt-5.4",
          providerKey: "openai"
        },
        actor,
        {
          registry: {
            get: (providerKey) => providerKey === "openai" ? openAiAdapter : falAdapter,
            getDefaultProvider: () => openAiAdapter,
            list: () => ["openai", "fal"]
          }
        }
      )
    ).rejects.toThrow("OpenAI unavailable");

    expect(openAiSubmit).toHaveBeenCalledTimes(1);
    expect(falSubmit).not.toHaveBeenCalled();
    expect(markAiGenerationJobFailed).toHaveBeenCalledWith(
      "job_001",
      expect.objectContaining({ message: "OpenAI unavailable" }),
      expect.objectContaining({
        providerFailover: expect.objectContaining({
          explicitProviderRequested: true,
          failoverUsed: false
        })
      }),
      "tenant_northview"
    );
  });

  it("blocks submitted webhook URLs that are not in the enterprise integration allowlist before queueing", async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const originalAllowedHosts = process.env.ENTERPRISE_INTEGRATION_ALLOWED_HOSTS;
    const submit = vi.fn();
    const falAdapter: AiProviderAdapter = {
      providerKey: "fal",
      result: async () => ({
        data: {},
        externalRequestId: "fal_001",
        providerKey: "fal",
        raw: {},
        status: "succeeded"
      }),
      status: async () => ({
        externalRequestId: "fal_001",
        providerKey: "fal",
        raw: {},
        status: "queued"
      }),
      submit
    };

    process.env.NODE_ENV = "production";
    delete process.env.ENTERPRISE_INTEGRATION_ALLOWED_HOSTS;

    try {
      await expect(
        submitEnterpriseAiGenerationJob(
          {
            modelId: "fal-ai/fast-sdxl",
            modality: "image",
            input: { prompt: "A classroom mascot." },
            providerKey: "fal",
            webhookUrl: "https://169.254.169.254/latest/meta-data"
          },
          actor,
          {
            registry: {
              get: () => falAdapter,
              getDefaultProvider: () => falAdapter,
              list: () => ["fal"]
            }
          }
        )
      ).rejects.toThrow("Outbound integration destination is not allowlisted.");
    } finally {
      process.env.NODE_ENV = originalNodeEnv;

      if (originalAllowedHosts === undefined) {
        delete process.env.ENTERPRISE_INTEGRATION_ALLOWED_HOSTS;
      } else {
        process.env.ENTERPRISE_INTEGRATION_ALLOWED_HOSTS = originalAllowedHosts;
      }
    }

    expect(submit).not.toHaveBeenCalled();
    expect(createQueuedAiGenerationJob).not.toHaveBeenCalled();
    expect(markAiGenerationJobFailed).not.toHaveBeenCalled();
  });
});
