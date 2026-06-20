import { describe, expect, it } from "vitest";
import { sanitizeAiProviderCredentialForResponse } from "./aiJobRepository";
import type { EnterpriseAiProviderCredential } from "../../src/features/enterprise/enterpriseAiJobs";

function credential(
  overrides: Partial<EnterpriseAiProviderCredential> = {}
): EnterpriseAiProviderCredential {
  return {
    id: "credential_unit",
    tenantId: "tenant_unit",
    providerKey: "openai",
    externalKey: "openai-q3",
    displayName: "OpenAI Vault Credential",
    status: "active",
    credentialType: "external_vault",
    secretRef: "vault://openai/prod/q3/raw-secret-path",
    secretHash: "sha256:raw-secret-hash",
    allowedModalities: ["text"],
    metadata: {
      credentialRotation: {
        rotatedAt: "2026-06-18T00:00:00.000Z",
        rotatedFromCredentialId: "credential_old",
        rotatedFromExternalKey: "openai-q2",
        rotatedToCredentialId: "credential_unit",
        rotationDueAt: "2026-09-01T00:00:00.000Z",
        rotationReason: "scheduled_rotation"
      },
      operatorSecretNote: "do-not-return"
    },
    createdAt: "2026-06-18T00:00:00.000Z",
    updatedAt: "2026-06-18T00:00:00.000Z",
    ...overrides
  };
}

describe("AI job repository response DTOs", () => {
  it("redacts provider credential secret material from response DTOs", () => {
    const sanitized = sanitizeAiProviderCredentialForResponse(credential());

    expect(sanitized.secretRef).toMatch(/^vault:configured:[a-f0-9]{12}$/);
    expect(sanitized.secretRef).not.toContain("openai/prod/q3");
    expect("secretHash" in sanitized).toBe(false);
    expect(sanitized.metadata).toEqual({
      credentialRotation: {
        rotatedAt: "2026-06-18T00:00:00.000Z",
        rotatedFromCredentialId: "credential_old",
        rotatedToCredentialId: "credential_unit",
        rotationDueAt: "2026-09-01T00:00:00.000Z",
        rotationReason: "scheduled_rotation"
      }
    });
  });
});
