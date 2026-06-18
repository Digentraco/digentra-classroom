export const APP_NAME =
  process.env.EXPO_PUBLIC_APP_NAME?.trim() || "Digentra Classroom";

const isProductionBuild = process.env.NODE_ENV === "production";
const configuredApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.replace(/\/$/, "") || "";
const localWebPreviewHost =
  typeof window !== "undefined" &&
  ["127.0.0.1", "localhost", "[::1]", "::1"].includes(window.location.hostname);
const localDevelopmentApiBaseUrl =
  isProductionBuild && !localWebPreviewHost ? "" : "http://127.0.0.1:8787";

function isFrontendDevelopmentOrigin(url: string) {
  if (!url) {
    return false;
  }

  if (url.startsWith("/") && localWebPreviewHost) {
    return true;
  }

  if (isProductionBuild && !localWebPreviewHost) {
    return false;
  }

  try {
    const parsed = new URL(url);
    return localWebPreviewHost && ["8081", "8082", "19006"].includes(parsed.port);
  } catch {
    return false;
  }
}

export const API_BASE_URL =
  configuredApiBaseUrl && !isFrontendDevelopmentOrigin(configuredApiBaseUrl)
    ? configuredApiBaseUrl
    : localDevelopmentApiBaseUrl;

function publicEnterpriseIdentifier(
  key: "EXPO_PUBLIC_ENTERPRISE_ACTOR_ID" | "EXPO_PUBLIC_ENTERPRISE_TENANT_ID",
  developmentFallback: string
) {
  const configuredValue = process.env[key]?.trim();

  if (configuredValue) {
    return configuredValue;
  }

  return isProductionBuild ? "" : developmentFallback;
}

export const ENTERPRISE_TENANT_ID =
  publicEnterpriseIdentifier("EXPO_PUBLIC_ENTERPRISE_TENANT_ID", "tenant_northview");

export const ENTERPRISE_ACTOR_ID =
  publicEnterpriseIdentifier("EXPO_PUBLIC_ENTERPRISE_ACTOR_ID", "user_001");

export const ENTERPRISE_SESSION_ID =
  process.env.EXPO_PUBLIC_ENTERPRISE_SESSION_ID?.trim() || "";

export const ENTERPRISE_SSO_HANDOFF_URL =
  process.env.EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL?.trim() || "";

export const APP_VERSION = "0.1.0";
