import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  EnterpriseContinuityBackupRun,
  EnterpriseRestoreDrill,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import {
  buildEnterpriseContinuitySummary,
  normalizeEnterpriseContinuityBackups,
  normalizeEnterpriseRestoreDrills
} from "./enterpriseContinuity";

const now = new Date("2026-06-14T12:00:00.000Z");

function backup(overrides: Partial<EnterpriseContinuityBackupRun>): EnterpriseContinuityBackupRun {
  return {
    encrypted: true,
    evidence: [],
    id: "backup_unit",
    recordCount: 1000,
    retentionUntil: "2026-09-30T00:00:00.000Z",
    rpoMinutes: 60,
    scope: "tenant_state",
    startedAt: "2026-06-14T08:00:00.000Z",
    status: "completed",
    storageRegion: "us-east-1",
    tenantId: "tenant_unit",
    ...overrides
  };
}

function restoreDrill(overrides: Partial<EnterpriseRestoreDrill>): EnterpriseRestoreDrill {
  return {
    backupRunId: "backup_unit",
    evidence: [],
    id: "restore_drill_unit",
    recoveredRecords: 1000,
    status: "passed",
    tenantId: "tenant_unit",
    testedAt: "2026-06-14T09:00:00.000Z",
    validationSummary: "Restore validation passed.",
    ...overrides
  };
}

function snapshot(input: {
  backups: EnterpriseContinuityBackupRun[];
  restoreDrills: EnterpriseRestoreDrill[];
}): EnterpriseSnapshot {
  return {
    continuityBackups: input.backups,
    restoreDrills: input.restoreDrills,
    tenant: { id: "tenant_unit" }
  } as EnterpriseSnapshot;
}

describe("enterprise continuity", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("normalizes backup defaults into retained encrypted evidence", () => {
    const [normalized] = normalizeEnterpriseContinuityBackups(
      [
        backup({
          encrypted: undefined as unknown as boolean,
          evidence: undefined as unknown as string[],
          recordCount: -4.4,
          retentionUntil: "",
          rpoMinutes: 12.6,
          startedAt: "",
          status: undefined as unknown as EnterpriseContinuityBackupRun["status"],
          storageRegion: "",
          tenantId: undefined as unknown as string
        })
      ],
      "tenant_normalized"
    );

    expect(normalized).toMatchObject({
      encrypted: true,
      evidence: [],
      recordCount: 0,
      retentionUntil: "2026-09-12T12:00:00.000Z",
      rpoMinutes: 13,
      startedAt: now.toISOString(),
      status: "completed",
      storageRegion: "us-east-1",
      tenantId: "tenant_normalized"
    });
  });

  it("normalizes restore drill defaults and actions from the normalized status", () => {
    const [scheduled, failed] = normalizeEnterpriseRestoreDrills(
      [
        restoreDrill({
          action: undefined,
          evidence: undefined as unknown as string[],
          recoveredRecords: -2.4,
          status: undefined as unknown as EnterpriseRestoreDrill["status"],
          tenantId: undefined as unknown as string,
          validationSummary: ""
        }),
        restoreDrill({
          action: undefined,
          id: "restore_failed",
          status: "failed"
        })
      ],
      "tenant_normalized"
    );

    expect(scheduled).toMatchObject({
      action: "Complete restore drill validation and attach evidence.",
      evidence: [],
      recoveredRecords: 0,
      status: "scheduled",
      tenantId: "tenant_normalized",
      validationSummary: "Restore drill validation is pending."
    });
    expect(failed.action).toBe("Open an incident and rerun restore validation after remediation.");
  });

  it("summarizes ready continuity when a current retained backup and passed drill exist", () => {
    const summary = buildEnterpriseContinuitySummary(
      snapshot({
        backups: [
          backup({
            completedAt: "2026-06-14T08:30:00.000Z",
            id: "backup_current",
            rpoMinutes: 45
          }),
          backup({
            completedAt: "2026-06-12T08:30:00.000Z",
            id: "backup_old",
            retentionUntil: "2026-06-01T00:00:00.000Z"
          })
        ],
        restoreDrills: [
          restoreDrill({
            id: "restore_current",
            rtoMinutes: 30,
            testedAt: "2026-06-14T09:00:00.000Z"
          })
        ]
      })
    );

    expect(summary).toMatchObject({
      backupRuns: 2,
      completedBackups: 2,
      encryptedBackups: 2,
      failedBackups: 0,
      latestBackupAt: "2026-06-14T08:30:00.000Z",
      latestRestoreDrillAt: "2026-06-14T09:00:00.000Z",
      latestRestoreDrillStatus: "passed",
      retainedBackups: 1,
      rpoMinutes: 45,
      rtoMinutes: 30,
      status: "ready",
      tenantId: "tenant_unit"
    });
    expect(summary.recommendedActions).toEqual([]);
  });

  it("blocks failed continuity evidence and flags stale restore drills", () => {
    const blocked = buildEnterpriseContinuitySummary(
      snapshot({
        backups: [
          backup({
            encrypted: false,
            failureReason: "Checksum mismatch",
            id: "backup_failed",
            status: "failed"
          })
        ],
        restoreDrills: [
          restoreDrill({
            id: "restore_failed",
            status: "failed"
          })
        ]
      })
    );
    const stale = buildEnterpriseContinuitySummary(
      snapshot({
        backups: [
          backup({
            completedAt: "2026-06-14T08:30:00.000Z"
          })
        ],
        restoreDrills: [
          restoreDrill({
            id: "restore_stale",
            testedAt: "2026-01-01T00:00:00.000Z"
          })
        ]
      })
    );

    expect(blocked.status).toBe("blocked");
    expect(blocked.recommendedActions).toEqual([
      "Schedule and complete a tenant-state backup run.",
      "Resolve failed backup runs and document remediation.",
      "Run a restore drill and attach validation evidence before launch expansion.",
      "Encrypt every retained backup before enterprise launch."
    ]);
    expect(stale).toMatchObject({
      latestRestoreDrillAt: "2026-01-01T00:00:00.000Z",
      status: "needs_attention"
    });
    expect(stale.recommendedActions).toEqual([
      "Run a restore drill and attach validation evidence before launch expansion."
    ]);
  });
});
