import type { RuntimeConfig } from "../config/runtimeConfig";
import type { ReadinessCheck } from "./readinessResponse";

type RuntimeReadinessEnv = NodeJS.ProcessEnv;

function normalized(value: string | undefined): string {
  return value?.trim() ?? "";
}

function configured(value: string | undefined, minLength = 1): boolean {
  const trimmed = normalized(value);
  const lower = trimmed.toLowerCase();

  return (
    trimmed.length >= minLength &&
    lower !== "<set>" &&
    lower !== "<secret>" &&
    lower !== "changeme" &&
    lower !== "change-me" &&
    lower !== "placeholder" &&
    !lower.includes("set-in-secret-manager") &&
    !/^<[^>]+>$/.test(lower)
  );
}

function boolEnabled(value: string | undefined): boolean {
  return ["1", "true", "yes", "enabled", "required"].includes(
    normalized(value).toLowerCase()
  );
}

function positiveInteger(value: string | undefined): boolean {
  const parsed = Number(normalized(value));
  return Number.isInteger(parsed) && parsed > 0;
}

function list(value: string | undefined): string[] {
  return normalized(value)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function isHttpsUrl(value: string | undefined): boolean {
  try {
    const url = new URL(normalized(value));
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

function check(input: {
  details?: Record<string, unknown>;
  name: string;
  pass: boolean;
  required: boolean;
}): ReadinessCheck {
  return {
    details: input.details,
    name: input.name,
    required: input.required,
    status: input.required ? (input.pass ? "pass" : "fail") : "skip"
  };
}

function productionRequired(config: RuntimeConfig): boolean {
  return config.isProduction;
}

export function buildEnterpriseRuntimeReadinessChecks(
  config: RuntimeConfig,
  env: RuntimeReadinessEnv = process.env
): ReadinessCheck[] {
  const required = productionRequired(config);
  const aiWorkerTenants = list(env.ENTERPRISE_AI_WORKER_TENANTS);
  const allowedHosts = list(env.ENTERPRISE_INTEGRATION_ALLOWED_HOSTS);
  const hasSsoKeyMaterial =
    configured(env.ENTERPRISE_SSO_JWT_PUBLIC_KEY) || configured(env.ENTERPRISE_SSO_JWKS_JSON);

  return [
    check({
      details: {
        audienceConfigured: configured(env.ENTERPRISE_SESSION_TOKEN_AUDIENCE),
        postgresSessionAuthorityRequired: boolEnabled(
          env.REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH
        ),
        sessionSecretConfigured: configured(env.ENTERPRISE_SESSION_TOKEN_SECRET, 32),
        signedSessionRequired: boolEnabled(env.REQUIRE_SIGNED_ENTERPRISE_SESSION)
      },
      name: "auth-session-authority",
      pass:
        boolEnabled(env.REQUIRE_ENTERPRISE_SESSION) &&
        boolEnabled(env.REQUIRE_SIGNED_ENTERPRISE_SESSION) &&
        boolEnabled(env.REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH) &&
        normalized(env.ENTERPRISE_STATE_BACKEND).toLowerCase() === "postgres" &&
        configured(env.ENTERPRISE_SESSION_TOKEN_SECRET, 32) &&
        configured(env.ENTERPRISE_SESSION_TOKEN_AUDIENCE),
      required
    }),
    check({
      details: {
        audienceConfigured: configured(env.ENTERPRISE_SSO_JWT_AUDIENCE),
        issuerHttps: isHttpsUrl(env.ENTERPRISE_SSO_JWT_ISSUER),
        keyMaterialConfigured: hasSsoKeyMaterial,
        tenantClaimConfigured: configured(env.ENTERPRISE_SSO_JWT_TENANT_CLAIM),
        tenantClaimRequired: boolEnabled(env.REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM)
      },
      name: "sso-jwt-authority",
      pass:
        boolEnabled(env.REQUIRE_ENTERPRISE_SSO_JWT) &&
        boolEnabled(env.REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM) &&
        isHttpsUrl(env.ENTERPRISE_SSO_JWT_ISSUER) &&
        configured(env.ENTERPRISE_SSO_JWT_AUDIENCE) &&
        configured(env.ENTERPRISE_SSO_JWT_TENANT_CLAIM) &&
        hasSsoKeyMaterial,
      required
    }),
    check({
      details: {
        falConfigured: configured(env.FAL_KEY),
        geminiConfigured: configured(env.GEMINI_API_KEY) || configured(env.GOOGLE_GENERATIVE_AI_API_KEY),
        imageModelConfigured: configured(env.OPENAI_IMAGE_MODEL),
        openaiConfigured: configured(env.OPENAI_API_KEY),
        providers: {
          image: normalized(env.AI_DEFAULT_IMAGE_PROVIDER).toLowerCase(),
          media: normalized(env.AI_DEFAULT_MEDIA_PROVIDER).toLowerCase(),
          text: normalized(env.AI_DEFAULT_TEXT_PROVIDER).toLowerCase(),
          video: normalized(env.AI_DEFAULT_VIDEO_PROVIDER).toLowerCase()
        },
        textModelConfigured: configured(env.GEMINI_TEXT_MODEL)
      },
      name: "ai-provider-runtime",
      pass:
        normalized(env.AI_DEFAULT_TEXT_PROVIDER).toLowerCase() === "google" &&
        normalized(env.AI_DEFAULT_IMAGE_PROVIDER).toLowerCase() === "openai" &&
        normalized(env.AI_DEFAULT_MEDIA_PROVIDER).toLowerCase() === "fal" &&
        normalized(env.AI_DEFAULT_VIDEO_PROVIDER).toLowerCase() === "fal" &&
        configured(env.GEMINI_TEXT_MODEL) &&
        (configured(env.GEMINI_API_KEY) || configured(env.GOOGLE_GENERATIVE_AI_API_KEY)) &&
        configured(env.OPENAI_API_KEY) &&
        configured(env.OPENAI_IMAGE_MODEL) &&
        configured(env.FAL_KEY),
      required
    }),
    check({
      details: {
        allowedHostCount: allowedHosts.length,
        secretConfigured: configured(env.ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET, 32),
        webhookHttps: isHttpsUrl(env.ENTERPRISE_AI_OUTBOX_WEBHOOK_URL)
      },
      name: "ai-outbox-runtime",
      pass:
        isHttpsUrl(env.ENTERPRISE_AI_OUTBOX_WEBHOOK_URL) &&
        configured(env.ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET, 32) &&
        allowedHosts.length > 0,
      required
    }),
    check({
      details: {
        pollProviderJobs: boolEnabled(env.ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS),
        staleSecondsConfigured: positiveInteger(env.ENTERPRISE_AI_WORKER_POLL_STALE_SECONDS),
        tenantCount: aiWorkerTenants.length
      },
      name: "ai-worker-runtime",
      pass:
        boolEnabled(env.ENTERPRISE_AI_WORKER_ENABLED) &&
        boolEnabled(env.ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS) &&
        positiveInteger(env.ENTERPRISE_AI_WORKER_POLL_STALE_SECONDS) &&
        aiWorkerTenants.length > 0,
      required
    }),
    check({
      details: {
        accessTokenConfigured: configured(config.metricsAccessToken, 32)
      },
      name: "metrics-access",
      pass: configured(config.metricsAccessToken, 32),
      required
    })
  ];
}
