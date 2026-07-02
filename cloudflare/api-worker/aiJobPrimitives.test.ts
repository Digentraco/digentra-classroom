import { describe, expect, it } from "vitest";
import {
  aiJobFromRow,
  aiJobOptionalNonNegativeInteger,
  aiJobOptionalPositiveNumber,
  aiJobStatus,
  assertAiJobSubmissionPayloadValue,
  normalizedAiJobFieldName,
  submitAiJobInputFromRequest,
  workerDefaultProviderForModality,
  type WorkerAiJobRow
} from "./aiJobPrimitives";

function jobRow(overrides: Partial<WorkerAiJobRow> = {}): WorkerAiJobRow {
  return {
    completed_at: null,
    cost_cents: null,
    created_at: "2026-06-25T10:00:00.000Z",
    error_message: null,
    external_gateway_request_id: "gateway_request_001",
    external_request_id: "provider_request_001",
    id: "job_ai_generation_001",
    input: {
      prompt: "Create a classroom worksheet"
    },
    latency_ms: null,
    metadata: {
      modality: "text",
      workflow: "resource.generate"
    },
    model_id: "gemini-3.5-flash",
    output: null,
    prompt_hash: "prompt_hash_001",
    provider_key: "google",
    requested_by_external_key: "user_teacher_001",
    status: "queued",
    tenant_external_key: "tenant_northview",
    updated_at: "2026-06-25T10:01:00.000Z",
    ...overrides
  };
}

function jsonRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
    body: JSON.stringify(body),
    headers: {
      "Content-Type": "application/json",
      ...headers
    },
    method: "POST"
  });
}

function invalidRequestError(): Error {
  return new Error("invalid_request_body");
}

describe("Worker AI job primitives", () => {
  it("projects tenant-scoped PostgreSQL AI job rows without leaking secrets", () => {
    const job = aiJobFromRow(
      jobRow({
        completed_at: "2026-06-25T10:02:00.000Z",
        cost_cents: "12.25",
        latency_ms: "1040",
        metadata: {
          modality: "image",
          workflow: "resource.generate"
        },
        output: {
          assetId: "asset_001"
        },
        provider_key: "openai",
        status: "succeeded"
      }),
      "tenant_northview",
      new Date("2026-06-25T12:00:00.000Z")
    );

    expect(job).toMatchObject({
      completedAt: "2026-06-25T10:02:00.000Z",
      costCents: 12.25,
      id: "job_ai_generation_001",
      latencyMs: 1040,
      modality: "image",
      providerKey: "openai",
      requestedByUserId: "user_teacher_001",
      status: "succeeded",
      tenantId: "tenant_northview"
    });
  });

  it("fails closed for tenant, temporal, terminal-state, secret, and numeric corruption", () => {
    const now = new Date("2026-06-25T12:00:00.000Z");

    expect(() =>
      aiJobFromRow(jobRow({ tenant_external_key: "tenant_other" }), "tenant_northview", now)
    ).toThrow("invalid_ai_job_payload");
    expect(() =>
      aiJobFromRow(jobRow({ created_at: "2026-06-25T12:06:00.000Z" }), "tenant_northview", now)
    ).toThrow("invalid_ai_job_payload");
    expect(() =>
      aiJobFromRow(jobRow({ updated_at: "2026-06-25T09:59:00.000Z" }), "tenant_northview", now)
    ).toThrow("invalid_ai_job_payload");
    expect(() =>
      aiJobFromRow(jobRow({ completed_at: null, status: "failed" }), "tenant_northview", now)
    ).toThrow("invalid_ai_job_payload");
    expect(() =>
      aiJobFromRow(
        jobRow({
          output: {
            apiKey: "sk-nope"
          }
        }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_job_payload");
    expect(() => aiJobOptionalPositiveNumber("-1")).toThrow("invalid_ai_job_payload");
    expect(() => aiJobOptionalNonNegativeInteger("-2")).toThrow("invalid_ai_job_payload");
    expect(() => aiJobStatus("paused")).toThrow("invalid_ai_job_payload");
  });

  it("parses bounded AI job submissions and preserves caller-owned errors", async () => {
    const input = await submitAiJobInputFromRequest(
      jsonRequest({
        input: {
          prompt: "Generate a worksheet"
        },
        metadata: {
          classroomId: "classroom_001"
        },
        modality: "video",
        modelId: "fal-video-model",
        priority: "low",
        startTimeoutSeconds: 120,
        webhookUrl: "https://api.digentra.example/webhooks/fal"
      }),
      invalidRequestError
    );

    expect(input).toEqual({
      input: {
        prompt: "Generate a worksheet"
      },
      metadata: {
        classroomId: "classroom_001"
      },
      modality: "video",
      modelId: "fal-video-model",
      priority: "low",
      startTimeoutSeconds: 120,
      webhookUrl: "https://api.digentra.example/webhooks/fal"
    });
    expect(workerDefaultProviderForModality(input.modality)).toBe("fal");
    expect(workerDefaultProviderForModality("image")).toBe("openai");
    expect(workerDefaultProviderForModality("text")).toBe("google");
  });

  it("rejects malformed request bodies before route, idempotency, budget, or provider work", async () => {
    await expect(
      submitAiJobInputFromRequest(
        new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
          body: "{}",
          headers: {
            "Content-Type": "text/plain"
          },
          method: "POST"
        }),
        invalidRequestError
      )
    ).rejects.toThrow("invalid_request_body");
    await expect(
      submitAiJobInputFromRequest(
        jsonRequest({
          extra: true,
          input: {},
          modality: "text",
          modelId: "gemini-3.5-flash"
        }),
        invalidRequestError
      )
    ).rejects.toThrow("invalid_request_body");
    await expect(
      submitAiJobInputFromRequest(
        jsonRequest({
          input: {
            apiKey: "raw-secret"
          },
          modality: "text",
          modelId: "gemini-3.5-flash"
        }),
        invalidRequestError
      )
    ).rejects.toThrow("invalid_request_body");
    await expect(
      submitAiJobInputFromRequest(
        jsonRequest({
          input: {
            imageBase64: "abc123"
          },
          modality: "image",
          modelId: "gpt-image-2"
        }),
        invalidRequestError
      )
    ).rejects.toThrow("invalid_request_body");
    await expect(
      submitAiJobInputFromRequest(
        jsonRequest({
          input: {
            image: "data:image/png;base64,abc123"
          },
          modality: "image",
          modelId: "gpt-image-2"
        }),
        invalidRequestError
      )
    ).rejects.toThrow("invalid_request_body");
    await expect(
      submitAiJobInputFromRequest(
        jsonRequest({
          input: {},
          modality: "text",
          modelId: "gemini-3.5-flash",
          webhookUrl: "http://api.digentra.example/webhook"
        }),
        invalidRequestError
      )
    ).rejects.toThrow("invalid_request_body");
  });

  it("bounds recursive payload inspection for cycles and breadth", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;

    expect(normalizedAiJobFieldName("imageBase64Content")).toBe("image_base64_content");
    expect(() => assertAiJobSubmissionPayloadValue(circular, invalidRequestError)).toThrow(
      "invalid_request_body"
    );
    expect(() =>
      assertAiJobSubmissionPayloadValue(
        Object.fromEntries(Array.from({ length: 201 }, (_, index) => [`field_${index}`, index])),
        invalidRequestError
      )
    ).toThrow("invalid_request_body");
  });
});
