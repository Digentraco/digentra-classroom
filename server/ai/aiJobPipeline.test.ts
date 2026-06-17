import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  completeAiGenerationJob,
  createQueuedAiGenerationJob,
  markAiGenerationJobFailed,
  markAiGenerationJobSubmitted
} from "./aiJobRepository";
import {
  runSynchronousEnterpriseAiGenerationJob,
  submitEnterpriseAiGenerationJob
} from "./aiJobPipeline";
import type { EnterpriseActor } from "../enterprise/enterpriseActor";
import type { AiProviderAdapter } from "./providers/types";

vi.mock("./aiJobRepository", () => ({
  completeAiGenerationJob: vi.fn(),
  createQueuedAiGenerationJob: vi.fn(),
  markAiGenerationJobFailed: vi.fn(),
  markAiGenerationJobSubmitted: vi.fn()
}));

const actor: EnterpriseActor = {
  id: "user_001",
  name: "Aylin Demir",
  roles: ["owner"],
  tenantId: "tenant_northview"
};

describe("AI job pipeline", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
    expect(completeAiGenerationJob).toHaveBeenCalledWith(
      "job_001",
      expect.objectContaining({
        data: { id: "res_001" },
        externalRequestId: "job_001",
        providerKey: "openai",
        raw: { id: "res_001" },
        status: "succeeded"
      })
    );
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
      expect.objectContaining({ message: "model unavailable" })
    );
  });

  it("completes submitted jobs when the provider returns an immediate result", async () => {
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
      submit: async () => ({
        externalRequestId: "resp_001",
        providerKey: "openai",
        raw: { id: "resp_001" },
        result: {
          data: { outputText: "ready" },
          externalRequestId: "resp_001",
          providerKey: "openai",
          raw: { id: "resp_001" },
          status: "succeeded"
        },
        status: "succeeded"
      })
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

    expect(markAiGenerationJobSubmitted).toHaveBeenCalledWith(
      "job_001",
      expect.objectContaining({
        externalRequestId: "resp_001",
        providerKey: "openai",
        status: "succeeded"
      })
    );
    expect(completeAiGenerationJob).toHaveBeenCalledWith(
      "job_001",
      expect.objectContaining({
        data: { outputText: "ready" },
        externalRequestId: "resp_001",
        providerKey: "openai",
        status: "succeeded"
      })
    );
  });

  it("blocks submitted webhook URLs that are not in the enterprise integration allowlist", async () => {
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
    expect(markAiGenerationJobFailed).toHaveBeenCalledWith(
      "job_001",
      expect.objectContaining({
        message: "Outbound integration destination is not allowlisted."
      })
    );
  });
});
