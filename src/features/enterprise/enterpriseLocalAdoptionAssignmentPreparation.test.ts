import { describe, expect, it } from "vitest";
import { runLocalAdoptionAssignmentPreparation } from "./enterpriseLocalAdoptionAssignmentPreparation";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type {
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-18T13:00:00.000Z";
const note = "Adoption readiness hardened by test.";

function snapshot(): EnterpriseSnapshot {
  return structuredClone({
    ...enterpriseSnapshot,
    securityPolicy: {
      ...enterpriseSnapshot.securityPolicy,
      allowStudentSelfAccess: true
    }
  });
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

describe("enterprise local adoption assignment preparation", () => {
  it("prepares draft assignments with generated resources, approval, readiness, and audit evidence", () => {
    const baseSnapshot = snapshot();
    const assignment = baseSnapshot.assignments.find((item) => item.id === "assign_002");

    if (!assignment) {
      throw new Error("Expected assign_002 fixture.");
    }

    const result = runLocalAdoptionAssignmentPreparation({
      assignmentsToPrepare: [assignment],
      snapshot: baseSnapshot,
      auditLog: [],
      note,
      now,
      createAuditLogEntry: auditEntry
    });
    const preparedAssignment = result.snapshot.assignments.find((item) => item.id === "assign_002");

    expect(preparedAssignment).toMatchObject({
      id: "assign_002",
      approvalStatus: "approved",
      deliveryStatus: "ready",
      studentVisible: false,
      resource: {
        id: "assign_002_adoption_resource",
        title: "Ancient Egypt Checkpoint",
        createdAt: now
      },
      deliveryReadiness: {
        status: "ready",
        resourceReady: true,
        approvalReady: true,
        dueDateReady: true
      }
    });
    expect(result.auditLog[0]).toMatchObject({
      action: "assignment.adoption_prepared",
      entityType: "assignment",
      entityId: "assign_002",
      metadata: {
        approvalStatus: "approved",
        dueAt: "2026-06-20T15:00:00.000Z",
        resourceId: "assign_002_adoption_resource",
        note
      }
    });
  });

  it("extends stale due dates before publishing adoption assignments", () => {
    const baseSnapshot = snapshot();
    const assignment = {
      ...baseSnapshot.assignments[1],
      dueAt: "2026-06-01T15:00:00.000Z"
    };

    const result = runLocalAdoptionAssignmentPreparation({
      assignmentsToPrepare: [assignment],
      snapshot: {
        ...baseSnapshot,
        assignments: [assignment]
      },
      auditLog: [],
      note,
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.snapshot.assignments[0]).toMatchObject({
      dueAt: "2026-06-25T13:00:00.000Z",
      deliveryReadiness: {
        dueDateReady: true
      }
    });
    expect(result.auditLog[0].metadata).toMatchObject({
      dueAt: "2026-06-25T13:00:00.000Z"
    });
  });

  it("returns the original snapshot and audit log when no assignments need preparation", () => {
    const baseSnapshot = snapshot();
    const previousAudit = auditEntry("workspace.mode.updated", "workspace", enterpriseSnapshot.user.id);
    const result = runLocalAdoptionAssignmentPreparation({
      assignmentsToPrepare: [],
      snapshot: baseSnapshot,
      auditLog: [previousAudit],
      note,
      now,
      createAuditLogEntry: auditEntry
    });

    expect(result.snapshot).toBe(baseSnapshot);
    expect(result.auditLog).toEqual([previousAudit]);
  });
});
