import supertest from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import app from "./generate-resource";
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

    await supertest(app)
      .get("/health")
      .expect(200)
      .expect((response) => {
        expect(response.body).toEqual({ ok: true });
      });

    await supertest(app)
      .get("/ready")
      .expect(503)
      .expect((response) => {
        expect(response.body).toMatchObject({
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
});
