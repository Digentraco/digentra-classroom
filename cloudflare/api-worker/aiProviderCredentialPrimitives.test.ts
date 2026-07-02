import { describe, expect, it } from "vitest";
import { sha256Hex } from "./cryptoPrimitives";
import {
  aiProviderCredentialFromRow,
  aiProviderCredentialModalities,
  aiProviderCredentialProviderKey,
  aiProviderCredentialSecretPreview,
  aiProviderCredentialStatus,
  aiProviderCredentialType,
  safeAiProviderCredentialMetadata,
  type WorkerAiProviderCredentialRow
} from "./aiProviderCredentialPrimitives";

function credentialRow(
  overrides: Partial<WorkerAiProviderCredentialRow> = {}
): WorkerAiProviderCredentialRow {
  return {
    allowed_modalities: ["text", "image", "text"],
    created_at: "2026-06-25T09:00:00.000Z",
    credential_type: "external_vault",
    disabled_at: null,
    display_name: "Google Gemini production key",
    external_key: "google_primary",
    id: "cred_001",
    last_used_at: "2026-06-25T09:05:00.000Z",
    metadata: {
      credentialRotation: {
        ignoredRawSecret: "must-not-leak",
        rotatedAt: "2026-06-25T09:10:00.000Z",
        rotatedFromCredentialId: "cred_old",
        rotatedToCredentialId: "cred_001",
        rotationDueAt: "2026-09-25T09:10:00.000Z",
        rotationReason: "scheduled_rotation"
      },
      rawProviderPayload: {
        apiKey: "must-not-leak"
      }
    },
    provider_key: "google",
    rotated_at: null,
    rotated_from_credential_id: null,
    rotation_due_at: "2026-09-25T09:10:00.000Z",
    rotation_reason: null,
    secret_ref: "vault://digentra-classroom/google/prod",
    status: "active",
    tenant_external_key: "tenant_northview",
    updated_at: "2026-06-25T09:15:00.000Z",
    ...overrides
  };
}

describe("Worker AI provider credential primitives", () => {
  it("projects PostgreSQL credential rows without exposing raw secret refs", async () => {
    const secretRef = "vault://digentra-classroom/google/prod";
    const projected = await aiProviderCredentialFromRow(
      credentialRow({
        secret_ref: secretRef
      }),
      "tenant_northview"
    );

    expect(projected).toEqual({
      allowedModalities: ["text", "image"],
      createdAt: "2026-06-25T09:00:00.000Z",
      credentialType: "external_vault",
      displayName: "Google Gemini production key",
      externalKey: "google_primary",
      id: "cred_001",
      lastUsedAt: "2026-06-25T09:05:00.000Z",
      metadata: {
        credentialRotation: {
          rotatedAt: "2026-06-25T09:10:00.000Z",
          rotatedFromCredentialId: "cred_old",
          rotatedToCredentialId: "cred_001",
          rotationDueAt: "2026-09-25T09:10:00.000Z",
          rotationReason: "scheduled_rotation"
        }
      },
      providerKey: "google",
      rotationDueAt: "2026-09-25T09:10:00.000Z",
      secretRef: `vault:configured:${(await sha256Hex(secretRef)).slice(0, 12)}`,
      status: "active",
      tenantId: "tenant_northview",
      updatedAt: "2026-06-25T09:15:00.000Z"
    });
    expect(JSON.stringify(projected)).not.toContain(secretRef);
    expect(JSON.stringify(projected)).not.toContain("must-not-leak");
  });

  it("normalizes secret preview schemes without leaking configured locations", async () => {
    await expect(aiProviderCredentialSecretPreview("GEMINI_API_KEY")).resolves.toBe(
      `env:configured:${(await sha256Hex("GEMINI_API_KEY")).slice(0, 12)}`
    );
    await expect(aiProviderCredentialSecretPreview("AWS-KMS://alias/digentra-ai")).resolves.toBe(
      `aws-kms:configured:${(await sha256Hex("AWS-KMS://alias/digentra-ai")).slice(0, 12)}`
    );
  });

  it("fails closed for tenant, lifecycle, rotation, timestamp, and field corruption", async () => {
    await expect(
      aiProviderCredentialFromRow(credentialRow(), "tenant_other")
    ).rejects.toThrow("invalid_ai_provider_credential_payload");
    await expect(
      aiProviderCredentialFromRow(
        credentialRow({
          disabled_at: null,
          status: "disabled"
        }),
        "tenant_northview"
      )
    ).rejects.toThrow("invalid_ai_provider_credential_payload");
    await expect(
      aiProviderCredentialFromRow(
        credentialRow({
          disabled_at: "2026-06-25T10:00:00.000Z",
          status: "active"
        }),
        "tenant_northview"
      )
    ).rejects.toThrow("invalid_ai_provider_credential_payload");
    await expect(
      aiProviderCredentialFromRow(
        credentialRow({
          rotated_at: null,
          rotated_from_credential_id: "cred_old",
          rotation_reason: "scheduled_rotation"
        }),
        "tenant_northview"
      )
    ).rejects.toThrow("invalid_ai_provider_credential_payload");
    await expect(
      aiProviderCredentialFromRow(
        credentialRow({
          allowed_modalities: ["text", "admin"]
        }),
        "tenant_northview"
      )
    ).rejects.toThrow("invalid_ai_provider_credential_payload");
    await expect(
      aiProviderCredentialFromRow(
        credentialRow({
          credential_type: "plaintext"
        }),
        "tenant_northview"
      )
    ).rejects.toThrow("invalid_ai_provider_credential_payload");
    await expect(
      aiProviderCredentialFromRow(
        credentialRow({
          provider_key: "unknown"
        }),
        "tenant_northview"
      )
    ).rejects.toThrow("invalid_ai_provider_credential_payload");
    await expect(
      aiProviderCredentialFromRow(
        credentialRow({
          created_at: "not-a-date"
        }),
        "tenant_northview"
      )
    ).rejects.toThrow("invalid_ai_provider_credential_payload");
  });

  it("validates provider keys, statuses, types, modalities, and safe metadata directly", () => {
    expect(aiProviderCredentialProviderKey("fal")).toBe("fal");
    expect(() => aiProviderCredentialProviderKey("anthropic")).toThrow(
      "invalid_ai_provider_credential_payload"
    );
    expect(aiProviderCredentialStatus("rotating")).toBe("rotating");
    expect(() => aiProviderCredentialStatus("deleted")).toThrow(
      "invalid_ai_provider_credential_payload"
    );
    expect(aiProviderCredentialType("encrypted_secret")).toBe("encrypted_secret");
    expect(() => aiProviderCredentialType("plain")).toThrow(
      "invalid_ai_provider_credential_payload"
    );
    expect(aiProviderCredentialModalities(["video", "video", "model3d"])).toEqual([
      "video",
      "model3d"
    ]);
    expect(() => aiProviderCredentialModalities("video")).toThrow(
      "invalid_ai_provider_credential_payload"
    );
    expect(safeAiProviderCredentialMetadata({
      apiKey: "raw",
      credentialRotation: {
        rotatedToCredentialId: "cred_new",
        rotationReason: "manual"
      }
    })).toEqual({
      credentialRotation: {
        rotatedAt: undefined,
        rotatedFromCredentialId: undefined,
        rotatedToCredentialId: "cred_new",
        rotationDueAt: undefined,
        rotationReason: "manual"
      }
    });
    expect(() => safeAiProviderCredentialMetadata(null)).toThrow(
      "invalid_ai_provider_credential_payload"
    );
  });
});
