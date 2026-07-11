import type { QueryResultRow } from "pg";
import { isoTimestamp, isRecord, nonEmptyString, stringArray } from "./requestPrimitives";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import type { GeneratedResource } from "./approvalSubmissionPrimitives";
import type {
  WorkerAssignmentRubricCriterionInput,
  WorkerAssignmentRubricInput
} from "./assignmentRubricPrimitives";
import type { WorkerTemplateAssignmentInput } from "./templateAssignmentPrimitives";
import type {
  TemplateGovernanceStatus,
  TemplateLifecycleStatus
} from "./templateGovernancePrimitives";

export type {
  WorkerAssignmentRubricCriterionInput,
  WorkerAssignmentRubricInput
} from "./assignmentRubricPrimitives";
export type { WorkerTemplateAssignmentInput } from "./templateAssignmentPrimitives";
export type {
  TemplateGovernanceStatus,
  TemplateLifecycleStatus
} from "./templateGovernancePrimitives";

/**
 * Slice S17 (`assignmentWriteModel.ts`) extracts three functions that were
 * grouped together in the monolith split plan because they share a large
 * cluster of helpers and SQL constants with each other but with almost
 * nothing else still inline in the monolith:
 * `createAssignmentInPostgres` (plain resource-backed assignment creation),
 * `createTemplateAssignmentInPostgres` (assignment created from a published
 * template), and `upsertAssignmentRubricInPostgres` (attaching/updating a
 * rubric on an existing assignment).
 *
 * `EnterpriseRole`, `WorkerSessionAuthority`, `WorkerApprovalRequest`,
 * `PolicyDecision`, `WorkerTemplateLibraryItem`, `WorkerTemplateVersionSnapshot`,
 * and the remaining request-body input type is shared with dozens of other
 * still-inline monolith flows, so this module defines its own
 * structurally-compatible local copies rather than importing the
 * monolith's, per the established "shared types stay, new module gets a
 * compatible local copy" rule. The template-assignment and assignment-rubric
 * request types are imported from their canonical primitive owners.
 * `WorkerTemplateAssignment`,
 * `WorkerTemplateAssignmentResult`, `WorkerAssignmentCreationResult`,
 * `WorkerAssignmentRubricResult`, and `WorkerAssignmentRubric` are the
 * exception: a full-file grep (including every already-extracted module)
 * confirmed these five types have zero readers left in the monolith once
 * the three functions below move out, so they are defined fresh here and
 * removed from the monolith as orphaned declarations, per the Slice S15
 * precedent. `GeneratedResource` is imported directly from the
 * already-extracted `approvalSubmissionPrimitives.ts`, matching the
 * monolith's own import.
 *
 * `templateAssignmentClassroomForUpdateSql`, `templateAssignmentClassroomFromRow`,
 * `templateAssignmentLmsIntegrationFromRow`,
 * `templateAssignmentRequestedLmsIntegrationSql`,
 * `templateAssignmentConnectedLmsIntegrationSql`, `templateAssignmentResourceInput`,
 * `templateAssignmentResourceContent`, `templateAssignmentResourceInsertSql`,
 * `templateAssignmentSecurityPolicy`, `templateAssignmentResourceSafetyStatus`,
 * `templateAssignmentLmsExternalUrl`, `computeWorkerTemplateAssignmentDeliveryReadiness`,
 * `assignmentRubricSettingsFromRow`, `approvalSubmissionTenantPolicySql`,
 * `templateForUpdateSql`/`templateFromRow` (the template read/authorization
 * primitives already injected into Slice S16's `templateWriteModel.ts`),
 * `templateUseTemplateUpdateSql`, `templateVersionId`, `hasTenantWideTemplateRole`,
 * `templateVisibleToAuthority`, `approvalForStatusForUpdateSql`, and
 * `approvalRequestFromOperationalRow` all looked like plausible candidates
 * for exclusive ownership at first read, but each one is also used by a
 * still-inline flow outside this module's three target functions (the
 * adoption-readiness handoff flow, the assignment-delivery/LMS-sync flows
 * that will become Slices S18/S19, the still-inline approval-submission
 * pipeline, or the template-assignment route's own template read) --
 * confirmed via a full-file usage count for every candidate before writing
 * any code, not just a spot check. All of these stay in the monolith and
 * are injected here. By contrast, `templateAssignmentCurriculumStandardsSql`,
 * `templateAssignmentInsertSql`, `assignmentRubricAssignmentForUpdateSql`,
 * and `assignmentRubricUpdateSql` looked shared at first glance (same
 * "templateAssignment"/"assignmentRubric" naming family as the injected
 * ones above) but a full-file usage count showed both of their call sites
 * are inside this module's own three functions, so they moved as
 * module-exclusive SQL constants. Ran `scripts/dev/verify-extraction-range.py`
 * against every candidate deletion range before removing any code from the
 * monolith, per the standing Slice S11/S13/S16 lesson.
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

export type TemplateVisibility = "private" | "school" | "district";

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

export type AssignmentStatus = "draft" | "assigned" | "in_progress" | "submitted" | "reviewed" | "closed";
export type AssignmentDeliveryStatus = "not_ready" | "ready" | "delivered" | "closed" | "blocked";
export type AssignmentLmsSyncStatus = "not_synced" | "synced" | "failed";

export type WorkerTemplateAssignmentClassroom = {
  gradeLevel?: string;
  id: string;
  name?: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  organizationUnitStatus?: string;
  organizationUnitUuid?: string;
  status?: string;
  subjectFocus?: string[];
  teacherExternalKey?: string;
  teacherName?: string;
};

export type WorkerLmsIntegration = {
  id: string;
  name: string;
  providerKey: string;
  status: string;
};

export type WorkerTemplateAssignmentSecurityPolicy = {
  allowStudentSelfAccess: boolean;
  requireApprovalBeforeSharing: boolean;
};

export type WorkerAssignmentDeliveryReadiness = {
  approvalReady: boolean;
  blockers: string[];
  dueDateReady: boolean;
  lmsReady: boolean;
  recommendedActions: string[];
  resourceReady: boolean;
  status: AssignmentDeliveryStatus;
  studentVisible: boolean;
  warnings: string[];
};

export type WorkerStudentAssignment = Record<string, unknown> & {
  classroomId: string;
  deliveryReadiness: Record<string, unknown>;
  deliveryStatus: AssignmentDeliveryStatus;
  dueAt: string;
  id: string;
  resource?: GeneratedResource;
  resourceType: string;
  status: AssignmentStatus;
  studentCompletionRate: number;
  studentVisible: boolean;
  tenantId: string;
  title: string;
};

export type WorkerAssignmentCreationInput = {
  approvalId?: string;
  classroomId: string;
  dueAt: string;
  resource: GeneratedResource;
  resourceType: string;
  title: string;
};

export type WorkerAssignmentCreationResult = {
  assignment: WorkerStudentAssignment;
  blockers: string[];
  status: "created" | "needs_review";
  warnings: string[];
};

export type WorkerTemplateAssignment = Record<string, unknown> & {
  approvalId?: string;
  approvalStatus?: ApprovalStatus;
  classroomId: string;
  deliveryReadiness: WorkerAssignmentDeliveryReadiness;
  deliveryStatus: AssignmentDeliveryStatus;
  dueAt: string;
  id: string;
  lmsExternalUrl?: string;
  lmsIntegrationId?: string;
  lmsName?: string;
  lmsSyncStatus?: AssignmentLmsSyncStatus;
  lmsSyncedAt?: string;
  organizationUnitId?: string;
  policyDecisionId: string;
  resource: GeneratedResource;
  resourceType: string;
  rubric?: Record<string, unknown>;
  sourceTemplateId: string;
  sourceTemplateTitle: string;
  sourceTemplateVersion: number;
  sourceTemplateVersionId: string;
  standardIds: string[];
  status: AssignmentStatus;
  studentCompletionRate: number;
  studentVisible: boolean;
  tenantId: string;
  title: string;
};

export type WorkerTemplateAssignmentResult = {
  assignment: WorkerTemplateAssignment;
  blockers: string[];
  status: "created" | "needs_review";
  template: WorkerTemplateLibraryItem;
  warnings: string[];
};

export type WorkerAssignmentRubricCriterion = WorkerAssignmentRubricCriterionInput & {
  id: string;
};

export type WorkerAssignmentRubric = {
  assignmentId: string;
  createdAt: string;
  criteria: WorkerAssignmentRubricCriterion[];
  id: string;
  standardIds: string[];
  tenantId: string;
  title: string;
  updatedAt: string;
};

export type WorkerAssignmentRubricResult = {
  assignmentId: string;
  rubric: WorkerAssignmentRubric;
  standardIds: string[];
};

const approvalStatuses = new Set<ApprovalStatus>([
  "pending",
  "approved",
  "changes_requested",
  "rejected"
]);

const templateAssignmentCurriculumStandardsSql = `
SELECT records.external_key
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'curriculum_standard'
  AND records.external_key = ANY($2::text[])
  AND records.deleted_at IS NULL
`;
const assignmentRubricAssignmentForUpdateSql = `
SELECT assignments.id::text AS assignment_uuid,
  assignments.external_key,
  assignments.title,
  assignments.status,
  assignments.delivery_status,
  assignments.due_at,
  assignments.settings,
  classrooms.external_key AS classroom_external_key,
  teachers.external_key AS teacher_external_key
FROM enterprise_assignments assignments
LEFT JOIN enterprise_classrooms classrooms
  ON classrooms.tenant_id = assignments.tenant_id
  AND classrooms.external_key = assignments.settings->>'classroomId'
  AND classrooms.deleted_at IS NULL
LEFT JOIN enterprise_users teachers
  ON teachers.id = classrooms.teacher_user_id
  AND teachers.tenant_id = assignments.tenant_id
  AND teachers.deleted_at IS NULL
WHERE assignments.tenant_id = $1
  AND assignments.external_key = $2
  AND assignments.deleted_at IS NULL
FOR UPDATE OF assignments
`;
const assignmentRubricUpdateSql = `
UPDATE enterprise_assignments
SET settings = $3::jsonb,
  updated_at = $4::timestamptz
WHERE tenant_id = $1
  AND external_key = $2
  AND deleted_at IS NULL
RETURNING external_key, settings
`;
const templateAssignmentInsertSql = `
INSERT INTO enterprise_assignments (
  id, tenant_id, external_key, resource_id, created_by_user_id,
  organization_unit_id, title, status, delivery_status, due_at, settings,
  created_at, updated_at, deleted_at
)
VALUES (
  $1,
  $2,
  $3,
  $4::uuid,
  $5::uuid,
  $6::uuid,
  $7,
  $8,
  $9,
  $10::timestamptz,
  $11::jsonb,
  $12::timestamptz,
  $12::timestamptz,
  NULL
)
ON CONFLICT (id) DO UPDATE SET
  external_key = EXCLUDED.external_key,
  resource_id = EXCLUDED.resource_id,
  organization_unit_id = EXCLUDED.organization_unit_id,
  title = EXCLUDED.title,
  status = EXCLUDED.status,
  delivery_status = EXCLUDED.delivery_status,
  due_at = EXCLUDED.due_at,
  settings = EXCLUDED.settings,
  updated_at = EXCLUDED.updated_at,
  deleted_at = NULL
RETURNING external_key
`;

function templateAssignmentApprovalStatus(
  template: WorkerTemplateLibraryItem
): ApprovalStatus {
  const sourceStatus = nonEmptyString(template.sourceApprovalStatus);

  if (sourceStatus && approvalStatuses.has(sourceStatus as ApprovalStatus)) {
    return sourceStatus as ApprovalStatus;
  }

  return template.approved && template.governanceStatus === "school_safe" ? "approved" : "pending";
}

function templateAssignmentStandardIds(template: WorkerTemplateLibraryItem): string[] {
  return Array.from(new Set([
    ...(template.standardIds ?? []),
    ...stringArray(template.rubric?.standardIds)
  ]));
}

function templateAssignmentPipelineWarnings(input: {
  attachRubric: boolean;
  lmsIntegration?: WorkerLmsIntegration;
  standardIds: string[];
  syncToLms: boolean;
  template: WorkerTemplateLibraryItem;
}): string[] {
  const warnings: string[] = [];

  if (input.syncToLms && !input.lmsIntegration) {
    warnings.push("LMS sync was requested, but no connected LMS integration is available.");
  }

  if (input.attachRubric && !input.template.rubric) {
    warnings.push("Template assignment was created without a rubric because none is attached.");
  }

  if (!input.standardIds.length) {
    warnings.push("Template has no curriculum standards linked.");
  }

  return Array.from(new Set(warnings));
}

function copyWorkerTemplateRubricToAssignment(input: {
  assignmentId: string;
  now: string;
  standardIds: string[];
  template: WorkerTemplateLibraryItem;
  tenantExternalKey: string;
}): Record<string, unknown> | undefined {
  if (!input.template.rubric) {
    return undefined;
  }

  return {
    ...structuredClone(input.template.rubric),
    assignmentId: input.assignmentId,
    createdAt: input.now,
    id: `rubric_${input.assignmentId}`,
    standardIds: input.standardIds,
    tenantId: input.tenantExternalKey,
    updatedAt: input.now
  };
}

function workerHasTenantWideAssignmentRubricRole(authority: WorkerSessionAuthority): boolean {
  return authority.roles.some((role) =>
    role === "owner" ||
    role === "school_admin" ||
    role === "curriculum_lead"
  );
}

function assignmentRubricFromInput(input: {
  assignmentExternalKey: string;
  existingRubric: Record<string, unknown> | undefined;
  now: string;
  requestBody: WorkerAssignmentRubricInput;
  tenantExternalKey: string;
}): WorkerAssignmentRubric {
  const existingId = nonEmptyString(input.existingRubric?.id);
  const existingCreatedAt = isoTimestamp(input.existingRubric?.createdAt);
  const criteria = input.requestBody.criteria.map((criterion, index) => ({
    ...criterion,
    id:
      criterion.id ??
      `crit_${input.assignmentExternalKey}_${index + 1}_${crypto.randomUUID().slice(0, 8)}`
  }));

  return {
    assignmentId: input.assignmentExternalKey,
    createdAt: existingCreatedAt ?? input.now,
    criteria,
    id: existingId ?? `rubric_${input.assignmentExternalKey}_${crypto.randomUUID().slice(0, 8)}`,
    standardIds: input.requestBody.standardIds,
    tenantId: input.tenantExternalKey,
    title: input.requestBody.title,
    updatedAt: input.now
  };
}

function assignmentRubricAuditMetadata(
  rubric: WorkerAssignmentRubric
): Record<string, string | number | boolean | null> {
  return {
    criteria: rubric.criteria.length,
    rubricId: rubric.id,
    standards: rubric.standardIds.length
  };
}

function workerTemplateAssignmentStoredTemplate(input: {
  authority: WorkerSessionAuthority;
  classroomId: string;
  currentTemplate: WorkerTemplateLibraryItem & { organizationUnitParentId?: string };
  now: string;
}): Record<string, unknown> {
  const {
    organizationUnitParentId: _organizationUnitParentId,
    ...currentTemplate
  } = input.currentTemplate;

  return {
    ...currentTemplate,
    lastAssignedAt: input.now,
    lastAssignedByName: input.authority.userName,
    lastAssignedClassroomId: input.classroomId,
    lastUsedAt: input.now,
    lastUsedByName: input.authority.userName,
    updatedAt: input.now,
    usageCount: currentTemplate.usageCount + 1
  };
}

function templateAssignmentAuditPayloads(input: {
  assignment: WorkerTemplateAssignment;
  lmsExternalUrl?: string;
  lmsIntegration?: WorkerLmsIntegration;
  policyDecisionId: string;
  publishImmediately?: boolean;
  resource: GeneratedResource;
  rubric?: Record<string, unknown>;
  standardIds: string[];
  template: WorkerTemplateLibraryItem;
  templateVersionId: string;
}): {
  assignmentCreatedMetadata: Record<string, boolean | null | number | string>;
  lmsSyncedMetadata?: Record<string, null | string>;
  templateAssignmentCreatedMetadata: Record<string, boolean | number | string>;
} {
  return {
    assignmentCreatedMetadata: {
      approvalId: input.template.sourceApprovalId || null,
      classroomId: input.assignment.classroomId,
      deliveryStatus: input.assignment.deliveryStatus,
      policyDecisionId: input.policyDecisionId,
      resourceId: input.resource.id,
      resourceType: input.template.resourceType,
      templateId: input.template.id
    },
    lmsSyncedMetadata: input.lmsIntegration
      ? {
          integrationId: input.lmsIntegration.id,
          integrationName: input.lmsIntegration.name,
          lmsExternalUrl: input.lmsExternalUrl ?? null
        }
      : undefined,
    templateAssignmentCreatedMetadata: {
      assignmentId: input.assignment.id,
      classroomId: input.assignment.classroomId,
      policyDecisionId: input.policyDecisionId,
      publishImmediately: Boolean(input.publishImmediately),
      resourceId: input.resource.id,
      rubricAttached: Boolean(input.rubric),
      standardCount: input.standardIds.length,
      syncToLms: Boolean(input.lmsIntegration),
      templateVersion: input.template.version,
      templateVersionId: input.templateVersionId
    }
  };
}

/**
 * Every dependency below is shared with dozens of other still-inline
 * monolith flows -- the adoption-readiness handoff, the assignment
 * delivery/LMS-sync flows that will become Slices S18/S19, the
 * still-inline approval-submission pipeline, and/or the already-extracted
 * Slice S16 `templateWriteModel.ts` factory -- so it follows the same
 * shared-dependency-injection pattern used by every prior write-model
 * slice.
 */
export type AssignmentWriteModelDependencies<Config> = {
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
  approvalSubmissionTenantPolicySql: string;
  assignmentRubricSettingsFromRow(row: QueryResultRow): Record<string, unknown>;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: "assignment.create" | "assignment.review";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerSessionAuthority>;
  computeWorkerTemplateAssignmentDeliveryReadiness(input: {
    approvalStatus: ApprovalStatus;
    assignmentDeliveryStatus: AssignmentDeliveryStatus;
    assignmentStatus: AssignmentStatus;
    classroom: WorkerTemplateAssignmentClassroom;
    dueAt: string;
    lmsIntegration?: WorkerLmsIntegration;
    lmsSyncStatus: AssignmentLmsSyncStatus;
    publishImmediately: boolean;
    resource?: GeneratedResource;
    securityPolicy: WorkerTemplateAssignmentSecurityPolicy;
  }): WorkerAssignmentDeliveryReadiness;
  createAuthorizationError(status: 400 | 401 | 403 | 404 | 409 | 503, code: string): Error;
  hasTenantWideTemplateRole(authority: WorkerSessionAuthority): boolean;
  insertPolicyDecision(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    decision: PolicyDecision;
    tenantUuid: string;
  }): Promise<void>;
  requiredSessionProof(request: Request): string;
  serviceName: string;
  templateAssignmentClassroomForUpdateSql: string;
  templateAssignmentClassroomFromRow(row: QueryResultRow): WorkerTemplateAssignmentClassroom;
  templateAssignmentConnectedLmsIntegrationSql: string;
  templateAssignmentLmsExternalUrl(
    assignmentId: string,
    lmsIntegration?: WorkerLmsIntegration
  ): string | undefined;
  templateAssignmentLmsIntegrationFromRow(row: QueryResultRow): WorkerLmsIntegration;
  templateAssignmentRequestedLmsIntegrationSql: string;
  templateAssignmentResourceContent(input: {
    assignmentId: string;
    resource: GeneratedResource;
  }): Record<string, unknown>;
  templateAssignmentResourceInput(resource: GeneratedResource): Record<string, unknown>;
  templateAssignmentResourceInsertSql: string;
  templateAssignmentResourceSafetyStatus(
    resource: GeneratedResource | undefined
  ): "approved" | "blocked" | "needs_review";
  templateAssignmentSecurityPolicy(value: unknown): WorkerTemplateAssignmentSecurityPolicy;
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
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
};

export function createAssignmentWriteModel<Config>(
  dependencies: AssignmentWriteModelDependencies<Config>
): {
  createAssignmentInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAssignmentCreationInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerAssignmentCreationResult>;
  createTemplateAssignmentInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerTemplateAssignmentInput;
    requestId: string;
    templateId: string;
    tenantExternalKey: string;
  }): Promise<WorkerTemplateAssignmentResult>;
  upsertAssignmentRubricInPostgres(input: {
    assignmentId: string;
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAssignmentRubricInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerAssignmentRubricResult>;
} {
  function templateAssignmentPayloadError(
    status: 400 | 401 | 403 | 404 | 409 | 503,
    code: string
  ): Error {
    return dependencies.createAuthorizationError(status, code);
  }

  function assignmentCreationPayloadError(
    status: 400 | 401 | 403 | 404 | 409 | 503,
    code: string
  ): Error {
    return dependencies.createAuthorizationError(status, code);
  }

  function assignmentRubricPayloadError(
    status: 400 | 401 | 403 | 404 | 409 | 503,
    code: string
  ): Error {
    return dependencies.createAuthorizationError(status, code);
  }

function assertTemplateAssignableByAuthority(input: {
  authority: WorkerSessionAuthority;
  template: WorkerTemplateLibraryItem & { organizationUnitParentId?: string };
}): void {
  if (
    !dependencies.templateVisibleToAuthority({
      authority: input.authority,
      template: input.template
    })
  ) {
    throw templateAssignmentPayloadError(403, "template_not_visible");
  }

  if (
    input.template.lifecycleStatus !== "published" ||
    input.template.governanceStatus !== "school_safe"
  ) {
    throw templateAssignmentPayloadError(409, "template_not_assignable");
  }

  if (!input.template.resource) {
    throw templateAssignmentPayloadError(409, "template_resource_required");
  }
}

function assertTemplateAssignmentClassroomScope(input: {
  authority: WorkerSessionAuthority;
  classroom: WorkerTemplateAssignmentClassroom;
}): void {
  if (input.classroom.status && input.classroom.status !== "active") {
    throw templateAssignmentPayloadError(409, "classroom_not_active");
  }

  if (dependencies.hasTenantWideTemplateRole(input.authority)) {
    return;
  }

  if (input.classroom.teacherExternalKey !== input.authority.userExternalKey) {
    throw templateAssignmentPayloadError(403, "teacher_classroom_scope_denied");
  }
}

function copyWorkerTemplateResourceToAssignment(input: {
  assignmentId: string;
  now: string;
  template: WorkerTemplateLibraryItem;
}): GeneratedResource {
  if (!input.template.resource) {
    throw templateAssignmentPayloadError(409, "template_resource_required");
  }

  return {
    ...structuredClone(input.template.resource),
    id: `${input.template.resource.id}_assignment_${input.assignmentId}`,
    createdAt: input.now
  };
}

function assignmentRubricUpdatedSettings(input: {
  row: QueryResultRow;
  rubric: WorkerAssignmentRubric;
}): Record<string, unknown> {
  const settings = dependencies.assignmentRubricSettingsFromRow(input.row);
  const legacyAssignment = isRecord(settings.legacyAssignment)
    ? structuredClone(settings.legacyAssignment)
    : {};

  return {
    ...settings,
    legacyAssignment: {
      ...legacyAssignment,
      rubric: input.rubric,
      standardIds: input.rubric.standardIds
    },
    rubric: input.rubric,
    standardIds: input.rubric.standardIds
  };
}

function assertAssignmentRubricActorScope(input: {
  authority: WorkerSessionAuthority;
  assignmentRow: QueryResultRow;
}): void {
  if (workerHasTenantWideAssignmentRubricRole(input.authority)) {
    return;
  }

  const teacherExternalKey = nonEmptyString(input.assignmentRow.teacher_external_key);

  if (!teacherExternalKey || teacherExternalKey !== input.authority.userExternalKey) {
    throw assignmentRubricPayloadError(403, "teacher_assignment_scope_denied");
  }
}

function buildWorkerTemplateAssignmentPolicyDecision(input: {
  approvalStatus: ApprovalStatus;
  authority: WorkerSessionAuthority;
  classroom: WorkerTemplateAssignmentClassroom;
  now: Date;
  resource: GeneratedResource;
  securityPolicy: WorkerTemplateAssignmentSecurityPolicy;
  template: WorkerTemplateLibraryItem;
  tenantExternalKey: string;
}): PolicyDecision {
  const candidates: { effect: PolicyRuleEffect; reason: string }[] = [];
  const resourceSafetyStatus = dependencies.templateAssignmentResourceSafetyStatus(input.resource);

  if (input.classroom.organizationUnitStatus === "archived") {
    candidates.push({
      effect: "block",
      reason: `Assignments are blocked for archived organization unit ${input.classroom.organizationUnitName ?? input.classroom.organizationUnitId ?? "unknown"}.`
    });
  }

  if (
    input.securityPolicy.requireApprovalBeforeSharing &&
    input.approvalStatus !== "approved"
  ) {
    candidates.push({
      effect: "require_approval",
      reason: "Tenant policy requires approved curriculum review before assigning resources to a classroom."
    });
  }

  if (resourceSafetyStatus === "blocked") {
    candidates.push({
      effect: "block",
      reason: "AI safety evaluation blocked this resource for classroom assignment."
    });
  }

  if (resourceSafetyStatus === "needs_review" && input.approvalStatus !== "approved") {
    candidates.push({
      effect: "require_approval",
      reason: "AI safety evaluation requires curriculum review before assigning this resource."
    });
  }

  const effect = candidates.some((candidate) => candidate.effect === "block")
    ? "block"
    : candidates.some((candidate) => candidate.effect === "require_approval")
      ? "require_approval"
      : "allow";

  return {
    action: "assignment.create",
    actorId: input.authority.userExternalKey,
    actorName: input.authority.userName,
    allowed: effect === "allow",
    createdAt: input.now.toISOString(),
    effect,
    entityId: input.template.id,
    entityType: "template",
    id: `policy_decision_${input.now.getTime()}_${crypto.randomUUID().slice(0, 8)}`,
    reasons: candidates.length
      ? candidates.map((candidate) => candidate.reason)
      : ["Policy check passed."],
    requiresApproval: effect === "require_approval",
    ruleIds: [],
    tenantId: input.tenantExternalKey
  };
}

function buildWorkerTemplateAssignment(input: {
  approvalStatus: ApprovalStatus;
  assignmentId: string;
  classroom: WorkerTemplateAssignmentClassroom;
  connectedLmsIntegration?: WorkerLmsIntegration;
  lmsIntegration?: WorkerLmsIntegration;
  now: string;
  pipelineWarnings: string[];
  policyDecisionId: string;
  requestBody: WorkerTemplateAssignmentInput;
  resource: GeneratedResource;
  rubric?: Record<string, unknown>;
  securityPolicy: WorkerTemplateAssignmentSecurityPolicy;
  standardIds: string[];
  template: WorkerTemplateLibraryItem;
  templateVersionId: string;
  tenantExternalKey: string;
}): {
  assignment: WorkerTemplateAssignment;
  resultWarnings: string[];
} {
  const publishImmediately = Boolean(input.requestBody.publishImmediately);
  const syncedAt = input.lmsIntegration ? input.now : undefined;
  const lmsSyncStatus: AssignmentLmsSyncStatus = input.lmsIntegration ? "synced" : "not_synced";
  const lmsExternalUrl = dependencies.templateAssignmentLmsExternalUrl(
    input.assignmentId,
    input.lmsIntegration
  );
  const initialDeliveryStatus: AssignmentDeliveryStatus = publishImmediately ? "delivered" : "ready";
  const readiness = dependencies.computeWorkerTemplateAssignmentDeliveryReadiness({
    approvalStatus: input.approvalStatus,
    assignmentDeliveryStatus: initialDeliveryStatus,
    assignmentStatus: "assigned",
    classroom: input.classroom,
    dueAt: input.requestBody.dueAt,
    lmsIntegration: input.lmsIntegration ?? input.connectedLmsIntegration,
    lmsSyncStatus,
    publishImmediately,
    resource: input.resource,
    securityPolicy: input.securityPolicy
  });
  const canPublishNow = Boolean(publishImmediately && !readiness.blockers.length);
  const resultWarnings = publishImmediately && !canPublishNow
    ? [
        ...input.pipelineWarnings,
        "Publish was requested, but delivery blockers kept this assignment in draft readiness."
      ]
    : input.pipelineWarnings;
  const deliveryStatus = canPublishNow
    ? "delivered"
    : readiness.status === "delivered"
      ? "ready"
      : readiness.status;

  return {
    assignment: {
      approvalId: input.template.sourceApprovalId,
      approvalStatus: input.approvalStatus,
      classroomId: input.classroom.id,
      deliveredAt: canPublishNow ? input.now : undefined,
      deliveryReadiness: {
        ...readiness,
        warnings: Array.from(new Set([
          ...readiness.warnings,
          ...input.pipelineWarnings
        ]))
      },
      deliveryStatus,
      dueAt: input.requestBody.dueAt,
      id: input.assignmentId,
      lmsExternalUrl,
      lmsIntegrationId: input.lmsIntegration?.id,
      lmsName: input.lmsIntegration?.name,
      lmsSyncStatus,
      lmsSyncedAt: syncedAt,
      organizationUnitId: input.classroom.organizationUnitId,
      policyDecisionId: input.policyDecisionId,
      resource: input.resource,
      resourceType: input.template.resourceType,
      rubric: input.rubric,
      sourceTemplateId: input.template.id,
      sourceTemplateTitle: input.template.title,
      sourceTemplateVersion: input.template.version,
      sourceTemplateVersionId: input.templateVersionId,
      standardIds: input.standardIds,
      status: "assigned",
      studentCompletionRate: 0,
      studentVisible: canPublishNow,
      tenantId: input.tenantExternalKey,
      title:
        input.requestBody.title?.trim() ||
        input.template.sourceResourceTitle ||
        input.template.title
    },
    resultWarnings
  };
}

function assertAssignmentCreationClassroomScope(input: {
  authority: WorkerSessionAuthority;
  classroom: WorkerTemplateAssignmentClassroom;
}): void {
  if (input.classroom.status && input.classroom.status !== "active") {
    throw assignmentCreationPayloadError(409, "classroom_not_active");
  }

  if (dependencies.hasTenantWideTemplateRole(input.authority)) {
    return;
  }

  if (input.classroom.teacherExternalKey !== input.authority.userExternalKey) {
    throw assignmentCreationPayloadError(403, "teacher_classroom_scope_denied");
  }
}

function assertAssignmentCreationApprovalMatches(input: {
  approval: WorkerApprovalRequest;
  requestBody: WorkerAssignmentCreationInput;
}): void {
  const approvalResource = isRecord(input.approval.resource) ? input.approval.resource : undefined;
  const approvalResourceId = nonEmptyString(approvalResource?.id);
  const approvalResourceType = nonEmptyString(approvalResource?.resourceType);

  if (
    input.approval.tenantId !== input.requestBody.resource.input?.tenantId &&
    nonEmptyString(input.requestBody.resource.input?.tenantId)
  ) {
    throw assignmentCreationPayloadError(409, "assignment_approval_resource_mismatch");
  }

  if (
    input.approval.resourceType !== input.requestBody.resourceType ||
    (approvalResourceId && approvalResourceId !== input.requestBody.resource.id) ||
    (approvalResourceType && approvalResourceType !== input.requestBody.resourceType)
  ) {
    throw assignmentCreationPayloadError(409, "assignment_approval_resource_mismatch");
  }
}

function buildWorkerAssignmentCreationPolicyDecision(input: {
  approvalStatus: ApprovalStatus;
  authority: WorkerSessionAuthority;
  classroom: WorkerTemplateAssignmentClassroom;
  now: Date;
  requestId: string;
  resource: GeneratedResource;
  securityPolicy: WorkerTemplateAssignmentSecurityPolicy;
  tenantExternalKey: string;
}): PolicyDecision {
  const candidates: { effect: PolicyRuleEffect; reason: string }[] = [];
  const resourceSafetyStatus = dependencies.templateAssignmentResourceSafetyStatus(input.resource);

  if (input.classroom.organizationUnitStatus === "archived") {
    candidates.push({
      effect: "block",
      reason: `Assignments are blocked for archived organization unit ${input.classroom.organizationUnitName ?? input.classroom.organizationUnitId ?? "unknown"}.`
    });
  }

  if (
    input.securityPolicy.requireApprovalBeforeSharing &&
    input.approvalStatus !== "approved"
  ) {
    candidates.push({
      effect: "require_approval",
      reason: "Tenant policy requires approved curriculum review before assigning resources to a classroom."
    });
  }

  if (resourceSafetyStatus === "blocked") {
    candidates.push({
      effect: "block",
      reason: "AI safety evaluation blocked this resource for classroom assignment."
    });
  }

  if (resourceSafetyStatus === "needs_review" && input.approvalStatus !== "approved") {
    candidates.push({
      effect: "require_approval",
      reason: "AI safety evaluation requires curriculum review before assigning this resource."
    });
  }

  const effect = candidates.some((candidate) => candidate.effect === "block")
    ? "block"
    : candidates.some((candidate) => candidate.effect === "require_approval")
      ? "require_approval"
      : "allow";

  return {
    action: "assignment.create",
    actorId: input.authority.userExternalKey,
    actorName: input.authority.userName,
    allowed: effect === "allow",
    createdAt: input.now.toISOString(),
    effect,
    entityId: input.classroom.id,
    entityType: "classroom",
    id: `policy_decision_${input.now.getTime()}_${crypto.randomUUID().slice(0, 8)}`,
    reasons: candidates.length
      ? candidates.map((candidate) => candidate.reason)
      : ["Policy check passed."],
    requestId: input.requestId,
    requiresApproval: effect === "require_approval",
    ruleIds: [],
    tenantId: input.tenantExternalKey
  };
}

function buildWorkerAssignmentCreation(input: {
  approvalId?: string;
  approvalStatus: ApprovalStatus;
  assignmentId: string;
  classroom: WorkerTemplateAssignmentClassroom;
  now: string;
  policyDecisionId: string;
  requestBody: WorkerAssignmentCreationInput;
  securityPolicy: WorkerTemplateAssignmentSecurityPolicy;
  tenantExternalKey: string;
}): WorkerStudentAssignment {
  const readiness = dependencies.computeWorkerTemplateAssignmentDeliveryReadiness({
    approvalStatus: input.approvalStatus,
    assignmentDeliveryStatus: "ready",
    assignmentStatus: "assigned",
    classroom: input.classroom,
    dueAt: input.requestBody.dueAt,
    lmsSyncStatus: "not_synced",
    publishImmediately: false,
    resource: input.requestBody.resource,
    securityPolicy: input.securityPolicy
  });

  return {
    ...(input.approvalId ? { approvalId: input.approvalId } : {}),
    approvalStatus: input.approvalStatus,
    classroomId: input.classroom.id,
    deliveryReadiness: readiness,
    deliveryStatus: readiness.status === "delivered" ? "ready" : readiness.status,
    dueAt: input.requestBody.dueAt,
    id: input.assignmentId,
    lmsSyncStatus: "not_synced",
    organizationUnitId: input.classroom.organizationUnitId,
    policyDecisionId: input.policyDecisionId,
    resource: input.requestBody.resource,
    resourceType: input.requestBody.resourceType,
    standardIds: [],
    status: "assigned",
    studentCompletionRate: 0,
    studentVisible: false,
    tenantId: input.tenantExternalKey,
    title: input.requestBody.title
  };
}

async function createAssignmentInPostgres(input: {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  requestBody: WorkerAssignmentCreationInput;
  requestId: string;
  tenantExternalKey: string;
}): Promise<WorkerAssignmentCreationResult> {
  const sessionProof = dependencies.requiredSessionProof(input.request);
  const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);
  const assignment = await withWorkerPostgresTransaction({
    serviceName: dependencies.serviceName,
    clientEndError: "assignment_creation_write_model_client_end_failed",
    connectionString: input.connectionString,
    createPostgresClient: input.createPostgresClient,
    rollbackError: "assignment_creation_write_model_rollback_failed",
    run: async (client) => {
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
      const authority = await dependencies.authorizeWorkerSessionForRoute({
        audience: input.audience,
        client,
        config: input.config,
        now: input.now,
        permission: "assignment.create",
        request: input.request,
        sessionProof,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });

      const tenantPolicyResult = await client.query(dependencies.approvalSubmissionTenantPolicySql, [
        tenantUuid
      ]);
      const securityPolicy = dependencies.templateAssignmentSecurityPolicy(
        tenantPolicyResult.rows[0]?.settings
      );
      const classroomResult = await client.query(dependencies.templateAssignmentClassroomForUpdateSql, [
        tenantUuid,
        input.requestBody.classroomId
      ]);
      const classroomRow = classroomResult.rows[0];

      if (!classroomRow) {
        throw assignmentCreationPayloadError(404, "classroom_not_found");
      }

      const classroom = dependencies.templateAssignmentClassroomFromRow(classroomRow);

      assertAssignmentCreationClassroomScope({
        authority,
        classroom
      });

      let approval: WorkerApprovalRequest | undefined;

      if (input.requestBody.approvalId) {
        const approvalResult = await client.query(dependencies.approvalForStatusForUpdateSql, [
          tenantUuid,
          input.requestBody.approvalId
        ]);
        const approvalRow = approvalResult.rows[0];

        if (!approvalRow) {
          throw assignmentCreationPayloadError(404, "assignment_approval_not_found");
        }

        approval = await dependencies.approvalRequestFromOperationalRow({
          approvalId: input.requestBody.approvalId,
          row: approvalRow as OperationalRecordDigestRow,
          tenantExternalKey: input.tenantExternalKey
        });
        assertAssignmentCreationApprovalMatches({
          approval,
          requestBody: input.requestBody
        });
      }

      const nowIso = input.now.toISOString();
      const assignmentId = `assign_${input.now.getTime()}_${crypto.randomUUID().slice(0, 8)}`;
      const approvalStatus = approval?.status ?? "pending";
      const policyDecision = buildWorkerAssignmentCreationPolicyDecision({
        approvalStatus,
        authority,
        classroom,
        now: input.now,
        requestId: input.requestId,
        resource: input.requestBody.resource,
        securityPolicy,
        tenantExternalKey: input.tenantExternalKey
      });

      await dependencies.insertPolicyDecision({
        authority,
        client,
        decision: policyDecision,
        tenantUuid
      });

      if (!policyDecision.allowed) {
        throw assignmentCreationPayloadError(
          409,
          policyDecision.requiresApproval
            ? "assignment_creation_requires_approval"
            : "assignment_creation_policy_denied"
        );
      }

      const createdAssignment = buildWorkerAssignmentCreation({
        approvalId: approval?.id,
        approvalStatus,
        assignmentId,
        classroom,
        now: nowIso,
        policyDecisionId: policyDecision.id,
        requestBody: input.requestBody,
        securityPolicy,
        tenantExternalKey: input.tenantExternalKey
      });
      const resourceInput = dependencies.templateAssignmentResourceInput(input.requestBody.resource);
      const resourceContent = dependencies.templateAssignmentResourceContent({
        assignmentId,
        resource: input.requestBody.resource
      });
      const resourceGovernance = isRecord(input.requestBody.resource.governance)
        ? input.requestBody.resource.governance
        : {};
      const resourceDatabaseId = await dependencies.tenantExternalKeyToUuid(
        "enterprise_resource",
        input.requestBody.resource.id
      );
      const resourceInsertResult = await client.query(dependencies.templateAssignmentResourceInsertSql, [
        resourceDatabaseId,
        tenantUuid,
        input.requestBody.resource.id,
        authority.userUuid,
        null,
        input.requestBody.resource.title,
        resourceInput.resourceType,
        resourceInput.subject,
        input.requestBody.resource.gradeLevel,
        resourceInput,
        resourceContent,
        resourceGovernance,
        nowIso
      ]);

      if (!resourceInsertResult.rows[0]) {
        throw new Error("assignment_creation_resource_insert_failed");
      }

      const assignmentSettings = {
        ...(createdAssignment.approvalId ? { approvalId: createdAssignment.approvalId } : {}),
        approvalStatus: createdAssignment.approvalStatus,
        classroomId: createdAssignment.classroomId,
        deliveryReadiness: createdAssignment.deliveryReadiness,
        legacyAssignment: createdAssignment,
        lms: {
          status: "not_synced"
        },
        policyDecisionId: createdAssignment.policyDecisionId,
        standardIds: createdAssignment.standardIds,
        studentCompletionRate: createdAssignment.studentCompletionRate,
        studentVisible: createdAssignment.studentVisible
      };
      const assignmentInsertResult = await client.query(templateAssignmentInsertSql, [
        await dependencies.tenantExternalKeyToUuid("enterprise_assignment", createdAssignment.id),
        tenantUuid,
        createdAssignment.id,
        resourceDatabaseId,
        authority.userUuid,
        classroom.organizationUnitUuid ?? null,
        createdAssignment.title,
        createdAssignment.status,
        createdAssignment.deliveryStatus,
        createdAssignment.dueAt,
        assignmentSettings,
        nowIso
      ]);

      if (!assignmentInsertResult.rows[0]) {
        throw new Error("assignment_creation_insert_failed");
      }

      await dependencies.appendAuditLogEntry({
        action: "assignment.created",
        authority,
        client,
        createdAt: input.now,
        entityId: createdAssignment.id,
        entityType: "assignment",
        metadata: {
          approvalId: approval?.id ?? null,
          classroomId: createdAssignment.classroomId,
          deliveryStatus: createdAssignment.deliveryStatus,
          policyDecisionId: policyDecision.id,
          resourceId: input.requestBody.resource.id,
          resourceType: input.requestBody.resourceType
        },
        request: input.request,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });

      return createdAssignment;
    }
  });

  const blockers = Array.isArray(assignment.deliveryReadiness.blockers)
    ? assignment.deliveryReadiness.blockers.filter((blocker): blocker is string =>
        typeof blocker === "string"
      )
    : [];
  const warnings = Array.isArray(assignment.deliveryReadiness.warnings)
    ? assignment.deliveryReadiness.warnings.filter((warning): warning is string =>
        typeof warning === "string"
      )
    : [];

  return {
    assignment,
    blockers,
    status: blockers.length ? "needs_review" : "created",
    warnings
  };
}

async function createTemplateAssignmentInPostgres(input: {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  requestBody: WorkerTemplateAssignmentInput;
  requestId: string;
  templateId: string;
  tenantExternalKey: string;
}): Promise<WorkerTemplateAssignmentResult> {
  const sessionProof = dependencies.requiredSessionProof(input.request);
  const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);
  return withWorkerPostgresTransaction({
    serviceName: dependencies.serviceName,
    clientEndError: "template_assignment_write_model_client_end_failed",
    connectionString: input.connectionString,
    createPostgresClient: input.createPostgresClient,
    rollbackError: "template_assignment_write_model_rollback_failed",
    run: async (client) => {
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
      const authority = await dependencies.authorizeWorkerSessionForRoute({
      audience: input.audience,
      client,
      config: input.config,
      now: input.now,
      permission: "assignment.create",
      request: input.request,
      sessionProof,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });

    const tenantPolicyResult = await client.query(dependencies.approvalSubmissionTenantPolicySql, [
      tenantUuid
    ]);
    const securityPolicy = dependencies.templateAssignmentSecurityPolicy(
      tenantPolicyResult.rows[0]?.settings
    );
    const templateResult = await client.query(dependencies.templateForUpdateSql, [
      tenantUuid,
      input.templateId
    ]);
    const templateRow = templateResult.rows[0];

    if (!templateRow) {
      throw templateAssignmentPayloadError(404, "template_not_found");
    }

    const currentTemplate = dependencies.templateFromRow(
      templateRow,
      input.tenantExternalKey
    );

    assertTemplateAssignableByAuthority({
      authority,
      template: currentTemplate
    });

    const classroomResult = await client.query(dependencies.templateAssignmentClassroomForUpdateSql, [
      tenantUuid,
      input.requestBody.classroomId
    ]);
    const classroomRow = classroomResult.rows[0];

    if (!classroomRow) {
      throw templateAssignmentPayloadError(404, "classroom_not_found");
    }

    const classroom = dependencies.templateAssignmentClassroomFromRow(classroomRow);

    assertTemplateAssignmentClassroomScope({
      authority,
      classroom
    });

    const standardIds = templateAssignmentStandardIds(currentTemplate);

    if (standardIds.length) {
      const standardsResult = await client.query(templateAssignmentCurriculumStandardsSql, [
        tenantUuid,
        standardIds
      ]);
      const knownStandardIds = new Set(
        standardsResult.rows
          .map((row) => nonEmptyString(row.external_key))
          .filter((id): id is string => Boolean(id))
      );
      const unknownStandardIds = standardIds.filter((id) => !knownStandardIds.has(id));

      if (unknownStandardIds.length) {
        throw templateAssignmentPayloadError(409, "template_assignment_unknown_standards");
      }
    }

    let connectedLmsIntegration: WorkerLmsIntegration | undefined;
    let lmsIntegration: WorkerLmsIntegration | undefined;

    if (input.requestBody.lmsIntegrationId) {
      const requestedLmsResult = await client.query(dependencies.templateAssignmentRequestedLmsIntegrationSql, [
        tenantUuid,
        input.requestBody.lmsIntegrationId
      ]);
      const requestedLmsRow = requestedLmsResult.rows[0];

      if (!requestedLmsRow) {
        throw templateAssignmentPayloadError(404, "lms_integration_not_found");
      }

      const requestedLmsIntegration = dependencies.templateAssignmentLmsIntegrationFromRow(requestedLmsRow);

      if (requestedLmsIntegration.status !== "connected") {
        throw templateAssignmentPayloadError(409, "lms_integration_not_connected");
      }

      connectedLmsIntegration = requestedLmsIntegration;
      lmsIntegration = requestedLmsIntegration;
    } else {
      const connectedLmsResult = await client.query(dependencies.templateAssignmentConnectedLmsIntegrationSql, [
        tenantUuid
      ]);
      const connectedLmsRow = connectedLmsResult.rows[0];

      if (connectedLmsRow) {
        connectedLmsIntegration = dependencies.templateAssignmentLmsIntegrationFromRow(connectedLmsRow);
      }

      if (input.requestBody.syncToLms && connectedLmsIntegration) {
        lmsIntegration = connectedLmsIntegration;
      }
    }

    const nowIso = input.now.toISOString();
    const assignmentId = `assign_${input.now.getTime()}_${crypto.randomUUID().slice(0, 8)}`;
    const approvalStatus = templateAssignmentApprovalStatus(currentTemplate);
    const sourceResource = currentTemplate.resource;

    if (!sourceResource) {
      throw templateAssignmentPayloadError(409, "template_resource_required");
    }

    const resource = copyWorkerTemplateResourceToAssignment({
      assignmentId,
      now: nowIso,
      template: currentTemplate
    });
    const templateVersionIdValue =
      currentTemplate.currentVersionId ??
      dependencies.templateVersionId(currentTemplate.id, currentTemplate.version);
    const policyDecision = buildWorkerTemplateAssignmentPolicyDecision({
      approvalStatus,
      authority,
      classroom,
      now: input.now,
      resource,
      securityPolicy,
      template: currentTemplate,
      tenantExternalKey: input.tenantExternalKey
    });

    await dependencies.insertPolicyDecision({
      authority,
      client,
      decision: policyDecision,
      tenantUuid
    });

    if (!policyDecision.allowed) {
      throw templateAssignmentPayloadError(
        409,
        policyDecision.requiresApproval
          ? "template_assignment_requires_approval"
          : "template_assignment_policy_denied"
      );
    }

    const pipelineWarnings = templateAssignmentPipelineWarnings({
      attachRubric: input.requestBody.attachRubric,
      lmsIntegration,
      standardIds,
      syncToLms: Boolean(input.requestBody.syncToLms),
      template: currentTemplate
    });
    const rubric = input.requestBody.attachRubric
      ? copyWorkerTemplateRubricToAssignment({
          assignmentId,
          now: nowIso,
          standardIds,
          template: currentTemplate,
          tenantExternalKey: input.tenantExternalKey
        })
      : undefined;
    const assignmentBuild = buildWorkerTemplateAssignment({
      approvalStatus,
      assignmentId,
      classroom,
      connectedLmsIntegration,
      lmsIntegration,
      now: nowIso,
      pipelineWarnings,
      policyDecisionId: policyDecision.id,
      requestBody: input.requestBody,
      resource,
      rubric,
      securityPolicy,
      standardIds,
      template: currentTemplate,
      templateVersionId: templateVersionIdValue,
      tenantExternalKey: input.tenantExternalKey
    });
    const assignment = assignmentBuild.assignment;
    const resourceInput = dependencies.templateAssignmentResourceInput(resource);
    const resourceContent = dependencies.templateAssignmentResourceContent({
      assignmentId,
      resource
    });
    const resourceGovernance = isRecord(resource.governance) ? resource.governance : {};
    const resourceDatabaseId = await dependencies.tenantExternalKeyToUuid("enterprise_resource", resource.id);
    const resourceInsertResult = await client.query(dependencies.templateAssignmentResourceInsertSql, [
      resourceDatabaseId,
      tenantUuid,
      resource.id,
      authority.userUuid,
      currentTemplate.id,
      resource.title,
      resourceInput.resourceType,
      resourceInput.subject,
      resource.gradeLevel,
      resourceInput,
      resourceContent,
      resourceGovernance,
      nowIso
    ]);

    if (!resourceInsertResult.rows[0]) {
      throw new Error("template_assignment_resource_insert_failed");
    }

    const assignmentSettings = {
      approvalId: assignment.approvalId,
      approvalStatus: assignment.approvalStatus,
      classroomId: assignment.classroomId,
      deliveryReadiness: assignment.deliveryReadiness,
      legacyAssignment: assignment,
      lms: {
        externalUrl: assignment.lmsExternalUrl,
        integrationId: assignment.lmsIntegrationId,
        name: assignment.lmsName,
        status: assignment.lmsSyncStatus,
        syncedAt: assignment.lmsSyncedAt
      },
      policyDecisionId: assignment.policyDecisionId,
      rubric: assignment.rubric,
      standardIds: assignment.standardIds,
      studentCompletionRate: assignment.studentCompletionRate,
      studentVisible: assignment.studentVisible
    };
    const assignmentInsertResult = await client.query(templateAssignmentInsertSql, [
      await dependencies.tenantExternalKeyToUuid("enterprise_assignment", assignment.id),
      tenantUuid,
      assignment.id,
      resourceDatabaseId,
      authority.userUuid,
      classroom.organizationUnitUuid ?? null,
      assignment.title,
      assignment.status,
      assignment.deliveryStatus,
      assignment.dueAt,
      assignmentSettings,
      nowIso
    ]);

    if (!assignmentInsertResult.rows[0]) {
      throw new Error("template_assignment_insert_failed");
    }

    const storedTemplate = workerTemplateAssignmentStoredTemplate({
      authority,
      classroomId: classroom.id,
      currentTemplate,
      now: nowIso
    });
    const templateUpdateResult = await client.query(dependencies.templateUseTemplateUpdateSql, [
      tenantUuid,
      currentTemplate.id,
      storedTemplate,
      nowIso
    ]);

    if (!templateUpdateResult.rows[0]) {
      throw templateAssignmentPayloadError(404, "template_not_found");
    }

    const updatedTemplate = dependencies.templateFromRow(
      {
        ...templateRow,
        template: storedTemplate,
        updated_at: nowIso
      },
      input.tenantExternalKey
    );
    const auditPayloads = templateAssignmentAuditPayloads({
      assignment,
      lmsExternalUrl: assignment.lmsExternalUrl,
      lmsIntegration,
      policyDecisionId: policyDecision.id,
      publishImmediately: input.requestBody.publishImmediately,
      resource,
      rubric,
      standardIds,
      template: currentTemplate,
      templateVersionId: templateVersionIdValue
    });

    if (auditPayloads.lmsSyncedMetadata) {
      await dependencies.appendAuditLogEntry({
        action: "assignment.lms_synced",
        authority,
        client,
        createdAt: input.now,
        entityId: assignment.id,
        entityType: "assignment",
        metadata: auditPayloads.lmsSyncedMetadata,
        request: input.request,
        requestId: input.requestId,
        tenantExternalKey: input.tenantExternalKey,
        tenantUuid
      });
    }

    await dependencies.appendAuditLogEntry({
      action: "template.assignment.created",
      authority,
      client,
      createdAt: input.now,
      entityId: currentTemplate.id,
      entityType: "template",
      metadata: auditPayloads.templateAssignmentCreatedMetadata,
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });
    await dependencies.appendAuditLogEntry({
      action: "assignment.created",
      authority,
      client,
      createdAt: input.now,
      entityId: assignment.id,
      entityType: "assignment",
      metadata: auditPayloads.assignmentCreatedMetadata,
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });

      return {
      assignment,
      blockers: assignment.deliveryReadiness.blockers,
      status: assignment.deliveryReadiness.blockers.length ? "needs_review" : "created",
      template: updatedTemplate,
      warnings: Array.from(new Set([
        ...assignment.deliveryReadiness.warnings,
        ...assignmentBuild.resultWarnings
      ]))
    };
    }
  });
}

async function upsertAssignmentRubricInPostgres(input: {
  audience: string;
  assignmentId: string;
  config: Config;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  requestBody: WorkerAssignmentRubricInput;
  requestId: string;
  tenantExternalKey: string;
}): Promise<WorkerAssignmentRubricResult> {
  const sessionProof = dependencies.requiredSessionProof(input.request);
  const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);
  return withWorkerPostgresTransaction({
    serviceName: dependencies.serviceName,
    clientEndError: "assignment_rubric_write_model_client_end_failed",
    connectionString: input.connectionString,
    createPostgresClient: input.createPostgresClient,
    rollbackError: "assignment_rubric_write_model_rollback_failed",
    run: async (client) => {
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
      const authority = await dependencies.authorizeWorkerSessionForRoute({
      audience: input.audience,
      client,
      config: input.config,
      now: input.now,
      permission: "assignment.review",
      request: input.request,
      sessionProof,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });

    const assignmentResult = await client.query(assignmentRubricAssignmentForUpdateSql, [
      tenantUuid,
      input.assignmentId
    ]);
    const assignmentRow = assignmentResult.rows[0];

    if (!assignmentRow) {
      throw assignmentRubricPayloadError(404, "assignment_not_found");
    }

    assertAssignmentRubricActorScope({
      assignmentRow,
      authority
    });

    if (input.requestBody.standardIds.length) {
      const standardsResult = await client.query(templateAssignmentCurriculumStandardsSql, [
        tenantUuid,
        input.requestBody.standardIds
      ]);
      const knownStandardIds = new Set(
        standardsResult.rows
          .map((row) => nonEmptyString(row.external_key))
          .filter((id): id is string => Boolean(id))
      );
      const unknownStandardIds = input.requestBody.standardIds.filter((id) => !knownStandardIds.has(id));

      if (unknownStandardIds.length) {
        throw assignmentRubricPayloadError(409, "assignment_rubric_unknown_standards");
      }
    }

    const settings = dependencies.assignmentRubricSettingsFromRow(assignmentRow);
    const legacyAssignment = isRecord(settings.legacyAssignment) ? settings.legacyAssignment : {};
    const existingRubric = isRecord(settings.rubric)
      ? settings.rubric
      : isRecord(legacyAssignment.rubric)
        ? legacyAssignment.rubric
        : undefined;
    const nowIso = input.now.toISOString();
    const rubric = assignmentRubricFromInput({
      assignmentExternalKey: input.assignmentId,
      existingRubric,
      now: nowIso,
      requestBody: input.requestBody,
      tenantExternalKey: input.tenantExternalKey
    });
    const updateResult = await client.query(assignmentRubricUpdateSql, [
      tenantUuid,
      input.assignmentId,
      assignmentRubricUpdatedSettings({
        row: assignmentRow,
        rubric
      }),
      nowIso
    ]);

    if (!updateResult.rows[0]) {
      throw new Error("assignment_rubric_update_failed");
    }

    await dependencies.appendAuditLogEntry({
      action: "assignment.rubric.updated",
      authority,
      client,
      createdAt: input.now,
      entityId: input.assignmentId,
      entityType: "assignment",
      metadata: assignmentRubricAuditMetadata(rubric),
      request: input.request,
      requestId: input.requestId,
      tenantExternalKey: input.tenantExternalKey,
      tenantUuid
    });

      return {
      assignmentId: input.assignmentId,
      rubric,
      standardIds: rubric.standardIds
    };
    }
  });
}

  return {
    createAssignmentInPostgres,
    createTemplateAssignmentInPostgres,
    upsertAssignmentRubricInPostgres
  };
}
