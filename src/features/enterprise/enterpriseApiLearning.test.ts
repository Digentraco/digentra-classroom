import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  retryEnterpriseLmsSyncRun,
  syncEnterpriseAssignmentToLms,
  updateEnterpriseAssignmentDelivery
} from "./enterpriseApiLearning";
import { enterpriseSnapshot } from "./mockEnterpriseData";

const mocks = vi.hoisted(() => ({
  enterpriseFetch: vi.fn(),
  enterpriseHeaders: vi.fn(() => ({
    "x-digentra-test": "enterprise"
  })),
  enterpriseIdempotencyKey: vi.fn((scope: string) => `${scope}:unit`)
}));

vi.mock("@/config/appConfig", () => ({
  API_BASE_URL: "https://api.digentra.example"
}));

vi.mock("./enterpriseApiRuntime", () => ({
  enterpriseFetch: mocks.enterpriseFetch,
  enterpriseHeaders: mocks.enterpriseHeaders,
  enterpriseIdempotencyKey: mocks.enterpriseIdempotencyKey
}));

describe("enterprise learning API side-effect mutations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sends Idempotency-Key for assignment LMS sync", async () => {
    mocks.enterpriseFetch.mockResolvedValueOnce(
      Response.json({
        snapshot: enterpriseSnapshot,
        success: true
      })
    );

    await syncEnterpriseAssignmentToLms({
      assignmentId: "assignment_unit",
      integrationId: "google_classroom"
    });

    expect(mocks.enterpriseFetch).toHaveBeenCalledWith(
      "https://api.digentra.example/api/enterprise/assignments/assignment_unit/lms-sync",
      expect.objectContaining({
        body: JSON.stringify({
          integrationId: "google_classroom"
        }),
        headers: {
          "Idempotency-Key": "assignment-lms-sync:unit",
          "x-digentra-test": "enterprise"
        },
        method: "POST"
      })
    );
  });

  it("sends Idempotency-Key for LMS sync retries", async () => {
    mocks.enterpriseFetch.mockResolvedValueOnce(
      Response.json({
        snapshot: enterpriseSnapshot,
        success: true
      })
    );

    await retryEnterpriseLmsSyncRun({
      runId: "lms_sync_run_unit",
      integrationId: "google_classroom"
    });

    expect(mocks.enterpriseFetch).toHaveBeenCalledWith(
      "https://api.digentra.example/api/enterprise/lms-sync-runs/lms_sync_run_unit/retry",
      expect.objectContaining({
        body: JSON.stringify({
          integrationId: "google_classroom"
        }),
        headers: {
          "Idempotency-Key": "lms-sync-retry:unit",
          "x-digentra-test": "enterprise"
        },
        method: "POST"
      })
    );
  });

  it("sends Idempotency-Key for assignment delivery updates", async () => {
    mocks.enterpriseFetch.mockResolvedValueOnce(
      Response.json({
        snapshot: enterpriseSnapshot,
        success: true
      })
    );

    await updateEnterpriseAssignmentDelivery({
      action: "publish",
      assignmentId: "assignment_unit",
      note: "Ready for class."
    });

    expect(mocks.enterpriseFetch).toHaveBeenCalledWith(
      "https://api.digentra.example/api/enterprise/assignments/assignment_unit/delivery",
      expect.objectContaining({
        body: JSON.stringify({
          action: "publish",
          note: "Ready for class."
        }),
        headers: {
          "Idempotency-Key": "assignment-delivery:unit",
          "x-digentra-test": "enterprise"
        },
        method: "POST"
      })
    );
  });
});
