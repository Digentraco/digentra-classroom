import type { PoolClient } from "pg";
import { legacyIdToUuid } from "../db/legacyIds";
import { getPostgresPool, withPostgresTransaction } from "../db/pool";
import type { EnterpriseActor } from "./enterpriseActor";
import type {
  Assignment,
  AuditLogEntry,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { GeneratedResource } from "../../src/features/resource-generation/types";
import { loadState } from "./enterpriseRepositoryKernel";
import {
  syncAiSafetyEvaluations,
  syncEnterpriseGovernanceSnapshotToPostgres
} from "./enterprisePostgresGovernanceWrites";
import { mirrorEnterpriseIdentityStateToPostgres } from "./enterprisePostgresIdentityWrites";
import { withEnterprisePostgresMirrorDivergenceGuard } from "./enterprisePostgresMirrorDivergence";
import { syncEnterpriseOperationalRecordsSnapshotToPostgres } from "./enterprisePostgresOperationalRecords";
import { enterpriseJsonStringForPostgres } from "./enterprisePersistenceJson";
import { shouldUsePostgresEnterpriseState } from "./enterpriseRuntimeBackend";
import {
  normalizeEnterpriseCreatedAt,
  normalizeEnterpriseTimestamp
} from "./enterpriseTemporalValidation";

type JsonMap = Record<string, unknown>;

export interface LearningResourceMirrorRow {
  ownerId?: string;
  resource: GeneratedResource;
  source: string;
}

const snapshotLearningResourceSourcePatterns = [
  "assignment:%",
  "approval:%",
  "template:%"
];

function json(value: unknown): string {
  return enterpriseJsonStringForPostgres(value);
}

function timestamp(value: unknown, fallback = new Date().toISOString()): string {
  return normalizeEnterpriseTimestamp(value, {
    allowFuture: true,
    fallback,
    fieldName: "learning.timestamp"
  });
}

function createdTimestamp(value: unknown, fieldName: string): string {
  return normalizeEnterpriseCreatedAt(value, {
    fallback: new Date().toISOString(),
    fieldName
  });
}

function userUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_user", legacyId);
}

function orgUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_organization_unit", legacyId);
}

function tenantUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_tenant", legacyId);
}

function resourceUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_resource", legacyId);
}

function templateUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_resource_template", legacyId);
}

function assignmentUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_assignment", legacyId);
}

function studentSubmissionUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_student_submission", legacyId);
}

function resourceStatus(resource: GeneratedResource): "blocked" | "needs_review" | "ready" {
  if (resource.governance?.status === "blocked") {
    return "blocked";
  }

  if (resource.governance?.status === "needs_review") {
    return "needs_review";
  }

  return "ready";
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

export function collectLearningResourceMirrorRows(
  snapshot: EnterpriseSnapshot
): LearningResourceMirrorRow[] {
  const resources = new Map<string, LearningResourceMirrorRow>();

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

export function buildGeneratedResourceMirrorRow(
  resource: GeneratedResource,
  actor: Pick<EnterpriseActor, "id">
): LearningResourceMirrorRow {
  return {
    ownerId: actor.id,
    resource,
    source: "runtime:generation"
  };
}

async function resolveTenantId(
  client: PoolClient,
  tenantExternalKey: string
): Promise<string> {
  const expectedTenantId = tenantUuid(tenantExternalKey);

  await client.query("SELECT set_config('app.tenant_id', $1, true)", [expectedTenantId]);

  const result = await client.query<{ id: string }>(
    `
      SELECT id
      FROM enterprise_tenants
      WHERE id = $1 AND external_key = $2 AND deleted_at IS NULL
      LIMIT 1
    `,
    [expectedTenantId, tenantExternalKey]
  );
  const tenantId = result.rows[0]?.id;

  if (!tenantId) {
    throw new Error(`PostgreSQL tenant ${tenantExternalKey} was not found.`);
  }

  return tenantId;
}

export async function upsertResourceMirrorRow(
  client: PoolClient,
  tenantId: string,
  row: LearningResourceMirrorRow
): Promise<void> {
  const { ownerId, resource, source } = row;

  await client.query(
    `
      INSERT INTO enterprise_resources (
        id, tenant_id, external_key, created_by_user_id, title, resource_type,
        subject, grade_level, status, input, content, governance, created_at,
        updated_at, deleted_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $13, NULL)
      ON CONFLICT (id) DO UPDATE SET
        external_key = EXCLUDED.external_key,
        created_by_user_id = EXCLUDED.created_by_user_id,
        title = EXCLUDED.title,
        resource_type = EXCLUDED.resource_type,
        subject = EXCLUDED.subject,
        grade_level = EXCLUDED.grade_level,
        status = EXCLUDED.status,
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
      resourceStatus(resource),
      json(resource.input ?? {}),
      json({
        ...resource,
        source
      }),
      json(resource.governance ?? {}),
      createdTimestamp(resource.createdAt, "resource.createdAt")
    ]
  );
}

async function syncResources(
  client: PoolClient,
  tenantId: string,
  snapshot: EnterpriseSnapshot
): Promise<void> {
  const rows = collectLearningResourceMirrorRows(snapshot);
  const databaseIds = rows.map(({ resource }) => resourceUuid(resource.id));

  for (const row of rows) {
    await upsertResourceMirrorRow(client, tenantId, row);
  }

  await client.query(
    `
      UPDATE enterprise_resources
      SET deleted_at = now(), updated_at = now()
      WHERE tenant_id = $1
        AND deleted_at IS NULL
        AND NOT (id = ANY($2::uuid[]))
        AND (
          content->>'source' IS NULL
          OR ${snapshotLearningResourceSourcePatterns.map((_, index) => `content->>'source' LIKE $${index + 3}`).join("\n          OR ")}
        )
    `,
    [tenantId, databaseIds, ...snapshotLearningResourceSourcePatterns]
  );
}

async function syncTemplates(
  client: PoolClient,
  tenantId: string,
  snapshot: EnterpriseSnapshot
): Promise<void> {
  const databaseIds = snapshot.templates.map((template) => templateUuid(template.id));

  for (const template of snapshot.templates) {
    await client.query(
      `
        INSERT INTO enterprise_resource_templates (
          id, tenant_id, external_key, owner_user_id, name, visibility,
          lifecycle_status, current_version, template, governance, created_at,
          updated_at, deleted_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11, NULL)
        ON CONFLICT (id) DO UPDATE SET
          external_key = EXCLUDED.external_key,
          owner_user_id = EXCLUDED.owner_user_id,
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
        template.createdById ? userUuid(template.createdById) : userUuid(snapshot.user.id),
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
  }

  await client.query(
    `
      UPDATE enterprise_resource_templates
      SET deleted_at = now(), updated_at = now()
      WHERE tenant_id = $1 AND deleted_at IS NULL AND NOT (id = ANY($2::uuid[]))
    `,
    [tenantId, databaseIds]
  );
}

async function syncAssignments(
  client: PoolClient,
  tenantId: string,
  snapshot: EnterpriseSnapshot
): Promise<void> {
  const databaseIds = snapshot.assignments.map((assignment) => assignmentUuid(assignment.id));

  for (const assignment of snapshot.assignments) {
    await client.query(
      `
        INSERT INTO enterprise_assignments (
          id, tenant_id, external_key, resource_id, created_by_user_id,
          organization_unit_id, title, status, delivery_status, due_at, settings,
          created_at, updated_at, deleted_at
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
        })
      ]
    );
  }

  await client.query(
    `
      UPDATE enterprise_assignments
      SET deleted_at = now(), updated_at = now()
      WHERE tenant_id = $1 AND deleted_at IS NULL AND NOT (id = ANY($2::uuid[]))
    `,
    [tenantId, databaseIds]
  );
}

async function syncStudentSubmissions(
  client: PoolClient,
  tenantId: string,
  snapshot: EnterpriseSnapshot
): Promise<void> {
  const databaseIds = snapshot.studentSubmissions.map((submission) =>
    studentSubmissionUuid(submission.id)
  );

  for (const submission of snapshot.studentSubmissions) {
    await client.query(
      `
        INSERT INTO enterprise_student_submissions (
          id, tenant_id, external_key, assignment_id, student_user_id,
          reviewed_by_user_id, status, response, feedback, submitted_at,
          reviewed_at, created_at, updated_at, deleted_at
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
        studentSubmissionUuid(submission.id),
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
          legacySubmission: submission,
          masteryBand: submission.masteryBand,
          maxScore: submission.maxScore,
          reviewedByName: submission.reviewedByName,
          rubricScores: submission.rubricScores,
          score: submission.score
        }),
        submission.submittedAt ?? null,
        submission.reviewedAt ?? null
      ]
    );
  }

  if (databaseIds.length === 0) {
    await client.query(
      `
        UPDATE enterprise_student_submissions
        SET deleted_at = now(), updated_at = now()
        WHERE tenant_id = $1 AND deleted_at IS NULL
      `,
      [tenantId]
    );
    return;
  }

  await client.query(
    `
      UPDATE enterprise_student_submissions
      SET deleted_at = now(), updated_at = now()
      WHERE tenant_id = $1
        AND deleted_at IS NULL
        AND NOT (id = ANY($2::uuid[]))
    `,
    [tenantId, databaseIds]
  );
}

async function syncLearningSnapshotWithClient(
  client: PoolClient,
  snapshot: EnterpriseSnapshot,
  tenantId: string
): Promise<void> {
  await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
  await syncResources(client, tenantId, snapshot);
  await syncTemplates(client, tenantId, snapshot);
  await syncAssignments(client, tenantId, snapshot);
  await syncStudentSubmissions(client, tenantId, snapshot);
}

async function syncLearningSnapshot(
  snapshot: EnterpriseSnapshot,
  tenantId: string,
  client?: PoolClient
): Promise<void> {
  if (client) {
    await syncLearningSnapshotWithClient(client, snapshot, tenantId);
    return;
  }

  await withPostgresTransaction(async (transactionClient) => {
    await syncLearningSnapshotWithClient(transactionClient, snapshot, tenantId);
  }, getPostgresPool());
}

export async function mirrorEnterpriseLearningStateToPostgres(
  snapshot: EnterpriseSnapshot,
  auditLog: AuditLogEntry[]
): Promise<void> {
  await withPostgresTransaction(async (client) => {
    await mirrorEnterpriseIdentityStateToPostgres(snapshot, auditLog, client);

    const tenantId = await resolveTenantId(client, snapshot.tenant.id);
    await syncLearningSnapshot(snapshot, tenantId, client);
    await syncEnterpriseGovernanceSnapshotToPostgres(snapshot, client);
    await syncEnterpriseOperationalRecordsSnapshotToPostgres(snapshot, client);
  }, getPostgresPool());
}

export async function maybeMirrorEnterpriseLearningSnapshotToPostgres(
  snapshot: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  if (!shouldUsePostgresEnterpriseState()) {
    return snapshot;
  }

  return withEnterprisePostgresMirrorDivergenceGuard({
    scope: "learning",
    snapshot,
    operation: async () => {
      const state = await loadState({ bypassCache: true });
      await mirrorEnterpriseLearningStateToPostgres(snapshot, state.auditLog);
      return snapshot;
    }
  });
}

export async function maybeMirrorGeneratedResourceToPostgres(
  snapshot: EnterpriseSnapshot,
  resource: GeneratedResource,
  actor: Pick<EnterpriseActor, "id">,
  auditLog?: AuditLogEntry[]
): Promise<EnterpriseSnapshot> {
  if (!shouldUsePostgresEnterpriseState()) {
    return snapshot;
  }

  return withEnterprisePostgresMirrorDivergenceGuard({
    scope: "generated_resource",
    snapshot,
    operation: async () => {
      const evaluationId = resource.governance?.evaluationId;
      const evaluation = snapshot.aiSafetyEvaluations.find((item) => item.id === evaluationId);

      if (!evaluation) {
        throw new Error("Generated resource AI safety evaluation was not found for PostgreSQL mirror.");
      }

      const auditLogForMirror = auditLog ?? (await loadState({ bypassCache: true })).auditLog;

      await withPostgresTransaction(async (client) => {
        await mirrorEnterpriseIdentityStateToPostgres(snapshot, auditLogForMirror, client);

        const tenantId = await resolveTenantId(client, snapshot.tenant.id);
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
        await upsertResourceMirrorRow(
          client,
          tenantId,
          buildGeneratedResourceMirrorRow(resource, actor)
        );
        await syncAiSafetyEvaluations(client, tenantId, [evaluation]);

        await syncEnterpriseOperationalRecordsSnapshotToPostgres(snapshot, client);
      }, getPostgresPool());

      return snapshot;
    }
  });
}

export async function maybeMirrorEnterpriseLearningResultToPostgres<
  Result extends { snapshot: EnterpriseSnapshot }
>(result: Result): Promise<Result> {
  await maybeMirrorEnterpriseLearningSnapshotToPostgres(result.snapshot);
  return result;
}

export function buildLearningMirrorSummary(snapshot: EnterpriseSnapshot): JsonMap {
  return {
    assignments: snapshot.assignments.length,
    resources: collectLearningResourceMirrorRows(snapshot).length,
    studentSubmissions: snapshot.studentSubmissions.length,
    templates: snapshot.templates.length
  };
}
