import { describe, expect, it } from "vitest";
import { buildUpdateWorkspaceModeRequestBody } from "./enterpriseWorkspaceRequest";

describe("enterprise workspace request", () => {
  it("builds workspace mode request body", () => {
    expect(buildUpdateWorkspaceModeRequestBody("school")).toEqual({
      mode: "school"
    });
  });
});
