import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildLocalTemplateLineageReport } from "./enterpriseLocalTemplateLineage";
import { captureLocalTemplateVersion } from "./enterpriseLocalTemplateVersions";
import { enterpriseSnapshot } from "./mockEnterpriseData";
import type { Assignment, AuditLogEntry, EnterpriseSnapshot } from "./types";

const now = new Date("2026-06-16T12:00:00.000Z");

function cloneEnterpriseSnapshot(): EnterpriseSnapshot {
  return JSON.parse(JSON.stringify(enterpriseSnapshot)) as EnterpriseSnapshot;
}

function templateLineageFixture() {
  const snapshot = cloneEnterpriseSnapshot();
  const baseTemplate = snapshot.templates[0];
  const baseAssignment = snapshot.assignments[0];
  const baseResource = baseTemplate.resource ?? baseAssignment.resource;
  const previousVersion = captureLocalTemplateVersion(
    {
      ...baseTemplate,
      id: "template_lineage",
      currentVersionId: "template_lineage_v1",
      version: 1
    },
    {
      now: "2026-06-10T08:00:00.000Z",
      changeSummary: "Initial approved template.",
      id: "template_lineage_v1",
      version: 1,
      tenantId: snapshot.tenant.id,
      createdById: "user_owner",
      createdByName: "Owner"
    }
  );
  const template = {
    ...baseTemplate,
    id: "template_lineage",
    title: "Lineage Science Template",
    currentVersionId: "template_lineage_v2",
    version: 2,
    versionHistory: [previousVersion],
    versionCreatedAt: "2026-06-15T08:00:00.000Z",
    changeSummary: "Added audit lineage coverage."
  };
  const directAssignment: Assignment = {
    ...baseAssignment,
    id: "assignment_direct",
    title: "Direct lineage assignment",
    sourceTemplateId: template.id,
    sourceTemplateVersion: 2,
    sourceTemplateVersionId: "template_lineage_v2",
    resource: baseResource
      ? {
          ...baseResource,
          id: "resource_direct",
          createdAt: "2026-06-13T08:00:00.000Z"
        }
      : undefined
  };
  const auditAssignment: Assignment = {
    ...baseAssignment,
    id: "assignment_audit",
    title: "Audit lineage assignment",
    sourceTemplateId: undefined,
    sourceTemplateVersion: undefined,
    sourceTemplateVersionId: undefined,
    resource: baseResource
      ? {
          ...baseResource,
          id: "resource_audit",
          createdAt: "2026-06-01T08:00:00.000Z"
        }
      : undefined
  };
  const otherAssignment: Assignment = {
    ...baseAssignment,
    id: "assignment_other",
    title: "Other template assignment",
    sourceTemplateId: "template_other",
    sourceTemplateVersion: 1,
    sourceTemplateVersionId: "template_other_v1"
  };
  const auditLog: AuditLogEntry[] = [
    {
      id: "audit_template_assignment",
      tenantId: snapshot.tenant.id,
      actorId: "user_owner",
      actorName: "Owner",
      actorRoles: ["owner"],
      action: "template.assignment.created",
      entityType: "template",
      entityId: template.id,
      createdAt: "2026-06-14T08:00:00.000Z",
      metadata: {
        assignmentId: auditAssignment.id,
        templateVersion: 1,
        templateVersionId: "template_lineage_v1"
      },
      hash: "hash_template_assignment"
    },
    {
      id: "audit_template_assignment_other",
      tenantId: snapshot.tenant.id,
      actorId: "user_owner",
      actorName: "Owner",
      actorRoles: ["owner"],
      action: "template.assignment.created",
      entityType: "template",
      entityId: "template_other",
      createdAt: "2026-06-14T09:00:00.000Z",
      metadata: {
        assignmentId: otherAssignment.id,
        templateVersion: 1,
        templateVersionId: "template_other_v1"
      },
      hash: "hash_template_assignment_other"
    }
  ];

  snapshot.templates = [template];
  snapshot.assignments = [directAssignment, auditAssignment, otherAssignment];

  return { auditLog, snapshot, template };
}

describe("enterprise local template lineage", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("captures a template version snapshot without API state access", () => {
    const { snapshot, template } = templateLineageFixture();
    const captured = captureLocalTemplateVersion(template, {
      now: "2026-06-16T10:00:00.000Z",
      changeSummary: "  Current approved version.  ",
      tenantId: snapshot.tenant.id,
      createdById: "user_owner",
      createdByName: "Owner"
    });

    expect(captured).toMatchObject({
      id: "template_lineage_v2",
      tenantId: snapshot.tenant.id,
      templateId: template.id,
      version: 2,
      title: "Lineage Science Template",
      changeSummary: "Current approved version.",
      createdAt: "2026-06-16T10:00:00.000Z",
      createdById: "user_owner",
      createdByName: "Owner"
    });
    expect(captured.standardIds).toEqual(template.standardIds);
    expect(captured.rubric?.assignmentId).toBe(template.id);
  });

  it("builds assignment lineage from assignment fields and audit metadata", () => {
    const { auditLog, snapshot, template } = templateLineageFixture();
    const report = buildLocalTemplateLineageReport({
      snapshot,
      auditLog,
      template,
      actor: {
        createdById: "user_owner",
        createdByName: "Owner"
      }
    });

    expect(report).toMatchObject({
      generatedAt: "2026-06-16T12:00:00.000Z",
      latestAssignmentAt: "2026-06-14T08:00:00.000Z",
      rollbackAvailable: true,
      tenantId: snapshot.tenant.id,
      totalAssignments: 2
    });
    expect(report.assignments.map((item) => item.assignmentId)).toEqual([
      "assignment_audit",
      "assignment_direct"
    ]);
    expect(report.assignments[0]).toMatchObject({
      classroomName: snapshot.classrooms[0].name,
      sourceTemplateVersion: 1,
      sourceTemplateVersionId: "template_lineage_v1",
      teacherName: snapshot.teachers[0].name
    });
    expect(report.assignments[1]).toMatchObject({
      sourceTemplateVersion: 2,
      sourceTemplateVersionId: "template_lineage_v2"
    });
    expect(report.versions.map((item) => item.id)).toEqual([
      "template_lineage_v2",
      "template_lineage_v1"
    ]);
  });
});
