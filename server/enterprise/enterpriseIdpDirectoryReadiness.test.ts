import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseSnapshot,
  IdentityProviderDirectoryEventQueueItem,
  IdentityProviderDirectorySyncJob,
  IdentityProviderDirectorySyncRun
} from "../../src/features/enterprise/types";
import { buildEnterpriseIdpDirectoryReadinessSummary } from "./enterpriseIdpDirectoryReadiness";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function snapshotFixture(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    idpDirectoryEventQueue: [],
    idpDirectorySyncJobs: [],
    idpDirectorySyncRuns: [],
    ...overrides
  };
}

function syncJob(overrides: Partial<IdentityProviderDirectorySyncJob> = {}): IdentityProviderDirectorySyncJob {
  return {
    id: "idp_job_unit",
    tenantId: enterpriseSnapshot.tenant.id,
    providerName: "Google Workspace SCIM",
    adapter: "google_workspace",
    enabled: true,
    frequency: "daily",
    mode: "dry_run",
    status: "scheduled",
    deprovisionMissingUsers: false,
    webhookEnabled: true,
    webhookSecretConfigured: true,
    sampleUsers: [],
    updatedAt: "2026-06-14T00:00:00.000Z",
    ...overrides
  };
}

function syncRun(overrides: Partial<IdentityProviderDirectorySyncRun> = {}): IdentityProviderDirectorySyncRun {
  return {
    id: "idp_run_unit",
    tenantId: enterpriseSnapshot.tenant.id,
    jobId: "idp_job_unit",
    providerName: "Google Workspace SCIM",
    mode: "apply",
    trigger: "manual",
    status: "completed",
    summary: {
      usersSeen: 2,
      staffToCreate: 1,
      staffToUpdate: 1,
      staffToDeprovision: 0,
      sessionsToRevoke: 0,
      skipped: 0,
      warnings: 0,
      errors: 0
    },
    issues: [],
    requestedById: "user_001",
    requestedByName: "Unit Test Admin",
    createdAt: "2026-06-14T00:00:00.000Z",
    appliedAt: "2026-06-14T00:05:00.000Z",
    ...overrides
  };
}

function queuedEvent(
  overrides: Partial<IdentityProviderDirectoryEventQueueItem> = {}
): IdentityProviderDirectoryEventQueueItem {
  return {
    id: "idp_event_unit",
    tenantId: enterpriseSnapshot.tenant.id,
    jobId: "idp_job_unit",
    providerName: "Google Workspace SCIM",
    adapter: "google_workspace",
    trigger: "webhook",
    mode: "apply",
    status: "queued",
    users: [],
    deprovisionMissingUsers: false,
    payloadHash: "payload_hash",
    userCount: 0,
    attempts: 0,
    maxAttempts: 3,
    createdAt: "2026-06-14T00:00:00.000Z",
    updatedAt: "2026-06-14T00:00:00.000Z",
    ...overrides
  };
}

describe("enterprise IdP directory readiness", () => {
  it("needs attention before a job or reconciliation run exists", () => {
    const summary = buildEnterpriseIdpDirectoryReadinessSummary(snapshotFixture());

    expect(summary.status).toBe("needs_attention");
    expect(summary.recommendedActions).toContain(
      "Run an IdP directory dry-run and apply clean reconciliation results."
    );
    expect(summary.recommendedActions).toContain("Configure a signed IdP webhook before automated rollout.");
  });

  it("is ready when a completed reconciliation run and signed webhook evidence exist", () => {
    const summary = buildEnterpriseIdpDirectoryReadinessSummary(
      snapshotFixture({
        idpDirectorySyncJobs: [syncJob()],
        idpDirectorySyncRuns: [syncRun()]
      })
    );

    expect(summary.status).toBe("ready");
    expect(summary.enabledJobs).toBe(1);
    expect(summary.completedRuns).toBe(1);
    expect(summary.webhookConfigured).toBe(true);
    expect(summary.latestRunAt).toBe("2026-06-14T00:05:00.000Z");
    expect(summary.recommendedActions).toEqual([]);
  });

  it("blocks readiness for blocked runs and dead-lettered webhook events", () => {
    const summary = buildEnterpriseIdpDirectoryReadinessSummary(
      snapshotFixture({
        idpDirectoryEventQueue: [
          queuedEvent({ id: "event_retry", status: "retrying" }),
          queuedEvent({ id: "event_dead_letter", status: "dead_letter" })
        ],
        idpDirectorySyncJobs: [syncJob({ webhookEnabled: false, webhookSecretConfigured: false })],
        idpDirectorySyncRuns: [
          syncRun({
            status: "blocked",
            summary: {
              usersSeen: 1,
              staffToCreate: 0,
              staffToUpdate: 0,
              staffToDeprovision: 0,
              sessionsToRevoke: 0,
              skipped: 0,
              warnings: 0,
              errors: 1
            }
          })
        ]
      })
    );

    expect(summary.status).toBe("blocked");
    expect(summary.blockedRuns).toBe(1);
    expect(summary.retryingEvents).toBe(1);
    expect(summary.deadLetterEvents).toBe(1);
    expect(summary.recommendedActions).toEqual([
      "Resolve dead-lettered IdP directory events.",
      "Fix blocked IdP directory sync issues and rerun reconciliation.",
      "Configure a signed IdP webhook before automated rollout."
    ]);
  });
});
