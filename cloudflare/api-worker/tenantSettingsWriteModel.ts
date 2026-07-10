import type { QueryResultRow } from "pg";
import { isRecord, isoTimestamp, nonEmptyString } from "./requestPrimitives";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import type { WorkerLaunchOperationsPolicyInput } from "./launchOperationsPolicyPrimitives";
import type {
  WorkerWorkspaceMode,
  WorkerWorkspaceModeInput
} from "./workspaceModePrimitives";

export type { WorkerLaunchOperationsPolicyInput } from "./launchOperationsPolicyPrimitives";
export type {
  WorkerWorkspaceMode,
  WorkerWorkspaceModeInput
} from "./workspaceModePrimitives";

/**
 * Slice S25 (`tenantSettingsWriteModel.ts`) extracts the tenant-admin write
 * boundary: tenant plan, organization units, tenant security policy, school
 * branding, workspace mode, export policy, and launch-operations policy.
 *
 * Several helpers in this neighborhood are still shared with launch/readiness
 * hardening and SSO flows. Those stay injected from the Worker shell until the
 * later shared-helper consolidation wave. The module owns only S25-exclusive
 * transaction orchestration plus organization-unit-local SQL/projection logic.
 */

export type WorkerTenantPlan = "pilot" | "school" | "district" | "enterprise";
export type WorkerBillingStatus = "trialing" | "active" | "past_due" | "paused";
export type OrganizationUnitType = "district" | "school" | "department";
export type OrganizationUnitStatus = "implementation" | "active" | "paused" | "archived";
export type TemplateVisibility = "private" | "school" | "district";
export type WorkerEnterprisePdfTheme = "clean" | "kid_friendly" | "low_ink";
export type WorkerEnterprisePaperSize = "letter" | "a4";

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

export type WorkerTenantPlanUpdate = {
  billingEmail?: string;
  billingStatus: WorkerBillingStatus;
  plan: WorkerTenantPlan;
  renewalAt: string;
  seatLimit: number;
  studentLimit: number;
  updatedAt?: string;
};

export type WorkerTenantPlanUpdateInput = {
  billingEmail?: string;
  billingStatus: WorkerBillingStatus;
  plan: WorkerTenantPlan;
  renewalAt: string;
  seatLimit: number;
  studentLimit: number;
};

export type WorkerTenantPlanUsage = {
  studentsUsed: number;
  teacherSeatsUsed: number;
};

export type WorkerOrganizationUnitUpdateInput = {
  adminUserIds: string[];
  domain?: string;
  gradeBands: string[];
  name: string;
  parentId?: string;
  status: OrganizationUnitStatus;
  studentLimit: number;
  teacherSeatLimit: number;
  type: OrganizationUnitType;
};

export type WorkerOrganizationUnitMutationResult = WorkerOrganizationUnitUpdateInput & {
  createdAt: string;
  id: string;
  tenantId: string;
  updatedAt?: string;
};

export type WorkerOrganizationUnitParent = {
  externalKey: string;
  type: OrganizationUnitType;
  uuid: string;
};

export type WorkerOrganizationUnitUsage = {
  studentsUsed: number;
  teacherSeatsUsed: number;
};

export type TenantSecurityPolicy = {
  allowStudentSelfAccess: boolean;
  allowedEmailDomains: string[];
  dataRetentionDays: number;
  defaultTemplateVisibility: TemplateVisibility;
  legalHoldEnabled: boolean;
  legalHoldReason?: string;
  legalHoldUpdatedAt?: string;
  legalHoldUpdatedByName?: string;
  requireApprovalBeforeSharing: boolean;
  updatedAt?: string;
};

export type WorkerTenantSecurityPolicyInput = {
  allowStudentSelfAccess: boolean;
  allowedEmailDomains: string[];
  dataRetentionDays: number;
  defaultTemplateVisibility: TemplateVisibility;
  legalHoldEnabled: boolean;
  legalHoldReason?: string;
  requireApprovalBeforeSharing: boolean;
};

export type SchoolBranding = {
  accentColor?: string;
  displayName: string;
  footerNote: string;
  logoUrl?: string;
  primaryColor: string;
  secondaryColor?: string;
};

export type WorkerSchoolBrandingInput = SchoolBranding;

export type WorkerWorkspaceModeMutationResult = {
  mode: WorkerWorkspaceMode;
  previousMode?: WorkerWorkspaceMode;
  tenantId: string;
  userId: string;
};

export type WorkerTenantExportPolicy = {
  allowTeacherPdfThemeOverride: boolean;
  defaultPaperSize: WorkerEnterprisePaperSize;
  defaultPdfTheme: WorkerEnterprisePdfTheme;
  forceSchoolBranding: boolean;
  includeFooterNote: boolean;
  includeTeacherReviewNote: boolean;
  updatedAt?: string;
  watermarkLabel?: string;
};

export type WorkerTenantExportPolicyInput = Omit<Required<WorkerTenantExportPolicy>, "updatedAt" | "watermarkLabel"> & {
  watermarkLabel?: string;
};

export type LaunchOperationsPolicy = {
  autoReviewEnabled: boolean;
  dueSoonHours: number;
  escalateOverdueHours: number;
  notifyOnDueSoon: boolean;
  notifyOnOverdue: boolean;
  updatedAt?: string;
};

const launchOperationsPolicyUpdateSql = `
UPDATE enterprise_tenants
SET settings = COALESCE(settings, '{}'::jsonb) || jsonb_build_object(
    'launchOperationsPolicy',
    $2::jsonb
  ),
  updated_at = now()
WHERE id = $1
  AND external_key = $3
  AND deleted_at IS NULL
RETURNING settings
`;

const schoolBrandingUpdateSql = `
UPDATE enterprise_tenants
SET settings = COALESCE(settings, '{}'::jsonb) || jsonb_build_object(
    'branding',
    $2::jsonb
  ),
  updated_at = now()
WHERE id = $1
  AND external_key = $3
  AND deleted_at IS NULL
RETURNING settings
`;

const workspaceModeUserForUpdateSql = `
SELECT users.external_key AS user_external_key,
  users.metadata,
  tenants.external_key AS tenant_external_key,
  tenants.name AS tenant_name
FROM enterprise_users users
JOIN enterprise_tenants tenants
  ON tenants.id = users.tenant_id
  AND tenants.deleted_at IS NULL
WHERE users.tenant_id = $1
  AND users.external_key = $2
  AND users.deleted_at IS NULL
FOR UPDATE OF users
`;

const workspaceModeUserUpdateSql = `
UPDATE enterprise_users
SET metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
    'mode', $3::text,
    'source', 'api-worker.workspace-mode'
  ),
  updated_at = now()
WHERE tenant_id = $1
  AND external_key = $2
  AND deleted_at IS NULL
RETURNING external_key, metadata, updated_at
`;

const tenantExportPolicyUpdateSql = `
UPDATE enterprise_tenants
SET settings = COALESCE(settings, '{}'::jsonb) || jsonb_build_object(
    'exportPolicy',
    $2::jsonb
  ),
  updated_at = now()
WHERE id = $1
  AND external_key = $3
  AND deleted_at IS NULL
RETURNING settings
`;

const organizationUnitParentSql = `
SELECT id::text AS organization_unit_uuid, external_key, type, status
FROM enterprise_organization_units
WHERE tenant_id = $1
  AND external_key = $2
  AND deleted_at IS NULL
LIMIT 1
`;

const organizationUnitDefaultParentSql = `
SELECT id::text AS organization_unit_uuid, external_key, type, status
FROM enterprise_organization_units
WHERE tenant_id = $1
  AND external_key <> $2
  AND type = 'district'
  AND status <> 'archived'
  AND deleted_at IS NULL
ORDER BY created_at ASC, external_key ASC
LIMIT 1
`;

const organizationUnitAdminUserCountSql = `
SELECT COUNT(*)::int AS matching_admin_users
FROM enterprise_users
WHERE tenant_id = $1
  AND external_key = ANY($2::text[])
  AND user_type = 'staff'
  AND status = 'active'
  AND deleted_at IS NULL
`;

const organizationUnitUsageSql = `
WITH teacher_emails AS (
  SELECT lower(email::text) AS email
  FROM enterprise_users
  WHERE tenant_id = $1
    AND organization_unit_id = $2
    AND user_type = 'staff'
    AND status IN ('active', 'invited')
    AND email IS NOT NULL
    AND deleted_at IS NULL
  UNION
  SELECT lower(email::text) AS email
  FROM enterprise_invitations
  WHERE tenant_id = $1
    AND organization_unit_id = $2
    AND status = 'pending'
    AND email IS NOT NULL
    AND deleted_at IS NULL
)
SELECT
  (SELECT COUNT(*) FROM teacher_emails)::int AS teacher_seats_used,
  (
    SELECT COUNT(*)::int
    FROM enterprise_users
    WHERE tenant_id = $1
      AND organization_unit_id = $2
      AND user_type = 'student'
      AND status = 'active'
      AND deleted_at IS NULL
  ) AS students_used
`;

const organizationUnitUpdateSql = `
UPDATE enterprise_organization_units
SET parent_id = $3::uuid,
  name = $4,
  type = $5,
  status = $6,
  domain = $7::citext,
  grade_bands = $8::jsonb,
  settings = COALESCE(settings, '{}'::jsonb) || jsonb_build_object(
    'adminUserIds', $9::jsonb,
    'teacherSeatLimit', $10::int,
    'studentLimit', $11::int
  ),
  updated_at = $12::timestamptz
WHERE tenant_id = $1
  AND external_key = $2
  AND deleted_at IS NULL
RETURNING
  id::text AS organization_unit_uuid,
  external_key,
  name,
  type,
  status,
  domain::text AS domain,
  grade_bands,
  settings,
  created_at,
  updated_at
`;

const organizationUnitDuplicateExternalKeySql = `
SELECT external_key
FROM enterprise_organization_units
WHERE tenant_id = $1
  AND external_key = $2
  AND deleted_at IS NULL
FOR UPDATE
`;

const organizationUnitInsertSql = `
INSERT INTO enterprise_organization_units (
  id,
  tenant_id,
  parent_id,
  external_key,
  name,
  type,
  status,
  domain,
  grade_bands,
  settings,
  created_at,
  updated_at
) VALUES (
  $2::uuid,
  $1,
  $3::uuid,
  $4,
  $5,
  $6,
  $7,
  $8::citext,
  $9::jsonb,
  jsonb_build_object(
    'adminUserIds', $10::jsonb,
    'teacherSeatLimit', $11::int,
    'studentLimit', $12::int
  ),
  $13::timestamptz,
  $13::timestamptz
)
RETURNING
  id::text AS organization_unit_uuid,
  external_key,
  name,
  type,
  status,
  domain::text AS domain,
  grade_bands,
  settings,
  created_at,
  updated_at
`;

const organizationUnitTypes = new Set<OrganizationUnitType>(["district", "school", "department"]);
const organizationUnitStatuses = new Set<OrganizationUnitStatus>([
  "implementation",
  "active",
  "paused",
  "archived"
]);
const organizationUnitDomainPattern =
  /^(?!-)(?:[a-z0-9-]{1,63}\.)+[a-z]{2,63}$/;
const brandingTextPattern = /^[^\u0000-\u001F\u007F]*$/;

function usageCount(row: QueryResultRow | undefined, key: string): number {
  const value = row?.[key];

  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return Math.round(value);
  }

  if (typeof value === "string" && /^\d+$/.test(value)) {
    return Number(value);
  }

  throw new Error(`invalid_usage_report_count_${key}`);
}

function organizationUnitSettingsInteger(
  value: unknown,
  max: number,
  context: string
): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > max
  ) {
    throw new Error(`invalid_${context}`);
  }

  return value;
}

function organizationUnitRowStringList(
  value: unknown,
  context: string,
  options: { maxItems: number; maxLength: number; minItems?: number }
): string[] {
  if (!Array.isArray(value) || value.length > options.maxItems) {
    throw new Error(`invalid_${context}`);
  }

  const items = value
    .map((item) => (typeof item === "string" ? item.trim() : undefined))
    .filter((item): item is string => Boolean(item));

  if (
    items.length !== value.length ||
    items.length < (options.minItems ?? 0) ||
    items.some((item) => item.length > options.maxLength || !brandingTextPattern.test(item))
  ) {
    throw new Error(`invalid_${context}`);
  }

  return Array.from(new Set(items));
}

function organizationUnitRowDomain(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new Error("invalid_organization_unit_domain");
  }

  const domain = value.trim().toLowerCase().replace(/^@+/, "");

  if (
    domain.length > 120 ||
    !brandingTextPattern.test(domain) ||
    !organizationUnitDomainPattern.test(domain)
  ) {
    throw new Error("invalid_organization_unit_domain");
  }

  return domain;
}

function organizationUnitParentFromRow(
  row: QueryResultRow | undefined
): WorkerOrganizationUnitParent | undefined {
  if (!row) {
    return undefined;
  }

  const uuid = nonEmptyString(row.organization_unit_uuid);
  const externalKey = nonEmptyString(row.external_key);
  const type = nonEmptyString(row.type);
  const status = nonEmptyString(row.status);

  if (
    !uuid ||
    !externalKey ||
    !type ||
    !organizationUnitTypes.has(type as OrganizationUnitType) ||
    status === "archived"
  ) {
    throw new Error("invalid_organization_unit_parent_row");
  }

  return {
    externalKey,
    type: type as OrganizationUnitType,
    uuid
  };
}

function organizationUnitUsageFromRow(row: QueryResultRow | undefined): WorkerOrganizationUnitUsage {
  return {
    studentsUsed: usageCount(row, "students_used"),
    teacherSeatsUsed: usageCount(row, "teacher_seats_used")
  };
}

function assertOrganizationUnitCapacity(input: {
  createAuthorizationError(status: 409, code: string): Error;
  requestBody: WorkerOrganizationUnitUpdateInput;
  usage: WorkerOrganizationUnitUsage;
}): void {
  if (input.requestBody.teacherSeatLimit < input.usage.teacherSeatsUsed) {
    throw input.createAuthorizationError(
      409,
      "organization_unit_teacher_seat_limit_below_usage"
    );
  }

  if (input.requestBody.studentLimit < input.usage.studentsUsed) {
    throw input.createAuthorizationError(409, "organization_unit_student_limit_below_usage");
  }
}

function organizationUnitMutationFromRow(input: {
  parentExternalKey?: string;
  row: QueryResultRow | undefined;
  tenantExternalKey: string;
}): WorkerOrganizationUnitMutationResult {
  if (!input.row) {
    throw new Error("invalid_organization_unit_update_row");
  }

  const id = nonEmptyString(input.row.external_key);
  const name = nonEmptyString(input.row.name);
  const type = nonEmptyString(input.row.type);
  const status = nonEmptyString(input.row.status);
  const settings = isRecord(input.row.settings) ? input.row.settings : {};
  const createdAt = isoTimestamp(input.row.created_at);
  const updatedAt = isoTimestamp(input.row.updated_at);
  const domain = organizationUnitRowDomain(input.row.domain);

  if (
    !id ||
    !name ||
    !type ||
    !organizationUnitTypes.has(type as OrganizationUnitType) ||
    !status ||
    !organizationUnitStatuses.has(status as OrganizationUnitStatus) ||
    !createdAt
  ) {
    throw new Error("invalid_organization_unit_update_row");
  }

  return {
    adminUserIds: organizationUnitRowStringList(settings.adminUserIds, "organization_unit_admin_user_ids", {
      maxItems: 100,
      maxLength: 80
    }),
    createdAt,
    ...(domain ? { domain } : {}),
    gradeBands: organizationUnitRowStringList(input.row.grade_bands, "organization_unit_grade_bands", {
      maxItems: 12,
      maxLength: 40,
      minItems: 1
    }),
    id,
    name,
    ...(input.parentExternalKey ? { parentId: input.parentExternalKey } : {}),
    status: status as OrganizationUnitStatus,
    studentLimit: organizationUnitSettingsInteger(
      settings.studentLimit,
      500000,
      "organization_unit_student_limit"
    ),
    teacherSeatLimit: organizationUnitSettingsInteger(
      settings.teacherSeatLimit,
      20000,
      "organization_unit_teacher_seat_limit"
    ),
    tenantId: input.tenantExternalKey,
    type: type as OrganizationUnitType,
    ...(updatedAt ? { updatedAt } : {})
  };
}

function launchOperationsPolicyUpdatedAuditMetadata(
  policy: LaunchOperationsPolicy
): Record<string, string | number | boolean | null> {
  return {
    autoReviewEnabled: policy.autoReviewEnabled,
    dueSoonHours: policy.dueSoonHours,
    escalateOverdueHours: policy.escalateOverdueHours,
    notifyOnDueSoon: policy.notifyOnDueSoon,
    notifyOnOverdue: policy.notifyOnOverdue
  };
}

function schoolBrandingUpdatedAuditMetadata(
  branding: SchoolBranding
): Record<string, string | number | boolean | null> {
  return {
    displayName: branding.displayName,
    logoUrl: branding.logoUrl ?? null,
    primaryColor: branding.primaryColor
  };
}

function tenantExportPolicyUpdatedAuditMetadata(
  policy: WorkerTenantExportPolicy
): Record<string, string | number | boolean | null> {
  return {
    allowTeacherPdfThemeOverride: policy.allowTeacherPdfThemeOverride,
    defaultPaperSize: policy.defaultPaperSize,
    defaultPdfTheme: policy.defaultPdfTheme,
    forceSchoolBranding: policy.forceSchoolBranding,
    includeFooterNote: policy.includeFooterNote,
    includeTeacherReviewNote: policy.includeTeacherReviewNote,
    watermarkLabel: policy.watermarkLabel ?? null
  };
}

function tenantSecurityPolicyLegalHoldChanged(input: {
  currentPolicy: TenantSecurityPolicy;
  requestBody: WorkerTenantSecurityPolicyInput;
}): boolean {
  return (
    input.requestBody.legalHoldEnabled !== input.currentPolicy.legalHoldEnabled ||
    (input.requestBody.legalHoldReason?.trim() || undefined) !==
      input.currentPolicy.legalHoldReason
  );
}

function buildTenantSecurityPolicyForUpdate(input: {
  actorName: string;
  currentPolicy: TenantSecurityPolicy;
  normalizeEmailDomains(domains: readonly unknown[]): string[];
  now: Date;
  requestBody: WorkerTenantSecurityPolicyInput;
}): TenantSecurityPolicy {
  const nowIso = input.now.toISOString();
  const legalHoldChanged = tenantSecurityPolicyLegalHoldChanged({
    currentPolicy: input.currentPolicy,
    requestBody: input.requestBody
  });

  return {
    allowStudentSelfAccess: input.requestBody.allowStudentSelfAccess,
    allowedEmailDomains: input.normalizeEmailDomains(input.requestBody.allowedEmailDomains),
    dataRetentionDays: input.requestBody.dataRetentionDays,
    defaultTemplateVisibility: input.requestBody.defaultTemplateVisibility,
    legalHoldEnabled: input.requestBody.legalHoldEnabled,
    ...(input.requestBody.legalHoldEnabled && input.requestBody.legalHoldReason
      ? { legalHoldReason: input.requestBody.legalHoldReason.trim() }
      : {}),
    legalHoldUpdatedAt: legalHoldChanged
      ? nowIso
      : input.currentPolicy.legalHoldUpdatedAt,
    legalHoldUpdatedByName: legalHoldChanged
      ? input.actorName
      : input.currentPolicy.legalHoldUpdatedByName,
    requireApprovalBeforeSharing: input.requestBody.requireApprovalBeforeSharing,
    updatedAt: nowIso
  };
}

function workspaceModeUpdatedAuditMetadata(input: {
  mode: WorkerWorkspaceMode;
  previousMode?: WorkerWorkspaceMode;
  tenantId: string;
  tenantName?: string;
}): Record<string, string | null> {
  return {
    mode: input.mode,
    previousMode: input.previousMode ?? null,
    tenantId: input.tenantId,
    tenantName: input.tenantName ?? null,
    toMode: input.mode
  };
}

function organizationUnitUpdatedAuditMetadata(
  organizationUnit: WorkerOrganizationUnitMutationResult
): Record<string, string | null> {
  return {
    parentId: organizationUnit.parentId ?? null,
    status: organizationUnit.status,
    type: organizationUnit.type
  };
}

function organizationUnitCreatedAuditMetadata(
  organizationUnit: WorkerOrganizationUnitMutationResult
): Record<string, number | string | null> {
  return {
    parentId: organizationUnit.parentId ?? null,
    studentLimit: organizationUnit.studentLimit,
    teacherSeatLimit: organizationUnit.teacherSeatLimit,
    type: organizationUnit.type
  };
}

function workerOrganizationUnitExternalKey(now: Date): string {
  return `org_${now.getTime()}_${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
}

export type TenantSettingsWriteModelDependencies<Config> = {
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
  assertTenantPlanCapacity(input: {
    requestBody: WorkerTenantPlanUpdateInput;
    usage: WorkerTenantPlanUsage;
  }): void;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission:
      | "billing.manage"
      | "branding.manage"
      | "implementation.manage"
      | "security.manage"
      | "workspace.manage";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerSessionAuthority>;
  createAuthorizationError(
    status: 400 | 401 | 403 | 404 | 409 | 503,
    code: string
  ): Error;
  launchOperationsPolicyFromRow(row: QueryResultRow | undefined): LaunchOperationsPolicy;
  normalizeEmailDomains(domains: readonly unknown[]): string[];
  optionalWorkspaceModeFromValue(value: unknown): WorkerWorkspaceMode | undefined;
  requiredSessionProof(request: Request): string;
  schoolBrandingFromRow(row: QueryResultRow | undefined): SchoolBranding;
  serviceName: string;
  tenantExportPolicyFromRow(row: QueryResultRow | undefined): WorkerTenantExportPolicy;
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
  tenantPlanForUpdateSql: string;
  tenantPlanFromRow(row: QueryResultRow | undefined): WorkerTenantPlanUpdate;
  tenantPlanUpdatedAuditMetadata(plan: WorkerTenantPlanUpdate): Record<string, string | number | boolean | null>;
  tenantPlanUpdateSql: string;
  tenantPlanUsageFromRow(row: QueryResultRow | undefined): WorkerTenantPlanUsage;
  tenantPlanUsageSql: string;
  tenantSecurityPolicyForUpdateSql: string;
  tenantSecurityPolicyFromRow(row: QueryResultRow | undefined): TenantSecurityPolicy;
  tenantSecurityPolicyUpdatedAuditMetadata(policy: TenantSecurityPolicy): Record<string, string | number | boolean | null>;
  tenantSecurityPolicyUpdateSql: string;
  workerOrganizationUnitForUpdateSql: string;
  workspaceModeFromValue(value: unknown): WorkerWorkspaceMode;
};

export function createTenantSettingsWriteModel<Config>(
  dependencies: TenantSettingsWriteModelDependencies<Config>
): {
  createOrganizationUnitInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerOrganizationUnitUpdateInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerOrganizationUnitMutationResult>;
  updateLaunchOperationsPolicyInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerLaunchOperationsPolicyInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<LaunchOperationsPolicy>;
  updateOrganizationUnitInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerOrganizationUnitUpdateInput;
    requestId: string;
    tenantExternalKey: string;
    unitExternalKey: string;
  }): Promise<WorkerOrganizationUnitMutationResult>;
  updateSchoolBrandingInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerSchoolBrandingInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<SchoolBranding>;
  updateTenantExportPolicyInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerTenantExportPolicyInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerTenantExportPolicy>;
  updateTenantPlanInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerTenantPlanUpdateInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerTenantPlanUpdate>;
  updateTenantSecurityPolicyInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerTenantSecurityPolicyInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<TenantSecurityPolicy>;
  updateWorkspaceModeInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerWorkspaceModeInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerWorkspaceModeMutationResult>;
} {
  async function resolveOrganizationUnitParent(input: {
    client: PostgresClientLike;
    requestBody: WorkerOrganizationUnitUpdateInput;
    tenantUuid: string;
    unitExternalKey: string;
  }): Promise<WorkerOrganizationUnitParent | undefined> {
    if (input.requestBody.type === "district") {
      return undefined;
    }

    if (input.requestBody.parentId) {
      if (input.requestBody.parentId === input.unitExternalKey) {
        throw dependencies.createAuthorizationError(409, "organization_unit_self_parent");
      }

      const parentResult = await input.client.query(organizationUnitParentSql, [
        input.tenantUuid,
        input.requestBody.parentId
      ]);
      const parent = organizationUnitParentFromRow(parentResult.rows[0]);

      if (!parent) {
        throw dependencies.createAuthorizationError(404, "organization_unit_parent_not_found");
      }

      return parent;
    }

    const parentResult = await input.client.query(organizationUnitDefaultParentSql, [
      input.tenantUuid,
      input.unitExternalKey
    ]);

    return organizationUnitParentFromRow(parentResult.rows[0]);
  }

  async function assertOrganizationUnitAdminUsers(input: {
    adminUserIds: string[];
    client: PostgresClientLike;
    tenantUuid: string;
  }): Promise<void> {
    if (input.adminUserIds.length === 0) {
      return;
    }

    const result = await input.client.query(organizationUnitAdminUserCountSql, [
      input.tenantUuid,
      input.adminUserIds
    ]);
    const matchingAdminUsers = usageCount(result.rows[0], "matching_admin_users");

    if (matchingAdminUsers !== input.adminUserIds.length) {
      throw dependencies.createAuthorizationError(404, "organization_unit_admin_user_not_found");
    }
  }

  async function updateTenantPlanInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerTenantPlanUpdateInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerTenantPlanUpdate> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);
    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "tenant_plan_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "tenant_plan_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "billing.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const tenantResult = await client.query(dependencies.tenantPlanForUpdateSql, [
          tenantUuid,
          input.tenantExternalKey
        ]);

        if (tenantResult.rows.length === 0) {
          throw dependencies.createAuthorizationError(404, "tenant_plan_not_found");
        }

        const usageResult = await client.query(dependencies.tenantPlanUsageSql, [tenantUuid]);
        const usage = dependencies.tenantPlanUsageFromRow(usageResult.rows[0]);

        dependencies.assertTenantPlanCapacity({
          requestBody: input.requestBody,
          usage
        });

        const updateResult = await client.query(dependencies.tenantPlanUpdateSql, [
          tenantUuid,
          input.requestBody.plan,
          input.requestBody.billingStatus,
          input.requestBody.billingEmail ?? null,
          input.requestBody.seatLimit,
          input.requestBody.studentLimit,
          input.requestBody.renewalAt,
          input.tenantExternalKey
        ]);

        if (updateResult.rows.length === 0) {
          throw dependencies.createAuthorizationError(404, "tenant_plan_not_found");
        }

        const persistedPlan = dependencies.tenantPlanFromRow(updateResult.rows[0]);

        await dependencies.appendAuditLogEntry({
          action: "billing.plan.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: "tenant-plan",
          entityType: "billing",
          metadata: dependencies.tenantPlanUpdatedAuditMetadata(persistedPlan),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return persistedPlan;
      }
    });
  }

  async function createOrganizationUnitInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerOrganizationUnitUpdateInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerOrganizationUnitMutationResult> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);
    const unitExternalKey = workerOrganizationUnitExternalKey(input.now);
    const unitUuid = await dependencies.tenantExternalKeyToUuid("enterprise_organization_unit", unitExternalKey);
    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "organization_unit_create_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "organization_unit_create_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "workspace.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const duplicateResult = await client.query(organizationUnitDuplicateExternalKeySql, [
          tenantUuid,
          unitExternalKey
        ]);

        if (duplicateResult.rows.length > 0) {
          throw dependencies.createAuthorizationError(409, "organization_unit_external_key_conflict");
        }

        const parent = await resolveOrganizationUnitParent({
          client,
          requestBody: input.requestBody,
          tenantUuid,
          unitExternalKey
        });

        await assertOrganizationUnitAdminUsers({
          adminUserIds: input.requestBody.adminUserIds,
          client,
          tenantUuid
        });

        const insertResult = await client.query(organizationUnitInsertSql, [
          tenantUuid,
          unitUuid,
          parent?.uuid ?? null,
          unitExternalKey,
          input.requestBody.name,
          input.requestBody.type,
          input.requestBody.status,
          input.requestBody.domain ?? null,
          JSON.stringify(input.requestBody.gradeBands),
          JSON.stringify(input.requestBody.adminUserIds),
          input.requestBody.teacherSeatLimit,
          input.requestBody.studentLimit,
          input.now.toISOString()
        ]);
        const organizationUnit = organizationUnitMutationFromRow({
          parentExternalKey: parent?.externalKey,
          row: insertResult.rows[0],
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.appendAuditLogEntry({
          action: "organization_unit.created",
          authority,
          client,
          createdAt: input.now,
          entityId: organizationUnit.id,
          entityType: "organization_unit",
          metadata: organizationUnitCreatedAuditMetadata(organizationUnit),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return organizationUnit;
      }
    });
  }

  async function updateOrganizationUnitInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerOrganizationUnitUpdateInput;
    requestId: string;
    tenantExternalKey: string;
    unitExternalKey: string;
  }): Promise<WorkerOrganizationUnitMutationResult> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);
    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "organization_unit_update_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "organization_unit_update_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "workspace.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const unitResult = await client.query(dependencies.workerOrganizationUnitForUpdateSql, [
          tenantUuid,
          input.unitExternalKey
        ]);
        const existingUnitUuid = nonEmptyString(unitResult.rows[0]?.organization_unit_uuid);

        if (!existingUnitUuid) {
          throw dependencies.createAuthorizationError(404, "organization_unit_not_found");
        }

        const parent = await resolveOrganizationUnitParent({
          client,
          requestBody: input.requestBody,
          tenantUuid,
          unitExternalKey: input.unitExternalKey
        });

        await assertOrganizationUnitAdminUsers({
          adminUserIds: input.requestBody.adminUserIds,
          client,
          tenantUuid
        });

        const usageResult = await client.query(organizationUnitUsageSql, [
          tenantUuid,
          existingUnitUuid
        ]);
        const usage = organizationUnitUsageFromRow(usageResult.rows[0]);

        assertOrganizationUnitCapacity({
          createAuthorizationError: dependencies.createAuthorizationError,
          requestBody: input.requestBody,
          usage
        });

        const updateResult = await client.query(organizationUnitUpdateSql, [
          tenantUuid,
          input.unitExternalKey,
          parent?.uuid ?? null,
          input.requestBody.name,
          input.requestBody.type,
          input.requestBody.status,
          input.requestBody.domain ?? null,
          JSON.stringify(input.requestBody.gradeBands),
          JSON.stringify(input.requestBody.adminUserIds),
          input.requestBody.teacherSeatLimit,
          input.requestBody.studentLimit,
          input.now.toISOString()
        ]);

        if (updateResult.rows.length === 0) {
          throw dependencies.createAuthorizationError(404, "organization_unit_not_found");
        }

        const organizationUnit = organizationUnitMutationFromRow({
          parentExternalKey: parent?.externalKey,
          row: updateResult.rows[0],
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.appendAuditLogEntry({
          action: "organization_unit.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: organizationUnit.id,
          entityType: "organization_unit",
          metadata: organizationUnitUpdatedAuditMetadata(organizationUnit),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return organizationUnit;
      }
    });
  }

  async function updateTenantSecurityPolicyInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerTenantSecurityPolicyInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<TenantSecurityPolicy> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);
    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "tenant_security_policy_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "tenant_security_policy_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "security.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const currentResult = await client.query(dependencies.tenantSecurityPolicyForUpdateSql, [
          tenantUuid,
          input.tenantExternalKey
        ]);

        if (currentResult.rows.length === 0) {
          throw dependencies.createAuthorizationError(404, "tenant_settings_not_found");
        }

        const nextPolicy = buildTenantSecurityPolicyForUpdate({
          actorName: authority.userName,
          currentPolicy: dependencies.tenantSecurityPolicyFromRow(currentResult.rows[0]),
          normalizeEmailDomains: dependencies.normalizeEmailDomains,
          now: input.now,
          requestBody: input.requestBody
        });
        const updateResult = await client.query(dependencies.tenantSecurityPolicyUpdateSql, [
          tenantUuid,
          nextPolicy,
          input.tenantExternalKey
        ]);

        if (updateResult.rows.length === 0) {
          throw dependencies.createAuthorizationError(404, "tenant_settings_not_found");
        }

        const persistedPolicy = dependencies.tenantSecurityPolicyFromRow(updateResult.rows[0]);

        await dependencies.appendAuditLogEntry({
          action: "tenant.security.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: "security-policy",
          entityType: "enterprise",
          metadata: dependencies.tenantSecurityPolicyUpdatedAuditMetadata(persistedPolicy),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return persistedPolicy;
      }
    });
  }

  async function updateSchoolBrandingInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerSchoolBrandingInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<SchoolBranding> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);
    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "branding_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "branding_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "branding.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const updateResult = await client.query(schoolBrandingUpdateSql, [
          tenantUuid,
          input.requestBody,
          input.tenantExternalKey
        ]);

        if (updateResult.rows.length === 0) {
          throw dependencies.createAuthorizationError(404, "tenant_settings_not_found");
        }

        const persistedBranding = dependencies.schoolBrandingFromRow(updateResult.rows[0]);

        await dependencies.appendAuditLogEntry({
          action: "branding.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: "school-branding",
          entityType: "branding",
          metadata: schoolBrandingUpdatedAuditMetadata(persistedBranding),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return persistedBranding;
      }
    });
  }

  async function updateWorkspaceModeInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerWorkspaceModeInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerWorkspaceModeMutationResult> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);
    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "workspace_mode_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "workspace_mode_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "workspace.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const currentUserResult = await client.query(workspaceModeUserForUpdateSql, [
          tenantUuid,
          authority.userExternalKey
        ]);
        const currentUser = currentUserResult.rows[0];

        if (!currentUser) {
          throw dependencies.createAuthorizationError(404, "workspace_user_not_found");
        }

        const currentMetadata = isRecord(currentUser.metadata) ? currentUser.metadata : {};
        const previousMode = dependencies.optionalWorkspaceModeFromValue(currentMetadata.mode);
        const tenantExternalKey = nonEmptyString(currentUser.tenant_external_key);

        if (tenantExternalKey !== input.tenantExternalKey) {
          throw dependencies.createAuthorizationError(403, "workspace_mode_tenant_mismatch");
        }

        const updateResult = await client.query(workspaceModeUserUpdateSql, [
          tenantUuid,
          authority.userExternalKey,
          input.requestBody.mode
        ]);

        if (updateResult.rows.length === 0) {
          throw dependencies.createAuthorizationError(404, "workspace_user_not_found");
        }

        const persistedMetadata = isRecord(updateResult.rows[0]?.metadata)
          ? updateResult.rows[0]!.metadata
          : {};
        const persistedMode = dependencies.workspaceModeFromValue(persistedMetadata.mode);

        await dependencies.appendAuditLogEntry({
          action: "workspace.mode.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: authority.userExternalKey,
          entityType: "workspace",
          metadata: workspaceModeUpdatedAuditMetadata({
            mode: persistedMode,
            previousMode,
            tenantId: input.tenantExternalKey,
            tenantName: nonEmptyString(currentUser.tenant_name)
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return {
          mode: persistedMode,
          ...(previousMode ? { previousMode } : {}),
          tenantId: input.tenantExternalKey,
          userId: authority.userExternalKey
        };
      }
    });
  }

  async function updateTenantExportPolicyInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerTenantExportPolicyInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerTenantExportPolicy> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);
    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "tenant_export_policy_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "tenant_export_policy_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "branding.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const exportPolicy: WorkerTenantExportPolicy = {
          ...input.requestBody,
          updatedAt: input.now.toISOString()
        };
        const updateResult = await client.query(tenantExportPolicyUpdateSql, [
          tenantUuid,
          exportPolicy,
          input.tenantExternalKey
        ]);

        if (updateResult.rows.length === 0) {
          throw dependencies.createAuthorizationError(404, "tenant_settings_not_found");
        }

        const persistedPolicy = dependencies.tenantExportPolicyFromRow(updateResult.rows[0]);

        await dependencies.appendAuditLogEntry({
          action: "export.policy.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: "tenant-export-policy",
          entityType: "export_policy",
          metadata: tenantExportPolicyUpdatedAuditMetadata(persistedPolicy),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return persistedPolicy;
      }
    });
  }

  async function updateLaunchOperationsPolicyInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerLaunchOperationsPolicyInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<LaunchOperationsPolicy> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);
    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "launch_operations_policy_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "launch_operations_policy_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "implementation.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const launchOperationsPolicy: LaunchOperationsPolicy = {
          ...input.requestBody,
          updatedAt: input.now.toISOString()
        };
        const updateResult = await client.query(launchOperationsPolicyUpdateSql, [
          tenantUuid,
          launchOperationsPolicy,
          input.tenantExternalKey
        ]);
        const persistedPolicy = dependencies.launchOperationsPolicyFromRow(updateResult.rows[0]);

        if (updateResult.rows.length === 0) {
          throw dependencies.createAuthorizationError(404, "tenant_settings_not_found");
        }

        await dependencies.appendAuditLogEntry({
          action: "launch.operations_policy.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: "launch-operations-policy",
          entityType: "enterprise",
          metadata: launchOperationsPolicyUpdatedAuditMetadata(persistedPolicy),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return persistedPolicy;
      }
    });
  }

  return {
    createOrganizationUnitInPostgres,
    updateLaunchOperationsPolicyInPostgres,
    updateOrganizationUnitInPostgres,
    updateSchoolBrandingInPostgres,
    updateTenantExportPolicyInPostgres,
    updateTenantPlanInPostgres,
    updateTenantSecurityPolicyInPostgres,
    updateWorkspaceModeInPostgres
  };
}
