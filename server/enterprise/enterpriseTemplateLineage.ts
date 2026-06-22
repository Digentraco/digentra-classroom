import type {
  AuditLogEntry,
  EnterpriseSnapshot,
  EnterpriseRole,
  TemplateAssignmentLineageItem,
  TemplateLibraryItem,
  TemplateLineageReport,
  TemplateVersionSnapshot
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { validateTemplateLineageTemplateId } from "./enterpriseTemplateValidation";

export interface TemplateLineageActor {
  id: string;
  name: string;
  tenantId: string;
  roles: EnterpriseRole[];
  organizationUnitId?: string;
}

export interface CaptureTemplateVersionInput {
  now: string;
  changeSummary: string;
  id?: string;
  version?: number;
  rollbackOfVersionId?: string;
}

export interface BuildTemplateLineageReportInput {
  auditLog: AuditLogEntry[];
  captureTemplateVersion: (
    template: TemplateLibraryItem,
    input: CaptureTemplateVersionInput
  ) => TemplateVersionSnapshot;
  snapshot: EnterpriseSnapshot;
  template: TemplateLibraryItem;
  templateVersionId: (templateId: string, version: number) => string;
}

export interface TemplateLineageReportWorkflowDependencies<
  Actor extends TemplateLineageActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  captureTemplateVersion: (
    template: TemplateLibraryItem,
    input: CaptureTemplateVersionInput
  ) => TemplateVersionSnapshot;
  isTemplateVisibleToActor: (
    snapshot: EnterpriseSnapshot,
    actor: Actor,
    template: TemplateLibraryItem
  ) => boolean;
  loadState: () => Promise<EnterpriseStateFile>;
  templateVersionId: (templateId: string, version: number) => string;
}

export function buildTemplateLineageReport(
  input: BuildTemplateLineageReportInput
): TemplateLineageReport {
  const { auditLog, snapshot, template } = input;
  const assignmentTemplateById = new Map<string, {
    templateId: string;
    createdAt: string;
    sourceTemplateVersion?: number;
    sourceTemplateVersionId?: string;
  }>();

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
  const currentVersion = input.captureTemplateVersion(template, {
    now: template.versionCreatedAt ?? template.createdAt ?? new Date().toISOString(),
    changeSummary: template.changeSummary ?? `Current version ${template.version}.`,
    id: template.currentVersionId ?? input.templateVersionId(template.id, template.version),
    version: template.version,
    rollbackOfVersionId: template.rollbackOfVersionId
  });
  const versionMap = new Map<string, TemplateVersionSnapshot>();

  [currentVersion, ...(template.versionHistory ?? [])].forEach((version) => {
    versionMap.set(version.id, version);
  });

  const versions = Array.from(versionMap.values()).sort((a, b) => b.version - a.version);
  const latestAssignmentAt = assignments
    .map((assignment) => assignment.createdAt)
    .filter(Boolean)
    .sort()
    .at(-1);

  return {
    tenantId: template.tenantId ?? snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    template,
    versions,
    assignments,
    totalAssignments: assignments.length,
    latestAssignmentAt,
    rollbackAvailable: Boolean(template.versionHistory?.length)
  };
}

export async function runTemplateLineageReportWorkflow<
  Actor extends TemplateLineageActor
>(input: {
  actor: Actor;
  dependencies: TemplateLineageReportWorkflowDependencies<Actor>;
  templateId: string;
}): Promise<TemplateLineageReport> {
  const templateId = validateTemplateLineageTemplateId(input.templateId);
  const state = await input.dependencies.loadState();
  const template = state.snapshot.templates.find((item) => item.id === templateId);

  if (!template) {
    throw new EnterpriseRepositoryError(404, "Template was not found.");
  }

  input.dependencies.assertTenantScoped(input.actor, template.tenantId);

  if (!input.dependencies.isTemplateVisibleToActor(state.snapshot, input.actor, template)) {
    throw new EnterpriseRepositoryError(403, "Template is not visible to this actor.");
  }

  return buildTemplateLineageReport({
    auditLog: state.auditLog,
    captureTemplateVersion: input.dependencies.captureTemplateVersion,
    snapshot: state.snapshot,
    template,
    templateVersionId: input.dependencies.templateVersionId
  });
}
