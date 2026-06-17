import { describe, expect, it } from "vitest";
import {
  buildRetryLmsSyncRunRequestBody,
  buildSyncAssignmentToLmsRequestBody
} from "./enterpriseLmsSyncRequest";

describe("enterprise LMS sync request", () => {
  it("builds assignment sync body without duplicating assignment id", () => {
    const body = buildSyncAssignmentToLmsRequestBody({
      assignmentId: "assignment_001",
      integrationId: "lms_google_classroom"
    });

    expect(body).toEqual({
      integrationId: "lms_google_classroom"
    });
    expect("assignmentId" in body).toBe(false);
  });

  it("builds retry body without duplicating run id", () => {
    const body = buildRetryLmsSyncRunRequestBody({
      runId: "sync_run_001",
      integrationId: "lms_canvas"
    });

    expect(body).toEqual({
      integrationId: "lms_canvas"
    });
    expect("runId" in body).toBe(false);
  });
});
