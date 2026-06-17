import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  LocalTenantLaunchActivationError,
  runLocalTenantLaunchActivation
} from "./enterpriseLocalTenantLaunchActivation";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseRiskRegister,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-18T12:00:00.000Z";
const actorId = "user_001";

function snapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...structuredClone(enterpriseSnapshot),
    ...overrides
  };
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

function readySnapshot(warnings = 0): EnterpriseSnapshot {
  return snapshot({
    tenant: {
      ...enterpriseSnapshot.tenant,
      status: "implementation"
    },
    launchReadiness: {
      ready: true,
      generatedAt: now,
      blockers: 0,
      warnings,
      requiredSteps: 8,
      completedRequiredSteps: 8,
      checks: warnings
        ? [
            {
              id: "billing_capacity",
              category: "capacity",
              title: "Billing and capacity limits",
              status: "warning",
              blocking: false,
              message: "Capacity is within limits; billing is trialing."
            }
          ]
        : []
    }
  });
}

function riskRegister(critical = 0): EnterpriseRiskRegister {
  return {
    tenantId: enterpriseSnapshot.tenant.id,
    generatedAt: now,
    total: critical,
    critical,
    warning: 0,
    info: 0,
    open: critical,
    watch: 0,
    resolved: 0,
    topRisks: [],
    items: []
  };
}

describe("enterprise local tenant launch activation", () => {
  it("activates ready tenants and records launch audit evidence", () => {
    const result = runLocalTenantLaunchActivation({
      input: {
        acknowledgeWarnings: true
      },
      snapshot: readySnapshot(1),
      auditLog: [],
      actorId,
      recomputeSnapshot: (input) => input,
      buildRiskRegister: () => riskRegister(0),
      buildRiskRemediationPlanFromAudit: () => undefined,
      createAuditLogEntry: auditEntry
    });

    expect(result.snapshot.tenant.status).toBe("active");
    expect(result.auditLog[0]).toMatchObject({
      action: "tenant.launch.activated",
      entityType: "enterprise",
      entityId: enterpriseSnapshot.tenant.id,
      metadata: {
        warnings: 1,
        warningsAcknowledged: true,
        criticalRisks: 0,
        remediationActions: 0,
        warningChecks: "Billing and capacity limits",
        requiredSteps: 8,
        completedRequiredSteps: 8
      }
    });
  });

  it("returns active tenants without adding audit evidence", () => {
    const previousAudit = auditEntry("workspace.mode.updated", "workspace", enterpriseSnapshot.user.id);
    const activeSnapshot = snapshot({
      tenant: {
        ...enterpriseSnapshot.tenant,
        status: "active"
      }
    });
    const result = runLocalTenantLaunchActivation({
      snapshot: activeSnapshot,
      auditLog: [previousAudit],
      actorId,
      recomputeSnapshot: (input) => input,
      createAuditLogEntry: auditEntry
    });

    expect(result.snapshot).toBe(activeSnapshot);
    expect(result.auditLog).toEqual([previousAudit]);
  });

  it("blocks launch activation when readiness checks are blocked", () => {
    let error: unknown;

    try {
      runLocalTenantLaunchActivation({
        snapshot: snapshot(),
        auditLog: [],
        actorId,
        recomputeSnapshot: (input) => input,
        createAuditLogEntry: auditEntry
      });
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(EnterpriseApiError);
    expect(error).toBeInstanceOf(LocalTenantLaunchActivationError);
    expect((error as Error).message).toContain("Required rollout checklist");
    expect(error).toMatchObject({
      auditLog: [
        expect.objectContaining({
          action: "tenant.launch.blocked",
          metadata: expect.objectContaining({
            blockedChecks: "Required rollout checklist"
          })
        })
      ]
    });
  });

  it("requires warning acknowledgement before activation", () => {
    expect(() =>
      runLocalTenantLaunchActivation({
        snapshot: readySnapshot(1),
        auditLog: [],
        actorId,
        recomputeSnapshot: (input) => input,
        buildRiskRegister: () => riskRegister(0),
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Acknowledge warnings before activation.");
  });

  it("blocks critical risk activation without remediation evidence", () => {
    expect(() =>
      runLocalTenantLaunchActivation({
        input: {
          acknowledgeWarnings: true
        },
        snapshot: readySnapshot(0),
        auditLog: [],
        actorId,
        recomputeSnapshot: (input) => input,
        buildRiskRegister: () => riskRegister(2),
        buildRiskRemediationPlanFromAudit: () => undefined,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("create a critical risk remediation plan before activation");
  });
});
