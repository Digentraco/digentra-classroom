import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  normalizeIdentityProviderDirectoryEventRetryPayload,
  normalizeIdentityProviderDirectorySyncJobRunPayload,
  normalizeIdentityProviderDirectorySyncPayload
} from "./enterpriseIdpDirectoryResponses";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  EnterpriseSnapshot,
  IdentityProviderDirectoryEventQueueItem,
  IdentityProviderDirectorySyncJob,
  IdentityProviderDirectorySyncRun
} from "./types";

const now = "2026-06-17T18:00:00.000Z";

function snapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

const syncRun: IdentityProviderDirectorySyncRun = {
  id: "idp_sync_run_test",
  tenantId: enterpriseSnapshot.tenant.id,
  jobId: "idp_job_test",
  providerName: "Google Workspace",
  mode: "dry_run",
  trigger: "manual",
  status: "completed",
  summary: {
    usersSeen: 1,
    staffToCreate: 1,
    staffToUpdate: 0,
    staffToDeprovision: 0,
    sessionsToRevoke: 0,
    skipped: 0,
    warnings: 0,
    errors: 0
  },
  issues: [],
  requestedById: "enterprise_actor_test",
  requestedByName: "Enterprise Admin",
  createdAt: now,
  appliedAt: now
};

const job: IdentityProviderDirectorySyncJob = {
  id: "idp_job_test",
  tenantId: enterpriseSnapshot.tenant.id,
  providerName: "Google Workspace",
  adapter: "google_workspace",
  enabled: true,
  frequency: "manual",
  mode: "dry_run",
  status: "scheduled",
  lastRunAt: now,
  lastRunStatus: "completed",
  deprovisionMissingUsers: false,
  webhookEnabled: true,
  webhookSecretConfigured: true,
  webhookSecret: "raw-job-webhook-secret",
  webhookSecretHash: "sha256:raw-job-webhook-secret",
  webhookSecretPreview: "raw-...cret",
  sampleUsers: [
    {
      externalId: "teacher_1",
      email: "teacher@example.edu",
      name: "Teacher One",
      status: "active"
    }
  ],
  updatedAt: now
};

const event: IdentityProviderDirectoryEventQueueItem = {
  id: "idp_event_test",
  tenantId: enterpriseSnapshot.tenant.id,
  jobId: job.id,
  providerName: job.providerName,
  adapter: job.adapter,
  trigger: "manual",
  mode: job.mode,
  status: "completed",
  users: job.sampleUsers,
  deprovisionMissingUsers: false,
  payloadHash: "hash_test",
  userCount: 1,
  attempts: 1,
  maxAttempts: 3,
  syncRunId: syncRun.id,
  createdAt: now,
  updatedAt: now,
  completedAt: now
};

describe("enterprise IdP directory response normalizers", () => {
  it("normalizes direct sync payloads with snapshot defaults", () => {
    const result = normalizeIdentityProviderDirectorySyncPayload({
      payload: {
        success: true,
        snapshot: snapshot(),
        syncRun
      },
      responseOk: true,
      responseStatus: 200
    });

    expect(result.snapshot.tenant.id).toBe(enterpriseSnapshot.tenant.id);
    expect(result.snapshot.idpDirectoryEventQueue).toEqual([]);
    expect(result.syncRun).toBe(syncRun);
  });

  it("normalizes job run payloads with optional event evidence", () => {
    const result = normalizeIdentityProviderDirectorySyncJobRunPayload({
      payload: {
        success: true,
        snapshot: snapshot(),
        syncRun,
        job,
        event
      },
      responseOk: true,
      responseStatus: 200
    });

    expect(result.job).toMatchObject({
      id: job.id,
      webhookEnabled: true,
      webhookSecretConfigured: true
    });
    expect(result.job).not.toHaveProperty("webhookSecret");
    expect(result.job).not.toHaveProperty("webhookSecretHash");
    expect(result.job).not.toHaveProperty("webhookSecretPreview");
    expect(JSON.stringify(result.job)).not.toContain("raw-job-webhook-secret");
    expect(result.event).toBe(event);
    expect(result.syncRun.id).toBe(syncRun.id);
  });

  it("normalizes event retry payloads", () => {
    const result = normalizeIdentityProviderDirectoryEventRetryPayload({
      payload: {
        success: true,
        snapshot: snapshot(),
        event,
        syncRun,
        job
      },
      responseOk: true,
      responseStatus: 200
    });

    expect(result.event.id).toBe(event.id);
    expect(result.syncRun).toBe(syncRun);
    expect(result.job).toMatchObject({
      id: job.id,
      webhookEnabled: true,
      webhookSecretConfigured: true
    });
    expect(result.job).not.toHaveProperty("webhookSecret");
    expect(result.job).not.toHaveProperty("webhookSecretHash");
    expect(result.job).not.toHaveProperty("webhookSecretPreview");
    expect(JSON.stringify(result.job)).not.toContain("raw-job-webhook-secret");
  });

  it("uses remote error messages when the response fails", () => {
    expect(() =>
      normalizeIdentityProviderDirectorySyncPayload({
        payload: {
          success: false,
          error: "Directory adapter credentials expired."
        },
        responseOk: false,
        responseStatus: 401
      })
    ).toThrow(new EnterpriseApiError("Directory adapter credentials expired."));
  });

  it("rejects incomplete success payloads with endpoint-specific fallback messages", () => {
    expect(() =>
      normalizeIdentityProviderDirectorySyncJobRunPayload({
        payload: {
          success: true,
          snapshot: snapshot(),
          syncRun
        },
        responseOk: true,
        responseStatus: 502
      })
    ).toThrow(new EnterpriseApiError("IdP directory sync job failed with status 502."));
  });
});
