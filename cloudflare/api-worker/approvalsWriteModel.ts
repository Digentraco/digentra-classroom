import type { QueryResultRow } from "pg";
import { isRecord, nonEmptyString } from "./requestPrimitives";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import type { WorkerApprovalSubmissionInput } from "./approvalSubmissionPrimitives";

/**
 * Slice S20 (`approvalsWriteModel.ts`) extracts two functions that were
 * grouped together in the monolith split plan because they share the
 * approval-submission helper cluster with each other but with almost
 * nothing else still inline in the monolith:
 * `createApprovalSubmissionInPostgres` (a teacher submits a resource or
 * template version for curriculum review) and
 * `updateApprovalStatusInPostgres` (a reviewer approves/rejects/requests
 * changes on a pending approval).
 *
 * This slice found two distinct interleaving hazards, not one, each
 * caught by `scripts/dev/verify-extraction-range.py` before any code was
 * deleted (per the standing Slice S11/S13/S16/S17/S19 lesson):
 *
 * 1. The exclusive pre-cluster immediately before
 *    `createApprovalSubmissionInPostgres`
 *    (`approvalSubmissionRequiresApprovalBeforeSharing`,
 *    `buildWorkerApprovalSubmissionPolicyDecision`,
 *    `approvalSubmissionOrganizationScope`, and three audit-metadata
 *    builders) has `insertWorkerPolicyDecision` -- the core policy-decision
 *    write primitive already injected into every Slice S16-S19 module --
 *    physically sandwiched in the middle of it, along with its own private
 *    helper `approvalSubmissionPolicyDecisionSeverity`. Both stay in the
 *    monolith and `insertPolicyDecision` is injected here exactly as it is
 *    in every prior slice.
 * 2. `buildWorkerApprovalSubmissionArtifacts` (this module's other
 *    "satellite" exclusive function, physically ~19,000 lines away from
 *    `createApprovalSubmissionInPostgres`, alongside its own private helpers
 *    `approvalSubmissionGovernance`/`approvalSubmissionSafetyReviewFlags`)
 *    sits immediately next to three functions already injected into Slice
 *    S16's `templateWriteModel.ts`
 *    (`approvalSubmissionReviewTaskSlaHours`,
 *    `approvalSubmissionReviewTaskPriority`,
 *    `approvalSubmissionReviewNotificationSeverity`) -- confirmed via a
 *    full-file usage count showing a third call site in Slice S16's own
 *    factory wiring, not just this module's two target functions. All
 *    three stay in the monolith and are injected here too.
 *
 * `updateApprovalStatusInPostgres`'s entire helper set
 * (`approvalRequestForStatusForUpdateSql`, `approvalRequestFromOperationalRow`,
 * `approvalResourceGovernanceStatus`, `reviewTaskFromOperationalRecordRow`,
 * `buildWorkerApprovalStatusArtifacts`, `syncWorkerTemplateApprovalStatus`,
 * `approvalStatusAuditMetadata`, and the `approvalStatusError` wrapper they
 * share) turned out to be entirely shared, not with an unrelated flow, but
 * with two different still-inline "readiness hardening" flows that
 * auto-approve pending approvals as part of their own hardening pass
 * (confirmed by reading both call sites, not just counting them) -- the
 * exact same "hardening flow reuses the plain-route helper cluster"
 * pattern already seen in Slices S16-S19. All of it stays in the monolith
 * and is injected. `approvalRequestForStatusForUpdateSql` and
 * `approvalRequestFromOperationalRow` were already known-shared from Slice
 * S17's `assignmentWriteModel.ts`.
 *
 * `approvalReviewTasksForUpdateSql` is this module's one and only
 * exclusive SQL constant (a full-file usage count showed both its
 * declaration and its single call site, inside
 * `updateApprovalStatusInPostgres`, with nothing else referencing it).
 * `approvalSubmissionError`, a simple `WorkerAuthorizationError` wrapper
 * with a single call site inside the now-moved
 * `approvalSubmissionOrganizationScope`, became orphaned once this module
 * moved out and was removed from the monolith rather than kept as a
 * pointless zero-caller function; this module defines its own local
 * `approvalSubmissionError`/`approvalStatusError` wrappers around the
 * injected `createAuthorizationError`, matching the Slice S16-S19
 * established pattern. `WorkerApprovalSubmissionInput` is imported
 * directly from the already-extracted `approvalSubmissionPrimitives.ts`,
 * matching the monolith's own import and the Slice S17 precedent for
 * `GeneratedResource`. This module also defines a local `booleanValue`
 * helper (a byte-identical copy of the monolith's own general-purpose
 * `booleanValue`, still used elsewhere in the still-inline monolith and
 * therefore not itself exclusive) so
 * `approvalSubmissionRequiresApprovalBeforeSharing` can reproduce the
 * exact original `booleanValue(x, true)` fallback semantics rather than
 * an equivalent-but-non-mechanical rewrite.
 */
export type WorkerSessionAuthority = {
  expiresAt: string;
  externalKey: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  roles: string[];
  userExternalKey: string;
  userName: string;
  userUuid: string;
};

export type WorkerPolicyAction =
  | "resource.generate"
  | "resource.share"
  | "assignment.create"
  | "assignment.deliver"
  | "template.publish"
  | "student.access"
  | "source.import";
export type PolicyRuleEffect = "allow" | "block" | "require_approval";

export type PolicyDecision = {
  action: WorkerPolicyAction;
  actorId: string;
  actorName: string;
  allowed: boolean;
  createdAt: string;
  effect: PolicyRuleEffect;
  entityId?: string;
  entityType: string;
  id: string;
  reasons: string[];
  requestId?: string;
  requiresApproval: boolean;
  ruleIds: string[];
  tenantId: string;
};

export type WorkerApprovalPolicyDecision = PolicyDecision & {
  action: "resource.share";
  entityId: string;
  entityType: "resource";
  requestId: string;
};

export type ApprovalStatus = "pending" | "approved" | "changes_requested" | "rejected";
export type ApprovalRequestType = "resource" | "template_version" | "session_policy_exception";
export type ReviewTaskStatus = "open" | "in_progress" | "completed" | "overdue" | "blocked";
export type ReviewTaskPriority = "low" | "normal" | "high" | "urgent";
export type ReviewTaskType =
  | "resource_approval"
  | "template_version_approval"
  | "session_policy_exception_approval";

export type OperationalRecordDigestRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  payload_integrity_version: string | null;
  payload_sha256: string | null;
  record_type: string | null;
};

export type WorkerApprovalRequest = {
  id: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  requestType: ApprovalRequestType;
  requesterId?: string;
  requesterName: string;
  resource?: Record<string, unknown>;
  resourceType: string;
  reviewerNote?: string;
  riskFlags: string[];
  status: ApprovalStatus;
  subject: string;
  submittedAt: string;
  templateId?: string;
  templateTitle?: string;
  templateVersion?: number;
  templateVersionId?: string;
  tenantId: string;
  title: string;
};

export type ReviewTask = {
  approvalId: string;
  approvalRequestType: ApprovalRequestType;
  assignedRole: string;
  assignedToName?: string;
  assignedToUserId?: string;
  completedAt?: string;
  completedById?: string;
  completedByName?: string;
  createdAt: string;
  dueAt: string;
  escalationNote?: string;
  id: string;
  notificationId?: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  priority: ReviewTaskPriority;
  slaHours: number;
  sourceTemplateId?: string;
  sourceTemplateVersion?: number;
  sourceTemplateVersionId?: string;
  status: ReviewTaskStatus;
  taskType: ReviewTaskType;
  tenantId: string;
  title: string;
};

export type WorkerOperationalRecordWrite = {
  completedAt?: string | null;
  dueAt?: string | null;
  externalKey: string;
  occurredAt?: string | null;
  orderIndex: number;
  payload: Record<string, unknown>;
  recordType: string;
  relatedEntityId?: string | null;
  relatedEntityType?: string | null;
  severity?: string | null;
  startedAt?: string | null;
  status?: string | null;
  title?: string | null;
};

const approvalReviewTasksForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'review_task'
  AND records.payload->>'approvalId' = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;

export type ApprovalsWriteModelDependencies<Config> = {
  appendAuditLogEntry(input: {
    action: string;
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    createdAt: Date;
    entityId: string;
    entityType: string;
    metadata: Record<string, string | number | boolean | null>;
    request: Request;
    requestId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<unknown>;
  approvalRequestForStatusForUpdateSql: string;
  approvalRequestFromOperationalRow(input: {
    approvalId: string;
    row: OperationalRecordDigestRow;
    tenantExternalKey: string;
  }): Promise<WorkerApprovalRequest>;
  approvalResourceGovernanceStatus(approval: WorkerApprovalRequest): string | undefined;
  approvalSubmissionReviewNotificationSeverity(
    priority: ReviewTaskPriority
  ): "critical" | "info" | "warning";
  approvalSubmissionReviewTaskPriority(input: {
    approval: WorkerApprovalRequest;
    dueAt: string;
    now: Date;
  }): ReviewTaskPriority;
  approvalSubmissionReviewTaskSlaHours(approval: WorkerApprovalRequest): number;
  approvalSubmissionTenantPolicySql: string;
  approvalStatusAuditMetadata(
    approval: WorkerApprovalRequest,
    status: ApprovalStatus
  ): Record<string, string | number | boolean | null>;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: "approval.review" | "approval.submit";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerSessionAuthority>;
  buildWorkerApprovalStatusArtifacts(input: {
    approval: WorkerApprovalRequest;
    authority: WorkerSessionAuthority;
    now: Date;
    reviewTasks: ReviewTask[];
    status: ApprovalStatus;
  }): {
    approval: WorkerApprovalRequest;
    notifications: WorkerOperationalRecordWrite[];
    tasks: WorkerOperationalRecordWrite[];
  };
  createAuthorizationError(status: 400 | 401 | 403 | 404 | 409 | 503, code: string): Error;
  insertPolicyDecision(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    decision: PolicyDecision;
    tenantUuid: string;
  }): Promise<void>;
  requiredSessionProof(request: Request): string;
  reviewTaskFromOperationalRecordRow(row: OperationalRecordDigestRow, tenantExternalKey: string): Promise<ReviewTask>;
  serviceName: string;
  syncWorkerTemplateApprovalStatus(input: {
    approval: WorkerApprovalRequest;
    client: PostgresClientLike;
    now: Date;
    status: ApprovalStatus;
    tenantUuid: string;
  }): Promise<void>;
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
  upsertOperationalRecord(input: {
    client: PostgresClientLike;
    record: WorkerOperationalRecordWrite;
    tenantUuid: string;
  }): Promise<unknown>;
};

export function createApprovalsWriteModel<Config>(
  dependencies: ApprovalsWriteModelDependencies<Config>
): {
  createApprovalSubmissionInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerApprovalSubmissionInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerApprovalRequest>;
  updateApprovalStatusInPostgres(input: {
    approvalId: string;
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestId: string;
    status: ApprovalStatus;
    tenantExternalKey: string;
  }): Promise<WorkerApprovalRequest>;
} {
  function approvalSubmissionError(
    status: 400 | 401 | 403 | 404 | 409 | 503,
    code: string
  ): Error {
    return dependencies.createAuthorizationError(status, code);
  }

  function approvalStatusError(
    status: 400 | 401 | 403 | 404 | 409 | 503,
    code: string
  ): Error {
    return dependencies.createAuthorizationError(status, code);
  }

  function booleanValue(value: unknown, fallback: boolean): boolean {
    return typeof value === "boolean" ? value : fallback;
  }

  async function approvalSubmissionRequiresApprovalBeforeSharing(input: {
    client: PostgresClientLike;
    tenantUuid: string;
  }): Promise<boolean> {
    const result = await input.client.query(dependencies.approvalSubmissionTenantPolicySql, [
      input.tenantUuid
    ]);
    const settings = isRecord(result.rows[0]?.settings) ? result.rows[0]?.settings : {};
    const securityPolicy = isRecord(settings.securityPolicy) ? settings.securityPolicy : settings;

    return booleanValue(securityPolicy.requireApprovalBeforeSharing, true);
  }

  function buildWorkerApprovalSubmissionPolicyDecision(input: {
    approvalRequest: WorkerApprovalSubmissionInput;
    authority: WorkerSessionAuthority;
    now: Date;
    requestId: string;
    requireApprovalBeforeSharing: boolean;
    tenantExternalKey: string;
  }): WorkerApprovalPolicyDecision {
    const effect: PolicyRuleEffect = input.requireApprovalBeforeSharing
      ? "require_approval"
      : "allow";

    return {
      action: "resource.share",
      actorId: input.authority.userExternalKey,
      actorName: input.authority.userName,
      allowed: effect === "allow",
      createdAt: input.now.toISOString(),
      effect,
      entityId: input.approvalRequest.resource.id,
      entityType: "resource",
      id: `policy_decision_${input.now.getTime()}_${crypto.randomUUID().slice(0, 8)}`,
      reasons: effect === "require_approval"
        ? ["Tenant policy requires curriculum approval before school-wide sharing."]
        : ["Policy check passed."],
      requestId: input.requestId,
      requiresApproval: effect === "require_approval",
      ruleIds: [],
      tenantId: input.tenantExternalKey
    };
  }

  function approvalSubmissionOrganizationScope(input: {
    authority: WorkerSessionAuthority;
    request: WorkerApprovalSubmissionInput;
  }): { organizationUnitId?: string; organizationUnitName?: string } {
    const requestedOrganizationUnitId = input.request.organizationUnitId;
    const authorityOrganizationUnitId = input.authority.organizationUnitId;
    const privileged = input.authority.roles.some((role) =>
      role === "owner" || role === "school_admin" || role === "curriculum_lead"
    );

    if (
      requestedOrganizationUnitId &&
      authorityOrganizationUnitId &&
      requestedOrganizationUnitId !== authorityOrganizationUnitId &&
      !privileged
    ) {
      throw approvalSubmissionError(403, "approval_submission_scope_denied");
    }

    const organizationUnitId = requestedOrganizationUnitId ?? authorityOrganizationUnitId;

    return {
      ...(organizationUnitId ? { organizationUnitId } : {}),
      ...(organizationUnitId &&
      organizationUnitId === authorityOrganizationUnitId &&
      input.authority.organizationUnitName
        ? { organizationUnitName: input.authority.organizationUnitName }
        : {})
    };
  }

  function approvalSubmissionReviewTaskAuditMetadata(input: {
    approval: WorkerApprovalRequest;
    task: WorkerOperationalRecordWrite;
  }): Record<string, string | number | boolean | null> {
    const payload = input.task.payload;

    return {
      approvalId: input.approval.id,
      dueAt: String(payload.dueAt),
      priority: String(payload.priority),
      requestType: input.approval.requestType
    };
  }

  function approvalSubmissionSubmittedAuditMetadata(
    approval: WorkerApprovalRequest
  ): Record<string, string | number | boolean | null> {
    return {
      organizationUnitId: approval.organizationUnitId ?? null,
      requestType: approval.requestType,
      resourceId: nonEmptyString(approval.resource?.id) ?? null,
      resourceType: approval.resourceType,
      subject: approval.subject,
      templateId: approval.templateId ?? null,
      templateVersion: approval.templateVersion ?? null,
      templateVersionId: approval.templateVersionId ?? null
    };
  }

  function approvalSubmissionPolicyAuditMetadata(
    decision: WorkerApprovalPolicyDecision
  ): Record<string, string | number | boolean | null> {
    return {
      action: decision.action,
      allowed: decision.allowed,
      effect: decision.effect,
      entityId: decision.entityId,
      entityType: decision.entityType,
      ruleIds: decision.ruleIds.join(",")
    };
  }

  function approvalSubmissionGovernance(input: WorkerApprovalSubmissionInput): Record<string, unknown> | undefined {
    return isRecord(input.resource.governance) ? input.resource.governance : undefined;
  }

  function approvalSubmissionSafetyReviewFlags(input: WorkerApprovalSubmissionInput): string[] {
    const governance = approvalSubmissionGovernance(input);
    const flags = Array.isArray(governance?.flags) ? governance.flags : [];
    const flagMessages = flags
      .map((flag) => isRecord(flag) ? nonEmptyString(flag.message) : undefined)
      .filter((message): message is string => Boolean(message));
    const status = nonEmptyString(governance?.status);
    const riskLevel = nonEmptyString(governance?.riskLevel);
    const safetyFlags = [...flagMessages];

    if (status === "needs_review") {
      safetyFlags.push("AI safety evaluation requires curriculum review.");
    }

    if (status === "blocked") {
      safetyFlags.push("AI safety evaluation blocked this resource.");
    }

    if (riskLevel === "high") {
      safetyFlags.push("AI safety evaluation marked this resource high risk.");
    }

    return Array.from(new Set(safetyFlags));
  }

  function buildWorkerApprovalSubmissionArtifacts(input: {
    authority: WorkerSessionAuthority;
    now: Date;
    organizationUnitId?: string;
    organizationUnitName?: string;
    request: WorkerApprovalSubmissionInput;
    tenantExternalKey: string;
  }): {
    approval: WorkerApprovalRequest;
    notification: WorkerOperationalRecordWrite;
    task: WorkerOperationalRecordWrite;
  } {
    const nowIso = input.now.toISOString();
    const approvalId = `approval_${input.now.getTime()}_${crypto.randomUUID().slice(0, 8)}`;
    const riskFlags = Array.from(
      new Set([
        ...(input.request.riskFlags.length
          ? input.request.riskFlags
          : ["Teacher submitted for curriculum review"]),
        ...approvalSubmissionSafetyReviewFlags(input.request)
      ])
    );
    const approval: WorkerApprovalRequest = {
      id: approvalId,
      ...(input.organizationUnitId ? { organizationUnitId: input.organizationUnitId } : {}),
      ...(input.organizationUnitName ? { organizationUnitName: input.organizationUnitName } : {}),
      requestType: input.request.requestType,
      requesterId: input.authority.userExternalKey,
      requesterName: input.authority.userName,
      resource: input.request.resource,
      resourceType: input.request.resourceType,
      riskFlags,
      status: "pending",
      subject: input.request.subject,
      submittedAt: nowIso,
      ...(input.request.templateId ? { templateId: input.request.templateId } : {}),
      ...(input.request.templateTitle ? { templateTitle: input.request.templateTitle } : {}),
      ...(input.request.templateVersion ? { templateVersion: input.request.templateVersion } : {}),
      ...(input.request.templateVersionId ? { templateVersionId: input.request.templateVersionId } : {}),
      tenantId: input.tenantExternalKey,
      title: input.request.title
    };
    const slaHours = dependencies.approvalSubmissionReviewTaskSlaHours(approval);
    const dueAt = new Date(input.now.getTime() + slaHours * 60 * 60 * 1000).toISOString();
    const priority = dependencies.approvalSubmissionReviewTaskPriority({
      approval,
      dueAt,
      now: input.now
    });
    const taskId = `task_review_${approval.id}`;
    const notificationId = `notification_review_${approval.id}`;
    const taskPayload: ReviewTask = {
      approvalId: approval.id,
      approvalRequestType: approval.requestType,
      assignedRole: "curriculum_lead",
      createdAt: approval.submittedAt,
      dueAt,
      id: taskId,
      notificationId,
      ...(approval.organizationUnitId ? { organizationUnitId: approval.organizationUnitId } : {}),
      ...(approval.organizationUnitName ? { organizationUnitName: approval.organizationUnitName } : {}),
      priority,
      slaHours,
      ...(approval.templateId ? { sourceTemplateId: approval.templateId } : {}),
      ...(approval.templateVersion ? { sourceTemplateVersion: approval.templateVersion } : {}),
      ...(approval.templateVersionId ? { sourceTemplateVersionId: approval.templateVersionId } : {}),
      status: "open",
      taskType: approval.requestType === "template_version"
        ? "template_version_approval"
        : "resource_approval",
      tenantId: input.tenantExternalKey,
      title: approval.requestType === "template_version"
        ? `Review ${approval.templateTitle ?? approval.title} v${approval.templateVersion ?? "?"}`
        : `Review ${approval.title}`,
      ...(priority === "urgent"
        ? { escalationNote: "SLA is under pressure; assign a curriculum reviewer before the due time." }
        : {})
    };
    const notificationPayload = {
      category: "review_queue",
      createdAt: taskPayload.createdAt,
      entityId: taskPayload.id,
      entityType: "review_task",
      id: notificationId,
      message: `${approval.title} is waiting for ${
        approval.requestType === "template_version" ? "template version" : "resource"
      } review.`,
      severity: dependencies.approvalSubmissionReviewNotificationSeverity(priority),
      status: "unread",
      tenantId: input.tenantExternalKey,
      title: priority === "urgent"
        ? "Curriculum review SLA needs attention"
        : "Curriculum review queued"
    };

    return {
      approval,
      notification: {
        externalKey: notificationId,
        occurredAt: taskPayload.createdAt,
        orderIndex: 2,
        payload: notificationPayload,
        recordType: "admin_notification",
        relatedEntityId: taskPayload.id,
        relatedEntityType: "review_task",
        severity: notificationPayload.severity,
        status: notificationPayload.status,
        title: notificationPayload.title
      },
      task: {
        dueAt,
        externalKey: taskPayload.id,
        occurredAt: taskPayload.createdAt,
        orderIndex: 1,
        payload: taskPayload,
        recordType: "review_task",
        relatedEntityId: approval.id,
        relatedEntityType: "approval_request",
        severity: priority,
        status: taskPayload.status,
        title: taskPayload.title
      }
    };
  }

  async function createApprovalSubmissionInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerApprovalSubmissionInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerApprovalRequest> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "approval_submission_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "approval_submission_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "approval.submit",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const requireApprovalBeforeSharing =
          await approvalSubmissionRequiresApprovalBeforeSharing({
            client,
            tenantUuid
          });
        const organizationScope = approvalSubmissionOrganizationScope({
          authority,
          request: input.requestBody
        });
        const decision = buildWorkerApprovalSubmissionPolicyDecision({
          approvalRequest: input.requestBody,
          authority,
          now: input.now,
          requestId: input.requestId,
          requireApprovalBeforeSharing,
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.insertPolicyDecision({
          authority,
          client,
          decision,
          tenantUuid
        });

        const artifacts = buildWorkerApprovalSubmissionArtifacts({
          authority,
          now: input.now,
          ...organizationScope,
          request: input.requestBody,
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: {
            externalKey: artifacts.approval.id,
            occurredAt: artifacts.approval.submittedAt,
            orderIndex: 0,
            payload: { ...artifacts.approval },
            recordType: "approval_request",
            status: artifacts.approval.status,
            title: artifacts.approval.title
          },
          tenantUuid
        });
        await dependencies.upsertOperationalRecord({
          client,
          record: artifacts.task,
          tenantUuid
        });
        await dependencies.upsertOperationalRecord({
          client,
          record: artifacts.notification,
          tenantUuid
        });

        await dependencies.appendAuditLogEntry({
          action: "policy.decision.recorded",
          authority,
          client,
          createdAt: input.now,
          entityId: decision.id,
          entityType: "policy",
          metadata: approvalSubmissionPolicyAuditMetadata(decision),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "review.task.created",
          authority,
          client,
          createdAt: input.now,
          entityId: String(artifacts.task.payload.id),
          entityType: "review_task",
          metadata: approvalSubmissionReviewTaskAuditMetadata({
            approval: artifacts.approval,
            task: artifacts.task
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "approval.submitted",
          authority,
          client,
          createdAt: input.now,
          entityId: artifacts.approval.id,
          entityType: "approval",
          metadata: approvalSubmissionSubmittedAuditMetadata(artifacts.approval),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return artifacts.approval;
      }
    });
  }

  async function updateApprovalStatusInPostgres(input: {
    approvalId: string;
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestId: string;
    status: ApprovalStatus;
    tenantExternalKey: string;
  }): Promise<WorkerApprovalRequest> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "approval_status_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "approval_status_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "approval.review",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const approvalResult = await client.query(dependencies.approvalRequestForStatusForUpdateSql, [
          tenantUuid,
          input.approvalId
        ]);
        const approvalRow = approvalResult.rows[0] as OperationalRecordDigestRow | undefined;

        if (!approvalRow) {
          throw approvalStatusError(404, "approval_not_found");
        }

        const approval = await dependencies.approvalRequestFromOperationalRow({
          approvalId: input.approvalId,
          row: approvalRow,
          tenantExternalKey: input.tenantExternalKey
        });

        if (
          input.status === "approved" &&
          dependencies.approvalResourceGovernanceStatus(approval) === "blocked"
        ) {
          throw approvalStatusError(409, "approval_resource_governance_blocked");
        }

        const taskResult = input.status === "pending"
          ? { rows: [] as QueryResultRow[] }
          : await client.query(approvalReviewTasksForUpdateSql, [
              tenantUuid,
              input.approvalId
            ]);
        const reviewTasks = await Promise.all(
          taskResult.rows.map((row) =>
            dependencies.reviewTaskFromOperationalRecordRow(row as OperationalRecordDigestRow, input.tenantExternalKey)
          )
        );
        const artifacts = dependencies.buildWorkerApprovalStatusArtifacts({
          approval,
          authority,
          now: input.now,
          reviewTasks,
          status: input.status
        });

        await dependencies.upsertOperationalRecord({
          client,
          record: {
            completedAt: input.status === "pending" ? null : input.now.toISOString(),
            externalKey: artifacts.approval.id,
            occurredAt: artifacts.approval.submittedAt,
            orderIndex: 0,
            payload: { ...artifacts.approval },
            recordType: "approval_request",
            status: artifacts.approval.status,
            title: artifacts.approval.title
          },
          tenantUuid
        });

        for (const task of artifacts.tasks) {
          await dependencies.upsertOperationalRecord({
            client,
            record: task,
            tenantUuid
          });
        }

        for (const notification of artifacts.notifications) {
          await dependencies.upsertOperationalRecord({
            client,
            record: notification,
            tenantUuid
          });
        }

        await dependencies.syncWorkerTemplateApprovalStatus({
          approval: artifacts.approval,
          client,
          now: input.now,
          status: input.status,
          tenantUuid
        });

        for (const task of artifacts.tasks) {
          await dependencies.appendAuditLogEntry({
            action: "review.task.completed",
            authority,
            client,
            createdAt: input.now,
            entityId: task.externalKey,
            entityType: "review_task",
            metadata: {
              approvalId: artifacts.approval.id,
              approvalStatus: input.status,
              completedAt: input.now.toISOString()
            },
            request: input.request,
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });
        }

        await dependencies.appendAuditLogEntry({
          action: "approval.status.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: artifacts.approval.id,
          entityType: "approval_request",
          metadata: dependencies.approvalStatusAuditMetadata(approval, input.status),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return artifacts.approval;
      }
    });
  }

  return {
    createApprovalSubmissionInPostgres,
    updateApprovalStatusInPostgres
  };
}

export type { WorkerApprovalSubmissionInput };
