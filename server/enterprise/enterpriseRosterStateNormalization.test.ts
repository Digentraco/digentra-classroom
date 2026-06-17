import { describe, expect, it } from "vitest";
import type {
  RosterImportIssueQueueItem,
  RosterImportRun,
  RosterSyncJob,
  RosterSyncRun
} from "../../src/features/enterprise/types";
import {
  normalizeRosterImportIssueQueue,
  normalizeRosterImportRuns,
  normalizeRosterSyncJobs,
  normalizeRosterSyncRuns
} from "./enterpriseRosterStateNormalization";

const now = "2026-06-15T13:00:00.000Z";

function summary() {
  return {
    classroomsSkipped: 0,
    classroomsToCreate: 0,
    conflicts: undefined as unknown as number,
    errors: 0,
    studentsSkipped: 0,
    studentsToCreate: 0,
    teachersSkipped: 0,
    teachersToCreate: 1,
    warnings: 0
  };
}

function importRun(overrides: Partial<RosterImportRun> = {}): RosterImportRun {
  return {
    createdAt: "",
    id: "roster_import_unit",
    issues: undefined as unknown as RosterImportRun["issues"],
    mode: "apply",
    requestedById: "user_unit",
    requestedByName: "Unit Admin",
    source: "csv",
    status: "applied",
    summary: summary(),
    tenantId: undefined as unknown as string,
    ...overrides
  };
}

function syncJob(overrides: Partial<RosterSyncJob> = {}): RosterSyncJob {
  return {
    enabled: true,
    frequency: "daily",
    id: "roster_sync_job_unit",
    mode: "apply",
    providerName: "ClassLink",
    samplePayload: undefined as unknown as RosterSyncJob["samplePayload"],
    source: "sis",
    status: "scheduled",
    tenantId: undefined as unknown as string,
    updatedAt: "",
    ...overrides
  };
}

function syncRun(overrides: Partial<RosterSyncRun> = {}): RosterSyncRun {
  return {
    completedAt: "",
    id: "roster_sync_run_unit",
    issueCount: 0,
    jobId: "roster_sync_job_unit",
    mode: "apply",
    providerName: "ClassLink",
    source: "sis",
    startedAt: "",
    status: "completed",
    summary: summary(),
    tenantId: undefined as unknown as string,
    ...overrides
  };
}

function issue(overrides: Partial<RosterImportIssueQueueItem> = {}): RosterImportIssueQueueItem {
  return {
    createdAt: "",
    id: "roster_issue_unit",
    importRunId: "roster_import_unit",
    issue: {
      level: "error",
      message: "Duplicate staff email.",
      rowIndex: 1,
      rowType: "teacher"
    },
    status: undefined as unknown as RosterImportIssueQueueItem["status"],
    tenantId: undefined as unknown as string,
    ...overrides
  };
}

describe("enterprise roster state normalization", () => {
  it("normalizes import runs with conflict and issue defaults", () => {
    const [normalized] = normalizeRosterImportRuns({
      now,
      runs: [importRun()],
      tenantId: "tenant_unit"
    });

    expect(normalized).toMatchObject({
      createdAt: now,
      issues: [],
      summary: {
        conflicts: 0
      },
      tenantId: "tenant_unit"
    });
  });

  it("normalizes sync job sample payload arrays", () => {
    const [normalized] = normalizeRosterSyncJobs({
      jobs: [syncJob()],
      now,
      tenantId: "tenant_unit"
    });

    expect(normalized).toMatchObject({
      samplePayload: {
        classrooms: [],
        students: [],
        teachers: []
      },
      tenantId: "tenant_unit",
      updatedAt: now
    });
  });

  it("normalizes sync run timestamps", () => {
    const [normalized] = normalizeRosterSyncRuns({
      now,
      runs: [syncRun()],
      tenantId: "tenant_unit"
    });

    expect(normalized).toMatchObject({
      completedAt: now,
      startedAt: now,
      tenantId: "tenant_unit"
    });
  });

  it("normalizes import issue queue status and created timestamp", () => {
    const [normalized] = normalizeRosterImportIssueQueue({
      issues: [issue()],
      now,
      tenantId: "tenant_unit"
    });

    expect(normalized).toMatchObject({
      createdAt: now,
      status: "open",
      tenantId: "tenant_unit"
    });
  });
});
