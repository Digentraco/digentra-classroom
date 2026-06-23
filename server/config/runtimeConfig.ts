import type { CorsOptions } from "cors";
import {
  evaluateProductionRuntime,
  type ProductionRuntimeEnvironment
} from "./productionRuntime";

interface RuntimeConfigEnv extends ProductionRuntimeEnvironment {
  AI_DEFAULT_IMAGE_PROVIDER?: string;
  AI_DEFAULT_MEDIA_PROVIDER?: string;
  AI_DEFAULT_MODEL3D_PROVIDER?: string;
  AI_DEFAULT_MULTIMODAL_PROVIDER?: string;
  AI_DEFAULT_TEXT_PROVIDER?: string;
  AI_DEFAULT_VIDEO_PROVIDER?: string;
  ALLOW_DEMO_GENERATION?: string;
  ALLOW_ROLE_OVERRIDE?: string;
  CORS_ALLOWED_ORIGINS?: string;
  DATABASE_PRODUCT_DATABASE_NAME?: string;
  DATABASE_URL?: string;
  ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET?: string;
  ENTERPRISE_AI_OUTBOX_WEBHOOK_URL?: string;
  ENTERPRISE_AI_WORKER_ENABLED?: string;
  ENTERPRISE_AI_WORKER_TENANTS?: string;
  ENTERPRISE_METRICS_ACCESS_TOKEN?: string;
  ENTERPRISE_SESSION_TOKEN_AUDIENCE?: string;
  ENTERPRISE_SESSION_TOKEN_SECRET?: string;
  ENTERPRISE_SSO_JWKS_JSON?: string;
  ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS?: string;
  ENTERPRISE_SSO_JWT_AUDIENCE?: string;
  ENTERPRISE_SSO_JWT_ISSUER?: string;
  ENTERPRISE_SSO_JWT_PUBLIC_KEY?: string;
  ENTERPRISE_SSO_JWT_TENANT_CLAIM?: string;
  ENTERPRISE_STATE_BACKEND?: string;
  FAL_KEY?: string;
  GEMINI_API_KEY?: string;
  GOOGLE_GENERATIVE_AI_API_KEY?: string;
  OPENAI_API_KEY?: string;
  OPENAI_IMAGE_MODEL?: string;
  OPENAI_MODEL?: string;
  PORT?: string;
  RATE_LIMIT_MAX?: string;
  RATE_LIMIT_STORE?: string;
  RATE_LIMIT_WINDOW_MS?: string;
  REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS?: string;
  REQUIRE_ENTERPRISE_SESSION?: string;
  REQUIRE_ENTERPRISE_SSO_JWT?: string;
  REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM?: string;
  REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH?: string;
  REQUIRE_SIGNED_ENTERPRISE_SESSION?: string;
}

export interface RuntimeConfig {
  allowRoleOverride: boolean;
  allowedCorsOrigins: string[];
  isProduction: boolean;
  metricsAccessToken?: string;
  model: string;
  port: number;
  productionSignals: string[];
  rateLimitMax: number;
  rateLimitStore: "memory" | "postgres";
  rateLimitWindowMs: number;
  useDemoGeneration: boolean;
}

const LOCAL_WEB_PREVIEW_ORIGINS = [
  "http://localhost:8081",
  "http://127.0.0.1:8081",
  "http://localhost:8082",
  "http://127.0.0.1:8082",
  "http://localhost:19006",
  "http://127.0.0.1:19006"
];

function parseBooleanEnv(
  env: RuntimeConfigEnv,
  key: keyof RuntimeConfigEnv,
  fallback: boolean,
  errors: string[]
): boolean {
  const raw = env[key]?.trim().toLowerCase();

  if (!raw) {
    return fallback;
  }

  if (["1", "true", "yes"].includes(raw)) {
    return true;
  }

  if (["0", "false", "no"].includes(raw)) {
    return false;
  }

  errors.push(`${key} must be true or false.`);
  return fallback;
}

function parseCorsOrigins(env: RuntimeConfigEnv): string[] {
  return (env.CORS_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function normalizedEnvValue(env: RuntimeConfigEnv, key: keyof RuntimeConfigEnv): string {
  return env[key]?.trim() ?? "";
}

function hasConfiguredValue(env: RuntimeConfigEnv, key: keyof RuntimeConfigEnv): boolean {
  const value = normalizedEnvValue(env, key);
  return Boolean(value) && !isPlaceholderValue(value);
}

function listValue(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function isPlaceholderValue(value: string): boolean {
  const normalized = value.trim().toLowerCase();

  return (
    !normalized ||
    normalized === "<set>" ||
    normalized === "<secret>" ||
    normalized === "changeme" ||
    normalized === "change-me" ||
    normalized === "placeholder" ||
    normalized === "example" ||
    normalized.includes("set-in-secret-manager") ||
    /^<[^>]+>$/.test(normalized)
  );
}

function requireProductionValue(
  env: RuntimeConfigEnv,
  key: keyof RuntimeConfigEnv,
  errors: string[],
  options: { minLength?: number } = {}
): string {
  const value = normalizedEnvValue(env, key);

  if (!value) {
    errors.push(`${key} is required in production.`);
    return "";
  }

  if (isPlaceholderValue(value)) {
    errors.push(`${key} must be set from a real production secret or value.`);
    return "";
  }

  if (options.minLength && value.length < options.minLength) {
    errors.push(`${key} must be at least ${options.minLength} characters in production.`);
  }

  return value;
}

function requireProductionBoolean(
  env: RuntimeConfigEnv,
  key: keyof RuntimeConfigEnv,
  expected: boolean,
  errors: string[]
): void {
  const parsed = parseBooleanEnv(env, key, !expected, errors);

  if (parsed !== expected) {
    errors.push(`${key} must be ${expected ? "true" : "false"} in production.`);
  }
}

function allowedCorsOriginsForEnvironment(input: {
  configuredOrigins: string[];
  isProduction: boolean;
}): string[] {
  if (input.isProduction) {
    return input.configuredOrigins;
  }

  return Array.from(new Set([...input.configuredOrigins, ...LOCAL_WEB_PREVIEW_ORIGINS]));
}

function parsePort(env: RuntimeConfigEnv, errors: string[]): number {
  const port = Number(env.PORT || 8787);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push("PORT must be an integer between 1 and 65535.");
    return 8787;
  }

  return port;
}

function parsePositiveIntegerEnv(
  env: RuntimeConfigEnv,
  key: keyof RuntimeConfigEnv,
  fallback: number,
  errors: string[]
): number {
  const raw = env[key]?.trim();

  if (!raw) {
    return fallback;
  }

  const value = Number(raw);

  if (!Number.isInteger(value) || value < 1) {
    errors.push(`${key} must be a positive integer.`);
    return fallback;
  }

  return value;
}

function parseRateLimitStore(
  env: RuntimeConfigEnv,
  isProduction: boolean,
  errors: string[]
): RuntimeConfig["rateLimitStore"] {
  const raw = env.RATE_LIMIT_STORE?.trim().toLowerCase();

  if (!raw) {
    if (isProduction) {
      errors.push("RATE_LIMIT_STORE is required in production.");
    }

    return isProduction ? "postgres" : "memory";
  }

  if (raw !== "memory" && raw !== "postgres") {
    errors.push("RATE_LIMIT_STORE must be memory or postgres.");
    return isProduction ? "postgres" : "memory";
  }

  if (isProduction && raw !== "postgres") {
    errors.push("RATE_LIMIT_STORE must be postgres in production.");
  }

  return raw;
}

export function loadRuntimeConfig(env: RuntimeConfigEnv = process.env): RuntimeConfig {
  const errors: string[] = [];
  const productionRuntime = evaluateProductionRuntime(env);
  const isProduction = productionRuntime.isProduction;
  const port = parsePort(env, errors);
  const hasGenerationApiKey =
    hasConfiguredValue(env, "OPENAI_API_KEY") ||
    hasConfiguredValue(env, "GEMINI_API_KEY") ||
    hasConfiguredValue(env, "GOOGLE_GENERATIVE_AI_API_KEY") ||
    hasConfiguredValue(env, "FAL_KEY");
  const configuredCorsOrigins = parseCorsOrigins(env);
  const allowedCorsOrigins = allowedCorsOriginsForEnvironment({
    configuredOrigins: configuredCorsOrigins,
    isProduction
  });
  const allowDemoGeneration = parseBooleanEnv(
    env,
    "ALLOW_DEMO_GENERATION",
    !isProduction,
    errors
  );
  const allowRoleOverride = parseBooleanEnv(env, "ALLOW_ROLE_OVERRIDE", false, errors);
  const requireCloudflareWafRateLimits = parseBooleanEnv(
    env,
    "REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS",
    false,
    errors
  );
  const model = env.OPENAI_MODEL?.trim() || "gpt-5.4";
  const rateLimitMax = parsePositiveIntegerEnv(env, "RATE_LIMIT_MAX", 120, errors);
  const rateLimitWindowMs = parsePositiveIntegerEnv(
    env,
    "RATE_LIMIT_WINDOW_MS",
    60_000,
    errors
  );
  const rateLimitStore = parseRateLimitStore(env, isProduction, errors);
  const metricsAccessToken = hasConfiguredValue(env, "ENTERPRISE_METRICS_ACCESS_TOKEN")
    ? normalizedEnvValue(env, "ENTERPRISE_METRICS_ACCESS_TOKEN")
    : undefined;

  if (isProduction) {
    requireProductionBoolean(env, "ALLOW_DEMO_GENERATION", false, errors);
    requireProductionBoolean(env, "ALLOW_ROLE_OVERRIDE", false, errors);
    requireProductionBoolean(env, "REQUIRE_ENTERPRISE_SESSION", true, errors);
    requireProductionBoolean(env, "REQUIRE_SIGNED_ENTERPRISE_SESSION", true, errors);
    requireProductionBoolean(env, "REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH", true, errors);
    requireProductionBoolean(env, "REQUIRE_ENTERPRISE_SSO_JWT", true, errors);
    requireProductionBoolean(env, "REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM", true, errors);
    requireProductionBoolean(env, "ENTERPRISE_AI_WORKER_ENABLED", true, errors);

    if (normalizedEnvValue(env, "ENTERPRISE_STATE_BACKEND").toLowerCase() !== "postgres") {
      errors.push("ENTERPRISE_STATE_BACKEND must be postgres in production.");
    }

    requireProductionValue(env, "DATABASE_URL", errors);
    requireProductionValue(env, "DATABASE_PRODUCT_DATABASE_NAME", errors);
    requireProductionValue(env, "ENTERPRISE_SESSION_TOKEN_SECRET", errors, {
      minLength: 32
    });
    requireProductionValue(env, "ENTERPRISE_SESSION_TOKEN_AUDIENCE", errors);
    requireProductionValue(env, "ENTERPRISE_SSO_JWT_ISSUER", errors);
    requireProductionValue(env, "ENTERPRISE_SSO_JWT_AUDIENCE", errors);
    requireProductionValue(env, "ENTERPRISE_SSO_JWT_TENANT_CLAIM", errors);
    requireProductionValue(env, "GEMINI_API_KEY", errors);
    requireProductionValue(env, "OPENAI_API_KEY", errors);
    requireProductionValue(env, "OPENAI_IMAGE_MODEL", errors);
    requireProductionValue(env, "FAL_KEY", errors);
    requireProductionValue(env, "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET", errors, {
      minLength: 32
    });
    requireProductionValue(env, "ENTERPRISE_METRICS_ACCESS_TOKEN", errors, {
      minLength: 32
    });
    const aiWorkerTenants = requireProductionValue(env, "ENTERPRISE_AI_WORKER_TENANTS", errors);

    if (aiWorkerTenants && listValue(aiWorkerTenants).length === 0) {
      errors.push("ENTERPRISE_AI_WORKER_TENANTS must include at least one production tenant.");
    }

    if (
      !hasConfiguredValue(env, "ENTERPRISE_SSO_JWT_PUBLIC_KEY") &&
      !hasConfiguredValue(env, "ENTERPRISE_SSO_JWKS_JSON")
    ) {
      errors.push(
        "ENTERPRISE_SSO_JWT_PUBLIC_KEY or ENTERPRISE_SSO_JWKS_JSON is required in production."
      );
    }

    if (normalizedEnvValue(env, "AI_DEFAULT_TEXT_PROVIDER").toLowerCase() !== "google") {
      errors.push("AI_DEFAULT_TEXT_PROVIDER must be google in production.");
    }

    if (normalizedEnvValue(env, "AI_DEFAULT_IMAGE_PROVIDER").toLowerCase() !== "openai") {
      errors.push("AI_DEFAULT_IMAGE_PROVIDER must be openai in production.");
    }

    if (normalizedEnvValue(env, "AI_DEFAULT_MEDIA_PROVIDER").toLowerCase() !== "fal") {
      errors.push("AI_DEFAULT_MEDIA_PROVIDER must be fal in production.");
    }

    if (normalizedEnvValue(env, "AI_DEFAULT_VIDEO_PROVIDER").toLowerCase() !== "fal") {
      errors.push("AI_DEFAULT_VIDEO_PROVIDER must be fal in production.");
    }

    if (allowedCorsOrigins.length === 0) {
      errors.push("CORS_ALLOWED_ORIGINS is required in production.");
    }

    if (allowedCorsOrigins.includes("*")) {
      errors.push("CORS_ALLOWED_ORIGINS cannot include * in production.");
    }

    const deploymentTarget = normalizedEnvValue(env, "DEPLOYMENT_TARGET").toLowerCase();

    if (
      ["cloudflare", "cloudflare-production"].includes(deploymentTarget) &&
      !requireCloudflareWafRateLimits
    ) {
      errors.push(
        "REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS must be true for Cloudflare production."
      );
    }
  }

  if (errors.length > 0) {
    throw new Error(`Invalid server runtime configuration:\n- ${errors.join("\n- ")}`);
  }

  return {
    allowRoleOverride,
    allowedCorsOrigins,
    isProduction,
    metricsAccessToken,
    model,
    port,
    productionSignals: productionRuntime.signals,
    rateLimitMax,
    rateLimitStore,
    rateLimitWindowMs,
    useDemoGeneration: !isProduction && !hasGenerationApiKey && allowDemoGeneration
  };
}

export function createCorsOptions(config: RuntimeConfig): CorsOptions {
  if (!config.isProduction && config.allowedCorsOrigins.length === 0) {
    return {};
  }

  const allowedOrigins = new Set(config.allowedCorsOrigins);

  return {
    credentials: true,
    origin(origin, callback) {
      if (!origin) {
        callback(null, true);
        return;
      }

      callback(null, allowedOrigins.has(origin));
    }
  };
}
