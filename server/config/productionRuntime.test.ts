import { describe, expect, it } from "vitest";
import { evaluateProductionRuntime, isProductionRuntime } from "./productionRuntime";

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
});
