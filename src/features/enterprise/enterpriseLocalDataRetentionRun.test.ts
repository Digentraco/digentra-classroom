import { describe, expect, it } from "vitest";
import { runLocalDataRetention } from "./enterpriseLocalDataRetentionRun";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-17T09:00:00.000Z";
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

describe("enterprise local data retention run", () => {
  it("records deterministic dry-run retention evidence without removing data", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.securityPolicy = {
      ...baseSnapshot.securityPolicy,
      dataRetentionDays: 30,
      legalHoldEnabled: false,
      legalHoldReason: undefined
    };
    const result = runLocalDataRetention({
      input: {
        mode: "dry_run"
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      currentTimeMs,
      retentionRunId: "retention_dry_run_001",
      createAuditLogEntry: auditEntry
    });

    expect(result.run).toMatchObject({
      id: "retention_dry_run_001",
      tenantId: enterpriseSnapshot.tenant.id,
      mode: "dry_run",
      status: "completed",
      retentionDays: 30,
      cutoffDate: "2026-05-18T09:00:00.000Z",
      summary: {
        auditLog: 0,
        policyDecisions: 0,
        policyViolations: 0,
        expiredSessions: 0,
        expiredInvitations: 0
      },
      removed: {
        auditLog: 0,
        policyDecisions: 0,
        policyViolations: 0,
        expiredSessions: 0,
        expiredInvitations: 0
      },
      legalHoldEnabled: false,
      legalHoldReason: undefined,
      startedById: enterpriseSnapshot.user.id,
      startedByName: enterpriseSnapshot.user.name,
      createdAt: now,
      completedAt: now
    });
    expect(result.snapshot.retentionRuns[0]).toEqual(result.run);
    expect(result.auditLog[0]).toMatchObject({
      action: "data.retention.run",
      entityType: "retention_run",
      entityId: "retention_dry_run_001",
      metadata: {
        mode: "dry_run",
        legalHoldEnabled: false,
        legalHoldReason: null
      }
    });
  });

  it("carries legal hold evidence into apply runs", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.securityPolicy = {
      ...baseSnapshot.securityPolicy,
      dataRetentionDays: 365,
      legalHoldEnabled: true,
      legalHoldReason: "District litigation hold"
    };
    const result = runLocalDataRetention({
      input: {
        mode: "apply"
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      currentTimeMs,
      retentionRunId: "retention_apply_hold_001",
      createAuditLogEntry: auditEntry
    });

    expect(result.run).toMatchObject({
      mode: "apply",
      retentionDays: 365,
      cutoffDate: "2025-06-17T09:00:00.000Z",
      legalHoldEnabled: true,
      legalHoldReason: "District litigation hold"
    });
    expect(result.auditLog[0]).toMatchObject({
      metadata: {
        mode: "apply",
        legalHoldEnabled: true,
        legalHoldReason: "District litigation hold"
      }
    });
  });
});
