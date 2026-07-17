import { describe, expect, it } from "vitest";
import { loadConfig, type ApiWorkerBindings } from "./workerConfig";

describe("Worker config", () => {
  it("keeps local defaults explicit and every feature disabled", () => {
    const config = loadConfig({});
    const enabledFeatures = Object.entries(config)
      .filter(([key]) => key.endsWith("Enabled"))
      .filter(([, value]) => value !== false);

    expect(enabledFeatures).toEqual([]);
    expect(config).toMatchObject({
      allowedHosts: new Set(),
      allowedOrigins: new Set(),
      deploymentId: "local-preview",
      frameAncestors: "'none'",
      generateResourceTextModel: "gemini-3.5-flash",
      generateResourceTextProvider: "google",
      hstsMaxAge: "63072000",
      isProduction: false,
      releaseChannel: "local",
      requireHyperdrive: false,
      securityPolicyId: "digentra-cloudflare-enterprise-security-2026-06-19",
      sessionTokenAudience: "digentra-classroom-api",
      tenantDataHyperdriveCacheDisabled: true,
      workerAppRateLimitMax: 120,
      workerAppRateLimitStore: "disabled",
      workerAppRateLimitWindowMs: 60_000
    });
  });

  it("maps bounded runtime settings and representative feature flags", () => {
    const env = {
      ALLOWED_ORIGINS: " https://app.example,https://admin.example ",
      API_WORKER_ALLOWED_HOSTS: " api.example,api.example:8443 ",
      API_WORKER_DEPLOYMENT_ID: " deploy_2026_07_09 ",
      API_WORKER_FRAME_ANCESTORS: " 'self' ",
      API_WORKER_HSTS_MAX_AGE: " 31536000 ",
      API_WORKER_RELEASE_CHANNEL: " stable ",
      API_WORKER_SECURITY_POLICY_ID: " policy_v2 ",
      ENABLE_WORKER_AI_JOB_SUBMISSION_WRITE_MODEL: "true",
      ENABLE_WORKER_AUDIT_LOG_READ_MODEL: "required",
      ENABLE_WORKER_SSO_SESSION_WRITE_MODEL: "1",
      ENABLE_WORKER_USAGE_REPORT_READ_MODEL: "yes",
      ENTERPRISE_METRICS_ACCESS_TOKEN: " metrics-token ",
      ENTERPRISE_SSO_SESSION_RECOVERY_ENCRYPTION_KEY: "s".repeat(48),
      ENTERPRISE_SESSION_TOKEN_AUDIENCE: "digentra-classroom-api:v2",
      WORKER_AI_OUTBOX_DISPATCH_QUEUE_RETRY_DELAY_SECONDS: "45",
      WORKER_APP_RATE_LIMIT_MAX: "250",
      WORKER_APP_RATE_LIMIT_REQUIRED: "required",
      WORKER_APP_RATE_LIMIT_STORE: "postgres",
      WORKER_APP_RATE_LIMIT_WINDOW_MS: "120000",
      WORKER_GENERATE_RESOURCE_TEXT_PROVIDER: "openai"
    } satisfies ApiWorkerBindings;
    const config = loadConfig(env);

    expect([...config.allowedOrigins]).toEqual([
      "https://app.example",
      "https://admin.example"
    ]);
    expect([...config.allowedHosts]).toEqual(["api.example", "api.example:8443"]);
    expect(config).toMatchObject({
      aiJobSubmissionWriteModelEnabled: true,
      aiOutboxDispatchQueueRetryDelaySeconds: 45,
      auditLogReadModelEnabled: true,
      deploymentId: "deploy_2026_07_09",
      frameAncestors: "'self'",
      generateResourceTextModel: "gpt-5.4",
      generateResourceTextProvider: "openai",
      hstsMaxAge: "31536000",
      metricsAccessToken: "metrics-token",
      releaseChannel: "stable",
      securityPolicyId: "policy_v2",
      sessionTokenAudience: "digentra-classroom-api:v2",
      ssoSessionWriteModelEnabled: true,
      usageReportReadModelEnabled: true,
      workerAppRateLimitMax: 250,
      workerAppRateLimitStore: "postgres",
      workerAppRateLimitWindowMs: 120_000
    });
  });

  it("fails closed through every production configuration requirement", () => {
    expect(() => loadConfig({ APP_ENV: "production" })).toThrow(
      "API_WORKER_SECURITY_POLICY_ID is required for production API Workers."
    );
    expect(() =>
      loadConfig({
        APP_ENV: "production",
        API_WORKER_SECURITY_POLICY_ID: "policy_v2"
      })
    ).toThrow("ENTERPRISE_SESSION_TOKEN_AUDIENCE is required for production API Workers.");
    expect(() =>
      loadConfig({
        APP_ENV: "production",
        API_WORKER_SECURITY_POLICY_ID: "policy_v2",
        ENTERPRISE_SESSION_TOKEN_AUDIENCE: "digentra-classroom-api"
      })
    ).toThrow("WORKER_APP_RATE_LIMIT_STORE is required for production API Workers.");

    const config = loadConfig({
      APP_ENV: "production",
      API_WORKER_SECURITY_POLICY_ID: "policy_v2",
      ENTERPRISE_SESSION_TOKEN_AUDIENCE: "digentra-classroom-api",
      WORKER_APP_RATE_LIMIT_STORE: "postgres"
    });
    expect(config.isProduction).toBe(true);
    expect(config.requireHyperdrive).toBe(true);
    expect(config.workerAppRateLimitStore).toBe("postgres");
  });

  it("requires a dedicated recovery key whenever invitation credential recovery is enabled", () => {
    expect(() =>
      loadConfig({ ENABLE_WORKER_INVITATION_CREATE_WRITE_MODEL: "true" })
    ).toThrow(
      "ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY is required when Worker invitation credential recovery is enabled."
    );
    expect(() =>
      loadConfig({
        ENABLE_WORKER_INVITATION_CREATE_WRITE_MODEL: "true",
        ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY: "too-short"
      })
    ).toThrow(
      "ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY is required when Worker invitation credential recovery is enabled."
    );

    expect(loadConfig({
      ENABLE_WORKER_INVITATION_CREATE_WRITE_MODEL: "true",
      ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY: "k".repeat(48)
    }).invitationCreateWriteModelEnabled).toBe(true);

    expect(() =>
      loadConfig({ ENABLE_WORKER_INVITATION_ACCEPT_WRITE_MODEL: "true" })
    ).toThrow(
      "ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY is required when Worker invitation credential recovery is enabled."
    );
    expect(() =>
      loadConfig({
        ENABLE_WORKER_INVITATION_ACCEPT_WRITE_MODEL: "true",
        ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY: "too-short"
      })
    ).toThrow(
      "ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY is required when Worker invitation credential recovery is enabled."
    );
    expect(loadConfig({
      ENABLE_WORKER_INVITATION_ACCEPT_WRITE_MODEL: "true",
      ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY: "k".repeat(48)
    }).invitationAcceptWriteModelEnabled).toBe(true);
  });

  it("requires a separate recovery key whenever SSO session credential recovery is enabled", () => {
    expect(() =>
      loadConfig({ ENABLE_WORKER_SSO_SESSION_WRITE_MODEL: "true" })
    ).toThrow(
      "ENTERPRISE_SSO_SESSION_RECOVERY_ENCRYPTION_KEY is required when Worker SSO session credential recovery is enabled."
    );
    expect(() =>
      loadConfig({
        ENABLE_WORKER_SSO_SESSION_WRITE_MODEL: "true",
        ENTERPRISE_SSO_SESSION_RECOVERY_ENCRYPTION_KEY: "too-short"
      })
    ).toThrow(
      "ENTERPRISE_SSO_SESSION_RECOVERY_ENCRYPTION_KEY is required when Worker SSO session credential recovery is enabled."
    );
    expect(loadConfig({
      ENABLE_WORKER_SSO_SESSION_WRITE_MODEL: "true",
      ENTERPRISE_SSO_SESSION_RECOVERY_ENCRYPTION_KEY: "s".repeat(48)
    }).ssoSessionWriteModelEnabled).toBe(true);
  });

  it("rejects malformed bounded numeric configuration", () => {
    expect(() =>
      loadConfig({ WORKER_AI_OUTBOX_DISPATCH_QUEUE_RETRY_DELAY_SECONDS: "29" })
    ).toThrow(
      "WORKER_AI_OUTBOX_DISPATCH_QUEUE_RETRY_DELAY_SECONDS must be an integer between 30 and 86400."
    );
    expect(() => loadConfig({ WORKER_APP_RATE_LIMIT_MAX: "0" })).toThrow(
      "WORKER_APP_RATE_LIMIT_MAX must be an integer between 1 and 10000."
    );
    expect(() => loadConfig({ WORKER_APP_RATE_LIMIT_WINDOW_MS: "999" })).toThrow(
      "WORKER_APP_RATE_LIMIT_WINDOW_MS must be an integer between 1000 and 86400000."
    );
  });
});
