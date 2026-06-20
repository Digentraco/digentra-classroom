import type { CorsOptions } from "cors";

interface RuntimeConfigEnv {
  ALLOW_DEMO_GENERATION?: string;
  ALLOW_ROLE_OVERRIDE?: string;
  CORS_ALLOWED_ORIGINS?: string;
  DEPLOYMENT_TARGET?: string;
  NODE_ENV?: string;
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
  PORT?: string;
  RATE_LIMIT_MAX?: string;
  RATE_LIMIT_WINDOW_MS?: string;
  REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS?: string;
}

export interface RuntimeConfig {
  allowedCorsOrigins: string[];
  isProduction: boolean;
  model: string;
  port: number;
  rateLimitMax: number;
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

export function loadRuntimeConfig(env: RuntimeConfigEnv = process.env): RuntimeConfig {
  const errors: string[] = [];
  const isProduction = env.NODE_ENV === "production";
  const port = parsePort(env, errors);
  const apiKey = env.OPENAI_API_KEY?.trim();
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

  if (isProduction) {
    if (!apiKey) {
      errors.push("OPENAI_API_KEY is required in production.");
    }

    if (allowDemoGeneration) {
      errors.push("ALLOW_DEMO_GENERATION must be false in production.");
    }

    if (allowRoleOverride) {
      errors.push("ALLOW_ROLE_OVERRIDE must be false in production.");
    }

    if (allowedCorsOrigins.length === 0) {
      errors.push("CORS_ALLOWED_ORIGINS is required in production.");
    }

    if (allowedCorsOrigins.includes("*")) {
      errors.push("CORS_ALLOWED_ORIGINS cannot include * in production.");
    }

    if (env.DEPLOYMENT_TARGET === "cloudflare" && !requireCloudflareWafRateLimits) {
      errors.push(
        "REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS must be true for Cloudflare production."
      );
    }
  }

  if (errors.length > 0) {
    throw new Error(`Invalid server runtime configuration:\n- ${errors.join("\n- ")}`);
  }

  return {
    allowedCorsOrigins,
    isProduction,
    model,
    port,
    rateLimitMax,
    rateLimitWindowMs,
    useDemoGeneration: !isProduction && !apiKey && allowDemoGeneration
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
