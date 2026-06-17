import { randomUUID } from "crypto";
import type {
  AdminNotification,
  ApprovalRequest,
  ApprovalStatus,
  AuditAction,
  AuditLogEntry,
  CreateApprovalRequestInput,
  EnterpriseSnapshot,
  PolicyAction,
  PolicyDecision,
  ReviewTask,
  TemplateLibraryItem
} from "../../src/features/enterprise/types";
import type { PolicyContext } from "./enterprisePolicyDecision";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  completeReviewTasksForApproval,
  createReviewTaskArtifacts
} from "./enterpriseReviewTasks";

export interface ApprovalWorkflowActor {
  id: string;
  name: string;
  tenantId?: string;
}

export interface ApprovalSubmissionWorkflowActor extends ApprovalWorkflowActor {
  tenantId: string;
}

export interface ApprovalStatusUpdateWorkflowActor extends ApprovalWorkflowActor {
  tenantId: string;
}

export interface ApprovalSubmissionWorkflowDependencies<
  Actor extends ApprovalSubmissionWorkflowActor
> {
  applyPolicyDecision: (
    action: PolicyAction,
    actor: Actor,
    context: PolicyContext
  ) => Promise<PolicyDecision>;
  approvalIdFactory?: () => string;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  organizationUnitNameFor: (
    snapshot: EnterpriseSnapshot,
    organizationUnitId?: string
  ) => string | undefined;
  resolveScopedOrganizationUnitId: (
    snapshot: EnterpriseSnapshot,
    actor: Actor,
    organizationUnitId?: string
  ) => string | undefined;
  resourceSafetyReviewFlags: (resource: CreateApprovalRequestInput["resource"]) => string[];
  resourceSafetyRiskForPolicy: (
    resource: CreateApprovalRequestInput["resource"]
  ) => PolicyContext["resourceSafetyRiskLevel"];
  resourceSafetyStatusForPolicy: (
    resource: CreateApprovalRequestInput["resource"]
  ) => PolicyContext["resourceSafetyStatus"];
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface ApprovalStatusUpdateWorkflowDependencies<
  Actor extends ApprovalStatusUpdateWorkflowActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface BuildApprovalSubmissionInput {
  actor: ApprovalWorkflowActor & { tenantId: string };
  approvalIdFactory: () => string;
  input: CreateApprovalRequestInput;
  now: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  riskFlags: string[];
}

export interface ApprovalSubmissionArtifacts {
  approval: ApprovalRequest;
  notification: AdminNotification;
  task: ReviewTask;
}

export interface ApplyApprovalSubmissionStatePatchInput {
  approval: ApprovalRequest;
  auditEntries: AuditLogEntry[];
  notification: AdminNotification;
  state: EnterpriseStateFile;
  task: ReviewTask;
}

export interface ApprovalReviewCompletion {
  completedTasks: ReviewTask[];
  tasks: ReviewTask[];
}

export interface ApplyApprovalStatusUpdateInput {
  approval: ApprovalRequest;
  completedAt: string;
  reviewCompletion: ApprovalReviewCompletion;
  snapshot: EnterpriseSnapshot;
  status: ApprovalStatus;
}

export interface ApprovalStatusUpdateApplication {
  completedTasks: ReviewTask[];
  snapshot: EnterpriseSnapshot;
}

export function assertApprovalStatusTransitionAllowed(
  approval: ApprovalRequest,
  status: ApprovalStatus
): void {
  if (status === "approved" && approval.resource?.governance?.status === "blocked") {
    throw new EnterpriseRepositoryError(
      409,
      "AI safety blocked this resource. Revise it before approval."
    );
  }
}

export function buildApprovalSubmissionArtifacts(
  input: BuildApprovalSubmissionInput
): ApprovalSubmissionArtifacts {
  const approval: ApprovalRequest = {
    id: input.approvalIdFactory(),
    tenantId: input.actor.tenantId,
    requestType: input.input.requestType ?? "resource",
    title: input.input.title.trim(),
    requesterId: input.actor.id,
    requesterName: input.actor.name,
    resourceType: input.input.resourceType,
    subject: input.input.subject,
    status: "pending",
    submittedAt: input.now,
    organizationUnitId: input.organizationUnitId,
    organizationUnitName: input.organizationUnitName,
    riskFlags: input.riskFlags,
    resource: input.input.resource,
    reviewerNote: input.input.reviewerNote?.trim() || undefined,
    templateId: input.input.templateId,
    templateTitle: input.input.templateTitle,
    templateVersion: input.input.templateVersion,
    templateVersionId: input.input.templateVersionId
  };
  const { notification, task } = createReviewTaskArtifacts(approval, input.actor.tenantId);

  return {
    approval,
    notification,
    task
  };
}

export function applyApprovalSubmissionStatePatch(
  input: ApplyApprovalSubmissionStatePatchInput
): EnterpriseStateFile {
  return {
    ...input.state,
    snapshot: {
      ...input.state.snapshot,
      approvals: [input.approval, ...input.state.snapshot.approvals],
      reviewTasks: [input.task, ...input.state.snapshot.reviewTasks],
      adminNotifications: [input.notification, ...input.state.snapshot.adminNotifications]
    },
    auditLog: [...input.auditEntries, ...input.state.auditLog]
  };
}

export function reviewTaskCreatedAuditMetadata(input: {
  approval: ApprovalRequest;
  task: ReviewTask;
}): Record<string, number | string> {
  return {
    approvalId: input.approval.id,
    requestType: input.approval.requestType ?? "resource",
    dueAt: input.task.dueAt,
    priority: input.task.priority
  };
}

export function approvalSubmittedAuditMetadata(input: {
  approval: ApprovalRequest;
}): Record<string, null | number | string> {
  return {
    resourceId: input.approval.resource?.id ?? null,
    resourceType: input.approval.resourceType,
    subject: input.approval.subject,
    organizationUnitId: input.approval.organizationUnitId || null,
    requestType: input.approval.requestType ?? "resource",
    templateId: input.approval.templateId || null,
    templateVersion: input.approval.templateVersion ?? null,
    templateVersionId: input.approval.templateVersionId || null
  };
}

export async function runApprovalSubmissionWorkflow<
  Actor extends ApprovalSubmissionWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: ApprovalSubmissionWorkflowDependencies<Actor>;
  request: CreateApprovalRequestInput;
}): Promise<EnterpriseSnapshot> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const organizationUnitId = input.dependencies.resolveScopedOrganizationUnitId(
    baselineSnapshot,
    input.actor,
    input.request.organizationUnitId
  );
  const organizationUnitName = input.dependencies.organizationUnitNameFor(
    baselineSnapshot,
    organizationUnitId
  );

  await input.dependencies.applyPolicyDecision("resource.share", input.actor, {
    entityType: "resource",
    entityId: input.request.resource.id,
    resourceId: input.request.resource.id,
    resourceSafetyStatus: input.dependencies.resourceSafetyStatusForPolicy(input.request.resource),
    resourceSafetyRiskLevel: input.dependencies.resourceSafetyRiskForPolicy(input.request.resource),
    organizationUnitId
  });
  const safetyRiskFlags = input.dependencies.resourceSafetyReviewFlags(input.request.resource);
  const riskFlags = Array.from(
    new Set([
      ...(input.request.riskFlags.length
        ? input.request.riskFlags
        : ["Teacher submitted for curriculum review"]),
      ...safetyRiskFlags
    ])
  );
  const { approval, notification, task } = buildApprovalSubmissionArtifacts({
    actor: input.actor,
    approvalIdFactory:
      input.dependencies.approvalIdFactory ??
      (() => `approval_${Date.now()}_${randomUUID().slice(0, 8)}`),
    input: input.request,
    now: new Date().toISOString(),
    organizationUnitId,
    organizationUnitName,
    riskFlags
  });
  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          adminNotifications: input.baseSnapshot.adminNotifications,
          approvals: input.baseSnapshot.approvals,
          organizationUnits: input.baseSnapshot.organizationUnits,
          reviewTasks: input.baseSnapshot.reviewTasks
        }
      : stateToUpdate.snapshot;

    return applyApprovalSubmissionStatePatch({
      approval,
      auditEntries: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "review.task.created",
          "review_task",
          task.id,
          reviewTaskCreatedAuditMetadata({ approval, task })
        ),
        input.dependencies.createAuditLogEntry(
          input.actor,
          "approval.submitted",
          "approval",
          approval.id,
          approvalSubmittedAuditMetadata({ approval })
        )
      ],
      notification,
      state: {
        ...stateToUpdate,
        snapshot: liveSnapshot
      },
      task
    });
  });

  return state.snapshot;
}

export function applyApprovalStatusUpdate(
  input: ApplyApprovalStatusUpdateInput
): ApprovalStatusUpdateApplication {
  const completedReviewTaskIds = new Set(
    input.reviewCompletion.completedTasks.map((task) => task.id)
  );
  const completedNotificationIds = new Set(
    input.reviewCompletion.completedTasks
      .map((task) => task.notificationId)
      .filter(Boolean) as string[]
  );

  return {
    completedTasks: input.reviewCompletion.completedTasks,
    snapshot: {
      ...input.snapshot,
      approvals: input.snapshot.approvals.map((approval) =>
        approval.id === input.approval.id ? { ...approval, status: input.status } : approval
      ),
      templates: applyTemplateApprovalStatus({
        approval: input.approval,
        status: input.status,
        templates: input.snapshot.templates
      }),
      reviewTasks: input.reviewCompletion.tasks,
      adminNotifications: input.snapshot.adminNotifications.map((notification) =>
        completedNotificationIds.has(notification.id) ||
        (notification.entityType === "review_task" &&
          Boolean(notification.entityId && completedReviewTaskIds.has(notification.entityId)))
          ? {
              ...notification,
              status: "resolved" as const,
              readAt: notification.readAt ?? input.completedAt,
              resolvedAt: notification.resolvedAt ?? input.completedAt
            }
          : notification
      )
    }
  };
}

export function approvalStatusAuditMetadata(
  approval: ApprovalRequest,
  status: ApprovalStatus
): Record<string, null | number | string> {
  return {
    status,
    requestType: approval.requestType ?? "resource",
    templateId: approval.templateId || null,
    templateVersion: approval.templateVersion ?? null,
    templateVersionId: approval.templateVersionId || null
  };
}

export function reviewTaskCompletedAuditMetadata(input: {
  approvalId: string;
  completedAt: string;
  status: ApprovalStatus;
}): Record<string, string> {
  return {
    approvalId: input.approvalId,
    approvalStatus: input.status,
    completedAt: input.completedAt
  };
}

export async function runApprovalStatusUpdateWorkflow<
  Actor extends ApprovalStatusUpdateWorkflowActor
>(input: {
  actor: Actor;
  approvalId: string;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: ApprovalStatusUpdateWorkflowDependencies<Actor>;
  status: ApprovalStatus;
}): Promise<EnterpriseSnapshot> {
  const currentState = await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState.snapshot;
  const existingApproval = baselineSnapshot.approvals.find(
    (approval) => approval.id === input.approvalId
  );

  if (!existingApproval) {
    throw new EnterpriseRepositoryError(404, "Approval request was not found.");
  }

  input.dependencies.assertTenantScoped(input.actor, existingApproval.tenantId);
  assertApprovalStatusTransitionAllowed(existingApproval, input.status);

  const completedAt = new Date().toISOString();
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
    const liveApproval = liveSnapshot.approvals.find(
      (approval) => approval.id === input.approvalId
    );

    if (!liveApproval) {
      throw new EnterpriseRepositoryError(404, "Approval request was not found.");
    }

    input.dependencies.assertTenantScoped(input.actor, liveApproval.tenantId);
    assertApprovalStatusTransitionAllowed(liveApproval, input.status);

    const reviewCompletion =
      input.status === "pending"
        ? {
            tasks: liveSnapshot.reviewTasks,
            completedTasks: [] as ReviewTask[]
          }
        : completeReviewTasksForApproval(
            liveSnapshot.reviewTasks,
            input.approvalId,
            input.actor,
            completedAt
          );
    const appliedStatus = applyApprovalStatusUpdate({
      approval: liveApproval,
      completedAt,
      reviewCompletion,
      snapshot: liveSnapshot,
      status: input.status
    });

    return {
      ...stateToUpdate,
      snapshot: appliedStatus.snapshot,
      auditLog: [
        ...appliedStatus.completedTasks.map((task) =>
          input.dependencies.createAuditLogEntry(
            input.actor,
            "review.task.completed",
            "review_task",
            task.id,
            reviewTaskCompletedAuditMetadata({
              approvalId: input.approvalId,
              completedAt,
              status: input.status
            })
          )
        ),
        input.dependencies.createAuditLogEntry(
          input.actor,
          "approval.status.updated",
          "approval",
          input.approvalId,
          approvalStatusAuditMetadata(liveApproval, input.status)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}

function applyTemplateApprovalStatus(input: {
  approval: ApprovalRequest;
  status: ApprovalStatus;
  templates: TemplateLibraryItem[];
}): TemplateLibraryItem[] {
  const shouldSyncTemplate =
    input.approval.requestType === "template_version" &&
    Boolean(input.approval.templateId && input.approval.templateVersionId);

  if (!shouldSyncTemplate) {
    return input.templates;
  }

  return input.templates.map((template) => {
    if (
      template.id !== input.approval.templateId ||
      (template.currentVersionId !== input.approval.templateVersionId &&
        template.currentVersionApprovalId !== input.approval.id)
    ) {
      return template;
    }

    const approved = input.status === "approved";
    const rejected = input.status === "rejected";
    const changesRequested = input.status === "changes_requested";

    return {
      ...template,
      currentVersionApprovalId: input.approval.id,
      currentVersionApprovalStatus: input.status,
      lifecycleStatus: approved ? "published" : "needs_review",
      governanceStatus: approved
        ? "school_safe"
        : rejected
          ? "blocked"
          : "needs_review",
      approved,
      approvedVersionId: approved ? template.currentVersionId : template.approvedVersionId,
      approvedVersion: approved ? template.version : template.approvedVersion,
      governanceNote: approved
        ? "Template version approved through curriculum review."
        : changesRequested
          ? "Curriculum reviewer requested changes for this template version."
          : rejected
            ? "Template version rejected by curriculum review."
            : template.governanceNote
    };
  });
}
