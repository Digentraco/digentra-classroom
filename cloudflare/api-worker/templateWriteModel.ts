import type { QueryResultRow } from "pg";
import { isRecord, nonEmptyString } from "./requestPrimitives";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import type { GeneratedResource } from "./approvalSubmissionPrimitives";

/**
 * `timestampMs` is a tiny pure helper still defined only inline in the
 * monolith (not exported from any primitives module) and is shared with
 * dozens of unrelated call sites there, so rather than inject it as a
 * dependency this module keeps its own byte-identical copy -- duplicating
 * trivial, pure, dependency-free logic like this carries no drift risk.
 */
function timestampMs(value: unknown): number | undefined {
  const parsed = typeof value === "string" || value instanceof Date ? Date.parse(String(value)) : NaN;

  return Number.isFinite(parsed) ? parsed : undefined;
}

/**
 * `EnterpriseRole`, `WorkerSessionAuthority`, `WorkerOperationalRecordWrite`,
 * `WorkerApprovalRequest`, `PolicyDecision`, `WorkerAdminNotification`,
 * `ReviewTask`, `WorkerTemplateLibraryItem`, `WorkerTemplateVersionSnapshot`,
 * and the five request-body input types are shared with dozens of other
 * still-inline monolith read routes and flows (the approval-submission
 * pipeline, the template-assignment write command that will become Slice
 * S17, and several read models all reuse the same shapes), so this module
 * defines its own structurally-compatible local copies instead of
 * importing the monolith's, per the "shared types stay, new module gets a
 * compatible local copy" rule (established in Slice S2). `GeneratedResource`
 * is the one exception: it is imported directly from the already-extracted
 * `approvalSubmissionPrimitives.ts` (Slice S5's `generateResourceWriteModel`
 * neighbor), matching the monolith's own import.
 *
 * The claim-and-approval pipeline (`approvalRequestFromOperationalRow`,
 * `insertPolicyDecision`), the template read/authorization primitives
 * (`templateForUpdateSql`, `templateFromRow`, `templateVisibleToAuthority`,
 * `hasTenantWideTemplateRole`, `templateVersionId`, `storedGeneratedResource`),
 * `templateUseTemplateUpdateSql`, `buildTemplateLineageReport` (plus the
 * read model it also feeds), and the review-task SLA/priority/
 * notification-severity helpers (`reviewTaskSlaHours`, `reviewTaskPriority`,
 * `reviewNotificationSeverity`, shared with the still-inline
 * approval-submission flow) all stay in the monolith and are injected here
 * rather than moved -- `templateForUpdateSql`, `templateFromRow`, and
 * `templateUseTemplateUpdateSql` in particular are also used by the
 * still-inline `createTemplateAssignmentInPostgres` (Slice S17) and/or the
 * `readTemplateLineageFromPostgres` read model, so moving them would have
 * broken both. Ran `scripts/dev/verify-extraction-range.py` against every
 * candidate deletion range before removing any code from the monolith.
 */
export type EnterpriseRole =
  | "owner"
  | "school_admin"
  | "curriculum_lead"
  | "teacher"
  | "student"
  | "reviewer";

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

export type ApprovalStatus = "pending" | "approved" | "changes_requested" | "rejected";
export type ApprovalRequestType = "resource" | "template_version" | "session_policy_exception";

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

export type WorkerPolicyAction =
  | "resource.generate"
  | "resource.share"
  | "assignment.create"
  | "assignment.deliver"
  | "template.publish"
  | "student.access"
  | "source.import";
export type PolicyRuleEffect = "allow" | "block";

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

export type WorkerAdminNotificationStatus = "unread" | "read" | "resolved";
export type WorkerAdminNotificationSeverity = "info" | "warning" | "critical";
export type WorkerAdminNotificationCategory =
  | "roster_sync"
  | "roster_import"
  | "launch_readiness"
  | "customer_success"
  | "review_queue"
  | "incident_response"
  | "service_health"
  | "security"
  | "policy"
  | "billing";

export type WorkerAdminNotification = {
  category: WorkerAdminNotificationCategory;
  createdAt: string;
  entityId?: string;
  entityType?: string;
  id: string;
  message: string;
  readAt?: string;
  resolvedAt?: string;
  severity: WorkerAdminNotificationSeverity;
  status: WorkerAdminNotificationStatus;
  tenantId: string;
  title: string;
};

export type ReviewTaskStatus = "open" | "in_progress" | "completed" | "overdue" | "blocked";
export type ReviewTaskPriority = "low" | "normal" | "high" | "urgent";
export type ReviewTaskType =
  | "resource_approval"
  | "template_version_approval"
  | "session_policy_exception_approval";

export type ReviewTask = {
  approvalId: string;
  approvalRequestType: ApprovalRequestType;
  assignedRole: EnterpriseRole;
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

export type TemplateVisibility = "private" | "school" | "district";
export type TemplateLifecycleStatus = "published" | "needs_review" | "archived";
export type TemplateGovernanceStatus = "school_safe" | "needs_review" | "blocked";
export type TemplateUseContext = "preview" | "resource_creation" | "assignment" | "export";

export type WorkerTemplateVersionSnapshot = {
  approvalId?: string;
  approvalStatus?: string;
  approved: boolean;
  changeSummary: string;
  createdAt: string;
  createdById?: string;
  createdByName?: string;
  governanceNote?: string;
  governanceStatus: TemplateGovernanceStatus;
  gradeBand: string;
  id: string;
  lifecycleStatus: TemplateLifecycleStatus;
  organizationUnitId?: string;
  organizationUnitName?: string;
  provenanceSummary?: string;
  resource?: GeneratedResource;
  resourceType: string;
  reviewDueAt?: string;
  rollbackOfVersionId?: string;
  rubric?: Record<string, unknown>;
  sourceApprovalId?: string;
  sourceApprovalStatus?: string;
  sourceResourceId?: string;
  sourceResourceTitle?: string;
  standardIds?: string[];
  subject: string;
  tags: string[];
  templateId: string;
  tenantId?: string;
  title: string;
  version: number;
  visibility: TemplateVisibility;
};

export type WorkerTemplateLibraryItem = {
  approved: boolean;
  approvedVersion?: number;
  approvedVersionId?: string;
  changeSummary?: string;
  createdAt?: string;
  createdById?: string;
  createdByName?: string;
  currentVersionApprovalId?: string;
  currentVersionApprovalStatus?: string;
  currentVersionId?: string;
  gradeBand: string;
  governanceNote?: string;
  governanceStatus: TemplateGovernanceStatus;
  id: string;
  lastAssignedAt?: string;
  lastAssignedByName?: string;
  lastAssignedClassroomId?: string;
  lastUsedAt?: string;
  lastUsedByName?: string;
  lifecycleStatus: TemplateLifecycleStatus;
  organizationUnitId?: string;
  organizationUnitName?: string;
  provenanceSummary?: string;
  resource?: GeneratedResource;
  resourceType: string;
  reviewDueAt?: string;
  rollbackOfVersionId?: string;
  rubric?: Record<string, unknown>;
  sourceApprovalId?: string;
  sourceApprovalStatus?: string;
  sourceResourceId?: string;
  sourceResourceTitle?: string;
  standardIds?: string[];
  subject: string;
  tags: string[];
  tenantId?: string;
  title: string;
  usageCount: number;
  version: number;
  versionCreatedAt?: string;
  versionCreatedById?: string;
  versionCreatedByName?: string;
  versionHistory?: WorkerTemplateVersionSnapshot[];
  visibility: TemplateVisibility;
};

export type WorkerTemplatePublishInput = {
  approvalId: string;
  gradeBand: string;
  organizationUnitId?: string;
  title: string;
  visibility: TemplateVisibility;
};

export type WorkerTemplateGovernanceInput = {
  governanceNote?: string;
  governanceStatus?: TemplateGovernanceStatus;
  lifecycleStatus?: TemplateLifecycleStatus;
  organizationUnitId?: string;
  reviewDueAt?: string;
  tags?: string[];
  visibility?: TemplateVisibility;
};

export type WorkerTemplateUseInput = {
  useContext: TemplateUseContext;
};

export type WorkerTemplateVersionCreationInput = {
  changeSummary: string;
  governanceNote?: string;
  reviewDueAt?: string;
  tags?: string[];
  title?: string;
};

export type WorkerTemplateRollbackInput = {
  rollbackNote?: string;
  versionId: string;
};

/**
 * Only the fields this module's own logic reads are declared; the rest of
 * `OperationalRecordDigestRow` is opaque and stays behind the injected
 * `approvalRequestFromOperationalRow`.
 */
export type OperationalRecordDigestRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  payload_integrity_version: string | null;
  payload_sha256: string | null;
  record_type: string | null;
};

const templatePublishDuplicateApprovalForUpdateSql = `
SELECT templates.external_key
FROM enterprise_resource_templates templates
WHERE templates.tenant_id = $1
  AND templates.deleted_at IS NULL
  AND (
    templates.governance->>'sourceApprovalId' = $2
    OR templates.template->>'sourceApprovalId' = $2
  )
FOR UPDATE OF templates
`;
const templatePublishOpenPolicyViolationsSql = `
SELECT COUNT(*)::int AS open_violation_count
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'policy_violation'
  AND records.status IN ('open', 'acknowledged')
  AND records.deleted_at IS NULL
  AND (
    records.payload->>'action' = 'template.publish'
    OR records.payload->>'entityId' = $2
    OR records.payload->>'approvalId' = $2
  )
`;
const templatePublishOrganizationUnitSql = `
SELECT unit.external_key, unit.name, unit.status, unit.type,
  parent.external_key AS parent_external_key
FROM enterprise_organization_units unit
LEFT JOIN enterprise_organization_units parent
  ON parent.id = unit.parent_id
  AND parent.tenant_id = unit.tenant_id
  AND parent.deleted_at IS NULL
WHERE unit.tenant_id = $1
  AND unit.external_key = $2
  AND unit.deleted_at IS NULL
LIMIT 1
`;
const templatePublishDefaultDistrictOrganizationUnitSql = `
SELECT unit.external_key, unit.name, unit.status, unit.type,
  parent.external_key AS parent_external_key
FROM enterprise_organization_units unit
LEFT JOIN enterprise_organization_units parent
  ON parent.id = unit.parent_id
  AND parent.tenant_id = unit.tenant_id
  AND parent.deleted_at IS NULL
WHERE unit.tenant_id = $1
  AND unit.type = 'district'
  AND unit.status <> 'archived'
  AND unit.deleted_at IS NULL
ORDER BY unit.created_at ASC, unit.external_key ASC
LIMIT 1
`;
const templatePublishInsertSql = `
INSERT INTO enterprise_resource_templates (
  id, tenant_id, external_key, owner_user_id, name, visibility,
  lifecycle_status, current_version, template, governance, created_at,
  updated_at, deleted_at
)
VALUES ($1, $2, $3, $4, $5, $6, 'published', 1, $7::jsonb, $8::jsonb,
  $9::timestamptz, $9::timestamptz, NULL)
RETURNING external_key
`;
const templateGovernanceTemplateUpdateSql = `
UPDATE enterprise_resource_templates templates
SET visibility = $3,
  lifecycle_status = $4,
  current_version = $5,
  template = $6::jsonb,
  governance = $7::jsonb,
  updated_at = $8::timestamptz
WHERE templates.tenant_id = $1
  AND templates.external_key = $2
  AND templates.deleted_at IS NULL
RETURNING templates.external_key
`;
const templateGovernanceOrganizationUnitSql = `
SELECT unit.external_key, unit.name, unit.status,
  parent.external_key AS parent_external_key
FROM enterprise_organization_units unit
LEFT JOIN enterprise_organization_units parent
  ON parent.id = unit.parent_id
  AND parent.tenant_id = unit.tenant_id
  AND parent.deleted_at IS NULL
WHERE unit.tenant_id = $1
  AND unit.external_key = $2
  AND unit.deleted_at IS NULL
LIMIT 1
`;
const templateGovernanceDefaultOrganizationUnitSql = `
SELECT unit.external_key, unit.name, unit.status,
  parent.external_key AS parent_external_key
FROM enterprise_organization_units unit
LEFT JOIN enterprise_organization_units parent
  ON parent.id = unit.parent_id
  AND parent.tenant_id = unit.tenant_id
  AND parent.deleted_at IS NULL
WHERE unit.tenant_id = $1
  AND unit.deleted_at IS NULL
ORDER BY
  CASE WHEN unit.type = 'school' AND unit.status <> 'archived' THEN 0 ELSE 1 END,
  unit.created_at ASC,
  unit.external_key ASC
LIMIT 1
`;
const templateVersionTemplateUpdateSql = `
UPDATE enterprise_resource_templates templates
SET name = $3,
  visibility = $4,
  lifecycle_status = $5,
  current_version = $6,
  template = $7::jsonb,
  governance = $8::jsonb,
  updated_at = $9::timestamptz
WHERE templates.tenant_id = $1
  AND templates.external_key = $2
  AND templates.deleted_at IS NULL
RETURNING templates.external_key
`;

function templatePublishGovernance(template: WorkerTemplateLibraryItem): Record<string, unknown> {
  return {
    governanceStatus: "school_safe",
    sourceApprovalId: template.sourceApprovalId,
    tags: template.tags
  };
}

function templatePublishAuditMetadata(input: {
  approval: WorkerApprovalRequest;
  organizationUnitId?: string;
  policyDecisionId: string;
  template: WorkerTemplateLibraryItem;
}): Record<string, string | number | boolean | null> {
  return {
    approvalId: input.approval.id,
    organizationUnitId: input.organizationUnitId ?? null,
    policyDecisionId: input.policyDecisionId,
    resourceId: input.template.sourceResourceId ?? null,
    version: input.template.version,
    visibility: input.template.visibility
  };
}

function templateGovernanceAuditMetadata(input: {
  now: string;
  organizationUnitId?: string;
  template: WorkerTemplateLibraryItem;
}): Record<string, string | number | null> {
  return {
    governanceStatus: input.template.governanceStatus,
    lifecycleStatus: input.template.lifecycleStatus,
    organizationUnitId: input.organizationUnitId ?? null,
    updatedAt: input.now,
    version: input.template.version,
    visibility: input.template.visibility
  };
}

function templateUseAuditMetadata(input: {
  requestBody: WorkerTemplateUseInput;
  template: WorkerTemplateLibraryItem;
}): Record<string, string | null> {
  return {
    organizationUnitId: input.template.organizationUnitId ?? null,
    useContext: input.requestBody.useContext,
    visibility: input.template.visibility
  };
}

function templateVersionAuditPayloads(input: {
  artifacts: {
    approval: WorkerApprovalRequest;
    currentVersionId: string;
    nextTemplate: WorkerTemplateLibraryItem;
    nextVersion: number;
    previousVersion: WorkerTemplateVersionSnapshot;
    taskPayload: ReviewTask;
  };
  previousTemplate: WorkerTemplateLibraryItem;
}): {
  approvalSubmittedMetadata: Record<string, string | number | null>;
  reviewTaskCreatedMetadata: Record<string, string | number>;
  templateVersionCreatedMetadata: Record<string, string | number | null>;
} {
  return {
    approvalSubmittedMetadata: {
      organizationUnitId: input.previousTemplate.organizationUnitId ?? null,
      requestType: "template_version",
      templateId: input.previousTemplate.id,
      templateVersion: input.artifacts.nextVersion,
      templateVersionId: input.artifacts.currentVersionId
    },
    reviewTaskCreatedMetadata: {
      approvalId: input.artifacts.approval.id,
      dueAt: input.artifacts.taskPayload.dueAt,
      priority: input.artifacts.taskPayload.priority,
      requestType: "template_version"
    },
    templateVersionCreatedMetadata: {
      approvalId: input.artifacts.approval.id,
      currentVersionId: input.artifacts.nextTemplate.currentVersionId ?? null,
      fromVersion: input.previousTemplate.version,
      previousVersionId: input.artifacts.previousVersion.id,
      toVersion: input.artifacts.nextVersion
    }
  };
}

function templateVersionRollbackAuditMetadata(input: {
  artifacts: {
    nextVersion: number;
    previousVersion: WorkerTemplateVersionSnapshot;
    rollbackTarget: WorkerTemplateVersionSnapshot;
  };
  previousTemplate: WorkerTemplateLibraryItem;
}): Record<string, string | number> {
  return {
    fromVersion: input.previousTemplate.version,
    previousVersionId: input.artifacts.previousVersion.id,
    rollbackTargetVersion: input.artifacts.rollbackTarget.version,
    rollbackTargetVersionId: input.artifacts.rollbackTarget.id,
    toVersion: input.artifacts.nextVersion
  };
}

/**
 * Every dependency below is shared with dozens of other still-inline
 * monolith read routes and flows, so it follows the same
 * shared-dependency-injection pattern used by every prior write-model
 * slice. `TemplateLineageReport` connects `buildTemplateLineageReport`'s
 * return type to this module's own result types (this module never reads
 * its internals itself, only forwards it), the same generic-passthrough
 * pattern used for `EvidencePackets` in `accessReviewWriteModel.ts`
 * (Slice S12).
 */
export type TemplateWriteModelDependencies<Config, TemplateLineageReport> = {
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
  approvalForStatusForUpdateSql: string;
  approvalRequestFromOperationalRow(input: {
    approvalId: string;
    row: OperationalRecordDigestRow;
    tenantExternalKey: string;
  }): Promise<WorkerApprovalRequest>;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: "template.publish" | "resource.generate";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerSessionAuthority>;
  buildTemplateLineageReport(input: {
    assignmentRows: QueryResultRow[];
    auditRows: QueryResultRow[];
    generatedAt: string;
    template: WorkerTemplateLibraryItem;
    tenantExternalKey: string;
  }): TemplateLineageReport;
  createAuthorizationError(status: 400 | 401 | 403 | 404 | 409 | 503, code: string): Error;
  hasTenantWideTemplateRole(authority: WorkerSessionAuthority): boolean;
  insertPolicyDecision(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    decision: PolicyDecision;
    tenantUuid: string;
  }): Promise<void>;
  requiredSessionProof(request: Request): string;
  reviewNotificationSeverity(priority: ReviewTaskPriority): "critical" | "info" | "warning";
  reviewTaskPriority(input: {
    approval: WorkerApprovalRequest;
    dueAt: string;
    now: Date;
  }): ReviewTaskPriority;
  reviewTaskSlaHours(approval: WorkerApprovalRequest): number;
  serviceName: string;
  storedGeneratedResource(value: unknown): GeneratedResource | undefined;
  templateForUpdateSql: string;
  templateFromRow(
    row: QueryResultRow,
    tenantExternalKey: string
  ): WorkerTemplateLibraryItem & { organizationUnitParentId?: string };
  templateUseTemplateUpdateSql: string;
  templateVersionId(templateId: string, version: number): string;
  templateVisibleToAuthority(input: {
    authority: WorkerSessionAuthority;
    template: WorkerTemplateLibraryItem & { organizationUnitParentId?: string };
  }): boolean;
  tenantExternalKeyToUuid(
    scope: string,
    externalKey: string | undefined
  ): Promise<string>;
  upsertOperationalRecord(input: {
    client: PostgresClientLike;
    record: WorkerOperationalRecordWrite;
    tenantUuid: string;
  }): Promise<void>;
};

export function createTemplateWriteModel<Config, TemplateLineageReport>(
  dependencies: TemplateWriteModelDependencies<Config, TemplateLineageReport>
): {
  createTemplateVersionInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerTemplateVersionCreationInput;
    requestId: string;
    templateId: string;
    tenantExternalKey: string;
  }): Promise<{
    adminNotification: WorkerAdminNotification;
    approval: WorkerApprovalRequest;
    lineage: TemplateLineageReport;
    reviewTask: ReviewTask;
    template: WorkerTemplateLibraryItem;
  }>;
  publishTemplateFromApprovalInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerTemplatePublishInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerTemplateLibraryItem>;
  recordTemplateUseInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerTemplateUseInput;
    requestId: string;
    templateId: string;
    tenantExternalKey: string;
  }): Promise<WorkerTemplateLibraryItem>;
  rollbackTemplateVersionInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerTemplateRollbackInput;
    requestId: string;
    templateId: string;
    tenantExternalKey: string;
  }): Promise<{
    lineage: TemplateLineageReport;
    template: WorkerTemplateLibraryItem;
  }>;
  updateTemplateGovernanceInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerTemplateGovernanceInput;
    requestId: string;
    templateId: string;
    tenantExternalKey: string;
  }): Promise<WorkerTemplateLibraryItem>;
} {
  function templatePublishPayloadError(
    status: 400 | 401 | 403 | 404 | 409 | 503,
    code: string
  ): Error {
    return dependencies.createAuthorizationError(status, code);
  }

  function approvedTemplatePublishResource(input: {
    approval: WorkerApprovalRequest;
    now: Date;
    requestBody: WorkerTemplatePublishInput;
    tenantExternalKey: string;
  }): GeneratedResource {
    if (input.approval.tenantId !== input.tenantExternalKey) {
      throw templatePublishPayloadError(403, "template_publish_cross_tenant_approval");
    }

    if (input.approval.status !== "approved") {
      throw templatePublishPayloadError(409, "template_publish_approval_not_approved");
    }

    if (input.approval.requestType !== "resource") {
      throw templatePublishPayloadError(409, "template_publish_approval_type_invalid");
    }

    let resource: GeneratedResource | undefined;

    try {
      resource = dependencies.storedGeneratedResource(input.approval.resource);
    } catch {
      throw templatePublishPayloadError(409, "template_publish_approval_resource_invalid");
    }

    if (!resource) {
      throw templatePublishPayloadError(409, "template_publish_approval_resource_required");
    }

    const resourceCreatedAtMs = timestampMs(resource.createdAt);

    if (
      resourceCreatedAtMs === undefined ||
      resourceCreatedAtMs > input.now.getTime() + 300_000 ||
      resource.resourceType !== input.approval.resourceType ||
      resource.subject !== input.approval.subject
    ) {
      throw templatePublishPayloadError(409, "template_publish_approval_resource_invalid");
    }

    return {
      ...resource,
      gradeLevel: input.requestBody.gradeBand
    };
  }

  async function readTemplatePublishOrganizationUnit(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    requestBody: WorkerTemplatePublishInput;
    approval: WorkerApprovalRequest;
    tenantUuid: string;
  }): Promise<{ externalKey?: string; name?: string; parentExternalKey?: string }> {
    if (
      input.requestBody.visibility === "district" &&
      !dependencies.hasTenantWideTemplateRole(input.authority)
    ) {
      throw templatePublishPayloadError(403, "template_publish_district_visibility_denied");
    }

    const requestedOrganizationUnitId = input.requestBody.visibility === "district"
      ? input.requestBody.organizationUnitId
      : input.requestBody.organizationUnitId ??
        input.approval.organizationUnitId ??
        input.authority.organizationUnitId;
    const result = requestedOrganizationUnitId
      ? await input.client.query(templatePublishOrganizationUnitSql, [
          input.tenantUuid,
          requestedOrganizationUnitId
        ])
      : await input.client.query(templatePublishDefaultDistrictOrganizationUnitSql, [
          input.tenantUuid
        ]);
    const row = result.rows[0];

    if (!row) {
      throw templatePublishPayloadError(404, "template_publish_organization_unit_not_found");
    }

    const status = nonEmptyString(row.status);

    if (status === "archived") {
      throw templatePublishPayloadError(409, "template_publish_organization_unit_archived");
    }

    const organizationUnit = {
      externalKey: nonEmptyString(row.external_key),
      name: nonEmptyString(row.name),
      parentExternalKey: nonEmptyString(row.parent_external_key),
      type: nonEmptyString(row.type)
    };

    if (
      input.requestBody.visibility === "district" &&
      organizationUnit.type &&
      organizationUnit.type !== "district"
    ) {
      throw templatePublishPayloadError(409, "template_publish_district_organization_unit_required");
    }

    if (
      input.requestBody.visibility !== "district" &&
      !dependencies.hasTenantWideTemplateRole(input.authority) &&
      organizationUnit.externalKey !== input.authority.organizationUnitId &&
      organizationUnit.parentExternalKey !== input.authority.organizationUnitId
    ) {
      throw templatePublishPayloadError(403, "template_publish_scope_denied");
    }

    return organizationUnit;
  }

  function workerPublishedTemplateFromApproval(input: {
    approval: WorkerApprovalRequest;
    authority: WorkerSessionAuthority;
    now: Date;
    organizationUnit: { externalKey?: string; name?: string };
    requestBody: WorkerTemplatePublishInput;
    resource: GeneratedResource;
    tenantExternalKey: string;
  }): WorkerTemplateLibraryItem {
    const nowIso = input.now.toISOString();
    const templateId = `template_${input.now.getTime()}_${crypto.randomUUID().slice(0, 8)}`;
    const currentVersionId = dependencies.templateVersionId(templateId, 1);
    const tags = Array.from(new Set([
      input.resource.resourceType,
      input.resource.subject,
      input.requestBody.gradeBand
    ].filter((tag): tag is string => Boolean(tag))));

    return {
      approved: true,
      approvedVersion: 1,
      approvedVersionId: currentVersionId,
      changeSummary: "Initial approved template publication.",
      createdAt: nowIso,
      createdById: input.authority.userExternalKey,
      createdByName: input.authority.userName,
      currentVersionApprovalId: input.approval.id,
      currentVersionApprovalStatus: "approved",
      currentVersionId,
      gradeBand: input.requestBody.gradeBand,
      governanceNote: "Approved through curriculum review.",
      governanceStatus: "school_safe",
      id: templateId,
      lifecycleStatus: "published",
      organizationUnitId: input.organizationUnit.externalKey,
      organizationUnitName: input.organizationUnit.name,
      provenanceSummary: `Approved through review workflow and published by ${input.authority.userName}.`,
      resource: input.resource,
      resourceType: input.resource.resourceType,
      reviewDueAt: new Date(input.now.getTime() + 180 * 24 * 60 * 60 * 1000).toISOString(),
      sourceApprovalId: input.approval.id,
      sourceApprovalStatus: "approved",
      sourceResourceId: input.resource.id,
      sourceResourceTitle: input.resource.title,
      standardIds: [],
      subject: input.resource.subject,
      tags,
      tenantId: input.tenantExternalKey,
      title: input.requestBody.title,
      usageCount: 0,
      version: 1,
      versionCreatedAt: nowIso,
      versionCreatedById: input.authority.userExternalKey,
      versionCreatedByName: input.authority.userName,
      versionHistory: [],
      visibility: input.requestBody.visibility
    };
  }

  function buildWorkerTemplatePublishPolicyDecision(input: {
    approval: WorkerApprovalRequest;
    authority: WorkerSessionAuthority;
    now: Date;
    requestId: string;
    templateId: string;
    tenantExternalKey: string;
  }): PolicyDecision {
    return {
      action: "template.publish",
      actorId: input.authority.userExternalKey,
      actorName: input.authority.userName,
      allowed: true,
      createdAt: input.now.toISOString(),
      effect: "allow",
      entityId: input.templateId,
      entityType: "template",
      id: `policy_decision_template_publish_${input.now.getTime()}_${crypto.randomUUID().slice(0, 8)}`,
      reasons: ["Approved resource can be published as a template."],
      requestId: input.requestId,
      requiresApproval: false,
      ruleIds: [],
      tenantId: input.tenantExternalKey
    };
  }

  async function publishTemplateFromApprovalInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerTemplatePublishInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerTemplateLibraryItem> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "template_publish_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "template_publish_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "template.publish",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const approvalResult = await client.query(dependencies.approvalForStatusForUpdateSql, [
          tenantUuid,
          input.requestBody.approvalId
        ]);
        const approvalRow = approvalResult.rows[0] as OperationalRecordDigestRow | undefined;

        if (!approvalRow) {
          throw templatePublishPayloadError(404, "template_publish_approval_not_found");
        }

        const approval = await dependencies.approvalRequestFromOperationalRow({
          approvalId: input.requestBody.approvalId,
          row: approvalRow,
          tenantExternalKey: input.tenantExternalKey
        });
        const resource = approvedTemplatePublishResource({
          approval,
          now: input.now,
          requestBody: input.requestBody,
          tenantExternalKey: input.tenantExternalKey
        });
        const duplicateResult = await client.query(templatePublishDuplicateApprovalForUpdateSql, [
          tenantUuid,
          approval.id
        ]);

        if (duplicateResult.rows[0]) {
          throw templatePublishPayloadError(409, "template_publish_duplicate_approval");
        }

        const policyViolationResult = await client.query(templatePublishOpenPolicyViolationsSql, [
          tenantUuid,
          approval.id
        ]);
        const openViolationCount = Number(policyViolationResult.rows[0]?.open_violation_count ?? 0);

        if (openViolationCount > 0) {
          throw templatePublishPayloadError(409, "template_publish_policy_gate_blocked");
        }

        const organizationUnit = await readTemplatePublishOrganizationUnit({
          approval,
          authority,
          client,
          requestBody: input.requestBody,
          tenantUuid
        });
        const template = workerPublishedTemplateFromApproval({
          approval,
          authority,
          now: input.now,
          organizationUnit,
          requestBody: input.requestBody,
          resource,
          tenantExternalKey: input.tenantExternalKey
        });
        const policyDecision = buildWorkerTemplatePublishPolicyDecision({
          approval,
          authority,
          now: input.now,
          requestId: input.requestId,
          templateId: template.id,
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.insertPolicyDecision({
          authority,
          client,
          decision: policyDecision,
          tenantUuid
        });

        const governance = templatePublishGovernance(template);
        const insertResult = await client.query(templatePublishInsertSql, [
          await dependencies.tenantExternalKeyToUuid("enterprise_template", template.id),
          tenantUuid,
          template.id,
          authority.userUuid,
          template.title,
          template.visibility,
          template,
          governance,
          input.now.toISOString()
        ]);

        if (!insertResult.rows[0]) {
          throw new Error("template_publish_insert_failed");
        }

        await dependencies.appendAuditLogEntry({
          action: "template.published",
          authority,
          client,
          createdAt: input.now,
          entityId: template.id,
          entityType: "template",
          metadata: templatePublishAuditMetadata({
            approval,
            organizationUnitId: organizationUnit.externalKey,
            policyDecisionId: policyDecision.id,
            template
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return template;
      }
    });
  }

  function templateGovernancePayloadError(code: string): Error {
    return dependencies.createAuthorizationError(
      code === "organization_unit_not_found" ? 404 : code === "organization_unit_archived" ? 409 : 403,
      code
    );
  }

  function templateGovernanceStoredTemplate(input: {
    authority: WorkerSessionAuthority;
    currentTemplate: WorkerTemplateLibraryItem;
    now: string;
    organizationUnitId?: string;
    organizationUnitName?: string;
    requestBody: WorkerTemplateGovernanceInput;
  }): {
    governance: Record<string, unknown>;
    lifecycleStatus: TemplateLifecycleStatus;
    template: Record<string, unknown>;
    visibility: TemplateVisibility;
    version: number;
  } {
    const {
      organizationUnitParentId: _organizationUnitParentId,
      ...currentTemplate
    } = input.currentTemplate as WorkerTemplateLibraryItem & { organizationUnitParentId?: string };
    const visibility = input.requestBody.visibility ?? currentTemplate.visibility;
    const lifecycleStatus = input.requestBody.lifecycleStatus ?? currentTemplate.lifecycleStatus;
    const governanceStatus = input.requestBody.governanceStatus ?? currentTemplate.governanceStatus;
    const governanceNote =
      input.requestBody.governanceNote?.trim() ||
      currentTemplate.governanceNote;
    const version =
      input.requestBody.lifecycleStatus ||
      input.requestBody.governanceStatus ||
      input.requestBody.visibility
        ? currentTemplate.version + 1
        : currentTemplate.version;
    const template = {
      ...(isRecord(currentTemplate.resource) ? { resource: currentTemplate.resource } : {}),
      ...currentTemplate,
      approved: lifecycleStatus === "published",
      governanceNote,
      governanceStatus,
      lifecycleStatus,
      organizationUnitId: input.organizationUnitId,
      organizationUnitName: input.organizationUnitName,
      provenanceSummary:
        input.requestBody.governanceNote?.trim() ||
        currentTemplate.provenanceSummary ||
        `Governance updated by ${input.authority.userName}.`,
      reviewDueAt: input.requestBody.reviewDueAt ?? currentTemplate.reviewDueAt,
      tags: input.requestBody.tags ?? currentTemplate.tags,
      updatedAt: input.now,
      version,
      visibility
    };

    return {
      governance: {
        governanceStatus,
        ...(currentTemplate.sourceApprovalId
          ? { sourceApprovalId: currentTemplate.sourceApprovalId }
          : {}),
        tags: input.requestBody.tags ?? currentTemplate.tags
      },
      lifecycleStatus,
      template,
      visibility,
      version
    };
  }

  async function readTemplateGovernanceOrganizationUnit(input: {
    client: PostgresClientLike;
    organizationUnitId?: string;
    tenantUuid: string;
  }): Promise<{
    externalKey?: string;
    name?: string;
    parentExternalKey?: string;
    status?: string;
  }> {
    const result = input.organizationUnitId
      ? await input.client.query(templateGovernanceOrganizationUnitSql, [
          input.tenantUuid,
          input.organizationUnitId
        ])
      : await input.client.query(templateGovernanceDefaultOrganizationUnitSql, [
          input.tenantUuid
        ]);
    const row = result.rows[0];

    if (!row) {
      throw templateGovernancePayloadError("organization_unit_not_found");
    }

    const status = nonEmptyString(row.status);

    if (status === "archived") {
      throw templateGovernancePayloadError("organization_unit_archived");
    }

    return {
      externalKey: nonEmptyString(row.external_key),
      name: nonEmptyString(row.name),
      parentExternalKey: nonEmptyString(row.parent_external_key),
      status
    };
  }

  async function resolveTemplateGovernanceOrganizationUnit(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    requestBody: WorkerTemplateGovernanceInput;
    template: WorkerTemplateLibraryItem & { organizationUnitParentId?: string };
    tenantUuid: string;
  }): Promise<{ organizationUnitId?: string; organizationUnitName?: string }> {
    if (
      input.requestBody.organizationUnitId === undefined &&
      input.requestBody.visibility === undefined
    ) {
      return {
        organizationUnitId: input.template.organizationUnitId,
        organizationUnitName: input.template.organizationUnitName
      };
    }

    if (
      input.requestBody.visibility === "district" &&
      !dependencies.hasTenantWideTemplateRole(input.authority)
    ) {
      throw templateGovernancePayloadError("template_governance_district_promotion_denied");
    }

    const requestedOrganizationUnitId =
      input.requestBody.organizationUnitId ??
      input.template.organizationUnitId ??
      (input.requestBody.visibility === "district" ? undefined : input.authority.organizationUnitId);
    const organizationUnit = await readTemplateGovernanceOrganizationUnit({
      client: input.client,
      organizationUnitId: requestedOrganizationUnitId,
      tenantUuid: input.tenantUuid
    });

    if (
      input.requestBody.visibility !== "district" &&
      !dependencies.hasTenantWideTemplateRole(input.authority) &&
      organizationUnit.externalKey !== input.authority.organizationUnitId &&
      organizationUnit.parentExternalKey !== input.authority.organizationUnitId
    ) {
      throw templateGovernancePayloadError("template_governance_scope_denied");
    }

    return {
      organizationUnitId: organizationUnit.externalKey,
      organizationUnitName: organizationUnit.name
    };
  }

  async function updateTemplateGovernanceInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerTemplateGovernanceInput;
    requestId: string;
    templateId: string;
    tenantExternalKey: string;
  }): Promise<WorkerTemplateLibraryItem> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "template_governance_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "template_governance_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "template.publish",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const templateResult = await client.query(dependencies.templateForUpdateSql, [
          tenantUuid,
          input.templateId
        ]);
        const templateRow = templateResult.rows[0];

        if (!templateRow) {
          throw dependencies.createAuthorizationError(404, "template_not_found");
        }

        const currentTemplate = dependencies.templateFromRow(
          templateRow,
          input.tenantExternalKey
        );
        const organizationUnit = await resolveTemplateGovernanceOrganizationUnit({
          authority,
          client,
          requestBody: input.requestBody,
          template: currentTemplate,
          tenantUuid
        });
        const nowIso = input.now.toISOString();
        const projection = templateGovernanceStoredTemplate({
          authority,
          currentTemplate,
          now: nowIso,
          organizationUnitId: organizationUnit.organizationUnitId,
          organizationUnitName: organizationUnit.organizationUnitName,
          requestBody: input.requestBody
        });
        const updateResult = await client.query(templateGovernanceTemplateUpdateSql, [
          tenantUuid,
          input.templateId,
          projection.visibility,
          projection.lifecycleStatus,
          projection.version,
          projection.template,
          projection.governance,
          nowIso
        ]);

        if (!updateResult.rows[0]) {
          throw dependencies.createAuthorizationError(404, "template_not_found");
        }

        const updatedTemplate = dependencies.templateFromRow(
          {
            ...templateRow,
            current_version: projection.version,
            governance: projection.governance,
            lifecycle_status: projection.lifecycleStatus,
            organization_unit_name: organizationUnit.organizationUnitName,
            template: projection.template,
            updated_at: nowIso,
            visibility: projection.visibility
          },
          input.tenantExternalKey
        );

        await dependencies.appendAuditLogEntry({
          action: "template.governance.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: updatedTemplate.id,
          entityType: "template",
          metadata: templateGovernanceAuditMetadata({
            now: nowIso,
            organizationUnitId: updatedTemplate.organizationUnitId,
            template: updatedTemplate
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return updatedTemplate;
      }
    });
  }

  function templateUsePayloadError(
    status: 400 | 401 | 403 | 404 | 409 | 503,
    code: string
  ): Error {
    return dependencies.createAuthorizationError(status, code);
  }

  function assertTemplateUsableByAuthority(input: {
    authority: WorkerSessionAuthority;
    template: WorkerTemplateLibraryItem & { organizationUnitParentId?: string };
  }): void {
    if (
      !dependencies.templateVisibleToAuthority({
        authority: input.authority,
        template: input.template
      })
    ) {
      throw templateUsePayloadError(403, "template_not_visible");
    }

    if (
      input.template.lifecycleStatus === "archived" ||
      input.template.governanceStatus === "blocked"
    ) {
      throw templateUsePayloadError(409, "template_unavailable");
    }
  }

  function templateUseStoredTemplate(input: {
    authority: WorkerSessionAuthority;
    currentTemplate: WorkerTemplateLibraryItem & { organizationUnitParentId?: string };
    now: string;
  }): Record<string, unknown> {
    const {
      organizationUnitParentId: _organizationUnitParentId,
      ...currentTemplate
    } = input.currentTemplate;

    return {
      ...currentTemplate,
      lastUsedAt: input.now,
      lastUsedByName: input.authority.userName,
      updatedAt: input.now,
      usageCount: currentTemplate.usageCount + 1
    };
  }

  async function recordTemplateUseInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerTemplateUseInput;
    requestId: string;
    templateId: string;
    tenantExternalKey: string;
  }): Promise<WorkerTemplateLibraryItem> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "template_use_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "template_use_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "resource.generate",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const templateResult = await client.query(dependencies.templateForUpdateSql, [
          tenantUuid,
          input.templateId
        ]);
        const templateRow = templateResult.rows[0];

        if (!templateRow) {
          throw dependencies.createAuthorizationError(404, "template_not_found");
        }

        const currentTemplate = dependencies.templateFromRow(
          templateRow,
          input.tenantExternalKey
        );

        assertTemplateUsableByAuthority({
          authority,
          template: currentTemplate
        });

        const nowIso = input.now.toISOString();
        const storedTemplate = templateUseStoredTemplate({
          authority,
          currentTemplate,
          now: nowIso
        });
        const updateResult = await client.query(dependencies.templateUseTemplateUpdateSql, [
          tenantUuid,
          input.templateId,
          storedTemplate,
          nowIso
        ]);

        if (!updateResult.rows[0]) {
          throw dependencies.createAuthorizationError(404, "template_not_found");
        }

        const updatedTemplate = dependencies.templateFromRow(
          {
            ...templateRow,
            template: storedTemplate,
            updated_at: nowIso
          },
          input.tenantExternalKey
        );

        await dependencies.appendAuditLogEntry({
          action: "template.used",
          authority,
          client,
          createdAt: input.now,
          entityId: updatedTemplate.id,
          entityType: "template",
          metadata: templateUseAuditMetadata({
            requestBody: input.requestBody,
            template: updatedTemplate
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return updatedTemplate;
      }
    });
  }

  function templateVersionPayloadError(
    status: 400 | 401 | 403 | 404 | 409 | 503,
    code: string
  ): Error {
    return dependencies.createAuthorizationError(status, code);
  }

  function assertTemplateVersionCreatableByAuthority(input: {
    authority: WorkerSessionAuthority;
    template: WorkerTemplateLibraryItem & { organizationUnitParentId?: string };
  }): void {
    if (
      !dependencies.templateVisibleToAuthority({
        authority: input.authority,
        template: input.template
      })
    ) {
      throw templateVersionPayloadError(403, "template_not_visible");
    }

    if (input.template.lifecycleStatus === "archived") {
      throw templateVersionPayloadError(409, "template_version_unavailable");
    }
  }

  function templateVersionPreviousSnapshot(input: {
    authority: WorkerSessionAuthority;
    changeSummary?: string;
    now: string;
    template: WorkerTemplateLibraryItem;
  }): WorkerTemplateVersionSnapshot {
    const standardIds = Array.from(
      new Set(input.template.standardIds ?? (
        Array.isArray(input.template.rubric?.standardIds)
          ? (input.template.rubric.standardIds as unknown[]).filter(
              (standard): standard is string => typeof standard === "string"
            )
          : []
      ))
    );

    return {
      approved: input.template.approved,
      changeSummary:
        input.changeSummary ??
        input.template.changeSummary ??
        `Snapshot before version ${input.template.version + 1}.`,
      createdAt: input.now,
      createdById:
        input.authority.userExternalKey ??
        input.template.versionCreatedById ??
        input.template.createdById,
      createdByName:
        input.authority.userName ??
        input.template.versionCreatedByName ??
        input.template.createdByName,
      governanceNote: input.template.governanceNote,
      governanceStatus: input.template.governanceStatus,
      gradeBand: input.template.gradeBand,
      id: input.template.currentVersionId ?? dependencies.templateVersionId(input.template.id, input.template.version),
      lifecycleStatus: input.template.lifecycleStatus,
      organizationUnitId: input.template.organizationUnitId,
      organizationUnitName: input.template.organizationUnitName,
      provenanceSummary: input.template.provenanceSummary,
      resource: input.template.resource,
      resourceType: input.template.resourceType,
      reviewDueAt: input.template.reviewDueAt,
      rubric: input.template.rubric,
      sourceApprovalId: input.template.sourceApprovalId,
      sourceApprovalStatus: input.template.sourceApprovalStatus,
      sourceResourceId: input.template.sourceResourceId,
      sourceResourceTitle: input.template.sourceResourceTitle,
      standardIds,
      subject: input.template.subject,
      tags: input.template.tags,
      templateId: input.template.id,
      tenantId: input.template.tenantId,
      title: input.template.title,
      version: input.template.version,
      visibility: input.template.visibility
    };
  }

  function workerTemplateVersionApproval(input: {
    authority: WorkerSessionAuthority;
    currentVersionId: string;
    nextVersion: number;
    now: string;
    requestBody: WorkerTemplateVersionCreationInput;
    template: WorkerTemplateLibraryItem;
    tenantExternalKey: string;
  }): WorkerApprovalRequest {
    const approvalId = `approval_tplver_${Date.parse(input.now)}_${crypto.randomUUID().slice(0, 8)}`;
    const requestedTags = input.requestBody.tags ?? input.template.tags;
    const riskFlags = [
      "Template version requires curriculum governance review",
      ...(requestedTags.includes("rubric ready")
        ? ["Rubric and standards alignment attached"]
        : [])
    ];

    return {
      id: approvalId,
      organizationUnitId: input.template.organizationUnitId,
      organizationUnitName: input.template.organizationUnitName,
      requestType: "template_version",
      requesterId: input.authority.userExternalKey,
      requesterName: input.authority.userName,
      ...(input.template.resource ? { resource: input.template.resource } : {}),
      resourceType: input.template.resourceType,
      reviewerNote:
        input.requestBody.governanceNote ??
        "Review this template version before it can be assigned again.",
      riskFlags,
      status: "pending",
      subject: input.template.subject,
      submittedAt: input.now,
      templateId: input.template.id,
      templateTitle: input.template.title,
      templateVersion: input.nextVersion,
      templateVersionId: input.currentVersionId,
      tenantId: input.tenantExternalKey,
      title: `${input.requestBody.title ?? input.template.title} v${input.nextVersion} Template Review`
    };
  }

  function workerTemplateVersionReviewArtifacts(input: {
    approval: WorkerApprovalRequest;
    now: Date;
    tenantExternalKey: string;
  }): {
    notification: WorkerOperationalRecordWrite;
    notificationPayload: WorkerAdminNotification;
    task: WorkerOperationalRecordWrite;
    taskPayload: ReviewTask;
  } {
    const slaHours = dependencies.reviewTaskSlaHours(input.approval);
    const dueAt = new Date(input.now.getTime() + slaHours * 60 * 60 * 1000).toISOString();
    const priority = dependencies.reviewTaskPriority({
      approval: input.approval,
      dueAt,
      now: input.now
    });
    const taskId = `task_review_${input.approval.id}`;
    const notificationId = `notification_review_${input.approval.id}`;
    const taskPayload: ReviewTask = {
      approvalId: input.approval.id,
      approvalRequestType: "template_version",
      assignedRole: "curriculum_lead",
      createdAt: input.approval.submittedAt,
      dueAt,
      id: taskId,
      notificationId,
      ...(input.approval.organizationUnitId
        ? { organizationUnitId: input.approval.organizationUnitId }
        : {}),
      ...(input.approval.organizationUnitName
        ? { organizationUnitName: input.approval.organizationUnitName }
        : {}),
      priority,
      slaHours,
      sourceTemplateId: input.approval.templateId,
      sourceTemplateVersion: input.approval.templateVersion,
      sourceTemplateVersionId: input.approval.templateVersionId,
      status: "open",
      taskType: "template_version_approval",
      tenantId: input.tenantExternalKey,
      title: `Review ${input.approval.templateTitle ?? input.approval.title} v${input.approval.templateVersion ?? "?"}`,
      escalationNote: "SLA is under pressure; assign a curriculum reviewer before the due time."
    };
    const notificationPayload: WorkerAdminNotification = {
      category: "review_queue",
      createdAt: taskPayload.createdAt,
      entityId: taskPayload.id,
      entityType: "review_task",
      id: notificationId,
      message: `${input.approval.title} is waiting for template version review.`,
      severity: dependencies.reviewNotificationSeverity(priority),
      status: "unread",
      tenantId: input.tenantExternalKey,
      title: "Curriculum review SLA needs attention"
    };

    return {
      notification: {
        externalKey: notificationId,
        occurredAt: taskPayload.createdAt,
        orderIndex: 3,
        payload: notificationPayload,
        recordType: "admin_notification",
        relatedEntityId: taskPayload.id,
        relatedEntityType: "review_task",
        severity: notificationPayload.severity,
        status: notificationPayload.status,
        title: notificationPayload.title
      },
      notificationPayload,
      task: {
        dueAt,
        externalKey: taskPayload.id,
        occurredAt: taskPayload.createdAt,
        orderIndex: 2,
        payload: taskPayload,
        recordType: "review_task",
        relatedEntityId: input.approval.id,
        relatedEntityType: "approval_request",
        severity: priority,
        status: taskPayload.status,
        title: taskPayload.title
      },
      taskPayload
    };
  }

  function workerTemplateVersionCreationArtifacts(input: {
    authority: WorkerSessionAuthority;
    currentTemplate: WorkerTemplateLibraryItem & { organizationUnitParentId?: string };
    now: Date;
    requestBody: WorkerTemplateVersionCreationInput;
    tenantExternalKey: string;
  }): {
    approval: WorkerApprovalRequest;
    approvalRecord: WorkerOperationalRecordWrite;
    currentVersionId: string;
    governance: Record<string, unknown>;
    nextTemplate: WorkerTemplateLibraryItem;
    nextVersion: number;
    notification: WorkerOperationalRecordWrite;
    notificationPayload: WorkerAdminNotification;
    previousVersion: WorkerTemplateVersionSnapshot;
    task: WorkerOperationalRecordWrite;
    taskPayload: ReviewTask;
  } {
    const nowIso = input.now.toISOString();
    const {
      organizationUnitParentId: _organizationUnitParentId,
      ...currentTemplate
    } = input.currentTemplate;
    const previousVersion = templateVersionPreviousSnapshot({
      authority: input.authority,
      now: nowIso,
      template: currentTemplate
    });
    const nextVersion = currentTemplate.version + 1;
    const currentVersionId = dependencies.templateVersionId(currentTemplate.id, nextVersion);
    const approval = workerTemplateVersionApproval({
      authority: input.authority,
      currentVersionId,
      nextVersion,
      now: nowIso,
      requestBody: input.requestBody,
      template: currentTemplate,
      tenantExternalKey: input.tenantExternalKey
    });
    const review = workerTemplateVersionReviewArtifacts({
      approval,
      now: input.now,
      tenantExternalKey: input.tenantExternalKey
    });
    const tags = input.requestBody.tags?.length
      ? input.requestBody.tags
      : currentTemplate.tags;
    const nextTemplate: WorkerTemplateLibraryItem = {
      ...currentTemplate,
      approved: false,
      changeSummary: input.requestBody.changeSummary,
      currentVersionApprovalId: approval.id,
      currentVersionApprovalStatus: "pending",
      currentVersionId,
      governanceNote:
        input.requestBody.governanceNote ??
        "New template version is pending curriculum governance review.",
      governanceStatus: "needs_review",
      lifecycleStatus: "needs_review",
      reviewDueAt: input.requestBody.reviewDueAt ?? currentTemplate.reviewDueAt,
      rollbackOfVersionId: undefined,
      tags,
      title: input.requestBody.title ?? currentTemplate.title,
      version: nextVersion,
      versionCreatedAt: nowIso,
      versionCreatedById: input.authority.userExternalKey,
      versionCreatedByName: input.authority.userName,
      versionHistory: [
        previousVersion,
        ...(currentTemplate.versionHistory ?? []).filter((version) => version.id !== previousVersion.id)
      ].sort((first, second) => second.version - first.version)
    };

    return {
      approval,
      approvalRecord: {
        externalKey: approval.id,
        occurredAt: approval.submittedAt,
        orderIndex: 1,
        payload: approval,
        recordType: "approval_request",
        relatedEntityId: currentTemplate.id,
        relatedEntityType: "template",
        severity: "pending",
        status: approval.status,
        title: approval.title
      },
      currentVersionId,
      governance: {
        governanceStatus: "needs_review",
        ...(currentTemplate.sourceApprovalId
          ? { sourceApprovalId: currentTemplate.sourceApprovalId }
          : {}),
        tags
      },
      nextTemplate,
      nextVersion,
      notification: review.notification,
      notificationPayload: review.notificationPayload,
      previousVersion,
      task: review.task,
      taskPayload: review.taskPayload
    };
  }

  async function createTemplateVersionInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerTemplateVersionCreationInput;
    requestId: string;
    templateId: string;
    tenantExternalKey: string;
  }): Promise<{
    adminNotification: WorkerAdminNotification;
    approval: WorkerApprovalRequest;
    lineage: TemplateLineageReport;
    reviewTask: ReviewTask;
    template: WorkerTemplateLibraryItem;
  }> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "template_version_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "template_version_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);

        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "template.publish",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const templateResult = await client.query(dependencies.templateForUpdateSql, [
          tenantUuid,
          input.templateId
        ]);
        const templateRow = templateResult.rows[0];

        if (!templateRow) {
          throw dependencies.createAuthorizationError(404, "template_not_found");
        }

        const currentTemplate = dependencies.templateFromRow(
          templateRow,
          input.tenantExternalKey
        );

        assertTemplateVersionCreatableByAuthority({
          authority,
          template: currentTemplate
        });

        const artifacts = workerTemplateVersionCreationArtifacts({
          authority,
          currentTemplate,
          now: input.now,
          requestBody: input.requestBody,
          tenantExternalKey: input.tenantExternalKey
        });
        const updateResult = await client.query(templateVersionTemplateUpdateSql, [
          tenantUuid,
          input.templateId,
          artifacts.nextTemplate.title,
          artifacts.nextTemplate.visibility,
          artifacts.nextTemplate.lifecycleStatus,
          artifacts.nextVersion,
          artifacts.nextTemplate,
          artifacts.governance,
          input.now.toISOString()
        ]);

        if (!updateResult.rows[0]) {
          throw dependencies.createAuthorizationError(404, "template_not_found");
        }

        const updatedTemplate = dependencies.templateFromRow(
          {
            ...templateRow,
            current_version: artifacts.nextVersion,
            governance: artifacts.governance,
            lifecycle_status: artifacts.nextTemplate.lifecycleStatus,
            name: artifacts.nextTemplate.title,
            template: artifacts.nextTemplate,
            updated_at: input.now.toISOString(),
            visibility: artifacts.nextTemplate.visibility
          },
          input.tenantExternalKey
        );

        await dependencies.upsertOperationalRecord({
          client,
          record: artifacts.approvalRecord,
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

        const auditPayloads = templateVersionAuditPayloads({
          artifacts,
          previousTemplate: currentTemplate
        });

        await dependencies.appendAuditLogEntry({
          action: "review.task.created",
          authority,
          client,
          createdAt: input.now,
          entityId: artifacts.taskPayload.id,
          entityType: "review_task",
          metadata: auditPayloads.reviewTaskCreatedMetadata,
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
          metadata: auditPayloads.approvalSubmittedMetadata,
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "template.version.created",
          authority,
          client,
          createdAt: input.now,
          entityId: updatedTemplate.id,
          entityType: "template",
          metadata: auditPayloads.templateVersionCreatedMetadata,
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const lineage = dependencies.buildTemplateLineageReport({
          assignmentRows: [],
          auditRows: [],
          generatedAt: input.now.toISOString(),
          template: updatedTemplate,
          tenantExternalKey: input.tenantExternalKey
        });

        return {
          adminNotification: artifacts.notificationPayload,
          approval: artifacts.approval,
          lineage,
          reviewTask: artifacts.taskPayload,
          template: updatedTemplate
        };
      }
    });
  }

  function workerTemplateVersionRollbackTarget(input: {
    requestBody: WorkerTemplateRollbackInput;
    template: WorkerTemplateLibraryItem;
  }): WorkerTemplateVersionSnapshot {
    const target = input.template.versionHistory?.find(
      (version) => version.id === input.requestBody.versionId
    );

    if (!target) {
      throw templateVersionPayloadError(404, "template_version_not_found");
    }

    return target;
  }

  function workerTemplateVersionRollbackArtifacts(input: {
    authority: WorkerSessionAuthority;
    currentTemplate: WorkerTemplateLibraryItem & { organizationUnitParentId?: string };
    now: Date;
    requestBody: WorkerTemplateRollbackInput;
    tenantExternalKey: string;
  }): {
    governance: Record<string, unknown>;
    nextTemplate: WorkerTemplateLibraryItem;
    nextVersion: number;
    previousVersion: WorkerTemplateVersionSnapshot;
    rollbackTarget: WorkerTemplateVersionSnapshot;
  } {
    if (
      !dependencies.templateVisibleToAuthority({
        authority: input.authority,
        template: input.currentTemplate
      })
    ) {
      throw templateVersionPayloadError(403, "template_not_visible");
    }

    const nowIso = input.now.toISOString();
    const {
      organizationUnitParentId: _organizationUnitParentId,
      ...currentTemplate
    } = input.currentTemplate;
    const rollbackTarget = workerTemplateVersionRollbackTarget({
      requestBody: input.requestBody,
      template: currentTemplate
    });
    const previousVersion = templateVersionPreviousSnapshot({
      authority: input.authority,
      changeSummary:
        currentTemplate.changeSummary ??
        `Snapshot before rollback from version ${currentTemplate.version}.`,
      now: nowIso,
      template: currentTemplate
    });

    const nextVersion =
      Math.max(
        currentTemplate.version,
        ...((currentTemplate.versionHistory ?? []).map((version) => version.version))
      ) + 1;
    const currentVersionId = dependencies.templateVersionId(currentTemplate.id, nextVersion);
    const targetStandardIds = Array.from(
      new Set([
        ...(rollbackTarget.standardIds ?? []),
        ...((Array.isArray(rollbackTarget.rubric?.standardIds)
          ? (rollbackTarget.rubric.standardIds as unknown[])
          : []
        ).filter((standard): standard is string => typeof standard === "string"))
      ])
    );
    const rollbackNote =
      input.requestBody.rollbackNote?.trim() ||
      `Rolled back to version ${rollbackTarget.version}.`;
    const targetRubric = isRecord(rollbackTarget.rubric)
      ? {
          ...rollbackTarget.rubric,
          assignmentId: currentTemplate.id,
          standardIds: targetStandardIds,
          tenantId:
            nonEmptyString(rollbackTarget.rubric.tenantId) ??
            currentTemplate.tenantId ??
            input.tenantExternalKey
        }
      : undefined;

    const nextTemplate: WorkerTemplateLibraryItem = {
      ...currentTemplate,
      approved: rollbackTarget.approved,
      changeSummary:
        input.requestBody.rollbackNote?.trim() ||
        `Rollback restored version ${rollbackTarget.version}.`,
      currentVersionId,
      governanceNote: rollbackNote,
      governanceStatus: rollbackTarget.governanceStatus,
      gradeBand: rollbackTarget.gradeBand,
      lifecycleStatus: rollbackTarget.lifecycleStatus,
      organizationUnitId: rollbackTarget.organizationUnitId,
      organizationUnitName: rollbackTarget.organizationUnitName,
      provenanceSummary: rollbackTarget.provenanceSummary,
      resource: rollbackTarget.resource,
      resourceType: rollbackTarget.resourceType,
      reviewDueAt: rollbackTarget.reviewDueAt,
      rollbackOfVersionId: rollbackTarget.id,
      rubric: targetRubric,
      sourceApprovalId: rollbackTarget.sourceApprovalId,
      sourceApprovalStatus: rollbackTarget.sourceApprovalStatus,
      sourceResourceId: rollbackTarget.sourceResourceId,
      sourceResourceTitle: rollbackTarget.sourceResourceTitle,
      standardIds: targetStandardIds,
      subject: rollbackTarget.subject,
      tags: rollbackTarget.tags,
      title: rollbackTarget.title,
      version: nextVersion,
      versionCreatedAt: nowIso,
      versionCreatedById: input.authority.userExternalKey,
      versionCreatedByName: input.authority.userName,
      versionHistory: [
        previousVersion,
        ...(currentTemplate.versionHistory ?? [])
      ]
        .filter((version, index, versions) =>
          versions.findIndex((candidate) => candidate.id === version.id) === index
        )
        .sort((first, second) => second.version - first.version),
      visibility: rollbackTarget.visibility
    };

    return {
      governance: {
        governanceStatus: nextTemplate.governanceStatus,
        ...(nextTemplate.sourceApprovalId ? { sourceApprovalId: nextTemplate.sourceApprovalId } : {}),
        tags: nextTemplate.tags
      },
      nextTemplate,
      nextVersion,
      previousVersion,
      rollbackTarget
    };
  }

  async function rollbackTemplateVersionInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerTemplateRollbackInput;
    requestId: string;
    templateId: string;
    tenantExternalKey: string;
  }): Promise<{
    lineage: TemplateLineageReport;
    template: WorkerTemplateLibraryItem;
  }> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "template_rollback_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "template_rollback_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "template.publish",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const templateResult = await client.query(dependencies.templateForUpdateSql, [
          tenantUuid,
          input.templateId
        ]);
        const templateRow = templateResult.rows[0];

        if (!templateRow) {
          throw dependencies.createAuthorizationError(404, "template_not_found");
        }

        const currentTemplate = dependencies.templateFromRow(
          templateRow,
          input.tenantExternalKey
        );
        const artifacts = workerTemplateVersionRollbackArtifacts({
          authority,
          currentTemplate,
          now: input.now,
          requestBody: input.requestBody,
          tenantExternalKey: input.tenantExternalKey
        });
        const updateResult = await client.query(templateVersionTemplateUpdateSql, [
          tenantUuid,
          input.templateId,
          artifacts.nextTemplate.title,
          artifacts.nextTemplate.visibility,
          artifacts.nextTemplate.lifecycleStatus,
          artifacts.nextVersion,
          artifacts.nextTemplate,
          artifacts.governance,
          input.now.toISOString()
        ]);

        if (!updateResult.rows[0]) {
          throw dependencies.createAuthorizationError(404, "template_not_found");
        }

        const updatedTemplate = dependencies.templateFromRow(
          {
            ...templateRow,
            current_version: artifacts.nextVersion,
            governance: artifacts.governance,
            lifecycle_status: artifacts.nextTemplate.lifecycleStatus,
            name: artifacts.nextTemplate.title,
            template: artifacts.nextTemplate,
            updated_at: input.now.toISOString(),
            visibility: artifacts.nextTemplate.visibility
          },
          input.tenantExternalKey
        );

        await dependencies.appendAuditLogEntry({
          action: "template.version.rollback",
          authority,
          client,
          createdAt: input.now,
          entityId: updatedTemplate.id,
          entityType: "template",
          metadata: templateVersionRollbackAuditMetadata({
            artifacts,
            previousTemplate: currentTemplate
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const lineage = dependencies.buildTemplateLineageReport({
          assignmentRows: [],
          auditRows: [],
          generatedAt: input.now.toISOString(),
          template: updatedTemplate,
          tenantExternalKey: input.tenantExternalKey
        });

        return {
          lineage,
          template: updatedTemplate
        };
      }
    });
  }

  return {
    createTemplateVersionInPostgres,
    publishTemplateFromApprovalInPostgres,
    recordTemplateUseInPostgres,
    rollbackTemplateVersionInPostgres,
    updateTemplateGovernanceInPostgres
  };
}
