import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalCustomerSuccessMilestoneUpdate } from "./enterpriseLocalCustomerSuccessMilestoneUpdate";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-17T16:00:00.000Z";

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

describe("enterprise local customer success milestone update", () => {
  it("marks milestones completed with note, timestamp, plan updatedAt, and audit evidence", () => {
    const result = runLocalCustomerSuccessMilestoneUpdate({
      input: {
        id: "success_teacher_enablement",
        status: "completed",
        note: "  Training completed with curriculum leads.  "
      },
      snapshot: snapshot(),
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.milestone).toMatchObject({
      id: "success_teacher_enablement",
      status: "completed",
      note: "Training completed with curriculum leads.",
      completedAt: now,
      updatedAt: now
    });
    expect(result.snapshot.customerSuccessPlan.updatedAt).toBe(now);
    expect(result.snapshot.customerSuccessPlan.milestones.find((item) => item.id === "success_teacher_enablement")).toEqual(
      result.milestone
    );
    expect(result.auditLog[0]).toMatchObject({
      action: "success.milestone.updated",
      entityType: "success_plan",
      entityId: "success_teacher_enablement",
      metadata: {
        status: "completed",
        note: "Training completed with curriculum leads."
      }
    });
  });

  it("clears completion evidence when a completed milestone moves back to in progress", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.customerSuccessPlan = {
      ...baseSnapshot.customerSuccessPlan,
      milestones: baseSnapshot.customerSuccessPlan.milestones.map((milestone) =>
        milestone.id === "success_renewal_packet"
          ? {
              ...milestone,
              status: "completed",
              completedAt: "2026-06-01T00:00:00.000Z",
              note: "Prior packet"
            }
          : milestone
      )
    };
    const result = runLocalCustomerSuccessMilestoneUpdate({
      input: {
        id: "success_renewal_packet",
        status: "in_progress"
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.milestone).toMatchObject({
      status: "in_progress",
      note: "Prior packet",
      completedAt: undefined,
      updatedAt: now
    });
  });

  it("rejects missing customer success milestones", () => {
    expect(() =>
      runLocalCustomerSuccessMilestoneUpdate({
        input: {
          id: "missing_success_milestone",
          status: "completed"
        },
        snapshot: snapshot(),
        auditLog: [],
        now,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
  });
});
