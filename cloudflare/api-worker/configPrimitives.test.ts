import { describe, expect, it } from "vitest";
import {
  boolEnabled,
  boundedIntegerEnv,
  generateResourceTextModelFromEnv,
  generateResourceTextProviderFromEnv,
  headerValue,
  parseList,
  sessionTokenAudienceFor,
  workerAppRateLimitStoreFor
} from "./configPrimitives";

describe("Worker config primitives", () => {
  it("normalizes boolean, list, and header values deterministically", () => {
    expect(boolEnabled(undefined, true)).toBe(true);
    expect(boolEnabled("  required ", false)).toBe(true);
    expect(boolEnabled("off", true)).toBe(false);

    expect(parseList(" https://a.example, ,https://b.example ")).toEqual([
      "https://a.example",
      "https://b.example"
    ]);
    expect(headerValue("  edge-prod  ", "fallback")).toBe("edge-prod");
    expect(headerValue("   ", "fallback")).toBe("fallback");
  });

  it("bounds numeric env values instead of accepting malformed runtime config", () => {
    type RetryEnv = {
      RETRY_SECONDS?: string;
    };
    const emptyRetryEnv: RetryEnv = {};

    expect(
      boundedIntegerEnv(
        {
          RETRY_SECONDS: "60"
        } satisfies RetryEnv,
        "RETRY_SECONDS",
        300,
        30,
        86_400
      )
    ).toBe(60);
    expect(boundedIntegerEnv(emptyRetryEnv, "RETRY_SECONDS", 300, 30, 86_400)).toBe(300);

    expect(() =>
      boundedIntegerEnv(
        {
          RETRY_SECONDS: "12.5"
        } satisfies RetryEnv,
        "RETRY_SECONDS",
        300,
        30,
        86_400
      )
    ).toThrow("RETRY_SECONDS must be an integer between 30 and 86400.");
    expect(() =>
      boundedIntegerEnv(
        {
          RETRY_SECONDS: "86401"
        } satisfies RetryEnv,
        "RETRY_SECONDS",
        300,
        30,
        86_400
      )
    ).toThrow("RETRY_SECONDS must be an integer between 30 and 86400.");
  });

  it("requires explicit session token audiences in production", () => {
    expect(sessionTokenAudienceFor({}, false)).toBe("digentra-classroom-api");
    expect(
      sessionTokenAudienceFor(
        {
          ENTERPRISE_SESSION_TOKEN_AUDIENCE: " digentra-classroom-api:v2 "
        },
        true
      )
    ).toBe("digentra-classroom-api:v2");

    expect(() => sessionTokenAudienceFor({}, true)).toThrow(
      "ENTERPRISE_SESSION_TOKEN_AUDIENCE is required for production API Workers."
    );
    expect(() =>
      sessionTokenAudienceFor(
        {
          ENTERPRISE_SESSION_TOKEN_AUDIENCE: "../digentra"
        },
        false
      )
    ).toThrow("ENTERPRISE_SESSION_TOKEN_AUDIENCE must be a bounded product audience.");
  });

  it("fails closed for production Worker app rate limiting", () => {
    expect(workerAppRateLimitStoreFor({}, false)).toBe("disabled");
    expect(
      workerAppRateLimitStoreFor(
        {
          WORKER_APP_RATE_LIMIT_REQUIRED: "required",
          WORKER_APP_RATE_LIMIT_STORE: "postgres"
        },
        false
      )
    ).toBe("postgres");
    expect(workerAppRateLimitStoreFor({ WORKER_APP_RATE_LIMIT_STORE: "postgres" }, true)).toBe(
      "postgres"
    );

    expect(() => workerAppRateLimitStoreFor({}, true)).toThrow(
      "WORKER_APP_RATE_LIMIT_STORE is required for production API Workers."
    );
    expect(() =>
      workerAppRateLimitStoreFor(
        {
          WORKER_APP_RATE_LIMIT_REQUIRED: "required"
        },
        false
      )
    ).toThrow("WORKER_APP_RATE_LIMIT_STORE is required for production API Workers.");
    expect(() => workerAppRateLimitStoreFor({ WORKER_APP_RATE_LIMIT_STORE: "memory" }, true))
      .toThrow("WORKER_APP_RATE_LIMIT_STORE must be disabled or postgres.");
    expect(() => workerAppRateLimitStoreFor({ WORKER_APP_RATE_LIMIT_STORE: "disabled" }, true))
      .toThrow("WORKER_APP_RATE_LIMIT_STORE must be postgres in production.");
  });

  it("selects safe text-generation provider defaults and rejects invalid model ids", () => {
    expect(generateResourceTextProviderFromEnv({})).toBe("google");
    expect(
      generateResourceTextProviderFromEnv({
        WORKER_GENERATE_RESOURCE_TEXT_PROVIDER: " openai "
      })
    ).toBe("openai");
    expect(generateResourceTextModelFromEnv({})).toBe("gemini-3.5-flash");
    expect(
      generateResourceTextModelFromEnv({
        WORKER_GENERATE_RESOURCE_TEXT_PROVIDER: "openai"
      })
    ).toBe("gpt-5.4");
    expect(
      generateResourceTextModelFromEnv({
        WORKER_GENERATE_RESOURCE_TEXT_MODEL: " gemini-3.5-flash-preview "
      })
    ).toBe("gemini-3.5-flash-preview");

    expect(() =>
      generateResourceTextModelFromEnv({
        WORKER_GENERATE_RESOURCE_TEXT_MODEL: `bad\nmodel`
      })
    ).toThrow("WORKER_GENERATE_RESOURCE_TEXT_MODEL is invalid.");
    expect(() =>
      generateResourceTextModelFromEnv({
        WORKER_GENERATE_RESOURCE_TEXT_MODEL: "x".repeat(241)
      })
    ).toThrow("WORKER_GENERATE_RESOURCE_TEXT_MODEL is invalid.");
  });
});
