import { afterEach, describe, expect, it } from "vitest";
import {
  buildApiHealthResponse,
  buildApiReadinessResponse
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
});
