import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalLmsSyncRetry } from "./enterpriseLocalLmsSyncRetry";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-16T18:00:00.000Z";
const currentTimeMs = new Date(now).getTime();

function snapshot(): EnterpriseSnapshot {
  return structuredClone(enterpriseSnapshot);
}

function auditEntry(
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    id: `audit_${action}_${entityId ?? "none"}`,
    tenantId: enterpriseSnapshot.tenant.id,
    actorId: enterpriseSnapshot.user.id,
    actorName: enterpriseSnapshot.user.name,
    actorRoles: enterpriseSnapshot.user.roles,
    action,
    entityType,
    entityId,
    createdAt: now,
    metadata
  };
}

describe("enterprise local LMS sync retry", () => {
  it("retries failed LMS sync runs against a connected integration and updates assignment readiness", () => {
    const result = runLocalLmsSyncRetry({
      input: {
        runId: "lms_run_assign_002_failed",
        integrationId: "lms_google"
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      currentTimeMs,
      createAuditLogEntry: auditEntry
    });
    const assignment = result.snapshot.assignments.find((item) => item.id === "assign_002");
    const run = result.snapshot.lmsSyncRuns.find((item) => item.id === "lms_run_assign_002_failed");
    const expectedExternalUrl = "https://classroom.example.digentra.local/assignments/assign_002";

    expect(assignment).toMatchObject({
      id: "assign_002",
      lmsSyncStatus: "synced",
      lmsIntegrationId: "lms_google",
      lmsName: "Google Classroom",
      lmsSyncedAt: now,
      lmsExternalUrl: expectedExternalUrl
    });
    expect(run).toMatchObject({
      status: "synced",
      attempt: 2,
      integrationId: "lms_google",
      integrationName: "Google Classroom",
      startedAt: now,
      completedAt: now,
      nextRetryAt: undefined,
      externalUrl: expectedExternalUrl,
      errorMessage: undefined,
      triggeredById: enterpriseSnapshot.user.id,
      triggeredByName: enterpriseSnapshot.user.name
    });
    expect(result.auditLog.map((entry) => entry.action).slice(0, 2)).toEqual([
      "assignment.lms_sync.retry",
      "assignment.lms_synced"
    ]);
    expect(result.auditLog[0]).toMatchObject({
      entityId: "assign_002",
      metadata: {
        runId: "lms_run_assign_002_failed",
        attempt: 2,
        integrationId: "lms_google",
        integrationName: "Google Classroom"
      }
    });
  });

  it("rejects synced, exhausted, and disconnected retry attempts", () => {
    expect(() =>
      runLocalLmsSyncRetry({
        input: {
          runId: "lms_run_assign_001_synced"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        currentTimeMs,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("LMS sync run is already synced.");

    const exhaustedSnapshot = snapshot();
    exhaustedSnapshot.lmsSyncRuns = exhaustedSnapshot.lmsSyncRuns.map((run) =>
      run.id === "lms_run_assign_002_failed"
        ? {
            ...run,
            attempt: run.maxAttempts
          }
        : run
    );

    expect(() =>
      runLocalLmsSyncRetry({
        input: {
          runId: "lms_run_assign_002_failed",
          integrationId: "lms_google"
        },
        snapshot: exhaustedSnapshot,
        auditLog: [],
        now,
        currentTimeMs,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("LMS sync retry limit has been reached.");

    expect(() =>
      runLocalLmsSyncRetry({
        input: {
          runId: "lms_run_assign_002_failed"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        currentTimeMs,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
    expect(() =>
      runLocalLmsSyncRetry({
        input: {
          runId: "lms_run_assign_002_failed"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        currentTimeMs,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Assignment and connected LMS integration are required.");
  });
});
