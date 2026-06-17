import { describe, expect, it, vi } from "vitest";
import { createOpenAiProviderAdapter, OpenAiProviderError } from "./openaiProvider";

type MockOpenAiResponse = {
  error?: { message?: string } | null;
  id: string;
  output_text?: string;
  status: "cancelled" | "completed" | "failed";
};

function createMockClient() {
  return {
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
      })
    );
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
        message: "model rejected the request"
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
    ).rejects.toBeInstanceOf(OpenAiProviderError);
  });
});
