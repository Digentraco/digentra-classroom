import supertest from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

const fixtureCredential = (name: string) =>
  ["fixture", name, "credential", "minimum", "length", "value"].join("-");

const validTestCaCertificate = [
  "-----BEGIN CERTIFICATE-----",
  "MIIDFzCCAf+gAwIBAgIUB+idC+9JSkegAltofhXf15AqRqEwDQYJKoZIhvcNAQEL",
  "BQAwGzEZMBcGA1UEAwwQRGlnZW50cmEgVGVzdCBDQTAeFw0yNjA2MjkwOTU2NTVa",
  "Fw0zNjA2MjYwOTU2NTVaMBsxGTAXBgNVBAMMEERpZ2VudHJhIFRlc3QgQ0EwggEi",
  "MA0GCSqGSIb3DQEBAQUAA4IBDwAwggEKAoIBAQCmu9V8Sk5Wl7Hz28ZZ8F4TfQMI",
  "jc4exqtUyDZaZ9YKpsoy0Sbckai9Eu1s/PW8a1E7pi+w/7b/uDZi5+vUy1mpx+7j",
  "Gp/QTLLKbGdh+gFD/6qXLnkpenG7GnrLgTdtOX6zm36r6HkjxBcvknbwH5xzEJl2",
  "WhiKMQWanYZi0UJT+BOSNaKCLNQ6vsetXX/oYhiVCFBQlO0CxDuCy5X6XrGz7RFi",
  "JdVngejWDHY3nE0/F546uNyaYszwFrUb+S/TAOOZ2CbLjbY1cFJNTvvrVty3Epcn",
  "bIenT4wUpSOj8yTJN1HXhKKGj47w5g6XmAaxWH7eQRLnPNmwdGuMmHJsMmrxAgMB",
  "AAGjUzBRMB0GA1UdDgQWBBRwEaF2eB0Kjq5JnVzGdIbil/hfejAfBgNVHSMEGDAW",
  "gBRwEaF2eB0Kjq5JnVzGdIbil/hfejAPBgNVHRMBAf8EBTADAQH/MA0GCSqGSIb3",
  "DQEBCwUAA4IBAQCHOWI4YQfjcWfGn0dq43udGjPD9G+O1T/YekcrmPu1gp5FsTJd",
  "waraTcVKB7JHngLe90e3DSZzO+b5DZjX1NxM5y5jsG10k8EWog/rk8zfDOFTtCBY",
  "CoNXOVcG+MxNJSpakyefDFyuHn+qLJqpok+bC6GxIOd73icUyKVF4I7bGI9w2Smn",
  "YMrD24wsK+YZMRak0lsjVcCusgl1ODyl7dLVOScidM3x4XGuj6iU9aDj679DOUTw",
  "VVynj4asRCyn4kdm1k6dgPnHYVc0/As4xZfZNVommBePfCt0BLrkJKZz+fOHNlck",
  "7GoSFkZx6SBkPQuQsiPmfvBJJbbsoHt6/Qlj",
  "-----END CERTIFICATE-----"
].join("\n");

const productionEnv: Record<string, string> = {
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
  DATABASE_SSL_CA_CERT: validTestCaCertificate,
  DATABASE_SSL: "true",
  ENTERPRISE_AI_OUTBOX_WEBHOOK_URL: "https://webhooks.digentra.example/ai-outbox",
  DATABASE_URL: "postgres://digentra_app:secret@db.example/digentra_classroom",
  ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET: fixtureCredential("outbox"),
  ENTERPRISE_AI_WORKER_ENABLED: "true",
  ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS: "true",
  ENTERPRISE_AI_WORKER_POLL_STALE_SECONDS: "60",
  ENTERPRISE_AI_WORKER_TENANTS: "tenant_northview",
  ENTERPRISE_AUTH_PROVIDER: "clerk",
  ENTERPRISE_INTEGRATION_ALLOWED_HOSTS: "https://integrations.digentra.example",
  ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY:
    fixtureCredential("invitation-recovery"),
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

async function loadApp(env: Record<string, string>) {
  vi.resetModules();
  for (const [key, value] of Object.entries(env)) {
    vi.stubEnv(key, value);
  }

  return (await import("./generate-resource")).default;
}

describe("generate resource metrics route", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("blocks production metrics before database readiness when the token is missing", async () => {
    const app = await loadApp(productionEnv);

    await supertest(app)
      .get("/metrics")
      .expect(401)
      .expect("WWW-Authenticate", 'Bearer realm="digentra-metrics"')
      .expect((response) => {
        expect(response.body).toEqual({
          ok: false,
          error: "Metrics access token is required."
        });
      });
  });

  it("blocks production metrics with an invalid bearer token", async () => {
    const app = await loadApp(productionEnv);

    await supertest(app)
      .get("/metrics")
      .set("Authorization", "Bearer invalid-metrics-token")
      .expect(401);
  });
});
