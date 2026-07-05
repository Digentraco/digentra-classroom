import { describe, expect, it } from "vitest";
import {
  buildCurrentEnvResults,
  buildRoutePolicyBehaviorResults
} from "../../scripts/verify/enterprise-frontend-auth-gating-contract.mjs";

function resultStatus(results: ReturnType<typeof buildCurrentEnvResults>, name: string) {
  return results.find((result) => result.name === name)?.status;
}

function productionFrontendAuthEnv(
  overrides: Record<string, string | undefined> = {}
): NodeJS.ProcessEnv {
  const env = {
    APP_ENV: "production",
    EXPO_PUBLIC_API_BASE_URL: "https://api.classroom.digentra.co",
    EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_digentra_classroom_1234567890",
    EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL: "https://sso.classroom.digentra.co/start",
    EXPO_PUBLIC_MOBILE_APP_VARIANT: "production",
    NODE_ENV: "test",
    ...overrides
  };

  return env as NodeJS.ProcessEnv;
}

describe("enterprise frontend auth-gating contract", () => {
  it("accepts route policy behavior only when app routes are explicitly classified", () => {
    expect(buildRoutePolicyBehaviorResults().every((result) => result.status === "passed")).toBe(
      true
    );
  });

  it("accepts production frontend auth config with live Clerk publishable key and no seed ids", () => {
    const results = buildCurrentEnvResults(productionFrontendAuthEnv());

    expect(results.every((result) => result.status === "passed")).toBe(true);
  });

  it("rejects test Clerk publishable keys in production frontend auth config", () => {
    const results = buildCurrentEnvResults(
      productionFrontendAuthEnv({
        EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_digentra_classroom_1234567890"
      })
    );

    expect(resultStatus(results, "frontend-auth-current-env-clerk-live-publishable-key")).toBe(
      "failed"
    );
  });

  it("rejects disabling Clerk provider in production frontend auth config", () => {
    const results = buildCurrentEnvResults(
      productionFrontendAuthEnv({
        EXPO_PUBLIC_DISABLE_CLERK_PROVIDER: "true"
      })
    );

    expect(resultStatus(results, "frontend-auth-current-env-clerk-provider-enabled")).toBe(
      "failed"
    );
  });

  it("rejects local or staging frontend API and SSO origins", () => {
    const results = buildCurrentEnvResults(
      productionFrontendAuthEnv({
        EXPO_PUBLIC_API_BASE_URL: "https://staging-api.classroom.digentra.co",
        EXPO_PUBLIC_ENTERPRISE_SSO_HANDOFF_URL: "http://localhost:8787/start"
      })
    );

    expect(resultStatus(results, "frontend-auth-current-env-api-origin")).toBe("failed");
    expect(resultStatus(results, "frontend-auth-current-env-sso-handoff-origin")).toBe(
      "failed"
    );
  });

  it("rejects seed demo actor and tenant ids in production frontend config", () => {
    const results = buildCurrentEnvResults(
      productionFrontendAuthEnv({
        EXPO_PUBLIC_ENTERPRISE_ACTOR_ID: "user_001",
        EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_northview"
      })
    );

    expect(resultStatus(results, "frontend-auth-current-env-no-seed-actor-id")).toBe(
      "failed"
    );
    expect(resultStatus(results, "frontend-auth-current-env-no-seed-tenant-id")).toBe(
      "failed"
    );
  });
});
