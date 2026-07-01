export const APP_NAME =
  process.env.EXPO_PUBLIC_APP_NAME?.trim() || "Digentra Classroom";

const productionBuildSignals = [
  process.env.APP_ENV,
  process.env.EXPO_PUBLIC_APP_ENV,
  process.env.EAS_BUILD_PROFILE,
  process.env.MOBILE_RELEASE_CHANNEL,
  process.env.NODE_ENV
]
  .map((value) => value?.trim().toLowerCase())
  .filter(Boolean);
const isProductionBuild = productionBuildSignals.includes("production");
export const IS_ENTERPRISE_PRODUCTION_BUILD = isProductionBuild;
type EnterpriseMobileAppVariant = "development" | "preview" | "production";

const enterpriseSessionKeychainServiceByVariant: Record<
  EnterpriseMobileAppVariant,
  string
> = {
  development: "digentra.enterprise.session.development.v1",
  preview: "digentra.enterprise.session.preview.v1",
  production: "digentra.enterprise.session.production.v1"
};

function normalizeEnterpriseMobileAppVariant(
  value: string | undefined
): EnterpriseMobileAppVariant | "" {
  const normalizedValue = value?.trim().toLowerCase() ?? "";

  if (normalizedValue === "production") {
    return "production";
  }

  if (["preview", "staging"].includes(normalizedValue)) {
    return "preview";
  }

  if (["development", "dev", "test"].includes(normalizedValue)) {
    return "development";
  }

  return "";
}

function resolveEnterpriseMobileAppVariant(): EnterpriseMobileAppVariant {
  const variant =
    normalizeEnterpriseMobileAppVariant(process.env.EXPO_PUBLIC_MOBILE_APP_VARIANT) ||
    normalizeEnterpriseMobileAppVariant(process.env.EAS_BUILD_PROFILE) ||
    normalizeEnterpriseMobileAppVariant(process.env.APP_ENV) ||
    (isProductionBuild ? "production" : "development");

  if (isProductionBuild && variant !== "production") {
    throw new Error(
      "Enterprise production mobile build must use the production mobile app variant."
    );
  }

  return variant;
}

export const ENTERPRISE_MOBILE_APP_VARIANT = resolveEnterpriseMobileAppVariant();

function normalizeEnterpriseSessionKeychainService(value: string | undefined) {
  const expectedService =
    enterpriseSessionKeychainServiceByVariant[ENTERPRISE_MOBILE_APP_VARIANT];
  const normalizedValue = value?.trim() || expectedService;

  if (
    !/^digentra\.enterprise\.session\.(development|preview|production)\.v1$/.test(
      normalizedValue
    )
  ) {
    throw new Error("Enterprise session keychain service must use the approved Digentra namespace.");
  }

  if (normalizedValue !== expectedService) {
    throw new Error(
      "Enterprise session keychain service must match the active mobile app variant."
    );
  }

  return normalizedValue;
}

export const ENTERPRISE_SESSION_KEYCHAIN_SERVICE =
  normalizeEnterpriseSessionKeychainService(
    process.env.EXPO_PUBLIC_ENTERPRISE_SESSION_KEYCHAIN_SERVICE
  );
const browserLocation = typeof window !== "undefined" ? window.location : undefined;
const localWebPreviewHost = Boolean(
  browserLocation &&
  ["127.0.0.1", "localhost", "[::1]", "::1"].includes(browserLocation.hostname)
);
const localDevelopmentApiBaseUrl = isProductionBuild ? "" : "http://127.0.0.1:8787";

declare global {
  interface Window {
    __DIGENTRA_RUNTIME_API_BASE_URL?: string;
  }
}

function localRuntimeApiBaseUrlOverride() {
  if (isProductionBuild || !localWebPreviewHost) {
    return "";
  }

  const value =
    window.__DIGENTRA_RUNTIME_API_BASE_URL?.trim() ||
    (browserLocation?.search
      ? new URLSearchParams(browserLocation.search).get("apiBaseUrl")?.trim()
      : "");

  if (!value) {
    return "";
  }

  try {
    const parsed = new URL(value);
    const localApiHost = ["127.0.0.1", "localhost", "[::1]", "::1"].includes(parsed.hostname);

    if (!localApiHost || !["http:", "https:"].includes(parsed.protocol)) {
      return "";
    }

    return parsed.toString().replace(/\/$/, "");
  } catch {
    return "";
  }
}

const configuredApiBaseUrl =
  localRuntimeApiBaseUrlOverride() ||
  normalizeConfiguredApiBaseUrl(process.env.EXPO_PUBLIC_API_BASE_URL) ||
  "";

function isLocalApiHostname(hostname: string) {
  const normalizedHostname = hostname.toLowerCase();

  return (
    ["0.0.0.0", "127.0.0.1", "localhost", "[::1]", "::1"].includes(normalizedHostname) ||
    /^127\./.test(normalizedHostname) ||
    /^10\./.test(normalizedHostname) ||
    /^192\.168\./.test(normalizedHostname) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(normalizedHostname) ||
    /^169\.254\./.test(normalizedHostname) ||
    normalizedHostname.endsWith(".localhost") ||
    normalizedHostname.endsWith(".local") ||
    normalizedHostname.endsWith(".internal") ||
    normalizedHostname.endsWith(".lan")
  );
}

function hasNonProductionHostnameSignal(hostname: string) {
  return /(^|[.-])(dev|demo|local|preview|sandbox|stage|staging)([.-]|$)/i.test(hostname);
}

function isDemoOrReservedHostname(hostname: string) {
  const normalizedHostname = hostname.toLowerCase();

  return (
    normalizedHostname.endsWith(".example") ||
    normalizedHostname.endsWith(".invalid") ||
    normalizedHostname.endsWith(".test")
  );
}

function assertProductionApiBaseUrl(value: string) {
  const production_api_base_url_must_not_use_local_or_demo_origin =
    "production_api_base_url_must_not_use_local_or_demo_origin";

  if (!value) {
    throw new Error(
      "Enterprise production API base URL is required; set EXPO_PUBLIC_API_BASE_URL to the production HTTPS API origin."
    );
  }

  let parsed: URL;

  try {
    parsed = new URL(value);
  } catch {
    throw new Error("Enterprise production API base URL is invalid.");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Enterprise production API base URL must use HTTPS.");
  }

  if (parsed.username || parsed.password) {
    throw new Error("Enterprise production API base URL must not contain credentials.");
  }

  if (parsed.search || parsed.hash) {
    throw new Error("Enterprise production API base URL must not contain query strings or fragments.");
  }

  if (
    isLocalApiHostname(parsed.hostname) ||
    isDemoOrReservedHostname(parsed.hostname) ||
    hasNonProductionHostnameSignal(parsed.hostname)
  ) {
    throw new Error(
      `Enterprise production API base URL violates ${production_api_base_url_must_not_use_local_or_demo_origin}.`
    );
  }
}

function assertProductionSsoHandoffUrl(value: string) {
  const production_sso_handoff_url_must_not_use_local_or_demo_origin =
    "production_sso_handoff_url_must_not_use_local_or_demo_origin";

  if (!value) {
    throw new Error(
      "Enterprise production SSO handoff URL is required; set EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL to the production IdP handoff origin."
    );
  }

  let parsed: URL;

  try {
    parsed = new URL(value);
  } catch {
    throw new Error("Enterprise production SSO handoff URL is invalid.");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Enterprise production SSO handoff URL must use HTTPS.");
  }

  if (parsed.username || parsed.password) {
    throw new Error("Enterprise production SSO handoff URL must not contain credentials.");
  }

  if (parsed.search || parsed.hash) {
    throw new Error("Enterprise production SSO handoff URL must not contain query strings or fragments.");
  }

  if (
    isLocalApiHostname(parsed.hostname) ||
    isDemoOrReservedHostname(parsed.hostname) ||
    hasNonProductionHostnameSignal(parsed.hostname)
  ) {
    throw new Error(
      `Enterprise production SSO handoff URL violates ${production_sso_handoff_url_must_not_use_local_or_demo_origin}.`
    );
  }
}

function normalizeConfiguredApiBaseUrl(value: string | undefined) {
  const normalizedValue = value?.trim().replace(/\/$/, "") || "";

  if (isProductionBuild) {
    assertProductionApiBaseUrl(normalizedValue);
    return normalizedValue;
  }

  if (!normalizedValue) {
    return "";
  }

  return normalizedValue;
}

function normalizeConfiguredSsoHandoffUrl(value: string | undefined) {
  const normalizedValue = value?.trim().replace(/\/$/, "") || "";

  if (isProductionBuild) {
    assertProductionSsoHandoffUrl(normalizedValue);
    return normalizedValue;
  }

  return normalizedValue;
}

function normalizeConfiguredClerkPublishableKey(value: string | undefined) {
  const normalizedValue = value?.trim() || "";

  if (isProductionBuild && !/^pk_live_[^\s"']{16,}$/.test(normalizedValue)) {
    throw new Error(
      "Enterprise production Clerk publishable key is required; set EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY to the live Clerk publishable key for Digentra Classroom."
    );
  }

  return normalizedValue;
}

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
  normalizeConfiguredSsoHandoffUrl(process.env.EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL);

export const CLERK_PUBLISHABLE_KEY =
  normalizeConfiguredClerkPublishableKey(process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY);

export const CLERK_SESSION_JWT_TEMPLATE = "digentra-classroom-api";

export const APP_VERSION = "0.1.0";
