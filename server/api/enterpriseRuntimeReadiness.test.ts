import { describe, expect, it } from "vitest";
import { loadRuntimeConfig } from "../config/runtimeConfig";
import { buildEnterpriseRuntimeReadinessChecks } from "./enterpriseRuntimeReadiness";

const fixtureCredential = (name: string) =>
  ["fixture", name, "credential", "minimum", "length", "value"].join("-");

const productionEnv: NodeJS.ProcessEnv = {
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
  ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET: fixtureCredential("outbox"),
  ENTERPRISE_AI_OUTBOX_WEBHOOK_URL: "https://webhooks.digentra.example/ai-outbox",
  ENTERPRISE_AI_WORKER_ENABLED: "true",
  ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS: "true",
  ENTERPRISE_AI_WORKER_POLL_STALE_SECONDS: "60",
  ENTERPRISE_AI_WORKER_TENANTS: "tenant_northview",
  ENTERPRISE_AUTH_PROVIDER: "clerk",
  ENTERPRISE_INTEGRATION_ALLOWED_HOSTS: "webhooks.digentra.example",
  ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY: fixtureCredential("invitation-recovery"),
  ENTERPRISE_METRICS_ACCESS_TOKEN: fixtureCredential("metrics"),
  ENTERPRISE_SESSION_TOKEN_AUDIENCE: "digentra-classroom-api",
  ENTERPRISE_SESSION_TOKEN_SECRET: fixtureCredential("session"),
  ENTERPRISE_SSO_JWT_AUDIENCE: "digentra-classroom-api",
  ENTERPRISE_SSO_JWT_ISSUER: "https://idp.school.example",
  ENTERPRISE_SSO_JWT_PUBLIC_KEY: "-----BEGIN PUBLIC KEY-----test-----END PUBLIC KEY-----",
  ENTERPRISE_SSO_JWT_TENANT_CLAIM: "digentra_tenant_id",
  ENTERPRISE_STATE_BACKEND: "postgres",
  FAL_KEY: fixtureCredential("fal"),
  GEMINI_API_KEY: fixtureCredential("gemini"),
  GEMINI_TEXT_MODEL: "gemini-3.5-flash",
  NODE_ENV: "production",
  OPENAI_API_KEY: fixtureCredential("openai"),
  OPENAI_IMAGE_MODEL: "gpt-image-2",
  RATE_LIMIT_STORE: "postgres",
  REQUIRE_ENTERPRISE_SESSION: "true",
  REQUIRE_ENTERPRISE_SSO_JWT: "true",
  REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM: "true",
  REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH: "true",
  REQUIRE_SIGNED_ENTERPRISE_SESSION: "true"
};

describe("enterprise runtime readiness checks", () => {
  it("requires production auth, SSO, AI, outbox, worker, and metrics dependencies", () => {
    const config = loadRuntimeConfig(productionEnv);
    const checks = buildEnterpriseRuntimeReadinessChecks(config, productionEnv);

    expect(checks.map((check) => check.name)).toEqual([
      "clerk-external-identity",
      "auth-session-authority",
      "invitation-credential-recovery",
      "sso-jwt-authority",
      "ai-provider-runtime",
      "ai-outbox-runtime",
      "ai-worker-runtime",
      "metrics-access"
    ]);
    expect(checks.every((check) => check.required && check.status === "pass")).toBe(true);
  });

  it("fails closed for missing production metrics, worker, and outbox dependencies", () => {
    const env = {
      ...productionEnv,
      ENTERPRISE_AI_OUTBOX_WEBHOOK_URL: "http://webhooks.digentra.example/ai-outbox",
      ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS: "false",
      ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY: "",
      ENTERPRISE_METRICS_ACCESS_TOKEN: ""
    };
    const config = loadRuntimeConfig(productionEnv);
    const checks = buildEnterpriseRuntimeReadinessChecks(config, env);

    expect(checks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "ai-outbox-runtime", status: "fail" }),
        expect.objectContaining({ name: "ai-worker-runtime", status: "fail" }),
        expect.objectContaining({ name: "invitation-credential-recovery", status: "fail" }),
        expect.objectContaining({ name: "metrics-access", status: "fail" })
      ])
    );
  });

  it("fails closed when Clerk webhook secret aliases disagree", () => {
    const env = {
      ...productionEnv,
      CLERK_WEBHOOK_SIGNING_SECRET: "whsec_different_clerk_webhook_1234567890"
    };
    const config = loadRuntimeConfig(productionEnv);
    const checks = buildEnterpriseRuntimeReadinessChecks(config, env);

    expect(checks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "clerk-external-identity", status: "fail" })
      ])
    );
    expect(JSON.stringify(checks)).toContain("\"webhookSecretConflict\":true");
  });

  it("redacts secret values from readiness details", () => {
    const config = loadRuntimeConfig(productionEnv);
    const serialized = JSON.stringify(
      buildEnterpriseRuntimeReadinessChecks(config, productionEnv)
    );

    for (const secret of [
      productionEnv.ENTERPRISE_METRICS_ACCESS_TOKEN,
      productionEnv.ENTERPRISE_SESSION_TOKEN_SECRET,
      productionEnv.ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY,
      productionEnv.ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET,
      productionEnv.CLERK_SECRET_KEY,
      productionEnv.CLERK_WEBHOOK_SECRET,
      productionEnv.GEMINI_API_KEY,
      productionEnv.OPENAI_API_KEY,
      productionEnv.FAL_KEY
    ]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it("keeps enterprise dependency checks non-blocking outside production", () => {
    const config = loadRuntimeConfig({
      NODE_ENV: "development"
    });
    const checks = buildEnterpriseRuntimeReadinessChecks(config, {
      NODE_ENV: "development"
    });

    expect(checks.every((check) => !check.required && check.status === "skip")).toBe(true);
  });
});
