import { buildLocalAssignmentReadiness } from "./enterpriseLocalAssignmentReadiness";
import {
  localTemplateVersionId,
  normalizeLocalAssignmentRubric,
  withEnterpriseSnapshotDefaults
} from "./enterpriseLocalSnapshotDefaults";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import {
  Assignment,
  AuditLogEntry,
  EnterpriseSnapshot,
  TemplateAssignmentPipelineInput,
  TemplateAssignmentPipelineResult
} from "./types";

export interface RunLocalTemplateAssignmentPipelineInput {
  input: TemplateAssignmentPipelineInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  assignmentId?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalTemplateAssignmentPipelineResult extends TemplateAssignmentPipelineResult {
  auditLog: AuditLogEntry[];
}

function cloneTemplateAssignmentValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function runLocalTemplateAssignmentPipeline({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  assignmentId = `local_assign_${Date.now()}`,
  createAuditLogEntry
}: RunLocalTemplateAssignmentPipelineInput): RunLocalTemplateAssignmentPipelineResult {
  const template = snapshot.templates.find((item) => item.id === input.templateId);
  const classroom = snapshot.classrooms.find((item) => item.id === input.classroomId);

  if (!template) {
    throw new EnterpriseApiError("Template was not found.");
  }

  if (!classroom) {
    throw new EnterpriseApiError("Classroom group was not found.");
  }

  if (template.lifecycleStatus !== "published" || template.governanceStatus !== "school_safe") {
    throw new EnterpriseApiError(
      "Template must be published and school-safe before it can create assignments."
    );
  }

  if (!template.resource) {
    throw new EnterpriseApiError("Template has no attached resource to assign.");
  }

  const standardIds = Array.from(new Set(template.standardIds ?? template.rubric?.standardIds ?? []));
  const knownStandardIds = new Set(snapshot.curriculumStandards.map((standard) => standard.id));
  const unknownStandardIds = standardIds.filter((id) => !knownStandardIds.has(id));

  if (unknownStandardIds.length) {
    throw new EnterpriseApiError(
      `Template references unknown curriculum standard id(s): ${unknownStandardIds.join(", ")}.`
    );
  }

  const pipelineWarnings: string[] = [];
  const lmsIntegration = input.syncToLms
    ? input.lmsIntegrationId
      ? snapshot.integrations.find((integration) => integration.id === input.lmsIntegrationId)
      : snapshot.integrations.find((integration) => integration.status === "connected")
    : undefined;

  if (input.syncToLms && input.lmsIntegrationId && !lmsIntegration) {
    throw new EnterpriseApiError("Requested LMS integration was not found.");
  }

  if (input.syncToLms && lmsIntegration && lmsIntegration.status !== "connected") {
    throw new EnterpriseApiError("LMS integration must be connected before template assignments can sync.");
  }

  if (input.syncToLms && !lmsIntegration) {
    pipelineWarnings.push("LMS sync was requested, but no connected LMS integration is available.");
  }

  if (input.attachRubric && !template.rubric) {
    pipelineWarnings.push("Template assignment was created without a rubric because none is attached.");
  }

  if (!standardIds.length) {
    pipelineWarnings.push("Template has no curriculum standards attached.");
  }

  const resource = {
    ...cloneTemplateAssignmentValue(template.resource),
    id: `${template.resource.id}_assignment_${assignmentId}`,
    createdAt: now
  };
  const rubric = input.attachRubric && template.rubric
    ? normalizeLocalAssignmentRubric(
        {
          ...cloneTemplateAssignmentValue(template.rubric),
          id: `rubric_${assignmentId}`,
          assignmentId,
          createdAt: now,
          updatedAt: now
        },
        assignmentId,
        snapshot.tenant.id,
        standardIds
      )
    : undefined;
  const approvalStatus =
    template.sourceApprovalStatus ??
    (template.approved && template.governanceStatus === "school_safe" ? "approved" as const : "pending" as const);
  const lmsExternalUrl = lmsIntegration
    ? `https://classroom.example.digentra.local/assignments/${assignmentId}`
    : undefined;
  const assignment: Assignment = {
    id: assignmentId,
    tenantId: snapshot.tenant.id,
    title: input.title?.trim() || template.sourceResourceTitle || template.title,
    classroomId: classroom.id,
    resourceType: template.resourceType,
    dueAt: input.dueAt,
    status: "assigned",
    deliveryStatus: input.publishImmediately ? "delivered" : "ready",
    studentVisible: Boolean(input.publishImmediately),
    deliveredAt: input.publishImmediately ? now : undefined,
    deliveryReadiness: {
      status: input.publishImmediately ? "delivered" : "ready",
      studentVisible: Boolean(input.publishImmediately),
      resourceReady: true,
      approvalReady: approvalStatus === "approved",
      lmsReady: Boolean(lmsIntegration),
      dueDateReady: true,
      blockers: [],
      warnings: [],
      recommendedActions: []
    },
    studentCompletionRate: 0,
    organizationUnitId: classroom.organizationUnitId,
    approvalId: template.sourceApprovalId,
    approvalStatus,
    resource,
    standardIds,
    rubric,
    sourceTemplateId: template.id,
    sourceTemplateTitle: template.title,
    sourceTemplateVersion: template.version,
    sourceTemplateVersionId: template.currentVersionId ?? localTemplateVersionId(template.id, template.version),
    lmsSyncStatus: lmsIntegration ? "synced" : "not_synced",
    lmsIntegrationId: lmsIntegration?.id,
    lmsName: lmsIntegration?.name,
    lmsSyncedAt: lmsIntegration ? now : undefined,
    lmsExternalUrl
  };
  const deliveryReadiness = buildLocalAssignmentReadiness(
    snapshot,
    assignment,
    new Date(now).getTime()
  );
  const canPublishNow = Boolean(input.publishImmediately && !deliveryReadiness.blockers.length);

  if (input.publishImmediately && !canPublishNow) {
    pipelineWarnings.push("Publish was requested, but delivery blockers kept this assignment in draft readiness.");
  }

  const assignmentWithReadiness: Assignment = {
    ...assignment,
    deliveredAt: canPublishNow ? now : undefined,
    studentVisible: canPublishNow,
    deliveryReadiness: {
      ...deliveryReadiness,
      warnings: Array.from(new Set([...deliveryReadiness.warnings, ...pipelineWarnings]))
    },
    deliveryStatus: canPublishNow
      ? "delivered"
      : deliveryReadiness.status === "delivered"
        ? "ready"
        : deliveryReadiness.status
  };
  const nextSnapshot = withEnterpriseSnapshotDefaults({
    ...snapshot,
    assignments: [assignmentWithReadiness, ...snapshot.assignments],
    templates: snapshot.templates.map((item) =>
      item.id === template.id
        ? {
            ...item,
            usageCount: (item.usageCount ?? 0) + 1,
            lastUsedAt: now,
            lastUsedByName: snapshot.user.name,
            lastAssignedAt: now,
            lastAssignedClassroomId: classroom.id,
            lastAssignedByName: snapshot.user.name
          }
        : item
    )
  });
  const nextAuditLog = [
    ...(lmsIntegration
      ? [
          createAuditLogEntry("assignment.lms_synced", "assignment", assignmentId, {
            integrationId: lmsIntegration.id,
            integrationName: lmsIntegration.name,
            lmsExternalUrl: lmsExternalUrl ?? null
          })
        ]
      : []),
    createAuditLogEntry("template.assignment.created", "template", template.id, {
      assignmentId,
      classroomId: classroom.id,
      resourceId: resource.id,
      standardCount: standardIds.length,
      rubricAttached: Boolean(rubric),
      templateVersion: template.version,
      templateVersionId: template.currentVersionId ?? localTemplateVersionId(template.id, template.version),
      publishImmediately: Boolean(input.publishImmediately),
      syncToLms: Boolean(lmsIntegration)
    }),
    createAuditLogEntry("assignment.created", "assignment", assignmentId, {
      classroomId: classroom.id,
      resourceId: resource.id,
      resourceType: template.resourceType,
      approvalId: template.sourceApprovalId || null,
      deliveryStatus: assignmentWithReadiness.deliveryStatus,
      templateId: template.id
    }),
    ...auditLog
  ];
  const savedAssignment = nextSnapshot.assignments.find((item) => item.id === assignmentId) ?? assignmentWithReadiness;
  const savedTemplate = nextSnapshot.templates.find((item) => item.id === template.id) ?? template;

  return {
    snapshot: nextSnapshot,
    auditLog: nextAuditLog,
    assignment: savedAssignment,
    template: savedTemplate,
    status: savedAssignment.deliveryReadiness.blockers.length ? "needs_review" : "created",
    blockers: savedAssignment.deliveryReadiness.blockers,
    warnings: Array.from(new Set([...savedAssignment.deliveryReadiness.warnings, ...pipelineWarnings]))
  };
}
