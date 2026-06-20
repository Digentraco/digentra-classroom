import { randomUUID } from "crypto";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AdminNotification,
  ApprovalRequest,
  AuditLogEntry,
  AuditAction,
  CreateTemplateVersionInput,
  EnterpriseSnapshot,
  ReviewTask,
  RollbackTemplateVersionInput,
  TemplateLibraryItem,
  TemplateLineageReport,
  TemplateVersionMutationResult,
  TemplateVersionSnapshot
} from "../../src/features/enterprise/types";
import { normalizeAssignmentRubric } from "./enterpriseAssignmentRubricNormalization";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  validateCreateTemplateVersionInput,
  validateRollbackTemplateVersionInput
} from "./enterpriseTemplateValidation";

export interface TemplateVersioningActor {
  id: string;
  name: string;
  tenantId: string;
}

export interface TemplateVersionReviewArtifacts {
  notification: AdminNotification;
  task: ReviewTask;
}

export interface TemplateVersionCreationArtifacts {
  approval: ApprovalRequest;
  currentVersionId: string;
  nextTemplate: TemplateLibraryItem;
  nextVersion: number;
  previousVersion: TemplateVersionSnapshot;
  reviewTaskArtifacts: TemplateVersionReviewArtifacts;
}

export interface TemplateVersionCreationAuditPayloads {
  approvalSubmittedMetadata: Record<string, null | number | string>;
  reviewTaskCreatedMetadata: Record<string, number | string>;
  templateVersionCreatedMetadata: Record<string, null | number | string>;
}

export interface TemplateVersionRollbackArtifacts {
  nextTemplate: TemplateLibraryItem;
  nextVersion: number;
  previousVersion: TemplateVersionSnapshot;
}

export interface TemplateVersionCreationWorkflowDependencies<
  Actor extends TemplateVersioningActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  buildTemplateLineageReport: (
    state: EnterpriseStateFile,
    template: TemplateLibraryItem
  ) => TemplateLineageReport;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  createReviewTaskArtifacts: (
    approval: ApprovalRequest,
    tenantId: string
  ) => TemplateVersionReviewArtifacts;
  isTemplateVisibleToActor: (
    snapshot: EnterpriseSnapshot,
    actor: Actor,
    template: TemplateLibraryItem
  ) => boolean;
  loadState: () => Promise<EnterpriseStateFile>;
  persistTemplateVersionMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface TemplateVersionRollbackWorkflowDependencies<
  Actor extends TemplateVersioningActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  buildTemplateLineageReport: (
    state: EnterpriseStateFile,
    template: TemplateLibraryItem
  ) => TemplateLineageReport;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  isTemplateVisibleToActor: (
    snapshot: EnterpriseSnapshot,
    actor: Actor,
    template: TemplateLibraryItem
  ) => boolean;
  loadState: () => Promise<EnterpriseStateFile>;
  persistTemplateVersionMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export function templateVersionId(templateId: string, version: number): string {
  return `${templateId}_v${version}`;
}

function shouldUsePostgresAuthoritativeTemplateVersionPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertTemplateVersionPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  operation: string;
  persistTemplateVersionMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeTemplateVersionPersistence()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistTemplateVersionMutationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      `PostgreSQL-authoritative ${input.operation} requires a PostgreSQL-backed base snapshot and persistence dependency.`
    );
  }

  return true;
}

export function captureTemplateVersion(
  template: TemplateLibraryItem,
  input: {
    actor?: TemplateVersioningActor;
    now: string;
    changeSummary: string;
    id?: string;
    version?: number;
    rollbackOfVersionId?: string;
  }
): TemplateVersionSnapshot {
  const version = input.version ?? template.version;
  const standardIds = Array.from(new Set(template.standardIds ?? template.rubric?.standardIds ?? []));

  return {
    id: input.id ?? template.currentVersionId ?? templateVersionId(template.id, version),
    tenantId: template.tenantId,
    templateId: template.id,
    version,
    title: template.title,
    resourceType: template.resourceType,
    subject: template.subject,
    gradeBand: template.gradeBand,
    visibility: template.visibility,
    lifecycleStatus: template.lifecycleStatus,
    governanceStatus: template.governanceStatus,
    approved: template.approved,
    sourceApprovalId: template.sourceApprovalId,
    sourceApprovalStatus: template.sourceApprovalStatus,
    approvalId: template.currentVersionApprovalId,
    approvalStatus: template.currentVersionApprovalStatus,
    sourceResourceId: template.sourceResourceId,
    sourceResourceTitle: template.sourceResourceTitle,
    organizationUnitId: template.organizationUnitId,
    organizationUnitName: template.organizationUnitName,
    tags: template.tags ?? [],
    governanceNote: template.governanceNote,
    reviewDueAt: template.reviewDueAt,
    provenanceSummary: template.provenanceSummary,
    resource: template.resource ? cloneTemplateVersioningValue(template.resource) : undefined,
    standardIds,
    rubric: normalizeAssignmentRubric(
      template.rubric ? cloneTemplateVersioningValue(template.rubric) : undefined,
      template.id,
      template.tenantId ?? input.actor?.tenantId ?? enterpriseSnapshot.tenant.id,
      standardIds
    ),
    changeSummary: input.changeSummary.trim(),
    createdAt: input.now,
    createdById: input.actor?.id ?? template.versionCreatedById ?? template.createdById,
    createdByName: input.actor?.name ?? template.versionCreatedByName ?? template.createdByName,
    rollbackOfVersionId: input.rollbackOfVersionId
  };
}

export function buildTemplateVersionCreationArtifacts(input: {
  actor: TemplateVersioningActor;
  createInput: CreateTemplateVersionInput;
  now: string;
  template: TemplateLibraryItem;
  approvalId?: string;
  reviewTaskArtifactsFactory: (
    approval: ApprovalRequest,
    tenantId: string
  ) => TemplateVersionReviewArtifacts;
}): TemplateVersionCreationArtifacts {
  const previousVersion = captureTemplateVersion(input.template, {
    actor: input.actor,
    now: input.now,
    changeSummary:
      input.template.changeSummary ?? `Snapshot before version ${input.template.version + 1}.`,
    id: input.template.currentVersionId ?? templateVersionId(input.template.id, input.template.version),
    version: input.template.version
  });
  const nextVersion = input.template.version + 1;
  const currentVersionId = templateVersionId(input.template.id, nextVersion);
  const approval: ApprovalRequest = {
    id: input.approvalId ?? `approval_tplver_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: input.actor.tenantId,
    requestType: "template_version",
    title: `${input.createInput.title?.trim() || input.template.title} v${nextVersion} Template Review`,
    requesterId: input.actor.id,
    requesterName: input.actor.name,
    resourceType: input.template.resourceType,
    subject: input.template.subject,
    status: "pending",
    submittedAt: input.now,
    organizationUnitId: input.template.organizationUnitId,
    organizationUnitName: input.template.organizationUnitName,
    riskFlags: [
      "Template version requires curriculum governance review",
      ...(input.createInput.tags?.includes("rubric ready") ||
      input.template.tags.includes("rubric ready")
        ? ["Rubric and standards alignment attached"]
        : [])
    ],
    resource: input.template.resource,
    reviewerNote:
      input.createInput.governanceNote?.trim() ||
      "Review this template version before it can be assigned again.",
    templateId: input.template.id,
    templateTitle: input.template.title,
    templateVersion: nextVersion,
    templateVersionId: currentVersionId
  };
  const reviewTaskArtifacts = input.reviewTaskArtifactsFactory(approval, input.actor.tenantId);
  const nextTemplate: TemplateLibraryItem = {
    ...input.template,
    title: input.createInput.title?.trim() || input.template.title,
    version: nextVersion,
    currentVersionId,
    currentVersionApprovalId: approval.id,
    currentVersionApprovalStatus: "pending",
    lifecycleStatus: "needs_review",
    governanceStatus: "needs_review",
    approved: false,
    governanceNote:
      input.createInput.governanceNote?.trim() ||
      "New template version is pending curriculum governance review.",
    tags: input.createInput.tags?.length
      ? input.createInput.tags.map((tag) => tag.trim()).filter(Boolean)
      : input.template.tags,
    reviewDueAt: input.createInput.reviewDueAt ?? input.template.reviewDueAt,
    changeSummary: input.createInput.changeSummary.trim(),
    versionCreatedAt: input.now,
    versionCreatedById: input.actor.id,
    versionCreatedByName: input.actor.name,
    rollbackOfVersionId: undefined,
    versionHistory: [
      previousVersion,
      ...(input.template.versionHistory ?? []).filter((version) => version.id !== previousVersion.id)
    ].sort((a, b) => b.version - a.version)
  };

  return {
    approval,
    currentVersionId,
    nextTemplate,
    nextVersion,
    previousVersion,
    reviewTaskArtifacts
  };
}

export function applyTemplateVersionCreationSnapshotPatch(input: {
  approval: ApprovalRequest;
  nextTemplate: TemplateLibraryItem;
  reviewTaskArtifacts: TemplateVersionReviewArtifacts;
  snapshot: EnterpriseSnapshot;
  templateId: string;
}): EnterpriseSnapshot {
  return {
    ...input.snapshot,
    approvals: [input.approval, ...input.snapshot.approvals],
    reviewTasks: [input.reviewTaskArtifacts.task, ...input.snapshot.reviewTasks],
    adminNotifications: [
      input.reviewTaskArtifacts.notification,
      ...input.snapshot.adminNotifications
    ],
    templates: input.snapshot.templates.map((item) =>
      item.id === input.templateId ? input.nextTemplate : item
    )
  };
}

export function applyTemplateVersionCreationStatePatch(input: {
  auditEntries: AuditLogEntry[];
  creation: TemplateVersionCreationArtifacts;
  state: EnterpriseStateFile;
  templateId: string;
}): EnterpriseStateFile {
  return {
    ...input.state,
    snapshot: applyTemplateVersionCreationSnapshotPatch({
      approval: input.creation.approval,
      nextTemplate: input.creation.nextTemplate,
      reviewTaskArtifacts: input.creation.reviewTaskArtifacts,
      snapshot: input.state.snapshot,
      templateId: input.templateId
    }),
    auditLog: [...input.auditEntries, ...input.state.auditLog]
  };
}

export async function runTemplateVersionCreationWorkflow<
  Actor extends TemplateVersioningActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: TemplateVersionCreationWorkflowDependencies<Actor>;
  request: CreateTemplateVersionInput;
}): Promise<TemplateVersionMutationResult> {
  const request = validateCreateTemplateVersionInput(input.request);
  const usePostgresAuthoritativePersistence = assertTemplateVersionPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    operation: "template version creation",
    persistTemplateVersionMutationToPostgres:
      input.dependencies.persistTemplateVersionMutationToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const template = baselineSnapshot.templates.find((item) => item.id === request.id);

  if (!template) {
    throw new EnterpriseRepositoryError(404, "Template was not found.");
  }

  input.dependencies.assertTenantScoped(input.actor, template.tenantId);

  if (
    !input.dependencies.isTemplateVisibleToActor(
      baselineSnapshot,
      input.actor,
      template
    )
  ) {
    throw new EnterpriseRepositoryError(403, "Template is not visible to this actor.");
  }

  if (template.lifecycleStatus === "archived") {
    throw new EnterpriseRepositoryError(409, "Archived templates cannot receive new versions.");
  }

  const now = new Date().toISOString();
  const versionCreation = buildTemplateVersionCreationArtifacts({
    actor: input.actor,
    createInput: request,
    now,
    template,
    reviewTaskArtifactsFactory: input.dependencies.createReviewTaskArtifacts
  });
  const auditPayloads = buildTemplateVersionCreationAuditPayloads({
    approval: versionCreation.approval,
    currentVersionId: versionCreation.currentVersionId,
    nextTemplate: versionCreation.nextTemplate,
    nextVersion: versionCreation.nextVersion,
    previousTemplate: template,
    previousVersion: versionCreation.previousVersion,
    reviewTaskArtifacts: versionCreation.reviewTaskArtifacts
  });
  const auditEntries = [
    input.dependencies.createAuditLogEntry(
      input.actor,
      "review.task.created",
      "review_task",
      versionCreation.reviewTaskArtifacts.task.id,
      auditPayloads.reviewTaskCreatedMetadata
    ),
    input.dependencies.createAuditLogEntry(
      input.actor,
      "approval.submitted",
      "approval",
      versionCreation.approval.id,
      auditPayloads.approvalSubmittedMetadata
    ),
    input.dependencies.createAuditLogEntry(
      input.actor,
      "template.version.created",
      "template",
      template.id,
      auditPayloads.templateVersionCreatedMetadata
    )
  ];

  if (usePostgresAuthoritativePersistence) {
    const persistedSnapshot =
      await input.dependencies.persistTemplateVersionMutationToPostgres!({
        auditLog: auditEntries,
        snapshot: applyTemplateVersionCreationSnapshotPatch({
          approval: versionCreation.approval,
          nextTemplate: versionCreation.nextTemplate,
          reviewTaskArtifacts: versionCreation.reviewTaskArtifacts,
          snapshot: baselineSnapshot,
          templateId: template.id
        })
      });
    const savedTemplate = persistedSnapshot.templates.find((item) => item.id === template.id);

    if (!savedTemplate) {
      throw new EnterpriseRepositoryError(500, "Template version creation was not persisted.");
    }

    input.dependencies.assertTenantScoped(input.actor, savedTemplate.tenantId);

    const persistedState: EnterpriseStateFile = {
      auditLog: auditEntries,
      schemaVersion: 1,
      snapshot: persistedSnapshot,
      updatedAt: new Date().toISOString()
    };

    return {
      snapshot: persistedSnapshot,
      template: savedTemplate,
      lineage: input.dependencies.buildTemplateLineageReport(persistedState, savedTemplate),
      approval: versionCreation.approval
    };
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          adminNotifications: input.baseSnapshot.adminNotifications,
          approvals: input.baseSnapshot.approvals,
          reviewTasks: input.baseSnapshot.reviewTasks,
          templates: input.baseSnapshot.templates
        }
      : stateToUpdate.snapshot;

    return applyTemplateVersionCreationStatePatch({
      auditEntries,
      creation: versionCreation,
      state: {
        ...stateToUpdate,
        snapshot: liveSnapshot
      },
      templateId: template.id
    });
  });
  const savedTemplate =
    state.snapshot.templates.find((item) => item.id === template.id) ??
    versionCreation.nextTemplate;

  return {
    snapshot: state.snapshot,
    template: savedTemplate,
    lineage: input.dependencies.buildTemplateLineageReport(state, savedTemplate),
    approval: versionCreation.approval
  };
}

export function buildTemplateVersionCreationAuditPayloads(input: {
  approval: ApprovalRequest;
  currentVersionId: string;
  nextTemplate: TemplateLibraryItem;
  nextVersion: number;
  previousTemplate: TemplateLibraryItem;
  previousVersion: TemplateVersionSnapshot;
  reviewTaskArtifacts: TemplateVersionReviewArtifacts;
}): TemplateVersionCreationAuditPayloads {
  return {
    reviewTaskCreatedMetadata: {
      approvalId: input.approval.id,
      requestType: input.approval.requestType ?? "template_version",
      dueAt: input.reviewTaskArtifacts.task.dueAt,
      priority: input.reviewTaskArtifacts.task.priority
    },
    approvalSubmittedMetadata: {
      requestType: input.approval.requestType ?? "template_version",
      templateId: input.previousTemplate.id,
      templateVersion: input.nextVersion,
      templateVersionId: input.currentVersionId,
      organizationUnitId: input.previousTemplate.organizationUnitId || null
    },
    templateVersionCreatedMetadata: {
      fromVersion: input.previousTemplate.version,
      toVersion: input.nextVersion,
      previousVersionId: input.previousVersion.id,
      currentVersionId: input.nextTemplate.currentVersionId ?? null,
      approvalId: input.approval.id
    }
  };
}

export function buildTemplateVersionRollbackArtifacts(input: {
  actor: TemplateVersioningActor;
  now: string;
  rollbackInput: RollbackTemplateVersionInput;
  rollbackTarget: TemplateVersionSnapshot;
  template: TemplateLibraryItem;
}): TemplateVersionRollbackArtifacts {
  const previousVersion = captureTemplateVersion(input.template, {
    actor: input.actor,
    now: input.now,
    changeSummary:
      input.template.changeSummary ??
      `Snapshot before rollback from version ${input.template.version}.`,
    id: input.template.currentVersionId ?? templateVersionId(input.template.id, input.template.version),
    version: input.template.version
  });
  const nextVersion =
    Math.max(
      input.template.version,
      ...((input.template.versionHistory ?? []).map((version) => version.version))
    ) + 1;
  const targetStandardIds = Array.from(
    new Set(input.rollbackTarget.standardIds ?? input.rollbackTarget.rubric?.standardIds ?? [])
  );
  const rollbackNote =
    input.rollbackInput.rollbackNote?.trim() ||
    `Rolled back to version ${input.rollbackTarget.version}.`;
  const nextTemplate: TemplateLibraryItem = {
    ...input.template,
    title: input.rollbackTarget.title,
    version: nextVersion,
    currentVersionId: templateVersionId(input.template.id, nextVersion),
    resourceType: input.rollbackTarget.resourceType,
    subject: input.rollbackTarget.subject,
    gradeBand: input.rollbackTarget.gradeBand,
    visibility: input.rollbackTarget.visibility,
    lifecycleStatus: input.rollbackTarget.lifecycleStatus,
    governanceStatus: input.rollbackTarget.governanceStatus,
    approved: input.rollbackTarget.approved,
    sourceApprovalId: input.rollbackTarget.sourceApprovalId,
    sourceApprovalStatus: input.rollbackTarget.sourceApprovalStatus,
    sourceResourceId: input.rollbackTarget.sourceResourceId,
    sourceResourceTitle: input.rollbackTarget.sourceResourceTitle,
    organizationUnitId: input.rollbackTarget.organizationUnitId,
    organizationUnitName: input.rollbackTarget.organizationUnitName,
    tags: input.rollbackTarget.tags,
    governanceNote: rollbackNote,
    reviewDueAt: input.rollbackTarget.reviewDueAt,
    provenanceSummary: input.rollbackTarget.provenanceSummary,
    resource: input.rollbackTarget.resource
      ? cloneTemplateVersioningValue(input.rollbackTarget.resource)
      : undefined,
    standardIds: targetStandardIds,
    rubric: normalizeAssignmentRubric(
      input.rollbackTarget.rubric
        ? cloneTemplateVersioningValue(input.rollbackTarget.rubric)
        : undefined,
      input.template.id,
      input.template.tenantId ?? input.actor.tenantId,
      targetStandardIds
    ),
    changeSummary:
      input.rollbackInput.rollbackNote?.trim() ||
      `Rollback restored version ${input.rollbackTarget.version}.`,
    versionCreatedAt: input.now,
    versionCreatedById: input.actor.id,
    versionCreatedByName: input.actor.name,
    rollbackOfVersionId: input.rollbackTarget.id,
    versionHistory: [
      previousVersion,
      ...(input.template.versionHistory ?? [])
    ]
      .filter((version, index, versions) =>
        versions.findIndex((candidate) => candidate.id === version.id) === index
      )
      .sort((a, b) => b.version - a.version)
  };

  return {
    nextTemplate,
    nextVersion,
    previousVersion
  };
}

export function applyTemplateVersionRollbackSnapshotPatch(input: {
  nextTemplate: TemplateLibraryItem;
  snapshot: EnterpriseSnapshot;
  templateId: string;
}): EnterpriseSnapshot {
  return {
    ...input.snapshot,
    templates: input.snapshot.templates.map((item) =>
      item.id === input.templateId ? input.nextTemplate : item
    )
  };
}

export function templateVersionRollbackAuditMetadata(input: {
  nextVersion: number;
  previousTemplate: TemplateLibraryItem;
  previousVersion: TemplateVersionSnapshot;
  rollbackTarget: TemplateVersionSnapshot;
}): Record<string, number | string> {
  return {
    fromVersion: input.previousTemplate.version,
    previousVersionId: input.previousVersion.id,
    rollbackTargetVersion: input.rollbackTarget.version,
    rollbackTargetVersionId: input.rollbackTarget.id,
    toVersion: input.nextVersion
  };
}

export async function runTemplateVersionRollbackWorkflow<
  Actor extends TemplateVersioningActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: TemplateVersionRollbackWorkflowDependencies<Actor>;
  request: RollbackTemplateVersionInput;
}): Promise<TemplateVersionMutationResult> {
  const request = validateRollbackTemplateVersionInput(input.request);
  const usePostgresAuthoritativePersistence = assertTemplateVersionPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    operation: "template version rollback",
    persistTemplateVersionMutationToPostgres:
      input.dependencies.persistTemplateVersionMutationToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const template = baselineSnapshot.templates.find((item) => item.id === request.id);

  if (!template) {
    throw new EnterpriseRepositoryError(404, "Template was not found.");
  }

  input.dependencies.assertTenantScoped(input.actor, template.tenantId);

  if (
    !input.dependencies.isTemplateVisibleToActor(
      baselineSnapshot,
      input.actor,
      template
    )
  ) {
    throw new EnterpriseRepositoryError(403, "Template is not visible to this actor.");
  }

  if (!template.versionHistory?.some((version) => version.id === request.versionId)) {
    throw new EnterpriseRepositoryError(404, "Template version was not found.");
  }

  const now = new Date().toISOString();
  const baselineRollbackTarget = template.versionHistory?.find(
    (version) => version.id === request.versionId
  );
  let rollbackArtifacts: TemplateVersionRollbackArtifacts | undefined;
  let templateId = template.id;

  if (usePostgresAuthoritativePersistence) {
    if (!baselineRollbackTarget) {
      throw new EnterpriseRepositoryError(404, "Template version was not found.");
    }

    const authoritativeRollbackArtifacts = buildTemplateVersionRollbackArtifacts({
      actor: input.actor,
      now,
      rollbackInput: request,
      rollbackTarget: baselineRollbackTarget,
      template
    });
    const auditEntry = input.dependencies.createAuditLogEntry(
      input.actor,
      "template.version.rollback",
      "template",
      template.id,
      templateVersionRollbackAuditMetadata({
        nextVersion: authoritativeRollbackArtifacts.nextVersion,
        previousTemplate: template,
        previousVersion: authoritativeRollbackArtifacts.previousVersion,
        rollbackTarget: baselineRollbackTarget
      })
    );
    const persistedSnapshot =
      await input.dependencies.persistTemplateVersionMutationToPostgres!({
        auditLog: [auditEntry],
        snapshot: applyTemplateVersionRollbackSnapshotPatch({
          nextTemplate: authoritativeRollbackArtifacts.nextTemplate,
          snapshot: baselineSnapshot,
          templateId: template.id
        })
      });
    const savedTemplate = persistedSnapshot.templates.find((item) => item.id === template.id);

    if (!savedTemplate) {
      throw new EnterpriseRepositoryError(500, "Template rollback was not persisted.");
    }

    input.dependencies.assertTenantScoped(input.actor, savedTemplate.tenantId);

    const persistedState: EnterpriseStateFile = {
      auditLog: [auditEntry],
      schemaVersion: 1,
      snapshot: persistedSnapshot,
      updatedAt: new Date().toISOString()
    };

    return {
      snapshot: persistedSnapshot,
      template: savedTemplate,
      lineage: input.dependencies.buildTemplateLineageReport(persistedState, savedTemplate)
    };
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          templates: input.baseSnapshot.templates
        }
      : stateToUpdate.snapshot;
    const liveTemplate = liveSnapshot.templates.find(
      (item) => item.id === request.id
    );

    if (!liveTemplate) {
      throw new EnterpriseRepositoryError(404, "Template was not found.");
    }

    input.dependencies.assertTenantScoped(input.actor, liveTemplate.tenantId);

    if (
      !input.dependencies.isTemplateVisibleToActor(
        liveSnapshot,
        input.actor,
        liveTemplate
      )
    ) {
      throw new EnterpriseRepositoryError(403, "Template is not visible to this actor.");
    }

    const rollbackTarget = liveTemplate.versionHistory?.find(
      (version) => version.id === request.versionId
    );

    if (!rollbackTarget) {
      throw new EnterpriseRepositoryError(404, "Template version was not found.");
    }

    templateId = liveTemplate.id;
    rollbackArtifacts = buildTemplateVersionRollbackArtifacts({
      actor: input.actor,
      now,
      rollbackInput: request,
      rollbackTarget,
      template: liveTemplate
    });

    return {
      ...stateToUpdate,
      snapshot: applyTemplateVersionRollbackSnapshotPatch({
        nextTemplate: rollbackArtifacts.nextTemplate,
        snapshot: liveSnapshot,
        templateId: liveTemplate.id
      }),
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "template.version.rollback",
          "template",
          liveTemplate.id,
          templateVersionRollbackAuditMetadata({
            nextVersion: rollbackArtifacts.nextVersion,
            previousTemplate: liveTemplate,
            previousVersion: rollbackArtifacts.previousVersion,
            rollbackTarget
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  if (!rollbackArtifacts) {
    throw new EnterpriseRepositoryError(500, "Template rollback did not complete.");
  }

  const savedTemplate =
    state.snapshot.templates.find((item) => item.id === templateId) ??
    rollbackArtifacts.nextTemplate;

  return {
    snapshot: state.snapshot,
    template: savedTemplate,
    lineage: input.dependencies.buildTemplateLineageReport(state, savedTemplate)
  };
}

function cloneTemplateVersioningValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
