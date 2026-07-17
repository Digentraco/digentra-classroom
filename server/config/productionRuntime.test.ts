import { describe, expect, it } from "vitest";
import {
  classifyProductionRuntime,
  evaluateProductionRuntime,
  isProductionRuntime
} from "./productionRuntime";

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
    FAL_KEY: "fixture-fal-provider-token",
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

describe("production runtime detection", () => {
  it("treats NODE_ENV=production as a production runtime by itself", () => {
    const evaluation = evaluateProductionRuntime({ NODE_ENV: "production" });

    expect(evaluation.isProduction).toBe(true);
    expect(evaluation.signals).toContain("NODE_ENV=production");
    expect(isProductionRuntime({ NODE_ENV: "production" })).toBe(true);
  });

  it("detects explicit app, Cloudflare, and Cloudflare-production profiles", () => {
    expect(isProductionRuntime({ APP_ENV: "production" })).toBe(true);
    expect(isProductionRuntime({ CLOUDFLARE_ENV: "production" })).toBe(true);
    expect(isProductionRuntime({ DEPLOYMENT_TARGET: "cloudflare-production" })).toBe(true);
    expect(
      isProductionRuntime({
        DEPLOYMENT_TARGET: "cloudflare",
        NODE_ENV: "production"
      })
    ).toBe(true);
  });

  it("keeps development and test profiles non-production", () => {
    expect(isProductionRuntime({ APP_ENV: "development" })).toBe(false);
    expect(isProductionRuntime({ NODE_ENV: "test" })).toBe(false);
    expect(isProductionRuntime({ DEPLOYMENT_TARGET: "cloudflare" })).toBe(false);
  });

  it("classifies a fully configured enterprise production runtime as ready", () => {
    const classification = classifyProductionRuntime(productionEnv());

    expect(classification.isProduction).toBe(true);
    expect(classification.isReady).toBe(true);
    expect(classification.failures).toEqual([]);
    expect(classification.requirements.map((requirement) => requirement.name)).toEqual(
      expect.arrayContaining([
        "enterprise_state_backend-postgres",
        "enterprise_auth_provider-clerk",
        "clerk_jwt_issuer-https",
        "clerk_jwks_url-https",
        "clerk_jwt_audience-configured",
        "clerk_jwt_audience-product-bound",
        "clerk_secret_key-configured",
        "clerk_webhook_secret-configured",
        "enterprise_session_token_secret-configured",
        "enterprise_invitation_recovery_encryption_key-configured",
        "enterprise_sso_jwt_key_material-configured",
        "gemini_text_model-gemini-3.5-flash",
        "openai_image_model-gpt-image-2",
        "enterprise_ai_outbox_webhook_url-https",
        "enterprise_ai_worker_poll_provider_jobs-enabled",
        "enterprise_metrics_access_token-configured"
      ])
    );
  });

  it("accepts Clerk's official webhook signing secret alias when the canonical key is not set", () => {
    const classification = classifyProductionRuntime(productionEnv({
      CLERK_WEBHOOK_SECRET: "",
      CLERK_WEBHOOK_SIGNING_SECRET: "whsec_clerk_webhook_alias_1234567890"
    }));

    expect(classification.isReady).toBe(true);
    expect(classification.failures).toEqual([]);
    expect(
      classification.requirements.find(
        (requirement) => requirement.name === "clerk_webhook_secret-configured"
      )
    ).toMatchObject({
      pass: true,
      details: {
        canonicalConfigured: false,
        signingSecretAliasConfigured: true
      }
    });
  });

  it("fails closed when Clerk webhook secret aliases disagree", () => {
    const classification = classifyProductionRuntime(productionEnv({
      CLERK_WEBHOOK_SIGNING_SECRET: "whsec_different_clerk_webhook_1234567890"
    }));

    expect(classification.isReady).toBe(false);
    expect(classification.failureMessages).toContain(
      "CLERK_WEBHOOK_SECRET and CLERK_WEBHOOK_SIGNING_SECRET must match when both are set."
    );
  });

  it("fails closed when invitation credential recovery has no dedicated key", () => {
    const missing = classifyProductionRuntime(productionEnv({
      ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY: ""
    }));
    const weak = classifyProductionRuntime(productionEnv({
      ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY: "short"
    }));

    expect(missing.failureMessages).toContain(
      "ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY is required in production."
    );
    expect(weak.failureMessages).toContain(
      "ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY must be at least 32 characters in production."
    );
  });

  it("fails closed when production runtime drifts into demo, file, or missing provider posture", () => {
    const classification = classifyProductionRuntime(productionEnv({
      ALLOW_DEMO_GENERATION: "true",
      CLERK_JWT_ISSUER: "http://clerk.classroom.digentra.co",
      CLERK_JWKS_URL: "https://user:pass@clerk.classroom.digentra.co/.well-known/jwks.json",
      CLERK_SECRET_KEY: "short",
      CLERK_WEBHOOK_SECRET: "short",
      ENTERPRISE_AI_OUTBOX_WEBHOOK_URL: "http://webhooks.digentra.example/ai-outbox",
      ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS: "false",
      ENTERPRISE_AUTH_PROVIDER: "headers",
      ENTERPRISE_STATE_BACKEND: "file",
      GEMINI_TEXT_MODEL: "",
      OPENAI_IMAGE_MODEL: "gpt-image-1"
    }));

    expect(classification.isReady).toBe(false);
    expect(classification.failureMessages).toEqual(
      expect.arrayContaining([
        "ALLOW_DEMO_GENERATION must be false in production.",
        "ENTERPRISE_STATE_BACKEND must be postgres in production.",
        "ENTERPRISE_AUTH_PROVIDER must be clerk in production.",
        "CLERK_JWT_ISSUER must be an HTTPS Clerk issuer in production.",
        "CLERK_JWKS_URL must be an HTTPS JWKS endpoint in production.",
        "CLERK_SECRET_KEY must be at least 24 characters in production.",
        "CLERK_WEBHOOK_SECRET must be at least 24 characters in production.",
        "GEMINI_TEXT_MODEL must be gemini-3.5-flash in production.",
        "OPENAI_IMAGE_MODEL must be gpt-image-2 in production.",
        "ENTERPRISE_AI_OUTBOX_WEBHOOK_URL must be an HTTPS URL in production.",
        "ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS must be true in production."
      ])
    );
  });
});
