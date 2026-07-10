import { describe, expect, it } from "vitest";

import {
  aiModelConfigPolicyRollbackInputFromRequest,
  aiModelConfigWriteInputFromRequest
} from "./aiModelConfigWritePrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

const modelConfigUrl = "https://api.digentra.example/api/enterprise/ai/model-configs";
const rollbackUrl = `${modelConfigUrl}/model_config_001/rollback`;

function modelConfigBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    displayName: "Gemini 3.5 Flash",
    modality: "text",
    modelId: "gemini-3.5-flash",
    providerKey: "google",
    ...overrides
  };
}

function jsonRequest(
  url: string,
  body: unknown,
  headers: Record<string, string> = {}
): Request {
  return new Request(url, {
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: {
      "Content-Type": "application/json",
      ...headers
    },
    method: "POST"
  });
}

function exactEnvelopeBody(targetLength: number): string {
  const base = modelConfigBody({ capabilities: { padding: "" } });
  const serialized = JSON.stringify(base);
  const paddingLength = targetLength - serialized.length;

  if (paddingLength < 0) {
    throw new Error("target envelope is too small");
  }

  return JSON.stringify(modelConfigBody({ capabilities: { padding: "x".repeat(paddingLength) } }));
}

function exactRollbackEnvelopeBody(targetLength: number): string {
  const base = { rollbackReason: "Rollback", safetyPolicy: { padding: "" } };
  const serialized = JSON.stringify(base);
  const paddingLength = targetLength - serialized.length;

  if (paddingLength < 0) {
    throw new Error("target rollback envelope is too small");
  }

  return JSON.stringify({
    rollbackReason: "Rollback",
    safetyPolicy: { padding: "x".repeat(paddingLength) }
  });
}

async function expectInvalidBody(promise: Promise<unknown>): Promise<void> {
  await expect(promise).rejects.toMatchObject({
    code: "invalid_request_body",
    status: 400
  });
  await expect(promise).rejects.toBeInstanceOf(WorkerAuthorizationError);
}

describe("Worker AI model config write primitives", () => {
  it("normalizes a complete model config command", async () => {
    await expect(
      aiModelConfigWriteInputFromRequest(
        jsonRequest(
          modelConfigUrl,
          modelConfigBody({
            capabilities: { textGeneration: true },
            costPolicy: { estimatedCostCents: 2.5 },
            displayName: "  Gemini 3.5 Flash  ",
            modelId: "  gemini-3.5-flash  ",
            safetyPolicy: { teacherReviewRequired: true },
            status: "approved"
          })
        )
      )
    ).resolves.toEqual({
      capabilities: { textGeneration: true },
      costPolicy: { estimatedCostCents: 2.5 },
      displayName: "Gemini 3.5 Flash",
      modality: "text",
      modelId: "gemini-3.5-flash",
      providerKey: "google",
      safetyPolicy: { teacherReviewRequired: true },
      status: "approved"
    });
  });

  it("accepts every provider, modality, and status while omitting optional fields", async () => {
    for (const providerKey of ["openai", "fal", "google"] as const) {
      for (const modality of [
        "text",
        "image",
        "video",
        "audio",
        "model3d",
        "multimodal",
        "embedding"
      ] as const) {
        for (const status of ["sandbox", "approved", "disabled"] as const) {
          await expect(
            aiModelConfigWriteInputFromRequest(
              jsonRequest(modelConfigUrl, modelConfigBody({ modality, providerKey, status }))
            )
          ).resolves.toMatchObject({ modality, providerKey, status });
        }
      }
    }

    await expect(
      aiModelConfigWriteInputFromRequest(jsonRequest(modelConfigUrl, modelConfigBody()))
    ).resolves.toEqual(modelConfigBody());
  });

  it("accepts exact model field and body envelope boundaries", async () => {
    const exactFields = modelConfigBody({
      displayName: "d".repeat(240),
      modelId: "m".repeat(240)
    });

    await expect(
      aiModelConfigWriteInputFromRequest(jsonRequest(modelConfigUrl, exactFields))
    ).resolves.toMatchObject(exactFields);
    await expect(
      aiModelConfigWriteInputFromRequest(jsonRequest(modelConfigUrl, exactEnvelopeBody(16_384)))
    ).resolves.toMatchObject({ providerKey: "google" });
  });

  it("rejects invalid model values, fields, and policy roots", async () => {
    for (const body of [
      modelConfigBody({ displayName: "" }),
      modelConfigBody({ displayName: "d".repeat(241) }),
      modelConfigBody({ modelId: "m".repeat(241) }),
      modelConfigBody({ providerKey: "anthropic" }),
      modelConfigBody({ modality: "document" }),
      modelConfigBody({ status: "active" }),
      modelConfigBody({ capabilities: [] }),
      modelConfigBody({ costPolicy: "unlimited" }),
      modelConfigBody({ unknown: true })
    ]) {
      await expectInvalidBody(
        aiModelConfigWriteInputFromRequest(jsonRequest(modelConfigUrl, body))
      );
    }
  });

  it("rejects secret-bearing model policy objects", async () => {
    for (const body of [
      modelConfigBody({ capabilities: { apiKey: "provider-secret" } }),
      modelConfigBody({ costPolicy: { nested: { authorization: "Bearer secret" } } }),
      modelConfigBody({ safetyPolicy: { webhook_secret: "provider-secret" } })
    ]) {
      await expectInvalidBody(
        aiModelConfigWriteInputFromRequest(jsonRequest(modelConfigUrl, body))
      );
    }
  });

  it("normalizes a complete model policy rollback command", async () => {
    await expect(
      aiModelConfigPolicyRollbackInputFromRequest(
        jsonRequest(rollbackUrl, {
          capabilities: { textGeneration: false },
          costPolicy: { estimatedCostCents: 1.25 },
          rollbackReason: "  Cost anomaly rollback.  ",
          rollbackTicket: "  AI-123  ",
          safetyPolicy: { teacherReviewRequired: true },
          status: "disabled"
        })
      )
    ).resolves.toEqual({
      capabilities: { textGeneration: false },
      costPolicy: { estimatedCostCents: 1.25 },
      rollbackReason: "Cost anomaly rollback.",
      rollbackTicket: "AI-123",
      safetyPolicy: { teacherReviewRequired: true },
      status: "disabled"
    });
  });

  it("accepts rollback defaults and exact field boundaries", async () => {
    await expect(
      aiModelConfigPolicyRollbackInputFromRequest(
        jsonRequest(rollbackUrl, { rollbackReason: "r".repeat(500) })
      )
    ).resolves.toEqual({
      capabilities: undefined,
      costPolicy: undefined,
      rollbackReason: "r".repeat(500),
      safetyPolicy: undefined
    });
    await expect(
      aiModelConfigPolicyRollbackInputFromRequest(
        jsonRequest(rollbackUrl, {
          rollbackReason: "Rollback",
          rollbackTicket: "t".repeat(160),
          status: "sandbox"
        })
      )
    ).resolves.toMatchObject({
      rollbackTicket: "t".repeat(160),
      status: "sandbox"
    });
    await expect(
      aiModelConfigPolicyRollbackInputFromRequest(
        jsonRequest(rollbackUrl, exactRollbackEnvelopeBody(16_384))
      )
    ).resolves.toMatchObject({ rollbackReason: "Rollback" });
  });

  it("rejects invalid rollback values and secret-bearing policies", async () => {
    for (const body of [
      { rollbackReason: "" },
      { rollbackReason: "r".repeat(501) },
      { rollbackReason: "Rollback", rollbackTicket: "t".repeat(161) },
      { rollbackReason: "Rollback", status: "active" },
      { rollbackReason: "Rollback", capabilities: [] },
      { rollbackReason: "Rollback", safetyPolicy: { clientSecret: "secret" } },
      { rollbackReason: "Rollback", tenantId: "spoofed" }
    ]) {
      await expectInvalidBody(
        aiModelConfigPolicyRollbackInputFromRequest(jsonRequest(rollbackUrl, body))
      );
    }

    for (const request of [
      jsonRequest(rollbackUrl, "{"),
      new Request(rollbackUrl, { method: "POST" }),
      new Request(rollbackUrl, {
        body: JSON.stringify({ rollbackReason: "Rollback" }),
        headers: { "Content-Type": "text/plain" },
        method: "POST"
      }),
      jsonRequest(
        rollbackUrl,
        { rollbackReason: "Rollback" },
        { "Content-Length": "16385" }
      ),
      jsonRequest(rollbackUrl, exactRollbackEnvelopeBody(16_385))
    ]) {
      await expectInvalidBody(aiModelConfigPolicyRollbackInputFromRequest(request));
    }
  });

  it("rejects malformed roots, content types, and missing bodies", async () => {
    for (const request of [
      jsonRequest(modelConfigUrl, "{"),
      jsonRequest(modelConfigUrl, "[]"),
      jsonRequest(modelConfigUrl, "null"),
      new Request(modelConfigUrl, { method: "POST" }),
      new Request(modelConfigUrl, {
        body: JSON.stringify(modelConfigBody()),
        headers: { "Content-Type": "text/plain" },
        method: "POST"
      })
    ]) {
      await expectInvalidBody(aiModelConfigWriteInputFromRequest(request));
    }
  });

  it("rejects oversized declared and actual body envelopes", async () => {
    await expectInvalidBody(
      aiModelConfigWriteInputFromRequest(
        jsonRequest(modelConfigUrl, modelConfigBody(), { "Content-Length": "16385" })
      )
    );
    await expectInvalidBody(
      aiModelConfigWriteInputFromRequest(
        jsonRequest(modelConfigUrl, exactEnvelopeBody(16_385))
      )
    );
  });
});
