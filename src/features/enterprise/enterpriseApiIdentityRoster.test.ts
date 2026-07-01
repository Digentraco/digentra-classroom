import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  retryEnterpriseIdentityProviderDirectoryEvent,
  runEnterpriseIdentityProviderDirectorySync,
  runEnterpriseIdentityProviderDirectorySyncJob,
  runEnterpriseRosterSyncJob,
  upsertEnterpriseIdentityProviderDirectorySyncJob,
  upsertEnterpriseRosterSyncJob
} from "./enterpriseApiIdentityRoster";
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

describe("enterprise identity roster API mutations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sends Idempotency-Key for roster sync job upserts", async () => {
    mocks.enterpriseFetch.mockResolvedValueOnce(
      Response.json({
        snapshot: enterpriseSnapshot,
        success: true
      })
    );

    await upsertEnterpriseRosterSyncJob({
      enabled: true,
      frequency: "daily",
      mode: "dry_run",
      providerName: "SIS",
      samplePayload: {},
      source: "sis"
    });

    expect(mocks.enterpriseFetch).toHaveBeenCalledWith(
      "https://api.digentra.example/api/enterprise/roster/sync-jobs",
      expect.objectContaining({
        body: JSON.stringify({
          enabled: true,
          frequency: "daily",
          mode: "dry_run",
          providerName: "SIS",
          samplePayload: {},
          source: "sis"
        }),
        headers: {
          "Idempotency-Key": "roster-sync-job:unit",
          "x-digentra-test": "enterprise"
        },
        method: "POST"
      })
    );
  });

  it("sends Idempotency-Key for roster sync job runs", async () => {
    mocks.enterpriseFetch.mockResolvedValueOnce(
      Response.json({
        importRun: {
          id: "import_run_unit"
        },
        snapshot: enterpriseSnapshot,
        success: true,
        syncRun: {
          id: "sync_run_unit"
        }
      })
    );

    await runEnterpriseRosterSyncJob({
      jobId: "roster_sync_job_unit"
    });

    expect(mocks.enterpriseFetch).toHaveBeenCalledWith(
      "https://api.digentra.example/api/enterprise/roster/sync-jobs/roster_sync_job_unit/run",
      expect.objectContaining({
        headers: {
          "Idempotency-Key": "roster-sync-job-run:unit",
          "x-digentra-test": "enterprise"
        },
        method: "POST"
      })
    );
  });

  it("sends Idempotency-Key for direct IdP directory sync", async () => {
    mocks.enterpriseFetch.mockResolvedValueOnce(
      Response.json({
        snapshot: enterpriseSnapshot,
        success: true,
        syncRun: {
          id: "idp_sync_run_unit"
        }
      })
    );

    await runEnterpriseIdentityProviderDirectorySync({
      providerName: "Google Workspace",
      mode: "apply",
      users: [
        {
          email: "teacher@school.example",
          status: "active"
        }
      ]
    });

    expect(mocks.enterpriseFetch).toHaveBeenCalledWith(
      "https://api.digentra.example/api/enterprise/security/idp-directory-sync",
      expect.objectContaining({
        body: JSON.stringify({
          providerName: "Google Workspace",
          mode: "apply",
          users: [
            {
              email: "teacher@school.example",
              status: "active"
            }
          ]
        }),
        headers: {
          "Idempotency-Key": "idp-directory-sync:unit",
          "x-digentra-test": "enterprise"
        },
        method: "POST"
      })
    );
  });

  it("sends Idempotency-Key for IdP directory sync job upserts", async () => {
    mocks.enterpriseFetch.mockResolvedValueOnce(
      Response.json({
        snapshot: enterpriseSnapshot,
        success: true
      })
    );

    await upsertEnterpriseIdentityProviderDirectorySyncJob({
      enabled: true,
      frequency: "daily",
      mode: "apply",
      providerName: "Google Workspace",
      sampleUsers: [
        {
          email: "teacher@school.example",
          status: "active"
        }
      ]
    });

    expect(mocks.enterpriseFetch).toHaveBeenCalledWith(
      "https://api.digentra.example/api/enterprise/security/idp-directory-sync/jobs",
      expect.objectContaining({
        headers: {
          "Idempotency-Key": "idp-directory-sync-job:unit",
          "x-digentra-test": "enterprise"
        },
        method: "POST"
      })
    );
  });

  it("sends Idempotency-Key for IdP directory sync job runs", async () => {
    mocks.enterpriseFetch.mockResolvedValueOnce(
      Response.json({
        event: {
          id: "idp_event_unit"
        },
        job: {
          id: "idp_job_unit"
        },
        snapshot: enterpriseSnapshot,
        success: true,
        syncRun: {
          id: "idp_sync_run_unit"
        }
      })
    );

    await runEnterpriseIdentityProviderDirectorySyncJob({
      jobId: "idp_job_unit",
      trigger: "manual"
    });

    expect(mocks.enterpriseFetch).toHaveBeenCalledWith(
      "https://api.digentra.example/api/enterprise/security/idp-directory-sync/jobs/idp_job_unit/run",
      expect.objectContaining({
        headers: {
          "Idempotency-Key": "idp-directory-sync-job-run:unit",
          "x-digentra-test": "enterprise"
        },
        method: "POST"
      })
    );
  });

  it("sends Idempotency-Key for IdP directory event retries", async () => {
    mocks.enterpriseFetch.mockResolvedValueOnce(
      Response.json({
        event: {
          id: "idp_event_unit"
        },
        snapshot: enterpriseSnapshot,
        success: true
      })
    );

    await retryEnterpriseIdentityProviderDirectoryEvent({
      eventId: "idp_event_unit"
    });

    expect(mocks.enterpriseFetch).toHaveBeenCalledWith(
      "https://api.digentra.example/api/enterprise/security/idp-directory-sync/events/idp_event_unit/retry",
      expect.objectContaining({
        headers: {
          "Idempotency-Key": "idp-directory-event-retry:unit",
          "x-digentra-test": "enterprise"
        },
        method: "POST"
      })
    );
  });
});
