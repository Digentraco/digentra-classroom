import {
  captureLocalTemplateVersion,
  type CaptureLocalTemplateVersionInput
} from "./enterpriseLocalTemplateVersions";
import { localTemplateVersionId } from "./enterpriseLocalSnapshotDefaults";
import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  TemplateAssignmentLineageItem,
  TemplateLineageReport,
  TemplateVersionSnapshot
} from "./types";

export interface LocalTemplateLineageInput {
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  template: EnterpriseSnapshot["templates"][number];
  actor: Pick<CaptureLocalTemplateVersionInput, "createdById" | "createdByName">;
}

export function buildLocalTemplateLineageReport(
  input: LocalTemplateLineageInput
): TemplateLineageReport {
  const { auditLog, snapshot, template } = input;
  const assignmentTemplateById = new Map<
    string,
    {
      templateId: string;
      createdAt: string;
      sourceTemplateVersion?: number;
      sourceTemplateVersionId?: string;
    }
  >();

  auditLog.forEach((entry) => {
    if (
      entry.action === "template.assignment.created" &&
      entry.entityId &&
      typeof entry.metadata?.assignmentId === "string"
    ) {
      assignmentTemplateById.set(entry.metadata.assignmentId, {
        templateId: entry.entityId,
        createdAt: entry.createdAt,
        sourceTemplateVersion:
          typeof entry.metadata.templateVersion === "number"
            ? entry.metadata.templateVersion
            : undefined,
        sourceTemplateVersionId:
          typeof entry.metadata.templateVersionId === "string"
            ? entry.metadata.templateVersionId
            : undefined
      });
    }
  });

  const classroomsById = new Map(snapshot.classrooms.map((classroom) => [classroom.id, classroom]));
  const teachersById = new Map(snapshot.teachers.map((teacher) => [teacher.id, teacher]));
  const assignments: TemplateAssignmentLineageItem[] = snapshot.assignments
    .filter((assignment) => {
      const auditLineage = assignmentTemplateById.get(assignment.id);
      return assignment.sourceTemplateId === template.id || auditLineage?.templateId === template.id;
    })
    .map((assignment) => {
      const auditLineage = assignmentTemplateById.get(assignment.id);
      const classroom = classroomsById.get(assignment.classroomId);
      const teacher = classroom ? teachersById.get(classroom.teacherId) : undefined;

      return {
        assignmentId: assignment.id,
        title: assignment.title,
        classroomId: assignment.classroomId,
        classroomName: classroom?.name,
        teacherName: teacher?.name,
        dueAt: assignment.dueAt,
        status: assignment.status,
        deliveryStatus: assignment.deliveryStatus,
        studentVisible: assignment.studentVisible,
        sourceTemplateVersion: assignment.sourceTemplateVersion ?? auditLineage?.sourceTemplateVersion,
        sourceTemplateVersionId:
          assignment.sourceTemplateVersionId ?? auditLineage?.sourceTemplateVersionId,
        lmsSyncStatus: assignment.lmsSyncStatus,
        createdAt: auditLineage?.createdAt ?? assignment.resource?.createdAt
      };
    })
    .sort((a, b) => {
      const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return bTime - aTime;
    });
  const currentVersion = captureLocalTemplateVersion(template, {
    now: template.versionCreatedAt ?? template.createdAt ?? new Date().toISOString(),
    changeSummary: template.changeSummary ?? `Current version ${template.version}.`,
    id: template.currentVersionId ?? localTemplateVersionId(template.id, template.version),
    version: template.version,
    rollbackOfVersionId: template.rollbackOfVersionId,
    tenantId: template.tenantId ?? snapshot.tenant.id,
    createdById: input.actor.createdById,
    createdByName: input.actor.createdByName
  });
  const versionsById = new Map<string, TemplateVersionSnapshot>();

  [currentVersion, ...(template.versionHistory ?? [])].forEach((version) => {
    versionsById.set(version.id, version);
  });

  const latestAssignmentAt = assignments
    .map((assignment) => assignment.createdAt)
    .filter(Boolean)
    .sort()
    .at(-1);

  return {
    tenantId: template.tenantId ?? snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    template,
    versions: Array.from(versionsById.values()).sort((a, b) => b.version - a.version),
    assignments,
    totalAssignments: assignments.length,
    latestAssignmentAt,
    rollbackAvailable: Boolean(template.versionHistory?.length)
  };
}
