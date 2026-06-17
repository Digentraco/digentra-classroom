import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  LocalTenantLaunchSignOffError,
  runLocalTenantLaunchSignOff
} from "./enterpriseLocalTenantLaunchSignOff";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  LaunchEvidencePacket
} from "./types";

const now = "2026-06-17T02:00:00.000Z";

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

function launchPacket(input?: {
  ownerStatus?: "ready" | "signed_off";
  approvalGateStatus?: "ready" | "blocked";
  warnings?: number;
  criticalRisks?: number;
  remediationActions?: number;
  recommendedActions?: string[];
}): LaunchEvidencePacket {
  return {
    ownerSignOff: {
      status: input?.ownerStatus ?? "ready"
    },
    approvalGate: {
      status: input?.approvalGateStatus ?? "ready",
      warnings: input?.warnings ?? 0,
      criticalRisks: input?.criticalRisks ?? 0,
      remediationActions: input?.remediationActions ?? 0,
      recommendedActions: input?.recommendedActions ?? []
    }
  } as LaunchEvidencePacket;
}

describe("enterprise local tenant launch sign-off", () => {
  it("signs off the tenant launch, advances lifecycle stage, and records audit evidence", () => {
    let buildCalls = 0;
    const result = runLocalTenantLaunchSignOff({
      input: {
        acknowledgeWarnings: true,
        acknowledgeCriticalRisks: true,
        note: "  Ready for district rollout.  "
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry,
      buildLaunchEvidencePacket: () => {
        buildCalls += 1;
        return buildCalls === 1
          ? launchPacket({
              warnings: 2,
              criticalRisks: 1,
              remediationActions: 3
            })
          : launchPacket({
              ownerStatus: "signed_off"
            });
      }
    });

    expect(result.snapshot.customerSuccessPlan).toMatchObject({
      lifecycleStage: "adoption",
      updatedAt: now
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "tenant.launch.signed_off",
      entityType: "enterprise",
      entityId: enterpriseSnapshot.tenant.id,
      metadata: {
        note: "Ready for district rollout.",
        warningsAcknowledged: true,
        criticalRisksAcknowledged: true,
        approvalGateStatus: "ready",
        criticalRisks: 1,
        remediationActions: 3,
        lifecycleStage: "adoption"
      }
    });
    expect(result.packet.ownerSignOff.status).toBe("signed_off");
    expect(buildCalls).toBe(2);
  });

  it("returns the existing packet without adding audit evidence when already signed off", () => {
    const existingAuditLog = [auditEntry("tenant.launch.signed_off", "enterprise", enterpriseSnapshot.tenant.id)];
    const existingPacket = launchPacket({
      ownerStatus: "signed_off"
    });
    const result = runLocalTenantLaunchSignOff({
      input: {
        acknowledgeWarnings: false
      },
      snapshot: snapshot(),
      auditLog: existingAuditLog,
      now,
      createAuditLogEntry: auditEntry,
      buildLaunchEvidencePacket: () => existingPacket
    });

    expect(result.auditLog).toEqual(existingAuditLog);
    expect(result.packet).toBe(existingPacket);
  });

  it("requires explicit acknowledgements for warning and critical-risk gates", () => {
    expect(() =>
      runLocalTenantLaunchSignOff({
        input: {
          acknowledgeWarnings: false
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry,
        buildLaunchEvidencePacket: () =>
          launchPacket({
            warnings: 1
          })
      })
    ).toThrow("Acknowledge launch warnings before sign-off.");

    expect(() =>
      runLocalTenantLaunchSignOff({
        input: {
          acknowledgeWarnings: true
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry,
        buildLaunchEvidencePacket: () =>
          launchPacket({
            criticalRisks: 1
          })
      })
    ).toThrow("Acknowledge critical enterprise risks and remediation evidence before sign-off.");
  });

  it("returns a state-carrying EnterpriseApiError when the launch approval gate is blocked", () => {
    let error: unknown;

    try {
      runLocalTenantLaunchSignOff({
        input: {
          acknowledgeWarnings: true,
          acknowledgeCriticalRisks: true
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry,
        buildLaunchEvidencePacket: () =>
          launchPacket({
            approvalGateStatus: "blocked",
            recommendedActions: ["Resolve blocked approvals.", "Attach risk evidence."]
          })
      });
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(EnterpriseApiError);
    expect(error).toBeInstanceOf(LocalTenantLaunchSignOffError);
    expect(error).toMatchObject({
      snapshot: expect.objectContaining({
        tenant: expect.objectContaining({
          id: enterpriseSnapshot.tenant.id
        })
      }),
      auditLog: []
    });
    expect((error as Error).message).toContain("Resolve blocked approvals.");
  });
});
