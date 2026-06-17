import { describe, expect, it } from "vitest";
import { buildEnterpriseDemoSessionRequestBody } from "./enterpriseAuthRequest";

describe("enterprise auth request", () => {
  it("builds demo session bootstrap request body", () => {
    expect(
      buildEnterpriseDemoSessionRequestBody({
        userId: "actor_001",
        deviceName: "Digentra Classroom Web Preview"
      })
    ).toEqual({
      userId: "actor_001",
      deviceName: "Digentra Classroom Web Preview"
    });
  });
});
