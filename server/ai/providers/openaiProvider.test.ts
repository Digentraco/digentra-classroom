import { describe, expect, it, vi } from "vitest";
import { createOpenAiProviderAdapter, OpenAiProviderError } from "./openaiProvider";

type MockOpenAiResponse = {
  error?: { message?: string } | null;
  id: string;
  input?: unknown;
  metadata?: unknown;
  output_text?: string;
  status: "cancelled" | "completed" | "failed";
  [key: string]: unknown;
};

type MockOpenAiImageResponse = {
  data?: {
    b64_json?: string;
    revised_prompt?: string;
    url?: string;
  }[];
  id?: string;
};

function createMockClient() {
  return {
    images: {
      generate: vi.fn(async (): Promise<MockOpenAiImageResponse> => ({
        data: [
          {
            revised_prompt: "Create an accessible classroom illustration.",
            url: "https://assets.example/generated-classroom.png"
          }
        ],
        id: "img_123"
      }))
    },
    responses: {
      cancel: vi.fn(async (responseId: string): Promise<MockOpenAiResponse> => ({
        id: responseId,
        status: "cancelled"
      })),
      create: vi.fn(async (): Promise<MockOpenAiResponse> => ({
        id: "resp_123",
        output_text: "Generated classroom summary",
        status: "completed"
      })),
      retrieve: vi.fn(async (responseId: string): Promise<MockOpenAiResponse> => ({
        id: responseId,
        output_text: "Retrieved classroom summary",
        status: "completed"
      }))
    }
  };
}

describe("OpenAI provider adapter", () => {
  it("does not persist inline image base64 from GPT Image responses into job output metadata", async () => {
    const client = createMockClient();
    const inlineImageBytes = Buffer.from("raw generated classroom image bytes").toString("base64");
    client.images.generate.mockResolvedValueOnce({
      data: [
        {
          b64_json: inlineImageBytes,
          revised_prompt: "Create an accessible classroom illustration."
        }
      ],
      id: "img_b64_123"
    });
    const adapter = createOpenAiProviderAdapter({ client });

    const submission = await adapter.submit({
      input: {
        prompt: "Create an accessible classroom illustration.",
        size: "1024x1024"
      },
      modality: "image",
      modelId: "gpt-image-2"
    });
    const serialized = JSON.stringify(submission);

    expect(serialized).not.toContain(inlineImageBytes);
    expect(submission.result?.data).toEqual({
      assets: [
        {
          inlineImage: {
            redacted: true,
            sha256: "sha256:10412cea1b576d9617b4bfb7a9d1f2b559926cd5ebef4b9159df27a509edadcb",
            storageRequired: true
          },
          revisedPrompt: "Create an accessible classroom illustration."
        }
      ],
      responseId: "img_b64_123"
    });
  });

  it("submits image work through the OpenAI image endpoint with the configured GPT Image model", async () => {
    const client = createMockClient();
    const adapter = createOpenAiProviderAdapter({ client });

    const submission = await adapter.submit({
      input: {
        prompt: "Create an accessible classroom illustration.",
        size: "1024x1024"
      },
      metadata: {
        tenantExternalKey: "tenant_northview",
        workflow: "resource.image.generate"
      },
      modality: "image",
      modelId: "gpt-image-2"
    });

    expect(client.images.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "gpt-image-2",
        n: 1,
        prompt: "Create an accessible classroom illustration.",
        size: "1024x1024"
      }),
      expect.objectContaining({
        signal: expect.any(AbortSignal)
      })
    );
    expect(client.responses.create).not.toHaveBeenCalled();
    expect(submission).toEqual(
      expect.objectContaining({
        externalRequestId: "img_123",
        providerKey: "openai",
        status: "succeeded"
      })
    );
    expect(submission.result).toEqual(
      expect.objectContaining({
        data: {
          assets: [
            {
              revisedPrompt: "Create an accessible classroom illustration.",
              url: "https://assets.example/generated-classroom.png"
            }
          ],
          responseId: "img_123"
        },
        providerKey: "openai",
        status: "succeeded"
      })
    );
  });

  it("submits text work through Responses and returns an immediate provider result", async () => {
    const client = createMockClient();
    const adapter = createOpenAiProviderAdapter({ client });

    const submission = await adapter.submit({
      input: {
        prompt: "Create a quick exit ticket about fractions."
      },
      metadata: {
        tenantExternalKey: "tenant_northview",
        workflow: "resource.generate"
      },
      modelId: "gpt-5.4"
    });

    expect(submission).toEqual(
      expect.objectContaining({
        externalRequestId: "resp_123",
        providerKey: "openai",
        status: "succeeded"
      })
    );
    expect(submission.result).toEqual(
      expect.objectContaining({
        data: {
          outputText: "Generated classroom summary",
          responseId: "resp_123"
        },
        providerKey: "openai",
        status: "succeeded"
      })
    );
    expect(client.responses.create).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: {
          tenantExternalKey: "tenant_northview",
          workflow: "resource.generate"
        },
        model: "gpt-5.4"
      }),
      expect.objectContaining({
        signal: expect.any(AbortSignal)
      })
    );
  });

  it("redacts raw OpenAI response payload before returning provider metadata", async () => {
    const client = createMockClient();
    client.responses.create.mockResolvedValueOnce({
      authorization: "Bearer sk-proj-openai-secret",
      id: "resp_secret",
      input: [{ role: "user", content: "student private note" }],
      metadata: {
        workflow: "resource.generate"
      },
      output_text: "Generated private content",
      status: "completed"
    });
    const adapter = createOpenAiProviderAdapter({ client });

    const submission = await adapter.submit({
      input: {
        prompt: "student private note"
      },
      modelId: "gpt-5.4"
    });

    expect(submission.raw).toMatchObject({
      authorization: "[redacted]",
      id: "resp_secret",
      input: "[redacted]",
      metadata: {
        workflow: "resource.generate"
      },
      output_text: "[redacted]"
    });
    expect(submission.result?.raw).toMatchObject({
      output_text: "[redacted]"
    });
  });

  it("retrieves provider status and results by OpenAI response id", async () => {
    const client = createMockClient();
    const adapter = createOpenAiProviderAdapter({ client });

    await expect(adapter.status("gpt-5.4", "resp_456")).resolves.toEqual(
      expect.objectContaining({
        externalRequestId: "resp_456",
        providerKey: "openai",
        status: "succeeded"
      })
    );
    await expect(adapter.result("gpt-5.4", "resp_456")).resolves.toEqual(
      expect.objectContaining({
        data: {
          outputText: "Retrieved classroom summary",
          responseId: "resp_456"
        },
        providerKey: "openai",
        status: "succeeded"
      })
    );
  });

  it("raises provider errors for failed Responses", async () => {
    const client = createMockClient();
    client.responses.create.mockResolvedValueOnce({
      error: {
        message: "model rejected the request with api_key=sk-proj-openai-secret"
      },
      id: "resp_failed",
      status: "failed"
    });
    const adapter = createOpenAiProviderAdapter({ client });

    await expect(
      adapter.submit({
        input: {
          prompt: "Unsafe prompt"
        },
        modelId: "gpt-5.4"
      })
    ).rejects.toMatchObject({
      message: "model rejected the request with api_key=[redacted]",
      name: "OpenAiProviderError"
    } satisfies Partial<OpenAiProviderError>);
  });
});
