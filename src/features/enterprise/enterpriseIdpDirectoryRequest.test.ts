import { describe, expect, it } from "vitest";
import { buildRunIdentityProviderDirectorySyncJobRequestBody } from "./enterpriseIdpDirectoryRequest";

describe("enterprise IDP directory request", () => {
  it("builds sync job run body without duplicating job id", () => {
    const body = buildRunIdentityProviderDirectorySyncJobRequestBody({
      jobId: "idp_job_001",
      trigger: "manual"
    });

    expect(body).toEqual({
      trigger: "manual"
    });
    expect("jobId" in body).toBe(false);
  });
});
