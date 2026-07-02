import { describe, expect, it } from "vitest";
import {
  aiModelConfigFromRow,
  aiModelConfigModality,
  aiModelConfigPolicyObject,
  aiModelConfigProviderKey,
  aiModelConfigStatus,
  type WorkerAiModelConfigRow
} from "./aiModelConfigPrimitives";

function modelConfigRow(
  overrides: Partial<WorkerAiModelConfigRow> = {}
): WorkerAiModelConfigRow {
  return {
    capabilities: {
      textGeneration: true
    },
    cost_policy: {
      estimatedCostCents: "2.5000",
      tenantMonthlyBudgetCents: "250000.0000"
    },
    created_at: "2026-06-25T08:00:00.000Z",
    display_name: "Gemini 3.5 Flash",
    id: "model_config_google_gemini_35_flash",
    modality: "text",
    model_id: "gemini-3.5-flash",
    provider_key: "google",
    safety_policy: {
      requireHumanReviewForHighRisk: true
    },
    status: "approved",
    tenant_external_key: "tenant_northview",
    updated_at: "2026-06-25T09:00:00.000Z",
    ...overrides
  };
}

describe("Worker AI model config primitives", () => {
  it("projects tenant-scoped PostgreSQL model config rows", () => {
    expect(aiModelConfigFromRow(modelConfigRow(), "tenant_northview")).toEqual({
      capabilities: {
        textGeneration: true
      },
      costPolicy: {
        estimatedCostCents: "2.5000",
        tenantMonthlyBudgetCents: "250000.0000"
      },
      createdAt: "2026-06-25T08:00:00.000Z",
      displayName: "Gemini 3.5 Flash",
      id: "model_config_google_gemini_35_flash",
      modality: "text",
      modelId: "gemini-3.5-flash",
      providerKey: "google",
      safetyPolicy: {
        requireHumanReviewForHighRisk: true
      },
      status: "approved",
      tenantId: "tenant_northview",
      updatedAt: "2026-06-25T09:00:00.000Z"
    });
  });

  it("allows global fallback rows without inventing tenant authority", () => {
    expect(aiModelConfigFromRow(
      modelConfigRow({
        id: "model_config_global_google_text",
        status: "sandbox",
        tenant_external_key: null
      }),
      "tenant_northview"
    )).toMatchObject({
      id: "model_config_global_google_text",
      status: "sandbox"
    });
    expect(aiModelConfigFromRow(
      modelConfigRow({
        tenant_external_key: null
      }),
      "tenant_northview"
    ).tenantId).toBeUndefined();
  });

  it("fails closed for cross-tenant, missing, malformed, and corrupt row fields", () => {
    expect(() =>
      aiModelConfigFromRow(
        modelConfigRow({
          tenant_external_key: "tenant_other"
        }),
        "tenant_northview"
      )
    ).toThrow("invalid_ai_model_config_payload");
    expect(() =>
      aiModelConfigFromRow(
        modelConfigRow({
          id: ""
        }),
        "tenant_northview"
      )
    ).toThrow("invalid_ai_model_config_payload");
    expect(() =>
      aiModelConfigFromRow(
        modelConfigRow({
          created_at: "not-a-date"
        }),
        "tenant_northview"
      )
    ).toThrow("invalid_ai_model_config_payload");
    expect(() =>
      aiModelConfigFromRow(
        modelConfigRow({
          provider_key: "anthropic"
        }),
        "tenant_northview"
      )
    ).toThrow("invalid_ai_model_config_payload");
    expect(() =>
      aiModelConfigFromRow(
        modelConfigRow({
          modality: "admin"
        }),
        "tenant_northview"
      )
    ).toThrow("invalid_ai_model_config_payload");
    expect(() =>
      aiModelConfigFromRow(
        modelConfigRow({
          status: "deleted"
        }),
        "tenant_northview"
      )
    ).toThrow("invalid_ai_model_config_payload");
    expect(() =>
      aiModelConfigFromRow(
        modelConfigRow({
          cost_policy: null
        }),
        "tenant_northview"
      )
    ).toThrow("invalid_ai_model_config_payload");
  });

  it("validates provider, modality, status, and policy objects directly", () => {
    expect(aiModelConfigProviderKey("fal")).toBe("fal");
    expect(() => aiModelConfigProviderKey("anthropic")).toThrow(
      "invalid_ai_model_config_payload"
    );
    expect(aiModelConfigModality("model3d")).toBe("model3d");
    expect(() => aiModelConfigModality("admin")).toThrow(
      "invalid_ai_model_config_payload"
    );
    expect(aiModelConfigStatus("disabled")).toBe("disabled");
    expect(() => aiModelConfigStatus("deleted")).toThrow(
      "invalid_ai_model_config_payload"
    );
    expect(aiModelConfigPolicyObject({ classroom: true })).toEqual({
      classroom: true
    });
    expect(() => aiModelConfigPolicyObject(null)).toThrow(
      "invalid_ai_model_config_payload"
    );
  });
});
