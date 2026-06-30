import { afterEach, describe, expect, it } from "vitest";
import {
  assertLegacyExpressApiProductionStartAllowed,
  buildApiHealthResponse,
  buildApiReadinessResponse,
  legacyExpressApiProductionSignals
} from "./generate-resource";
import {
  beginApiDraining,
  resetApiLifecycleForTests
} from "./apiServerLifecycle";

describe("generate resource API lifecycle", () => {
  afterEach(() => {
    resetApiLifecycleForTests();
  });

  it("keeps liveness healthy while readiness fails closed during shutdown drain", async () => {
    beginApiDraining();

    expect(buildApiHealthResponse()).toEqual({ ok: true });

    const readiness = await buildApiReadinessResponse();

    expect(readiness.statusCode).toBe(503);
    expect(readiness.body).toMatchObject({
      ok: false,
      error: "Digentra Classroom API is draining.",
      checks: expect.arrayContaining([
        expect.objectContaining({
          name: "lifecycle",
          required: true,
          status: "fail",
          details: {
            draining: true
          }
        })
      ])
    });
  });

  it("refuses to start the legacy Express API under production deployment signals", () => {
    expect(() =>
      assertLegacyExpressApiProductionStartAllowed({
        APP_ENV: "production",
        NODE_ENV: "test"
      })
    ).toThrow("Legacy Express API production start is retired");

    expect(() =>
      assertLegacyExpressApiProductionStartAllowed({
        DEPLOYMENT_TARGET: "cloudflare-production",
        NODE_ENV: "test"
      })
    ).toThrow("Legacy Express API production start is retired");

    expect(
      legacyExpressApiProductionSignals({
        APP_ENV: "development",
        CLOUDFLARE_ENV: "preview",
        DEPLOYMENT_TARGET: "local-dev",
        NODE_ENV: "test"
      })
    ).toEqual([]);
  });
});
