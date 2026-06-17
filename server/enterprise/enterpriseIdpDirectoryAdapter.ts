import { createHash } from "crypto";
import type { IdentityProviderDirectoryAdapter } from "../../src/features/enterprise/types";

export function identityProviderDirectoryAdapterFromName(
  providerName: string
): IdentityProviderDirectoryAdapter {
  const normalized = providerName.toLowerCase();

  if (normalized.includes("google")) {
    return "google_workspace";
  }

  if (
    normalized.includes("entra") ||
    normalized.includes("azure") ||
    normalized.includes("microsoft")
  ) {
    return "microsoft_entra";
  }

  if (normalized.includes("okta")) {
    return "okta_scim";
  }

  return "generic_scim";
}

export function hashWebhookSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

export function webhookSecretPreview(secret: string): string {
  const trimmed = secret.trim();

  return trimmed.length <= 8
    ? "*".repeat(Math.max(trimmed.length, 4))
    : `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}
