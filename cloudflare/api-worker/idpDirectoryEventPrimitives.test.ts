import { describe, expect, it } from "vitest";
import { retryIdpDirectoryEventInputFromEventIdParam } from "./idpDirectoryEventPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

function expectInvalidPath(eventIdParam: string): void {
  try {
    retryIdpDirectoryEventInputFromEventIdParam(eventIdParam);
  } catch (error) {
    expect(error).toBeInstanceOf(WorkerAuthorizationError);
    expect(error).toMatchObject({
      code: "invalid_path_parameter",
      status: 400
    });
    return;
  }

  throw new Error("expected invalid IdP directory event path rejection");
}

describe("Worker IdP directory event primitives", () => {
  it("normalizes a valid retry event identifier", () => {
    expect(
      retryIdpDirectoryEventInputFromEventIdParam(
        "  idp_event_google_workspace_retry  "
      )
    ).toEqual({ eventId: "idp_event_google_workspace_retry" });
  });

  it("accepts identifiers at the 160-character path boundary", () => {
    const eventId = `idp_event_${"x".repeat(150)}`;

    expect(eventId).toHaveLength(160);
    expect(retryIdpDirectoryEventInputFromEventIdParam(eventId)).toEqual({ eventId });
  });

  it("rejects identifiers outside the IdP event namespace", () => {
    expectInvalidPath("directory_event_001");
    expectInvalidPath("idp_job_001");
  });

  it("rejects empty, malformed, and oversized path parameters", () => {
    expectInvalidPath("");
    expectInvalidPath("idp_event_bad/path");
    expectInvalidPath(`idp_event_${"x".repeat(151)}`);
  });
});
