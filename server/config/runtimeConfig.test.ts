import { describe, expect, it } from "vitest";
import {
  createCorsOptions,
  loadRuntimeConfig
} from "./runtimeConfig";

function evaluateCorsOrigin(origin: string | undefined, allowedOrigins: string[]) {
  const options = createCorsOptions({
    allowedCorsOrigins: allowedOrigins,
    isProduction: false,
    model: "gpt-5.4",
    port: 8787,
    rateLimitMax: 120,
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
      loadRuntimeConfig({
        ALLOW_DEMO_GENERATION: "false",
        CORS_ALLOWED_ORIGINS: "*",
        NODE_ENV: "production",
        OPENAI_API_KEY: "test_key"
      })
    ).toThrow("CORS_ALLOWED_ORIGINS cannot include * in production.");

    const config = loadRuntimeConfig({
      ALLOW_DEMO_GENERATION: "false",
      CORS_ALLOWED_ORIGINS: "https://school.example",
      NODE_ENV: "production",
      OPENAI_API_KEY: "test_key"
    });

    expect(config.allowedCorsOrigins).toEqual(["https://school.example"]);
  });

  it("requires Cloudflare WAF/rate-limit evidence for Cloudflare production", () => {
    expect(() =>
      loadRuntimeConfig({
        ALLOW_DEMO_GENERATION: "false",
        CORS_ALLOWED_ORIGINS: "https://school.example",
        DEPLOYMENT_TARGET: "cloudflare",
        NODE_ENV: "production",
        OPENAI_API_KEY: "test_key",
        REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS: "false"
      })
    ).toThrow("REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS must be true for Cloudflare production.");

    expect(() =>
      loadRuntimeConfig({
        ALLOW_DEMO_GENERATION: "false",
        CORS_ALLOWED_ORIGINS: "https://school.example",
        DEPLOYMENT_TARGET: "cloudflare",
        NODE_ENV: "production",
        OPENAI_API_KEY: "test_key",
        REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS: "true"
      })
    ).not.toThrow();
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
      allowedCorsOrigins: ["https://school.example"],
      isProduction: true,
      model: "gpt-5.4",
      port: 8787,
      rateLimitMax: 120,
      rateLimitWindowMs: 60_000,
      useDemoGeneration: false
    });

    expect(options.credentials).toBe(true);
  });
});
