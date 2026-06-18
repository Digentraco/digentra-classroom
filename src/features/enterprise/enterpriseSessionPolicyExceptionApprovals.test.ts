import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  applySessionPolicyExceptionApproval,
  applySessionPolicyExceptionApprovalStatus
} from "./enterpriseSessionPolicyExceptionApprovals";
import { buildEnterpriseDeviceRevocationQueue } from "./enterpriseSessionSecurityPolicy";
import type { AuditLogEntry, EnterpriseSnapshot } from "./types";

const now = "2026-06-13T15:00:00.000Z";
const actor = {
  id: "user_001",
  name: "Aylin Demir"
};

function auditLogEntry(
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    id: `audit_${action}_${entityId ?? "none"}`,
    tenantId: enterpriseSnapshot.tenant.id,
    actorId: actor.id,
    actorName: actor.name,
    actorRoles: ["owner"],
    action,
    entityType,
    entityId,
    createdAt: now,
    metadata
  };
}

function snapshotWithRiskSession(): EnterpriseSnapshot {
  return {
    ...enterpriseSnapshot,
    sessionPolicyExceptionApprovals: [],
    sessions: [
      {
        ...enterpriseSnapshot.sessions[0],
        id: "session_policy_exception_unit",
        deviceName: "Personal Chrome",
        deviceTrustLevel: "untrusted",
        expiresAt: "2026-06-14T15:00:00.000Z",
        reauthRequiredAt: "2026-06-13T14:00:00.000Z",
        status: "active"
      }
    ]
  };
}

describe("enterprise session policy exception approvals", () => {
  it("creates a policy exception approval with review task, notification, and audit evidence", () => {
    const result = applySessionPolicyExceptionApproval({
      actor,
      createAuditLogEntry: auditLogEntry,
      id: "session_policy_exception_unit_approval",
      now,
      reviewerNote: "Security owner will review device exception.",
      sessionId: "session_policy_exception_unit",
      snapshot: snapshotWithRiskSession()
    });

    expect(result.approval).toMatchObject({
      exceptionTtlHours: 8,
      id: "session_policy_exception_unit_approval",
      mobileRecoveryRequired: true,
      privilegedSession: true,
      status: "pending",
      riskLevel: "critical",
      riskScore: 100,
      reasonCodes: ["reauth_due", "untrusted_device"]
    });
    expect(result.snapshot.sessionPolicyExceptionApprovals).toHaveLength(1);
    expect(result.snapshot.reviewTasks[0]).toMatchObject({
      approvalId: "session_policy_exception_unit_approval",
      assignedRole: "owner",
      taskType: "session_policy_exception_approval",
      priority: "urgent"
    });
    expect(result.snapshot.adminNotifications[0]).toMatchObject({
      category: "security",
      title: "Privileged session anomaly requires approval"
    });
    expect(result.auditLog.map((entry) => entry.action)).toEqual([
      "review.task.created",
      "session.policy_exception.requested"
    ]);
  });

  it("prevents duplicate active exception approvals for a session", () => {
    const created = applySessionPolicyExceptionApproval({
      actor,
      createAuditLogEntry: auditLogEntry,
      id: "session_policy_exception_duplicate",
      now,
      sessionId: "session_policy_exception_unit",
      snapshot: snapshotWithRiskSession()
    });

    expect(() =>
      applySessionPolicyExceptionApproval({
        actor,
        createAuditLogEntry: auditLogEntry,
        id: "session_policy_exception_duplicate_2",
        now,
        sessionId: "session_policy_exception_unit",
        snapshot: created.snapshot
      })
    ).toThrow("An active session policy exception approval already exists");
  });

  it("blocks policy exception approval for expired sessions", () => {
    const snapshot = snapshotWithRiskSession();

    expect(() =>
      applySessionPolicyExceptionApproval({
        actor,
        createAuditLogEntry: auditLogEntry,
        id: "session_policy_exception_expired",
        now,
        sessionId: "session_policy_exception_unit",
        snapshot: {
          ...snapshot,
          sessions: [
            {
              ...snapshot.sessions[0],
              expiresAt: "2026-06-13T14:59:00.000Z"
            }
          ]
        }
      })
    ).toThrow("Expired sessions cannot be approved as policy exceptions");
  });

  it("approves an exception, resolves review evidence, and keeps re-auth risk queued", () => {
    const created = applySessionPolicyExceptionApproval({
      actor,
      createAuditLogEntry: auditLogEntry,
      id: "session_policy_exception_review",
      now,
      sessionId: "session_policy_exception_unit",
      snapshot: snapshotWithRiskSession()
    });
    const reviewed = applySessionPolicyExceptionApprovalStatus({
      actor,
      approvalId: created.approval.id,
      createAuditLogEntry: auditLogEntry,
      now: "2026-06-13T15:30:00.000Z",
      reviewerNote: "Approved as a short-lived device exception.",
      snapshot: created.snapshot,
      status: "approved"
    });

    expect(reviewed.approval).toMatchObject({
      exceptionExpiresAt: "2026-06-13T23:30:00.000Z",
      status: "approved",
      reviewedByName: "Aylin Demir"
    });
    expect(reviewed.snapshot.reviewTasks[0]).toMatchObject({
      status: "completed",
      completedByName: "Aylin Demir"
    });
    expect(reviewed.snapshot.adminNotifications[0]).toMatchObject({
      status: "resolved"
    });
    expect(reviewed.auditLog.map((entry) => entry.action)).toEqual([
      "review.task.completed",
      "session.policy_exception.reviewed"
    ]);

    const queue = buildEnterpriseDeviceRevocationQueue(
      reviewed.snapshot.sessions,
      new Date(now).getTime(),
      reviewed.snapshot.sessionPolicyExceptionApprovals
    );

    expect(queue[0]).toMatchObject({
      approvedPolicyExceptionId: "session_policy_exception_review",
      idpPolicyException: false,
      reasonCodes: ["reauth_due", "approved_policy_exception"]
    });
  });

  it("reopens device risk when an approved policy exception expires", () => {
    const created = applySessionPolicyExceptionApproval({
      actor,
      createAuditLogEntry: auditLogEntry,
      id: "session_policy_exception_expiry",
      now,
      sessionId: "session_policy_exception_unit",
      snapshot: snapshotWithRiskSession()
    });
    const reviewed = applySessionPolicyExceptionApprovalStatus({
      actor,
      approvalId: created.approval.id,
      createAuditLogEntry: auditLogEntry,
      now: "2026-06-13T15:30:00.000Z",
      snapshot: created.snapshot,
      status: "approved"
    });
    const queue = buildEnterpriseDeviceRevocationQueue(
      reviewed.snapshot.sessions,
      new Date("2026-06-14T00:00:00.000Z").getTime(),
      reviewed.snapshot.sessionPolicyExceptionApprovals
    );

    expect(queue[0]).toMatchObject({
      expiredPolicyExceptionId: "session_policy_exception_expiry",
      idpPolicyException: true,
      policyExceptionExpired: true,
      reasonCodes: ["reauth_due", "untrusted_device", "expired_policy_exception"]
    });
    expect(queue[0].recommendedAction).toContain("approved device exception has expired");
  });
});
