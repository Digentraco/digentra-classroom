import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  normalizeRosterImportPayload,
  normalizeRosterSyncJobRunPayload
} from "./enterpriseRosterResponses";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  EnterpriseSnapshot,
  RosterImportRun,
  RosterSyncRun
} from "./types";

const now = "2026-06-17T18:30:00.000Z";

function snapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

const importRun: RosterImportRun = {
  id: "roster_import_test",
  tenantId: enterpriseSnapshot.tenant.id,
  source: "csv",
  mode: "apply",
  status: "applied",
  summary: {
    teachersToCreate: 1,
    teachersSkipped: 0,
    classroomsToCreate: 1,
    classroomsSkipped: 0,
    studentsToCreate: 1,
    studentsSkipped: 0,
    warnings: 0,
    errors: 0,
    conflicts: 0
  },
  issues: [],
  requestedById: enterpriseSnapshot.user.id,
  requestedByName: enterpriseSnapshot.user.name,
  createdAt: now,
  appliedAt: now
};

const syncRun: RosterSyncRun = {
  id: "roster_sync_test",
  tenantId: enterpriseSnapshot.tenant.id,
  jobId: "sync_sis_northview_daily",
  providerName: "Northview SIS",
  source: "sis",
  mode: "dry_run",
  status: "completed",
  importRunId: importRun.id,
  summary: importRun.summary,
  issueCount: 0,
  startedAt: now,
  completedAt: now
};

describe("enterprise roster response normalizers", () => {
  it("normalizes roster import payloads with snapshot defaults", () => {
    const result = normalizeRosterImportPayload({
      payload: {
        success: true,
        snapshot: {
          ...snapshot(),
          branding: undefined
        },
        importRun
      },
      responseOk: true,
      responseStatus: 200
    });

    expect(result.snapshot.branding).toEqual(enterpriseSnapshot.branding);
    expect(result.importRun).toBe(importRun);
  });

  it("normalizes roster sync job payloads", () => {
    const result = normalizeRosterSyncJobRunPayload({
      payload: {
        success: true,
        snapshot: snapshot(),
        syncRun,
        importRun
      },
      responseOk: true,
      responseStatus: 200
    });

    expect(result.syncRun).toBe(syncRun);
    expect(result.importRun).toBe(importRun);
  });

  it("uses remote roster error messages when the response fails", () => {
    expect(() =>
      normalizeRosterImportPayload({
        payload: {
          success: false,
          error: "Roster adapter rejected the payload."
        },
        responseOk: false,
        responseStatus: 422
      })
    ).toThrow(new EnterpriseApiError("Roster adapter rejected the payload."));
  });

  it("rejects incomplete success payloads with endpoint-specific fallback messages", () => {
    expect(() =>
      normalizeRosterSyncJobRunPayload({
        payload: {
          success: true,
          snapshot: snapshot(),
          syncRun
        },
        responseOk: true,
        responseStatus: 502
      })
    ).toThrow(new EnterpriseApiError("Roster sync failed with status 502."));
  });
});
