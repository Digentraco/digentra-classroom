import { describe, expect, it } from "vitest";
import {
  hasForbiddenRuntimeBinding,
  isAllowedHost
} from "./runtimeGuards";

describe("Worker runtime guards", () => {
  it("fails closed for production requests when no host allowlist is configured", () => {
    const request = new Request("https://api.digentra.example/ready");

    expect(
      isAllowedHost(request, {
        allowedHosts: new Set(),
        isProduction: false
      })
    ).toBe(true);
    expect(
      isAllowedHost(request, {
        allowedHosts: new Set(),
        isProduction: true
      })
    ).toBe(false);
  });

  it("matches the complete request host including an explicit port", () => {
    expect(
      isAllowedHost(new Request("https://api.digentra.example:8443/metrics"), {
        allowedHosts: new Set(["api.digentra.example:8443"]),
        isProduction: true
      })
    ).toBe(true);
    expect(
      isAllowedHost(new Request("https://api.digentra.example/metrics"), {
        allowedHosts: new Set(["api.digentra.example:8443"]),
        isProduction: true
      })
    ).toBe(false);
  });

  it("rejects every secret that is forbidden from the Worker runtime", () => {
    const forbiddenBindings = [
      "CLERK_SECRET_KEY",
      "DATABASE_URL",
      "DATABASE_MIGRATION_URL",
      "DATABASE_BACKUP_URL",
      "DATABASE_BACKUP_ENCRYPTION_KEY",
      "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET",
      "OPENAI_API_KEY",
      "GEMINI_API_KEY",
      "GOOGLE_GENERATIVE_AI_API_KEY",
      "FAL_KEY",
      "ENTERPRISE_SESSION_TOKEN_SECRET"
    ];

    for (const binding of forbiddenBindings) {
      expect(hasForbiddenRuntimeBinding({ [binding]: "" }), binding).toBe(true);
    }
  });

  it("does not confuse scoped Worker secrets with forbidden server custody", () => {
    expect(
      hasForbiddenRuntimeBinding({
        CLERK_WEBHOOK_SECRET: "whsec_clerk",
        ENTERPRISE_METRICS_ACCESS_TOKEN: "metrics",
        FAL_WEBHOOK_SECRET: "whsec_fal"
      })
    ).toBe(false);
    expect(hasForbiddenRuntimeBinding({ CLERK_SECRET_KEY: undefined })).toBe(false);
  });

  it("does not depend on mutable Array iteration helpers for secret rejection", () => {
    const arrayPrototype = Array.prototype;
    const originalSomeDescriptor = Object.getOwnPropertyDescriptor(
      arrayPrototype,
      "some"
    );

    expect(originalSomeDescriptor).toBeDefined();

    try {
      expect(Reflect.defineProperty(arrayPrototype, "some", {
        ...originalSomeDescriptor,
        value: (() => false) as typeof Array.prototype.some
      })).toBe(true);

      expect(hasForbiddenRuntimeBinding({ CLERK_SECRET_KEY: "server-secret" })).toBe(true);
    } finally {
      expect(Reflect.defineProperty(
        arrayPrototype,
        "some",
        originalSomeDescriptor!
      )).toBe(true);
    }
  });
});
