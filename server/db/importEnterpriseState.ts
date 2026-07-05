import { createHash } from "crypto";
import path from "path";
import type { PoolClient } from "pg";
import { z } from "zod";
import { migrateToLatest } from "./migrate";
import { closePostgresPool, getPostgresPool, withPostgresTransaction } from "./pool";
import { legacyIdToUuid } from "./legacyIds";
import {
  loadState,
  stateFilePath as repositoryStateFilePath
} from "../enterprise/enterpriseRepositoryKernel";
import {
  enterpriseSnapshotPartitionCoverage,
  readEnterpriseStateFromDisk
} from "../enterprise/enterpriseStatePersistence";
import { mirrorEnterpriseIdentityStateToPostgres } from "../enterprise/enterprisePostgresIdentityWrites";
import { clearEnterprisePostgresMirrorFailures } from "../enterprise/enterprisePostgresMirrorDivergence";
import {
  countOperationalRecords,
  syncEnterpriseOperationalRecordsSnapshotToPostgres
} from "../enterprise/enterprisePostgresOperationalRecords";
import {
  normalizeEnterpriseCreatedAt,
  normalizeEnterpriseTimestamp
} from "../enterprise/enterpriseTemporalValidation";
import { enterpriseJsonForPostgres } from "../enterprise/enterprisePersistenceJson";
import type {
  Assignment,
  AuditLogEntry,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { GeneratedResource } from "../../src/features/resource-generation/types";
import type { EnterpriseStateFile } from "../enterprise/enterpriseStateTypes";

interface ImportCounts {
  accessReviews: number;
  aiGenerationJobs: number;
  assignments: number;
  auditLogEntries: number;
  classrooms: number;
  integrations: number;
  invitations: number;
  mediaAssets: number;
  organizationUnits: number;
  operationalRecords: number;
  policyDecisions: number;
  resources: number;
  sessions: number;
  studentSubmissions: number;
  templates: number;
  tenants: number;
  userRoles: number;
  users: number;
  webhookEvents: number;
}

interface ImportResult {
  counts: ImportCounts;
  stateFilePath: string;
  tenantExternalKey: string;
  tenantId: string;
}

type JsonObject = Record<string, unknown>;
type SnapshotImportSoftDeleteTable =
  | "enterprise_assignments"
  | "enterprise_integrations"
  | "enterprise_resources"
  | "enterprise_resource_templates"
  | "enterprise_student_submissions";

export interface SnapshotImportActiveDatabaseIds {
  assignments: string[];
  integrations: string[];
  resources: string[];
  studentSubmissions: string[];
  templates: string[];
}

const defaultStateFilePath = repositoryStateFilePath;
const enterpriseImportRoleSchema = z.enum([
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
]);
const enterpriseImportObject = <Shape extends z.ZodRawShape>(shape: Shape) =>
  z.object(shape).strict();
const enterpriseImportTenantScopedMetadataSchema = z.object({
  tenantId: z.string().trim().min(1).optional()
}).passthrough();
const enterpriseImportUserSchema = enterpriseImportObject({
  id: z.string().trim().min(1).max(160),
  tenantId: z.string().trim().min(1).max(160).optional(),
  name: z.string().trim().min(1).max(160),
  email: z.string().trim().email().max(160).optional(),
  mode: z.enum(["teacher", "student", "school", "creator"]).optional(),
  roles: z.array(enterpriseImportRoleSchema).min(1).max(6)
});
const enterpriseImportTeacherSchema = enterpriseImportObject({
  id: z.string().trim().min(1).max(160),
  tenantId: z.string().trim().min(1).max(160).optional(),
  name: z.string().trim().min(1).max(160),
  email: z.string().trim().email().max(160),
  organizationUnitId: z.string().trim().min(1).max(160).optional(),
  roles: z.array(enterpriseImportRoleSchema).min(1).max(6),
  status: z.enum(["active", "invited", "suspended", "deprovisioned"]),
  resourcesCreated: z.number().int().min(0),
  lastActiveAt: z.string().datetime(),
  deprovisionedAt: z.string().datetime().optional(),
  deprovisionedByName: z.string().trim().min(1).max(160).optional(),
  deprovisionReason: z.string().trim().min(1).max(500).optional()
});
const enterpriseImportStudentSchema = enterpriseImportObject({
  id: z.string().trim().min(1).max(160),
  tenantId: z.string().trim().min(1).max(160).optional(),
  name: z.string().trim().min(1).max(160),
  gradeLevel: z.string().trim().min(1).max(80),
  classroomId: z.string().trim().min(1).max(160),
  organizationUnitId: z.string().trim().min(1).max(160).optional(),
  status: z.enum(["active", "suspended", "deprovisioned"]),
  activeAssignments: z.number().int().min(0),
  deprovisionedAt: z.string().datetime().optional(),
  deprovisionedByName: z.string().trim().min(1).max(160).optional(),
  deprovisionReason: z.string().trim().min(1).max(500).optional()
});
const enterpriseImportSessionSchema = enterpriseImportObject({
  id: z.string().trim().min(1).max(160),
  tenantId: z.string().trim().min(1).max(160).optional(),
  userId: z.string().trim().min(1).max(160),
  userName: z.string().trim().min(1).max(160),
  userEmail: z.string().trim().email().max(160).optional(),
  roles: z.array(enterpriseImportRoleSchema).min(1).max(6),
  deviceName: z.string().trim().min(1).max(120),
  deviceTrustLevel: z.enum(["managed", "trusted", "untrusted"]).optional(),
  deviceTrustAttestedAt: z.string().datetime().optional(),
  ipAddress: z.string().trim().min(1).max(80),
  status: z.enum(["active", "revoked", "expired"]),
  createdAt: z.string().datetime(),
  lastSeenAt: z.string().datetime(),
  reauthRequiredAt: z.string().datetime().optional(),
  expiresAt: z.string().datetime(),
  revokedAt: z.string().datetime().optional()
});
const enterpriseImportOrganizationUnitSchema = z.object({
  id: z.string().trim().min(1).max(160),
  tenantId: z.string().trim().min(1).max(160).optional(),
  name: z.string().trim().min(1).max(160),
  type: z.enum(["district", "school", "department"]),
  status: z.enum(["implementation", "active", "paused", "archived"])
}).passthrough();
const enterpriseImportAuditEntrySchema = z.object({
  id: z.string().trim().min(1).max(200),
  tenantId: z.string().trim().min(1).max(160).optional(),
  actorId: z.string().trim().min(1).max(160),
  actorName: z.string().trim().min(1).max(160),
  action: z.string().trim().min(1).max(160),
  entityType: z.string().trim().min(1).max(120),
  createdAt: z.string().datetime()
}).passthrough();
const enterpriseStateImportBoundarySchema = enterpriseImportObject({
  schemaVersion: z.literal(1),
  updatedAt: z.string().datetime(),
  snapshot: z.object({
    tenant: z.object({
      id: z.string().trim().min(1).max(160),
      name: z.string().trim().min(1).max(200),
      status: z.enum(["implementation", "active", "suspended"]),
      plan: z.enum(["pilot", "school", "district", "enterprise"]),
      billingStatus: z.enum(["trialing", "active", "past_due", "paused"])
    }).passthrough(),
    user: enterpriseImportUserSchema,
    organizationUnits: z.array(enterpriseImportOrganizationUnitSchema),
    teachers: z.array(enterpriseImportTeacherSchema),
    students: z.array(enterpriseImportStudentSchema),
    sessions: z.array(enterpriseImportSessionSchema),
    assignments: z.array(enterpriseImportTenantScopedMetadataSchema),
    studentSubmissions: z.array(enterpriseImportTenantScopedMetadataSchema),
    policyDecisions: z.array(enterpriseImportTenantScopedMetadataSchema)
  }).passthrough(),
  auditLog: z.array(enterpriseImportAuditEntrySchema)
});

function emptyCounts(): ImportCounts {
  return {
    accessReviews: 0,
    aiGenerationJobs: 0,
    assignments: 0,
    auditLogEntries: 0,
    classrooms: 0,
    integrations: 0,
    invitations: 0,
    mediaAssets: 0,
    organizationUnits: 0,
    operationalRecords: 0,
    policyDecisions: 0,
    resources: 0,
    sessions: 0,
    studentSubmissions: 0,
    templates: 0,
    tenants: 0,
    userRoles: 0,
    users: 0,
    webhookEvents: 0
  };
}

function emitImportProgress(event: string, details: Record<string, unknown>): void {
  if (process.env.ENTERPRISE_STATE_IMPORT_PROGRESS !== "true") {
    return;
  }

  console.log(
    JSON.stringify({
      ...details,
      event,
      generatedAt: new Date().toISOString()
    })
  );
}

async function runImportStep<T>(name: string, callback: () => Promise<T>): Promise<T> {
  const startedAt = Date.now();

  emitImportProgress("enterprise-state-import-step-start", { name });

  try {
    const result = await callback();
    emitImportProgress("enterprise-state-import-step-result", {
      durationMs: Date.now() - startedAt,
      name,
      status: "passed"
    });
    return result;
  } catch (error) {
    emitImportProgress("enterprise-state-import-step-result", {
      durationMs: Date.now() - startedAt,
      error: error instanceof Error ? error.message : String(error),
      name,
      status: "failed"
    });
    throw error;
  }
}

export function enterpriseImportJsonForPostgres(value: unknown): JsonObject | unknown[] {
  return enterpriseJsonForPostgres(value);
}

function json(value: unknown): JsonObject | unknown[] {
  return enterpriseImportJsonForPostgres(value);
}

function timestamp(value: unknown, fallback = new Date().toISOString()): string {
  return normalizeEnterpriseTimestamp(value, {
    allowFuture: true,
    fallback,
    fieldName: "import.timestamp"
  });
}

function createdTimestamp(value: unknown, fieldName: string): string {
  return normalizeEnterpriseCreatedAt(value, {
    fallback: new Date().toISOString(),
    fieldName
  });
}

function hasImportTimestamp(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "";
}

function assertImportCreatedTimestamp(value: unknown, fieldName: string): string {
  return normalizeEnterpriseCreatedAt(value, {
    fieldName
  });
}

function assertImportTimestamp(
  value: unknown,
  options: {
    allowFuture?: boolean;
    fieldName: string;
    min?: string;
    minFieldName?: string;
  }
): string {
  return normalizeEnterpriseTimestamp(value, {
    allowFuture: options.allowFuture ?? false,
    fieldName: options.fieldName,
    min: options.min,
    minFieldName: options.minFieldName
  });
}

function assertOptionalImportCreatedTimestamp(
  record: JsonObject,
  field: string,
  fieldName: string
): string | undefined {
  if (!hasImportTimestamp(record[field])) {
    return undefined;
  }

  return assertImportCreatedTimestamp(record[field], fieldName);
}

function assertOptionalImportTimestamp(
  record: JsonObject,
  field: string,
  options: {
    allowFuture?: boolean;
    fieldName: string;
    min?: string;
    minFieldName?: string;
  }
): string | undefined {
  if (!hasImportTimestamp(record[field])) {
    return undefined;
  }

  return assertImportTimestamp(record[field], options);
}

async function readStateForImport(stateFilePath: string) {
  if (path.resolve(stateFilePath) === path.resolve(repositoryStateFilePath)) {
    return loadState({ bypassCache: true });
  }

  return (await readEnterpriseStateFromDisk(stateFilePath)).state;
}

export function validateEnterpriseStateImportInput(state: EnterpriseStateFile): EnterpriseStateFile {
  const parsed = enterpriseStateImportBoundarySchema.safeParse(state);

  if (!parsed.success) {
    throw new Error(`Enterprise state import input is invalid: ${formatBoundaryIssues(parsed.error)}`);
  }

  const coverage = enterpriseSnapshotPartitionCoverage(state.snapshot);
  const coverageIssues = [
    coverage.missingFields.length ? `missing fields: ${coverage.missingFields.join(", ")}` : "",
    coverage.unexpectedFields.length
      ? `unexpected fields: ${coverage.unexpectedFields.join(", ")}`
      : ""
  ].filter(Boolean);

  if (coverageIssues.length) {
    throw new Error(`Enterprise state import snapshot coverage is invalid: ${coverageIssues.join("; ")}.`);
  }

  assertImportTenantScope(state);
  assertImportTemporalIntegrity(state);
  return state;
}

function assertImportTemporalIntegrity(state: EnterpriseStateFile): void {
  const issues: string[] = [];
  const capture = (validate: () => void) => {
    try {
      validate();
    } catch (error) {
      issues.push(error instanceof Error ? error.message : String(error));
    }
  };

  capture(() => {
    assertImportCreatedTimestamp(state.updatedAt, "state.updatedAt");
  });

  state.snapshot.organizationUnits.forEach((unit, index) => {
    const record = unit as unknown as JsonObject;
    let createdAt: string | undefined;

    capture(() => {
      createdAt = assertOptionalImportCreatedTimestamp(
        record,
        "createdAt",
        `snapshot.organizationUnits.${index}.createdAt`
      );
    });
    capture(() => {
      assertOptionalImportTimestamp(record, "updatedAt", {
        fieldName: `snapshot.organizationUnits.${index}.updatedAt`,
        min: createdAt,
        minFieldName: createdAt
          ? `snapshot.organizationUnits.${index}.createdAt`
          : undefined
      });
    });
  });

  state.snapshot.sessions.forEach((session, index) => {
    let createdAt = "";

    capture(() => {
      createdAt = assertImportCreatedTimestamp(
        session.createdAt,
        `snapshot.sessions.${index}.createdAt`
      );
    });
    capture(() => {
      assertImportTimestamp(session.lastSeenAt, {
        fieldName: `snapshot.sessions.${index}.lastSeenAt`,
        min: createdAt,
        minFieldName: `snapshot.sessions.${index}.createdAt`
      });
    });
    capture(() => {
      assertImportTimestamp(session.expiresAt, {
        allowFuture: true,
        fieldName: `snapshot.sessions.${index}.expiresAt`,
        min: createdAt,
        minFieldName: `snapshot.sessions.${index}.createdAt`
      });
    });
    capture(() => {
      assertOptionalImportTimestamp(session as unknown as JsonObject, "revokedAt", {
        fieldName: `snapshot.sessions.${index}.revokedAt`,
        min: createdAt,
        minFieldName: `snapshot.sessions.${index}.createdAt`
      });
    });
  });

  collectResources(state.snapshot).forEach(({ resource }, index) => {
    capture(() => {
      assertImportCreatedTimestamp(resource.createdAt, `snapshot.resources.${index}.createdAt`);
    });
  });

  state.snapshot.templates.forEach((template, index) => {
    const record = template as unknown as JsonObject;

    capture(() => {
      assertOptionalImportCreatedTimestamp(record, "createdAt", `snapshot.templates.${index}.createdAt`);
    });
    capture(() => {
      assertOptionalImportTimestamp(record, "versionCreatedAt", {
        fieldName: `snapshot.templates.${index}.versionCreatedAt`
      });
    });
  });

  state.snapshot.aiSafetyEvaluations.forEach((evaluation, index) => {
    capture(() => {
      assertImportCreatedTimestamp(
        evaluation.checkedAt,
        `snapshot.aiSafetyEvaluations.${index}.checkedAt`
      );
    });
  });

  (state.snapshot.policyDecisions ?? []).forEach((decision, index) => {
    capture(() => {
      assertImportCreatedTimestamp(
        decision.createdAt,
        `snapshot.policyDecisions.${index}.createdAt`
      );
    });
  });

  state.auditLog.forEach((entry, index) => {
    capture(() => {
      assertImportCreatedTimestamp(entry.createdAt, `auditLog.${index}.createdAt`);
    });
  });

  if (issues.length) {
    throw new Error(
      `Enterprise state import temporal integrity is invalid: ${issues.slice(0, 5).join("; ")}.`
    );
  }
}

function assertImportTenantScope(state: EnterpriseStateFile): void {
  const tenantId = state.snapshot.tenant.id;
  const mismatches = [
    state.snapshot.user.tenantId && state.snapshot.user.tenantId !== tenantId
      ? "snapshot.user.tenantId"
      : "",
    ...state.snapshot.organizationUnits.map((unit, index) =>
      unit.tenantId && unit.tenantId !== tenantId
        ? `snapshot.organizationUnits.${index}.tenantId`
        : ""
    ),
    ...state.snapshot.teachers.map((teacher, index) =>
      teacher.tenantId && teacher.tenantId !== tenantId
        ? `snapshot.teachers.${index}.tenantId`
        : ""
    ),
    ...state.snapshot.students.map((student, index) =>
      student.tenantId && student.tenantId !== tenantId
        ? `snapshot.students.${index}.tenantId`
        : ""
    ),
    ...state.snapshot.sessions.map((session, index) =>
      session.tenantId && session.tenantId !== tenantId
        ? `snapshot.sessions.${index}.tenantId`
        : ""
    ),
    ...state.auditLog.map((entry, index) =>
      entry.tenantId && entry.tenantId !== tenantId ? `auditLog.${index}.tenantId` : ""
    )
  ].filter(Boolean);

  if (mismatches.length) {
    throw new Error(
      `Enterprise state import tenant scope is invalid: ${mismatches.slice(0, 5).join(", ")}.`
    );
  }
}

function formatBoundaryIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 5)
    .map((issue) => {
      const path = issue.path.length ? issue.path.join(".") : "input";
      return `${path}: ${issue.message}`;
    })
    .join("; ");
}

function policyDecisionSeverity(decision: unknown): "info" | "warning" | "critical" {
  if (decision && typeof decision === "object" && "severity" in decision) {
    const severity = (decision as { severity?: unknown }).severity;

    if (severity === "info" || severity === "warning" || severity === "critical") {
      return severity;
    }
  }

  if (
    decision &&
    typeof decision === "object" &&
    "effect" in decision &&
    (decision as { effect?: unknown }).effect === "block"
  ) {
    return "critical";
  }

  return "info";
}

function hashAuditEntry(entry: AuditLogEntry): string {
  return (
    entry.hash ||
    createHash("sha256")
      .update(
        JSON.stringify({
          action: entry.action,
          actorId: entry.actorId,
          createdAt: entry.createdAt,
          entityId: entry.entityId,
          entityType: entry.entityType,
          metadata: entry.metadata,
          previousHash: entry.previousHash,
          requestId: entry.requestId
        })
      )
      .digest("hex")
  );
}

function userUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_user", legacyId);
}

function tenantUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_tenant", legacyId);
}

function orgUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_organization_unit", legacyId);
}

function resourceUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_resource", legacyId);
}

function templateUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_resource_template", legacyId);
}

function assignmentResourceLegacyId(assignment: Assignment): string {
  return assignment.resource?.id ?? `assignment_resource_${assignment.id}`;
}

function placeholderResourceCreatedAt(
  assignment: Assignment,
  snapshot: EnterpriseSnapshot
): string {
  const assignmentTimestamps = assignment as Assignment & {
    createdAt?: string;
  };

  return (
    assignmentTimestamps.createdAt ??
    assignment.deliveredAt ??
    assignment.closedAt ??
    assignment.lastReminderAt ??
    snapshot.tenant.contractStartAt
  );
}

function placeholderResourceForAssignment(
  assignment: Assignment,
  snapshot: EnterpriseSnapshot
): GeneratedResource {
  if (assignment.resource) {
    return assignment.resource;
  }

  const classroom = snapshot.classrooms.find((item) => item.id === assignment.classroomId);
  const gradeLevel = classroom?.gradeLevel ?? "unassigned";

  return {
    id: assignmentResourceLegacyId(assignment),
    title: assignment.title,
    gradeLevel,
    subject: "general",
    resourceType: assignment.resourceType,
    sections: [],
    createdAt: placeholderResourceCreatedAt(assignment, snapshot),
    input: {
      colorMode: "color",
      detailLevel: "standard",
      difficulty: "medium",
      gradeLevel,
      includeAnswerKey: false,
      questionCount: 0,
      resourceType: assignment.resourceType,
      subject: "general",
      topic: assignment.title,
      visualStyle: "clean"
    }
  };
}

function assignmentUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_assignment", legacyId);
}

function auditUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_audit_log", legacyId);
}

async function importTenant(
  client: PoolClient,
  snapshot: EnterpriseSnapshot,
  counts: ImportCounts
): Promise<string> {
  const tenant = snapshot.tenant;
  const tenantId = tenantUuid(tenant.id);

  await client.query(
    `
      INSERT INTO enterprise_tenants (
        id, external_key, name, status, plan, billing_status, region, settings,
        created_at, updated_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      ON CONFLICT (external_key) DO UPDATE SET
        name = EXCLUDED.name,
        status = EXCLUDED.status,
        plan = EXCLUDED.plan,
        billing_status = EXCLUDED.billing_status,
        region = EXCLUDED.region,
        settings = EXCLUDED.settings,
        updated_at = EXCLUDED.updated_at
    `,
    [
      tenantId,
      tenant.id,
      tenant.name,
      tenant.status,
      tenant.plan,
      tenant.billingStatus,
      tenant.dataRegion || "global",
      json({
        billingEmail: tenant.billingEmail,
        branding: snapshot.branding,
        contractStartAt: tenant.contractStartAt,
        exportPolicy: snapshot.exportPolicy,
        externalCustomerId: tenant.externalCustomerId,
        launchOperationsPolicy: snapshot.launchOperationsPolicy,
        legalName: tenant.legalName,
        primaryDomain: tenant.primaryDomain,
        renewalAt: tenant.renewalAt,
        securityPolicy: snapshot.securityPolicy,
        seatLimit: tenant.seatLimit,
        sso: snapshot.sso,
        studentLimit: tenant.studentLimit
      }),
      tenant.contractStartAt,
      new Date().toISOString()
    ]
  );
  counts.tenants += 1;
  return tenantId;
}

async function importOrganizationUnits(
  client: PoolClient,
  snapshot: EnterpriseSnapshot,
  tenantId: string,
  counts: ImportCounts
): Promise<void> {
  const unitIds = new Set(snapshot.organizationUnits.map((unit) => unit.id));

  for (const unit of snapshot.organizationUnits) {
    await client.query(
      `
        INSERT INTO enterprise_organization_units (
          id, tenant_id, parent_id, external_key, name, type, status, domain,
          grade_bands, settings, created_at, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          type = EXCLUDED.type,
          status = EXCLUDED.status,
          domain = EXCLUDED.domain,
          grade_bands = EXCLUDED.grade_bands,
          settings = EXCLUDED.settings,
          updated_at = EXCLUDED.updated_at
      `,
      [
        orgUuid(unit.id),
        tenantId,
        null,
        unit.id,
        unit.name,
        unit.type,
        unit.status,
        unit.domain ?? null,
        JSON.stringify(unit.gradeBands ?? []),
        json({
          adminUserIds: unit.adminUserIds,
          studentLimit: unit.studentLimit,
          teacherSeatLimit: unit.teacherSeatLimit
        }),
        timestamp(unit.createdAt),
        timestamp(unit.updatedAt, unit.createdAt)
      ]
    );
    counts.organizationUnits += 1;
  }

  for (const unit of snapshot.organizationUnits) {
    if (!unit.parentId || !unitIds.has(unit.parentId)) {
      continue;
    }

    await client.query(
      `
        UPDATE enterprise_organization_units
        SET parent_id = $3, updated_at = now()
        WHERE id = $1 AND tenant_id = $2
      `,
      [orgUuid(unit.id), tenantId, orgUuid(unit.parentId)]
    );
  }
}

interface SnapshotUserImportRow {
  email?: string;
  id: string;
  metadata?: JsonObject;
  name: string;
  organizationUnitId?: string;
  roles: string[];
  status: string;
  tenantId: string;
  userType: "staff" | "student" | "service";
}

async function upsertUsers(
  client: PoolClient,
  inputs: SnapshotUserImportRow[],
  counts: ImportCounts
): Promise<void> {
  if (!inputs.length) {
    return;
  }

  const userValues: unknown[] = [];
  const userPlaceholders = inputs.map((input) => {
    const offset = userValues.length;

    userValues.push(
      userUuid(input.id),
      input.tenantId,
      input.organizationUnitId ? orgUuid(input.organizationUnitId) : null,
      input.id,
      input.email ?? null,
      input.name,
      input.userType,
      input.status,
      json(input.metadata ?? {})
    );

    return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7}, $${offset + 8}, $${offset + 9}, now(), now())`;
  });

  await client.query(
    `
      INSERT INTO enterprise_users (
        id, tenant_id, organization_unit_id, external_key, email, name,
        user_type, status, metadata, created_at, updated_at
      )
      VALUES ${userPlaceholders.join(",\n")}
      ON CONFLICT (id) DO UPDATE SET
        organization_unit_id = EXCLUDED.organization_unit_id,
        email = EXCLUDED.email,
        name = EXCLUDED.name,
        user_type = EXCLUDED.user_type,
        status = EXCLUDED.status,
        metadata = EXCLUDED.metadata,
        updated_at = now()
    `,
    userValues
  );
  counts.users += inputs.length;

  const roleRows = inputs.flatMap((input) =>
    input.roles.map((role) => ({
      role,
      tenantId: input.tenantId,
      userId: userUuid(input.id)
    }))
  );

  if (!roleRows.length) {
    return;
  }

  const roleValues: unknown[] = [];
  const rolePlaceholders = roleRows.map((row) => {
    const offset = roleValues.length;

    roleValues.push(row.tenantId, row.userId, row.role);

    return `($${offset + 1}, $${offset + 2}, $${offset + 3})`;
  });

  await client.query(
    `
      INSERT INTO enterprise_user_roles (tenant_id, user_id, role)
      VALUES ${rolePlaceholders.join(",\n")}
      ON CONFLICT (tenant_id, user_id, role) DO NOTHING
    `,
    roleValues
  );
  counts.userRoles += roleRows.length;
}

async function importUsers(
  client: PoolClient,
  snapshot: EnterpriseSnapshot,
  tenantId: string,
  counts: ImportCounts
): Promise<void> {
  const claimedEmails = new Map<string, string>();
  const claimEmail = (email: string | undefined, userId: string) => {
    if (!email) {
      return undefined;
    }

    const normalized = email.toLowerCase();
    const ownerId = claimedEmails.get(normalized);

    if (ownerId && ownerId !== userId) {
      return ownerId;
    }

    claimedEmails.set(normalized, userId);
    return undefined;
  };

  claimEmail(snapshot.user.email, snapshot.user.id);

  const users: SnapshotUserImportRow[] = [
    {
      email: snapshot.user.email,
      id: snapshot.user.id,
      metadata: {
        mode: snapshot.user.mode,
        source: "snapshot.user"
      },
      name: snapshot.user.name,
      roles: snapshot.user.roles,
      status: "active",
      tenantId,
      userType: "staff"
    }
  ];

  for (const teacher of snapshot.teachers) {
    const duplicateEmailOwnerId = claimEmail(teacher.email, teacher.id);

    users.push({
      email: duplicateEmailOwnerId ? undefined : teacher.email,
      id: teacher.id,
      metadata: {
        duplicateEmailOwnerId,
        lastActiveAt: teacher.lastActiveAt,
        originalEmail: duplicateEmailOwnerId ? teacher.email : undefined,
        resourcesCreated: teacher.resourcesCreated,
        source: "snapshot.teachers"
      },
      name: teacher.name,
      organizationUnitId: teacher.organizationUnitId,
      roles: teacher.roles,
      status: teacher.status,
      tenantId,
      userType: "staff"
    });
  }

  for (const student of snapshot.students) {
    users.push({
      id: student.id,
      metadata: {
        activeAssignments: student.activeAssignments,
        classroomId: student.classroomId,
        gradeLevel: student.gradeLevel,
        source: "snapshot.students"
      },
      name: student.name,
      organizationUnitId: student.organizationUnitId,
      roles: ["student"],
      status: student.status,
      tenantId,
      userType: "student"
    });
  }

  await upsertUsers(client, users, counts);
}

async function importSessions(
  client: PoolClient,
  snapshot: EnterpriseSnapshot,
  tenantId: string,
  counts: ImportCounts
): Promise<void> {
  for (const session of snapshot.sessions) {
    await client.query(
      `
        INSERT INTO enterprise_sessions (
          id, tenant_id, user_id, external_key, status, device_name, ip_address, user_agent,
          created_at, last_seen_at, expires_at, revoked_at, token_hash, metadata
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7::inet, $8, $9, $10, $11, $12, $13, $14)
        ON CONFLICT (id) DO UPDATE SET
          external_key = EXCLUDED.external_key,
          status = EXCLUDED.status,
          device_name = EXCLUDED.device_name,
          ip_address = EXCLUDED.ip_address,
          user_agent = EXCLUDED.user_agent,
          last_seen_at = EXCLUDED.last_seen_at,
          expires_at = EXCLUDED.expires_at,
          revoked_at = EXCLUDED.revoked_at,
          token_hash = COALESCE(EXCLUDED.token_hash, enterprise_sessions.token_hash),
          metadata = EXCLUDED.metadata
      `,
      [
        legacyIdToUuid("enterprise_session", session.id),
        tenantId,
        userUuid(session.userId),
        session.id,
        session.status,
        session.deviceName,
        session.ipAddress || null,
        null,
        timestamp(session.createdAt),
        timestamp(session.lastSeenAt, session.createdAt),
        timestamp(session.expiresAt),
        session.revokedAt ?? null,
        null,
        json({
          legacyId: session.id,
          roles: session.roles,
          sessionTokenHashSource: "preserved_or_unavailable",
          userEmail: session.userEmail,
          userName: session.userName
        })
      ]
    );
    counts.sessions += 1;
  }
}

function collectResources(snapshot: EnterpriseSnapshot) {
  const resources = new Map<
    string,
    { resource: GeneratedResource; source: string; ownerId?: string }
  >();

  for (const assignment of snapshot.assignments) {
    const resource = placeholderResourceForAssignment(assignment, snapshot);
    resources.set(resource.id, {
      ownerId: snapshot.user.id,
      resource,
      source: `assignment:${assignment.id}`
    });
  }

  for (const approval of snapshot.approvals) {
    if (approval.resource?.id && !resources.has(approval.resource.id)) {
      resources.set(approval.resource.id, {
        ownerId: approval.requesterId,
        resource: approval.resource,
        source: `approval:${approval.id}`
      });
    }
  }

  for (const template of snapshot.templates) {
    if (template.resource?.id && !resources.has(template.resource.id)) {
      resources.set(template.resource.id, {
        ownerId: snapshot.user.id,
        resource: template.resource,
        source: `template:${template.id}`
      });
    }
  }

  return Array.from(resources.values());
}

export function collectSnapshotImportActiveDatabaseIds(
  snapshot: EnterpriseSnapshot
): SnapshotImportActiveDatabaseIds {
  return {
    assignments: snapshot.assignments.map((assignment) => assignmentUuid(assignment.id)),
    integrations: snapshot.integrations.map((integration) =>
      legacyIdToUuid("enterprise_integration", integration.id)
    ),
    resources: collectResources(snapshot).map(({ resource }) => resourceUuid(resource.id)),
    studentSubmissions: snapshot.studentSubmissions.map((submission) =>
      legacyIdToUuid("enterprise_student_submission", submission.id)
    ),
    templates: snapshot.templates.map((template) => templateUuid(template.id))
  };
}

async function softDeleteRowsMissingFromFullSnapshotImport(
  client: PoolClient,
  input: {
    databaseIds: string[];
    tableName: SnapshotImportSoftDeleteTable;
    tenantId: string;
  }
): Promise<void> {
  const databaseIdsFilter = input.databaseIds.length > 0
    ? "AND NOT (id = ANY($2::uuid[]))"
    : "";
  const values = input.databaseIds.length > 0
    ? [input.tenantId, input.databaseIds]
    : [input.tenantId];

  await client.query(
    `
      UPDATE ${input.tableName}
      SET deleted_at = now(), updated_at = now()
      WHERE tenant_id = $1
        AND deleted_at IS NULL
        ${databaseIdsFilter}
    `,
    values
  );
}

export async function pruneRowsMissingFromFullSnapshotImport(
  client: PoolClient,
  snapshot: EnterpriseSnapshot,
  tenantId: string
): Promise<void> {
  const activeIds = collectSnapshotImportActiveDatabaseIds(snapshot);

  await softDeleteRowsMissingFromFullSnapshotImport(client, {
    databaseIds: activeIds.assignments,
    tableName: "enterprise_assignments",
    tenantId
  });
  await softDeleteRowsMissingFromFullSnapshotImport(client, {
    databaseIds: activeIds.studentSubmissions,
    tableName: "enterprise_student_submissions",
    tenantId
  });
  await softDeleteRowsMissingFromFullSnapshotImport(client, {
    databaseIds: activeIds.templates,
    tableName: "enterprise_resource_templates",
    tenantId
  });
  await softDeleteRowsMissingFromFullSnapshotImport(client, {
    databaseIds: activeIds.resources,
    tableName: "enterprise_resources",
    tenantId
  });
  await softDeleteRowsMissingFromFullSnapshotImport(client, {
    databaseIds: activeIds.integrations,
    tableName: "enterprise_integrations",
    tenantId
  });
}

async function importResources(
  client: PoolClient,
  snapshot: EnterpriseSnapshot,
  tenantId: string,
  counts: ImportCounts
): Promise<void> {
  for (const { ownerId, resource, source } of collectResources(snapshot)) {
    await client.query(
      `
        INSERT INTO enterprise_resources (
          id, tenant_id, external_key, created_by_user_id, title, resource_type, subject,
          grade_level, status, input, content, governance, created_at, updated_at, deleted_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ready', $9, $10, $11, $12, $12, NULL)
        ON CONFLICT (id) DO UPDATE SET
          external_key = EXCLUDED.external_key,
          title = EXCLUDED.title,
          resource_type = EXCLUDED.resource_type,
          subject = EXCLUDED.subject,
          grade_level = EXCLUDED.grade_level,
          input = EXCLUDED.input,
          content = EXCLUDED.content,
          governance = EXCLUDED.governance,
          updated_at = EXCLUDED.updated_at,
          deleted_at = NULL
      `,
      [
        resourceUuid(resource.id),
        tenantId,
        resource.id,
        ownerId ? userUuid(ownerId) : null,
        resource.title,
        String(resource.input?.resourceType ?? resource.resourceType ?? "resource").toLowerCase(),
        String(resource.input?.subject ?? resource.subject ?? "general").toLowerCase(),
        resource.gradeLevel,
        json(resource.input ?? {}),
        json({
          ...resource,
          source
        }),
        json(resource.governance ?? {}),
        createdTimestamp(resource.createdAt, "resource.createdAt")
      ]
    );
    counts.resources += 1;
  }
}

async function importTemplates(
  client: PoolClient,
  snapshot: EnterpriseSnapshot,
  tenantId: string,
  counts: ImportCounts
): Promise<void> {
  for (const template of snapshot.templates) {
    await client.query(
      `
        INSERT INTO enterprise_resource_templates (
          id, tenant_id, external_key, owner_user_id, name, visibility, lifecycle_status,
          current_version, template, governance, created_at, updated_at, deleted_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11, NULL)
        ON CONFLICT (id) DO UPDATE SET
          external_key = EXCLUDED.external_key,
          name = EXCLUDED.name,
          visibility = EXCLUDED.visibility,
          lifecycle_status = EXCLUDED.lifecycle_status,
          current_version = EXCLUDED.current_version,
          template = EXCLUDED.template,
          governance = EXCLUDED.governance,
          updated_at = EXCLUDED.updated_at,
          deleted_at = NULL
      `,
      [
        templateUuid(template.id),
        tenantId,
        template.id,
        userUuid(snapshot.user.id),
        template.title,
        template.visibility,
        template.lifecycleStatus ?? (template.approved ? "published" : "needs_review"),
        template.version ?? 1,
        json(template),
        json({
          governanceStatus: template.governanceStatus,
          sourceApprovalId: template.sourceApprovalId,
          tags: template.tags
        }),
        timestamp(template.createdAt)
      ]
    );
    counts.templates += 1;
  }
}

async function importAssignments(
  client: PoolClient,
  snapshot: EnterpriseSnapshot,
  tenantId: string,
  counts: ImportCounts
): Promise<void> {
  for (const assignment of snapshot.assignments) {
    await client.query(
      `
        INSERT INTO enterprise_assignments (
          id, tenant_id, external_key, resource_id, created_by_user_id, organization_unit_id,
          title, status, delivery_status, due_at, settings, created_at, updated_at, deleted_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now(), now(), NULL)
        ON CONFLICT (id) DO UPDATE SET
          external_key = EXCLUDED.external_key,
          resource_id = EXCLUDED.resource_id,
          organization_unit_id = EXCLUDED.organization_unit_id,
          title = EXCLUDED.title,
          status = EXCLUDED.status,
          delivery_status = EXCLUDED.delivery_status,
          due_at = EXCLUDED.due_at,
          settings = EXCLUDED.settings,
          updated_at = now(),
          deleted_at = NULL
      `,
      [
        assignmentUuid(assignment.id),
        tenantId,
        assignment.id,
        resourceUuid(assignmentResourceLegacyId(assignment)),
        userUuid(snapshot.user.id),
        assignment.organizationUnitId ? orgUuid(assignment.organizationUnitId) : null,
        assignment.title,
        assignment.status,
        assignment.deliveryStatus,
        assignment.dueAt,
        json({
          approvalId: assignment.approvalId,
          approvalStatus: assignment.approvalStatus,
          classroomId: assignment.classroomId,
          deliveryReadiness: assignment.deliveryReadiness,
          lms: {
            integrationId: assignment.lmsIntegrationId,
            name: assignment.lmsName,
            status: assignment.lmsSyncStatus,
            syncedAt: assignment.lmsSyncedAt
          },
          legacyAssignment: assignment,
          policyDecisionId: assignment.policyDecisionId,
          rubric: assignment.rubric,
          standardIds: assignment.standardIds,
          studentCompletionRate: assignment.studentCompletionRate,
          studentVisible: assignment.studentVisible
        })
      ]
    );
    counts.assignments += 1;
  }
}

async function importStudentSubmissions(
  client: PoolClient,
  snapshot: EnterpriseSnapshot,
  tenantId: string,
  counts: ImportCounts
): Promise<void> {
  for (const submission of snapshot.studentSubmissions) {
    await client.query(
      `
        INSERT INTO enterprise_student_submissions (
          id, tenant_id, external_key, assignment_id, student_user_id, reviewed_by_user_id,
          status, response, feedback, submitted_at, reviewed_at, created_at, updated_at, deleted_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now(), now(), NULL)
        ON CONFLICT (id) DO UPDATE SET
          external_key = EXCLUDED.external_key,
          reviewed_by_user_id = EXCLUDED.reviewed_by_user_id,
          status = EXCLUDED.status,
          response = EXCLUDED.response,
          feedback = EXCLUDED.feedback,
          submitted_at = EXCLUDED.submitted_at,
          reviewed_at = EXCLUDED.reviewed_at,
          updated_at = now(),
          deleted_at = NULL
      `,
      [
        legacyIdToUuid("enterprise_student_submission", submission.id),
        tenantId,
        submission.id,
        assignmentUuid(submission.assignmentId),
        userUuid(submission.studentId),
        submission.reviewedById ? userUuid(submission.reviewedById) : null,
        submission.status,
        json({
          responseText: submission.responseText
        }),
        json({
          feedback: submission.feedback,
          masteryBand: submission.masteryBand,
          maxScore: submission.maxScore,
          reviewedByName: submission.reviewedByName,
          rubricScores: submission.rubricScores,
          score: submission.score,
          legacySubmission: submission
        }),
        submission.submittedAt ?? null,
        submission.reviewedAt ?? null
      ]
    );
    counts.studentSubmissions += 1;
  }
}

async function importIntegrations(
  client: PoolClient,
  snapshot: EnterpriseSnapshot,
  tenantId: string,
  counts: ImportCounts
): Promise<void> {
  for (const integration of snapshot.integrations) {
    await client.query(
      `
        INSERT INTO enterprise_integrations (
          id, tenant_id, external_key, integration_type, provider_key, status,
          config, created_at, updated_at, deleted_at
        )
        VALUES ($1, $2, $3, 'lms', $4, $5, $6, now(), now(), NULL)
        ON CONFLICT (tenant_id, integration_type, provider_key) DO UPDATE SET
          external_key = EXCLUDED.external_key,
          status = EXCLUDED.status,
          config = EXCLUDED.config,
          updated_at = now(),
          deleted_at = NULL
      `,
      [
        legacyIdToUuid("enterprise_integration", integration.id),
        tenantId,
        integration.id,
        integration.id,
        integration.status,
        json(integration)
      ]
    );
    counts.integrations += 1;
  }
}

async function importAiSafetyAsJobs(
  client: PoolClient,
  snapshot: EnterpriseSnapshot,
  tenantId: string,
  counts: ImportCounts
): Promise<void> {
  for (const evaluation of snapshot.aiSafetyEvaluations) {
    const providerKey = evaluation.modelProvider || "demo";

    await client.query(
      `
        INSERT INTO enterprise_ai_providers (provider_key, display_name, status, config)
        VALUES ($1, $2, 'sandbox', '{}'::jsonb)
        ON CONFLICT (provider_key) DO NOTHING
      `,
      [providerKey, providerKey === "demo" ? "Demo Generator" : providerKey]
    );

    await client.query(
      `
        INSERT INTO enterprise_ai_generation_jobs (
          id, tenant_id, external_key, requested_by_user_id, provider_key, model_id, status,
          external_request_id, prompt_hash, input, output, metadata, created_at,
          updated_at, completed_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, 'succeeded', $7, $8, $9, $10, $11, $12, $12, $12)
        ON CONFLICT (id) DO UPDATE SET
          external_key = EXCLUDED.external_key,
          requested_by_user_id = EXCLUDED.requested_by_user_id,
          provider_key = EXCLUDED.provider_key,
          model_id = EXCLUDED.model_id,
          external_request_id = EXCLUDED.external_request_id,
          prompt_hash = EXCLUDED.prompt_hash,
          input = EXCLUDED.input,
          output = EXCLUDED.output,
          metadata = EXCLUDED.metadata,
          updated_at = EXCLUDED.updated_at,
          completed_at = EXCLUDED.completed_at
      `,
      [
        legacyIdToUuid("enterprise_ai_generation_job", evaluation.id),
        tenantId,
        evaluation.id,
        evaluation.generatedById ? userUuid(evaluation.generatedById) : null,
        providerKey,
        evaluation.modelProvider || "demo",
        evaluation.id,
        evaluation.inputFingerprint ?? null,
        json({
          sourceTopic: evaluation.sourceTopic
        }),
        json(evaluation),
        json({
          aiSafetyEvaluationId: evaluation.id,
          resourceId: evaluation.resourceId,
          resourceTitle: evaluation.resourceTitle
        }),
        timestamp(evaluation.checkedAt)
      ]
    );
    counts.aiGenerationJobs += 1;
  }
}

async function importPolicyDecisions(
  client: PoolClient,
  snapshot: EnterpriseSnapshot,
  tenantId: string,
  counts: ImportCounts
): Promise<void> {
  for (const decision of snapshot.policyDecisions) {
    await client.query(
      `
        INSERT INTO enterprise_policy_decisions (
          id, tenant_id, external_key, actor_user_id, action, effect, severity,
          reasons, context, created_at
        )
        VALUES (
          $1,
          $2,
          $3,
          (
            SELECT id
            FROM enterprise_users
            WHERE tenant_id = $2
              AND external_key = $4
              AND deleted_at IS NULL
            LIMIT 1
          ),
          $5, $6, $7, $8, $9, $10
        )
        ON CONFLICT (id) DO UPDATE SET
          external_key = EXCLUDED.external_key,
          actor_user_id = EXCLUDED.actor_user_id,
          action = EXCLUDED.action,
          effect = EXCLUDED.effect,
          severity = EXCLUDED.severity,
          reasons = EXCLUDED.reasons,
          context = EXCLUDED.context
      `,
      [
        legacyIdToUuid("enterprise_policy_decision", decision.id),
        tenantId,
        decision.id,
        decision.actorId ?? null,
        decision.action,
        decision.effect,
        policyDecisionSeverity(decision),
        JSON.stringify(decision.reasons ?? []),
        json({
          allowed: decision.allowed,
          actorName: decision.actorName,
          entityId: decision.entityId,
          entityType: decision.entityType,
          legacyDecision: decision,
          legacyActorId: decision.actorId,
          legacyId: decision.id,
          requestId: decision.requestId,
          requiresApproval: decision.requiresApproval,
          ruleIds: decision.ruleIds
        }),
        timestamp(decision.createdAt)
      ]
    );
    counts.policyDecisions += 1;
  }
}

async function importAuditLog(
  client: PoolClient,
  auditLog: AuditLogEntry[],
  tenantId: string,
  counts: ImportCounts
): Promise<void> {
  const chunkSize = 100;

  for (let start = 0; start < auditLog.length; start += chunkSize) {
    const chunk = auditLog.slice(start, start + chunkSize);
    const values: unknown[] = [];
    const placeholders = chunk.map((entry, chunkIndex) => {
      const legacyOrder = start + chunkIndex;
      const offset = values.length;

      values.push(
        auditUuid(entry.id),
        tenantId,
        entry.id,
        entry.actorId ?? null,
        entry.requestId ?? null,
        entry.action,
        entry.entityType,
        entry.entityId ?? null,
        entry.ipAddress || null,
        entry.userAgent ?? null,
        json({
          legacyActorId: entry.actorId,
          legacyAuditEntry: entry,
          legacyId: entry.id,
          legacyOrder,
          legacyTenantId: entry.tenantId
        }),
        entry.previousHash ?? null,
        hashAuditEntry(entry),
        timestamp(entry.createdAt)
      );

      return `(
          $${offset + 1},
          $${offset + 2},
          $${offset + 3},
          (
            SELECT id
            FROM enterprise_users
            WHERE tenant_id = $${offset + 2}
              AND external_key = $${offset + 4}
              AND deleted_at IS NULL
            LIMIT 1
          ),
          $${offset + 5}, $${offset + 6}, $${offset + 7}, $${offset + 8},
          $${offset + 9}::inet, $${offset + 10}, $${offset + 11}, $${offset + 12},
          $${offset + 13}, $${offset + 14}
        )`;
    });

    await client.query(
      `
        INSERT INTO enterprise_audit_log (
          id, tenant_id, external_key, actor_user_id, request_id, action, entity_type, entity_id,
          ip_address, user_agent, metadata, previous_hash, hash, created_at
        )
        VALUES ${placeholders.join(",\n")}
        ON CONFLICT (id) DO NOTHING
      `,
      values
    );
    counts.auditLogEntries += chunk.length;
  }
}

export async function importEnterpriseStateFile(
  stateFilePath = process.env.ENTERPRISE_STATE_IMPORT_FILE || defaultStateFilePath
): Promise<ImportResult> {
  const state = validateEnterpriseStateImportInput(await readStateForImport(stateFilePath));
  await migrateToLatest();

  const counts = emptyCounts();

  const result = await withPostgresTransaction(async (client) => {
    const expectedTenantId = tenantUuid(state.snapshot.tenant.id);

    await client.query("SELECT set_config('app.tenant_id', $1, true)", [expectedTenantId]);

    const tenantId = await runImportStep("tenant", () =>
      importTenant(client, state.snapshot, counts)
    );

    await runImportStep("organization-units", () =>
      importOrganizationUnits(client, state.snapshot, tenantId, counts)
    );
    await runImportStep("users", () => importUsers(client, state.snapshot, tenantId, counts));
    await runImportStep("sessions", () =>
      importSessions(client, state.snapshot, tenantId, counts)
    );
    await runImportStep("resources", () =>
      importResources(client, state.snapshot, tenantId, counts)
    );
    await runImportStep("templates", () =>
      importTemplates(client, state.snapshot, tenantId, counts)
    );
    await runImportStep("assignments", () =>
      importAssignments(client, state.snapshot, tenantId, counts)
    );
    await runImportStep("student-submissions", () =>
      importStudentSubmissions(client, state.snapshot, tenantId, counts)
    );
    await runImportStep("integrations", () =>
      importIntegrations(client, state.snapshot, tenantId, counts)
    );
    await runImportStep("prune-missing-rows", () =>
      pruneRowsMissingFromFullSnapshotImport(client, state.snapshot, tenantId)
    );
    await runImportStep("ai-safety-jobs", () =>
      importAiSafetyAsJobs(client, state.snapshot, tenantId, counts)
    );
    await runImportStep("policy-decisions", () =>
      importPolicyDecisions(client, state.snapshot, tenantId, counts)
    );
    await runImportStep("audit-log", () =>
      importAuditLog(client, state.auditLog, tenantId, counts)
    );
    counts.accessReviews = state.snapshot.accessReviews.length;
    counts.classrooms = state.snapshot.classrooms.length;
    counts.invitations = state.snapshot.invitations.length;
    counts.operationalRecords = countOperationalRecords(state.snapshot).records;

    await runImportStep("identity-mirror", () =>
      mirrorEnterpriseIdentityStateToPostgres(state.snapshot, state.auditLog, client)
    );
    await runImportStep("operational-records-mirror", () =>
      syncEnterpriseOperationalRecordsSnapshotToPostgres(state.snapshot, client)
    );

    return {
      counts,
      stateFilePath,
      tenantExternalKey: state.snapshot.tenant.id,
      tenantId
    };
  }, getPostgresPool());

  await runImportStep("clear-mirror-failures", () =>
    clearEnterprisePostgresMirrorFailures(["identity", "operational", "tenant_admin"], {
      stateFilePath
    })
  );

  return result;
}

async function main(): Promise<void> {
  const result = await importEnterpriseStateFile(process.argv[2]?.trim() || undefined);
  console.log(JSON.stringify({ ok: true, ...result }, null, 2));
}

if (require.main === module) {
  main()
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => {
      void closePostgresPool();
    });
}
