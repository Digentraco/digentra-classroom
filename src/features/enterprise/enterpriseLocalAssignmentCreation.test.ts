import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalAssignmentCreation } from "./enterpriseLocalAssignmentCreation";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  ApprovalRequest,
  AuditLogEntry,
  EnterpriseSnapshot
} from "./types";

const now = "2026-06-16T22:00:00.000Z";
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

function approvedResourceApproval(overrides: Partial<ApprovalRequest> = {}): ApprovalRequest {
  const resource = structuredClone(enterpriseSnapshot.templates[0].resource!);

  return {
    id: "approval_assignment_resource",
    tenantId: enterpriseSnapshot.tenant.id,
    requestType: "resource",
    title: resource.title,
    requesterName: enterpriseSnapshot.user.name,
    resourceType: resource.resourceType as ApprovalRequest["resourceType"],
    subject: resource.subject as ApprovalRequest["subject"],
    status: "approved",
    submittedAt: "2026-06-15T11:00:00.000Z",
    organizationUnitId: "org_school_northview_elementary",
    organizationUnitName: "Northview Elementary",
    riskFlags: [],
    resource,
    ...overrides
  };
}

describe("enterprise local assignment creation", () => {
  it("creates assignments with approved resources, readiness evidence, and audit metadata", () => {
    const baseSnapshot = snapshot();
    const approval = approvedResourceApproval();
    baseSnapshot.approvals = [approval, ...baseSnapshot.approvals];

    const result = runLocalAssignmentCreation({
      input: {
        title: "Water Cycle Homework",
        classroomId: "class_004",
        resourceType: "worksheet",
        dueAt: "2026-06-20T15:00:00.000Z",
        resource: approval.resource!,
        approvalId: approval.id
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      assignmentId: "assign_created_water_cycle",
      currentTimeMs,
      createAuditLogEntry: auditEntry
    });

    expect(result.assignment).toMatchObject({
      id: "assign_created_water_cycle",
      tenantId: enterpriseSnapshot.tenant.id,
      title: "Water Cycle Homework",
      classroomId: "class_004",
      resourceType: "worksheet",
      dueAt: "2026-06-20T15:00:00.000Z",
      status: "assigned",
      deliveryStatus: "ready",
      studentVisible: false,
      studentCompletionRate: 0,
      organizationUnitId: "org_school_northview_elementary",
      approvalId: "approval_assignment_resource",
      approvalStatus: "approved",
      resource: approval.resource,
      deliveryReadiness: {
        status: "ready",
        studentVisible: false,
        resourceReady: true,
        approvalReady: true,
        dueDateReady: true,
        blockers: []
      }
    });
    expect(result.snapshot.assignments[0]).toEqual(result.assignment);
    expect(result.auditLog[0]).toMatchObject({
      action: "assignment.created",
      entityType: "assignment",
      entityId: "assign_created_water_cycle",
      metadata: {
        classroomId: "class_004",
        resourceId: approval.resource?.id,
        resourceType: "worksheet",
        approvalId: "approval_assignment_resource",
        deliveryStatus: "ready"
      }
    });
  });

  it("auto-selects approved resource approvals when no approval id is provided", () => {
    const baseSnapshot = snapshot();
    const approval = approvedResourceApproval({ id: "approval_auto_selected" });
    baseSnapshot.approvals = [approval, ...baseSnapshot.approvals];

    const result = runLocalAssignmentCreation({
      input: {
        title: "Auto Approved Assignment",
        classroomId: "class_004",
        resourceType: "worksheet",
        dueAt: "2026-06-20T15:00:00.000Z",
        resource: approval.resource!
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      assignmentId: "assign_auto_approval",
      currentTimeMs,
      createAuditLogEntry: auditEntry
    });

    expect(result.assignment).toMatchObject({
      approvalId: "approval_auto_selected",
      approvalStatus: "approved"
    });
  });

  it("rejects assignments without approved curriculum review when tenant policy requires it", () => {
    const approval = approvedResourceApproval({ status: "pending" });

    expect(() =>
      runLocalAssignmentCreation({
        input: {
          title: "Unapproved Assignment",
          classroomId: "class_004",
          resourceType: "worksheet",
          dueAt: "2026-06-20T15:00:00.000Z",
          resource: approval.resource!,
          approvalId: approval.id
        },
        snapshot: {
          ...snapshot(),
          approvals: [approval]
        },
        auditLog: [],
        now,
        currentTimeMs,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
  });

  it("preserves readiness blockers for missing classrooms and past due dates when policy allows drafts", () => {
    const baseSnapshot = snapshot();
    baseSnapshot.securityPolicy = {
      ...baseSnapshot.securityPolicy,
      requireApprovalBeforeSharing: false
    };
    const resource = structuredClone(enterpriseSnapshot.templates[0].resource!);

    const result = runLocalAssignmentCreation({
      input: {
        title: "Draft Assignment",
        classroomId: "missing_classroom",
        resourceType: "worksheet",
        dueAt: "2026-06-01T15:00:00.000Z",
        resource
      },
      snapshot: baseSnapshot,
      auditLog: [],
      now,
      assignmentId: "assign_missing_classroom",
      currentTimeMs,
      createAuditLogEntry: auditEntry
    });

    expect(result.assignment).toMatchObject({
      id: "assign_missing_classroom",
      organizationUnitId: undefined,
      approvalId: undefined,
      approvalStatus: undefined,
      deliveryStatus: "not_ready",
      deliveryReadiness: {
        status: "not_ready",
        approvalReady: true,
        dueDateReady: false,
        blockers: expect.arrayContaining([
          "Classroom is missing.",
          "Due date must be in the future before publishing."
        ])
      }
    });
  });
});
