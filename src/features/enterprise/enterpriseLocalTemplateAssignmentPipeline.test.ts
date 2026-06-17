import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import { runLocalTemplateAssignmentPipeline } from "./enterpriseLocalTemplateAssignmentPipeline";
import {
  AuditLogEntry,
  EnterpriseSnapshot,
  TemplateAssignmentPipelineInput
} from "./types";

const now = "2026-06-16T12:00:00.000Z";
const assignmentId = "local_assign_template_unit";

function snapshot(): EnterpriseSnapshot {
  return JSON.parse(JSON.stringify(enterpriseSnapshot)) as EnterpriseSnapshot;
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

function pipelineInput(overrides: Partial<TemplateAssignmentPipelineInput> = {}): TemplateAssignmentPipelineInput {
  return {
    templateId: "template_001",
    classroomId: "class_004",
    dueAt: "2099-06-20T15:00:00.000Z",
    attachRubric: true,
    publishImmediately: true,
    syncToLms: true,
    lmsIntegrationId: "lms_google",
    ...overrides
  };
}

describe("enterprise local template assignment pipeline", () => {
  it("creates a published template assignment with rubric, LMS sync, and audit evidence", () => {
    const initialSnapshot = snapshot();
    const result = runLocalTemplateAssignmentPipeline({
      input: pipelineInput({ title: "Water Cycle Launch Assignment" }),
      snapshot: initialSnapshot,
      auditLog: [],
      now,
      assignmentId,
      createAuditLogEntry: auditEntry
    });

    expect(result).toMatchObject({
      status: "created",
      blockers: [],
      warnings: []
    });
    expect(result.assignment).toMatchObject({
      id: assignmentId,
      title: "Water Cycle Launch Assignment",
      classroomId: "class_004",
      deliveryStatus: "delivered",
      studentVisible: true,
      approvalStatus: "approved",
      sourceTemplateId: "template_001",
      sourceTemplateVersionId: "tmplver_water_cycle_v1",
      lmsSyncStatus: "synced",
      lmsIntegrationId: "lms_google",
      lmsExternalUrl: `https://classroom.example.digentra.local/assignments/${assignmentId}`
    });
    expect(result.assignment.resource?.id).toBe(`res_template_water_cycle_assignment_${assignmentId}`);
    expect(result.assignment.rubric).toMatchObject({
      id: `rubric_${assignmentId}`,
      assignmentId,
      tenantId: enterpriseSnapshot.tenant.id
    });
    expect(result.template.usageCount).toBe(initialSnapshot.templates[0].usageCount + 1);
    expect(result.template).toMatchObject({
      lastAssignedAt: now,
      lastAssignedClassroomId: "class_004",
      lastAssignedByName: enterpriseSnapshot.user.name
    });
    expect(result.auditLog.map((entry) => entry.action).slice(0, 3)).toEqual([
      "assignment.lms_synced",
      "template.assignment.created",
      "assignment.created"
    ]);
    expect(result.auditLog[1]).toMatchObject({
      entityType: "template",
      entityId: "template_001",
      metadata: {
        assignmentId,
        classroomId: "class_004",
        rubricAttached: true,
        publishImmediately: true,
        syncToLms: true
      }
    });
  });

  it("keeps publish requested assignments in review when readiness blockers remain", () => {
    const blockedSnapshot = {
      ...snapshot(),
      securityPolicy: {
        ...enterpriseSnapshot.securityPolicy,
        allowStudentSelfAccess: false
      }
    };
    const result = runLocalTemplateAssignmentPipeline({
      input: pipelineInput({
        syncToLms: false,
        lmsIntegrationId: undefined,
        dueAt: "2000-01-01T00:00:00.000Z"
      }),
      snapshot: blockedSnapshot,
      auditLog: [],
      now,
      assignmentId,
      createAuditLogEntry: auditEntry
    });

    expect(result.status).toBe("needs_review");
    expect(result.assignment).toMatchObject({
      deliveryStatus: "blocked",
      studentVisible: false,
      deliveredAt: undefined
    });
    expect(result.blockers).toEqual(
      expect.arrayContaining([
        "Student self-access is disabled for this tenant.",
        "Due date must be in the future before publishing."
      ])
    );
    expect(result.warnings).toContain(
      "Publish was requested, but delivery blockers kept this assignment in draft readiness."
    );
  });

  it("rejects templates that are unavailable, unsafe, incomplete, or tied to invalid LMS sync", () => {
    expect(() =>
      runLocalTemplateAssignmentPipeline({
        input: pipelineInput({ templateId: "missing_template" }),
        snapshot: snapshot(),
        auditLog: [],
        now,
        assignmentId,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Template was not found.");

    expect(() =>
      runLocalTemplateAssignmentPipeline({
        input: pipelineInput({ templateId: "template_003" }),
        snapshot: snapshot(),
        auditLog: [],
        now,
        assignmentId,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Template must be published and school-safe before it can create assignments.");

    expect(() =>
      runLocalTemplateAssignmentPipeline({
        input: pipelineInput({ templateId: "template_002" }),
        snapshot: snapshot(),
        auditLog: [],
        now,
        assignmentId,
        createAuditLogEntry: auditEntry
      })
    ).toThrow("Template has no attached resource to assign.");

    expect(() =>
      runLocalTemplateAssignmentPipeline({
        input: pipelineInput({ lmsIntegrationId: "missing_lms" }),
        snapshot: snapshot(),
        auditLog: [],
        now,
        assignmentId,
        createAuditLogEntry: auditEntry
      })
    ).toThrow(EnterpriseApiError);
  });
});
