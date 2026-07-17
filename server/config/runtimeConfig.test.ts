import { describe, expect, it } from "vitest";
import {
  createCorsOptions,
  loadRuntimeConfig
} from "./runtimeConfig";

function productionEnv(overrides: Record<string, string> = {}) {
  return {
    AI_DEFAULT_IMAGE_PROVIDER: "openai",
    AI_DEFAULT_MEDIA_PROVIDER: "fal",
    AI_DEFAULT_MODEL3D_PROVIDER: "fal",
    AI_DEFAULT_MULTIMODAL_PROVIDER: "fal",
    AI_DEFAULT_TEXT_PROVIDER: "google",
    AI_DEFAULT_VIDEO_PROVIDER: "fal",
    ALLOW_DEMO_GENERATION: "false",
    ALLOW_ROLE_OVERRIDE: "false",
    CLERK_JWKS_URL: "https://clerk.classroom.digentra.co/.well-known/jwks.json",
    CLERK_JWT_AUDIENCE: "digentra-classroom-api",
    CLERK_JWT_ISSUER: "https://clerk.classroom.digentra.co",
    CLERK_SECRET_KEY: "sk_live_clerk_secret_1234567890",
    CLERK_WEBHOOK_SECRET: "whsec_clerk_webhook_1234567890",
    CORS_ALLOWED_ORIGINS: "https://school.example",
    DATABASE_PRODUCT_DATABASE_NAME: "digentra_classroom",
    DATABASE_URL: "postgres://digentra_app:secret@db.example/digentra_classroom",
    ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET: "outbox_secret_12345678901234567890",
    ENTERPRISE_AI_OUTBOX_WEBHOOK_URL: "https://webhooks.digentra.example/ai-outbox",
    ENTERPRISE_AI_WORKER_ENABLED: "true",
    ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS: "true",
    ENTERPRISE_AI_WORKER_POLL_STALE_SECONDS: "60",
    ENTERPRISE_AI_WORKER_TENANTS: "tenant_northview",
    ENTERPRISE_AUTH_PROVIDER: "clerk",
    ENTERPRISE_INTEGRATION_ALLOWED_HOSTS: "webhooks.digentra.example",
    ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY: "invitation_recovery_key_12345678901234567890",
    ENTERPRISE_METRICS_ACCESS_TOKEN: "metrics_token_12345678901234567890",
    ENTERPRISE_SESSION_TOKEN_AUDIENCE: "digentra-classroom-api",
    ENTERPRISE_SESSION_TOKEN_SECRET: "session_secret_12345678901234567890",
    ENTERPRISE_SSO_JWT_AUDIENCE: "digentra-classroom-api",
    ENTERPRISE_SSO_JWT_ISSUER: "https://idp.school.example",
    ENTERPRISE_SSO_JWT_PUBLIC_KEY: "-----BEGIN PUBLIC KEY-----test-----END PUBLIC KEY-----",
    ENTERPRISE_SSO_JWT_TENANT_CLAIM: "digentra_tenant_id",
    ENTERPRISE_STATE_BACKEND: "postgres",
    FAL_KEY: "fal_key_1234567890",
    GEMINI_API_KEY: "gemini_key_1234567890",
    GEMINI_TEXT_MODEL: "gemini-3.5-flash",
    NODE_ENV: "production",
    OPENAI_API_KEY: "openai_key_1234567890",
    OPENAI_IMAGE_MODEL: "gpt-image-2",
    RATE_LIMIT_STORE: "postgres",
    REQUIRE_ENTERPRISE_SESSION: "true",
    REQUIRE_ENTERPRISE_SSO_JWT: "true",
    REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM: "true",
    REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH: "true",
    REQUIRE_SIGNED_ENTERPRISE_SESSION: "true",
    ...overrides
  };
}

function evaluateCorsOrigin(origin: string | undefined, allowedOrigins: string[]) {
  const options = createCorsOptions({
    allowRoleOverride: false,
    allowedCorsOrigins: allowedOrigins,
    isProduction: false,
    model: "gpt-5.4",
    port: 8787,
    productionSignals: [],
    rateLimitMax: 120,
    rateLimitStore: "memory",
    rateLimitWindowMs: 60_000,
    useDemoGeneration: true
  });

  return new Promise<unknown>((resolve, reject) => {
    if (typeof options.origin !== "function") {
      resolve(options.origin);
      return;
    }

    options.origin(origin, (error, allowed) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(allowed);
    });
  });
}

describe("runtime config", () => {
  it("adds Expo local preview origins to non-production CORS allowlists", () => {
    const config = loadRuntimeConfig({
      CORS_ALLOWED_ORIGINS: "http://localhost:8081",
      NODE_ENV: "development"
    });

    expect(config.allowedCorsOrigins).toEqual(
      expect.arrayContaining([
        "http://localhost:8081",
        "http://127.0.0.1:8081",
        "http://localhost:8082",
        "http://127.0.0.1:8082",
        "http://localhost:19006",
        "http://127.0.0.1:19006"
      ])
    );
  });

  it("keeps production CORS explicit and rejects wildcard origins", () => {
    expect(() =>
      loadRuntimeConfig(productionEnv({
        CORS_ALLOWED_ORIGINS: "*",
      }))
    ).toThrow("CORS_ALLOWED_ORIGINS cannot include * in production.");

    const config = loadRuntimeConfig(productionEnv());

    expect(config.allowedCorsOrigins).toEqual(["https://school.example"]);
  });

  it("requires Cloudflare WAF/rate-limit evidence for Cloudflare production", () => {
    expect(() =>
      loadRuntimeConfig(productionEnv({
        DEPLOYMENT_TARGET: "cloudflare",
        REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS: "false"
      }))
    ).toThrow("REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS must be true for Cloudflare production.");

    expect(() =>
      loadRuntimeConfig(productionEnv({
        DEPLOYMENT_TARGET: "cloudflare-production",
        REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS: "false"
      }))
    ).toThrow("REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS must be true for Cloudflare production.");

    expect(() =>
      loadRuntimeConfig(productionEnv({
        DEPLOYMENT_TARGET: "cloudflare-production",
        REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS: "true"
      }))
    ).not.toThrow();
  });

  it("treats NODE_ENV-only production as strict enterprise production", () => {
    expect(() =>
      loadRuntimeConfig(productionEnv({
        ENTERPRISE_STATE_BACKEND: "file"
      }))
    ).toThrow("ENTERPRISE_STATE_BACKEND must be postgres in production.");
  });

  it("rejects placeholder and weak production secrets", () => {
    expect(() =>
      loadRuntimeConfig(productionEnv({
        ENTERPRISE_SESSION_TOKEN_SECRET: "<set-in-secret-manager>",
        GEMINI_API_KEY: "<set-in-secret-manager>"
      }))
    ).toThrow("ENTERPRISE_SESSION_TOKEN_SECRET must be set from a real production secret");

    expect(() =>
      loadRuntimeConfig(productionEnv({
        ENTERPRISE_SESSION_TOKEN_SECRET: "short"
      }))
    ).toThrow("ENTERPRISE_SESSION_TOKEN_SECRET must be at least 32 characters");

    expect(() =>
      loadRuntimeConfig(productionEnv({
        ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY: ""
      }))
    ).toThrow("ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY is required in production");
  });

  it("requires the production AI worker and explicit tenant scope", () => {
    expect(() =>
      loadRuntimeConfig(productionEnv({
        ENTERPRISE_AI_WORKER_ENABLED: "false"
      }))
    ).toThrow("ENTERPRISE_AI_WORKER_ENABLED must be true in production.");

    expect(() =>
      loadRuntimeConfig(productionEnv({
        ENTERPRISE_AI_WORKER_TENANTS: ""
      }))
    ).toThrow("ENTERPRISE_AI_WORKER_TENANTS is required in production.");
  });

  it("requires the centralized production AI provider and outbox posture", () => {
    expect(() =>
      loadRuntimeConfig(productionEnv({
        GEMINI_TEXT_MODEL: "",
        OPENAI_IMAGE_MODEL: "gpt-image-1"
      }))
    ).toThrow("GEMINI_TEXT_MODEL must be gemini-3.5-flash in production.");

    expect(() =>
      loadRuntimeConfig(productionEnv({
        ENTERPRISE_AI_OUTBOX_WEBHOOK_URL: "http://webhooks.digentra.example/ai-outbox",
        ENTERPRISE_INTEGRATION_ALLOWED_HOSTS: ""
      }))
    ).toThrow("ENTERPRISE_AI_OUTBOX_WEBHOOK_URL must be an HTTPS URL in production.");

    expect(() =>
      loadRuntimeConfig(productionEnv({
        AI_DEFAULT_MODEL3D_PROVIDER: "openai",
        AI_DEFAULT_MULTIMODAL_PROVIDER: "google"
      }))
    ).toThrow("AI_DEFAULT_MODEL3D_PROVIDER must be fal in production.");
  });

  it("requires protected production metrics access", () => {
    expect(() =>
      loadRuntimeConfig(productionEnv({
        ENTERPRISE_METRICS_ACCESS_TOKEN: ""
      }))
    ).toThrow("ENTERPRISE_METRICS_ACCESS_TOKEN is required in production.");

    expect(() =>
      loadRuntimeConfig(productionEnv({
        ENTERPRISE_METRICS_ACCESS_TOKEN: "short"
      }))
    ).toThrow("ENTERPRISE_METRICS_ACCESS_TOKEN must be at least 32 characters");

    expect(loadRuntimeConfig(productionEnv()).metricsAccessToken).toBe(
      "metrics_token_12345678901234567890"
    );
  });

  it("requires PostgreSQL-backed rate limit counters in production", () => {
    expect(() =>
      loadRuntimeConfig(productionEnv({
        RATE_LIMIT_STORE: ""
      }))
    ).toThrow("RATE_LIMIT_STORE is required in production.");

    expect(() =>
      loadRuntimeConfig(productionEnv({
        RATE_LIMIT_STORE: "memory"
      }))
    ).toThrow("RATE_LIMIT_STORE must be postgres in production.");

    expect(loadRuntimeConfig(productionEnv()).rateLimitStore).toBe("postgres");
  });

  it("allows configured local preview origin and rejects unknown origins", async () => {
    await expect(
      evaluateCorsOrigin("http://127.0.0.1:8082", ["http://127.0.0.1:8082"])
    ).resolves.toBe(true);
    await expect(
      evaluateCorsOrigin("https://untrusted.example", ["http://127.0.0.1:8082"])
    ).resolves.toBe(false);
  });

  it("enables credentialed CORS for enterprise browser sessions", () => {
    const options = createCorsOptions({
      allowRoleOverride: false,
      allowedCorsOrigins: ["https://school.example"],
      isProduction: true,
      model: "gpt-5.4",
      port: 8787,
      productionSignals: ["NODE_ENV=production"],
      rateLimitMax: 120,
      rateLimitStore: "postgres",
      rateLimitWindowMs: 60_000,
      useDemoGeneration: false
    });

    expect(options.credentials).toBe(true);
  });
});
