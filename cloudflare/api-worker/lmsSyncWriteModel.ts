import type { QueryResultRow } from "pg";
import type { WorkerAssignmentLmsSyncInput } from "./assignmentLmsSyncPrimitives";
import type { PostgresClientLike, WorkerPostgresBeginStatement } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import type { WorkerLmsSyncRetryInput } from "./lmsSyncRetryPrimitives";

export type { WorkerAssignmentLmsSyncInput } from "./assignmentLmsSyncPrimitives";
export type { WorkerLmsSyncRetryInput } from "./lmsSyncRetryPrimitives";

/**
 * Slice S19 (`lmsSyncWriteModel.ts`) extracts three functions that were
 * grouped together in the monolith split plan because they share the
 * assignment-LMS-sync helper cluster with each other but with almost
 * nothing else still inline in the monolith:
 * `syncAssignmentToLmsInPostgres` (a teacher pushes one assignment to a
 * connected LMS), `retryLmsSyncRunInPostgres` (retry a single failed sync
 * run), and `hardenLmsReadinessInPostgres` (a bulk readiness-hardening pass
 * that retries every retryable run and syncs every ready assignment for a
 * tenant, driven from the still-inline `implementation.manage` route).
 *
 * This slice's dependency map is the widest of any slice to date, wider
 * even than Slice S18's: nearly the *entire* "assignmentLmsSync"/
 * "lmsReadiness" helper cluster physically adjacent to the three target
 * functions turned out to be shared, not with some unrelated flow, but
 * with the *third target function's own private orchestration helpers*.
 * `hardenLmsReadinessInPostgres` is a thin wrapper around the still-inline
 * `hardenLmsReadinessInTransaction`, which is *also* called directly by the
 * still-inline adoption-readiness handoff flow
 * (`publishAdoptionReadinessAssignmentsInTransaction`'s caller) -- so
 * `hardenLmsReadinessInTransaction` itself cannot move. Its two private
 * helpers, `retryWorkerLmsReadinessRunInTransaction` and
 * `syncWorkerLmsReadinessAssignmentInTransaction`, turned out to be
 * near-duplicates of this module's own `retryLmsSyncRunInPostgres` and
 * `syncAssignmentToLmsInPostgres` transaction bodies, reusing the *exact
 * same* helper functions (`assertAssignmentLmsSyncActorScope`,
 * `applyAssignmentLmsSync`, `assignmentLmsSyncSettings`,
 * `createWorkerAssignmentLmsSyncRun`, `assignmentLmsSyncedAuditMetadata`,
 * `applyWorkerRetriedLmsSyncRun`, `assignmentLmsSyncRetryAuditMetadata`,
 * `lmsSyncRunOperationalRowFromQueryRow`,
 * `retryableWorkerLmsSyncRunFromOperationalRow`) -- confirmed by reading
 * both helpers' full bodies, not just their call counts. All of the above
 * therefore stay in the monolith and are injected here, along with the
 * already-established S17/S18 shared cluster
 * (`assignmentDeliveryAssignmentFromRow`, `templateAssignmentClassroomForUpdateSql`/
 * `FromRow`, `templateAssignmentLmsIntegrationFromRow`,
 * `templateAssignmentSecurityPolicy`, `templateAssignmentLmsExternalUrl`,
 * `approvalSubmissionTenantPolicySql`).
 *
 * `assignmentLmsSyncAssignmentForUpdateSql` and `assignmentLmsSyncUpdateSql`
 * are literal monolith-level aliases
 * (`= assignmentDeliveryAssignmentForUpdateSql` /
 * `= assignmentDeliveryUpdateSql`) whose *other* call site is inside the
 * still-inline `retryWorkerLmsReadinessRunInTransaction`/
 * `syncWorkerLmsReadinessAssignmentInTransaction`, so the aliases themselves
 * stay declared in the monolith (still needed there) and this module simply
 * reuses the injected canonical `assignmentDeliveryAssignmentForUpdateSql`/
 * `assignmentDeliveryUpdateSql` dependencies directly, matching the
 * canonical name already established by Slice S18. Likewise
 * `assignmentLmsSyncRequestedIntegrationSql` is a pure alias
 * (`= templateAssignmentRequestedLmsIntegrationSql`, the same constant
 * already injected into Slice S17's `assignmentWriteModel.ts`) whose *only*
 * two call sites were inside this module's own two moved functions, so
 * unlike the other two aliases this one has zero remaining monolith call
 * sites once the move completes -- retired as an orphaned alias (per the
 * Slice S18 "obsolete alias" precedent) rather than duplicated; this module
 * reuses the injected canonical `templateAssignmentRequestedLmsIntegrationSql`
 * directly. By contrast, `lmsSyncRunForRetryForUpdateSql` is a real,
 * non-aliased SQL constant whose only two references (definition and the
 * `retryLmsSyncRunInPostgres` call site) are both inside this module's
 * scope -- confirmed via a full-file usage count, including verifying
 * `retryWorkerLmsReadinessRunInTransaction` receives its row as an input
 * parameter from its own caller rather than querying it itself -- so it
 * moved as the module's one and only exclusive SQL constant. Ran
 * `scripts/dev/verify-extraction-range.py` against the deletion range
 * before removing any code from the monolith, per the standing
 * Slice S11/S13/S16/S17/S18 lesson.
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

export type AssignmentStatus = "draft" | "assigned" | "in_progress" | "submitted" | "reviewed" | "closed";
export type AssignmentDeliveryStatus = "not_ready" | "ready" | "delivered" | "closed" | "blocked";
export type LmsSyncRunStatus = "queued" | "synced" | "failed" | "retrying";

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

export type WorkerStudentAssignment = Record<string, unknown> & {
  classroomId: string;
  deliveryReadiness: Record<string, unknown>;
  deliveryStatus: AssignmentDeliveryStatus;
  dueAt: string;
  id: string;
  resource?: Record<string, unknown>;
  resourceType: string;
  status: AssignmentStatus;
  studentCompletionRate: number;
  studentVisible: boolean;
  tenantId: string;
  title: string;
};

export type LmsSyncRun = {
  assignmentId: string;
  assignmentTitle: string;
  attempt: number;
  classroomId?: string;
  classroomName?: string;
  completedAt?: string;
  errorMessage?: string;
  externalUrl?: string;
  id: string;
  integrationId: string;
  integrationName: string;
  maxAttempts: number;
  nextRetryAt?: string;
  queuedAt: string;
  startedAt?: string;
  status: LmsSyncRunStatus;
  tenantId: string;
  triggeredById?: string;
  triggeredByName?: string;
};

export type LmsSyncRunRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

export type OperationalRecordDigestRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  payload_integrity_version: string | null;
  payload_sha256: string | null;
  record_type: string | null;
};

export type WorkerAssignmentLmsSyncResult = {
  assignment: WorkerStudentAssignment;
  lmsSyncRun: LmsSyncRun;
};

export type WorkerLmsReadinessHardeningInput = {
  completeChecklist?: boolean;
  integrationId?: string;
  note?: string;
  retryFailedRuns?: boolean;
  syncDeliveredAssignments?: boolean;
};

export type WorkerLmsReadinessHardeningResult = {
  completedChecklistItemIds: string[];
  integrationId: string;
  lmsSyncQueue: Record<string, unknown>;
  procurementReadiness: Record<string, unknown>;
  retriedRunIds: string[];
  syncedAssignmentIds: string[];
  trustEvidence: Record<string, unknown>;
};

const lmsSyncRunForRetryForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version,
  records.updated_at
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'lms_sync_run'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;

export type LmsSyncWriteModelDependencies<Config> = {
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
  applyAssignmentLmsSync(input: {
    assignment: WorkerStudentAssignment;
    classroom: WorkerTemplateAssignmentClassroom;
    externalUrl: string;
    integration: WorkerLmsIntegration;
    now: string;
    securityPolicy: WorkerTemplateAssignmentSecurityPolicy;
  }): WorkerStudentAssignment;
  applyWorkerRetriedLmsSyncRun(input: {
    assignment: WorkerStudentAssignment;
    authority: WorkerSessionAuthority;
    externalUrl: string;
    integration: WorkerLmsIntegration;
    now: string;
    run: LmsSyncRun;
  }): LmsSyncRun;
  approvalSubmissionTenantPolicySql: string;
  assertAssignmentLmsSyncActorScope(input: {
    authority: WorkerSessionAuthority;
    classroom: WorkerTemplateAssignmentClassroom;
  }): void;
  assignmentDeliveryAssignmentForUpdateSql: string;
  assignmentDeliveryAssignmentFromRow(input: {
    row: QueryResultRow;
    tenantExternalKey: string;
  }): WorkerStudentAssignment;
  assignmentDeliveryUpdateSql: string;
  assignmentLmsSyncedAuditMetadata(input: {
    externalUrl: string;
    integration: WorkerLmsIntegration;
  }): Record<string, string>;
  assignmentLmsSyncRetryAuditMetadata(input: {
    integration: WorkerLmsIntegration;
    nextAttempt: number;
    runId: string;
  }): Record<string, number | string>;
  assignmentLmsSyncSettings(input: {
    assignment: WorkerStudentAssignment;
    row: QueryResultRow;
  }): Record<string, unknown>;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: "assignment.lms_sync" | "implementation.manage";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerSessionAuthority>;
  createAuthorizationError(status: 400 | 401 | 403 | 404 | 409 | 503, code: string): Error;
  createWorkerAssignmentLmsSyncRun(input: {
    assignment: WorkerStudentAssignment;
    authority: WorkerSessionAuthority;
    classroom: WorkerTemplateAssignmentClassroom;
    externalUrl: string;
    integration: WorkerLmsIntegration;
    now: string;
    tenantExternalKey: string;
  }): LmsSyncRun;
  hardenLmsReadinessInTransaction(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerLmsReadinessHardeningInput;
    requestId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerLmsReadinessHardeningResult>;
  lmsSyncRunOperationalRowFromQueryRow(row: QueryResultRow): LmsSyncRunRow & OperationalRecordDigestRow;
  requiredSessionProof(request: Request): string;
  retryableWorkerLmsSyncRunFromOperationalRow(input: {
    row: LmsSyncRunRow & OperationalRecordDigestRow;
    runId: string;
    tenantExternalKey: string;
  }): Promise<LmsSyncRun>;
  serviceName: string;
  templateAssignmentClassroomForUpdateSql: string;
  templateAssignmentClassroomFromRow(row: QueryResultRow): WorkerTemplateAssignmentClassroom;
  templateAssignmentLmsExternalUrl(
    assignmentId: string,
    lmsIntegration?: WorkerLmsIntegration
  ): string | undefined;
  templateAssignmentLmsIntegrationFromRow(row: QueryResultRow): WorkerLmsIntegration;
  templateAssignmentRequestedLmsIntegrationSql: string;
  templateAssignmentSecurityPolicy(value: unknown): WorkerTemplateAssignmentSecurityPolicy;
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
  upsertOperationalRecord(input: {
    client: PostgresClientLike;
    organizationUnitUuid: string | null;
    record: {
      completedAt: string | null;
      dueAt: string | null;
      externalKey: string;
      occurredAt: string;
      orderIndex: number;
      payload: Record<string, unknown>;
      recordType: string;
      relatedEntityId: string;
      relatedEntityType: string;
      severity: string | null;
      startedAt: string | null;
      status: string;
      title: string;
    };
    tenantUuid: string;
  }): Promise<unknown>;
};

export function createLmsSyncWriteModel<Config>(
  dependencies: LmsSyncWriteModelDependencies<Config>
): {
  hardenLmsReadinessInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerLmsReadinessHardeningInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerLmsReadinessHardeningResult>;
  retryLmsSyncRunInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerLmsSyncRetryInput;
    requestId: string;
    runId: string;
    tenantExternalKey: string;
  }): Promise<WorkerAssignmentLmsSyncResult>;
  syncAssignmentToLmsInPostgres(input: {
    assignmentId: string;
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAssignmentLmsSyncInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerAssignmentLmsSyncResult>;
} {
  function assignmentLmsSyncPayloadError(
    status: 400 | 401 | 403 | 404 | 409 | 503,
    code: string
  ): Error {
    return dependencies.createAuthorizationError(status, code);
  }

  async function syncAssignmentToLmsInPostgres(input: {
    assignmentId: string;
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerAssignmentLmsSyncInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerAssignmentLmsSyncResult> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "assignment_lms_sync_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "assignment_lms_sync_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "assignment.lms_sync",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const assignmentResult = await client.query(dependencies.assignmentDeliveryAssignmentForUpdateSql, [
          tenantUuid,
          input.assignmentId
        ]);
        const assignmentRow = assignmentResult.rows[0];

        if (!assignmentRow) {
          throw assignmentLmsSyncPayloadError(404, "assignment_not_found");
        }

        const assignment = dependencies.assignmentDeliveryAssignmentFromRow({
          row: assignmentRow,
          tenantExternalKey: input.tenantExternalKey
        });
        const classroomResult = await client.query(dependencies.templateAssignmentClassroomForUpdateSql, [
          tenantUuid,
          assignment.classroomId
        ]);
        const classroomRow = classroomResult.rows[0];

        if (!classroomRow) {
          throw assignmentLmsSyncPayloadError(404, "classroom_not_found");
        }

        const classroom = dependencies.templateAssignmentClassroomFromRow(classroomRow);
        dependencies.assertAssignmentLmsSyncActorScope({
          authority,
          classroom
        });

        const requestedLmsResult = await client.query(dependencies.templateAssignmentRequestedLmsIntegrationSql, [
          tenantUuid,
          input.requestBody.integrationId
        ]);
        const requestedLmsRow = requestedLmsResult.rows[0];

        if (!requestedLmsRow) {
          throw assignmentLmsSyncPayloadError(404, "lms_integration_not_found");
        }

        const integration = dependencies.templateAssignmentLmsIntegrationFromRow(requestedLmsRow);

        if (integration.status !== "connected") {
          throw assignmentLmsSyncPayloadError(409, "lms_integration_not_connected");
        }

        const securityPolicyResult = await client.query(dependencies.approvalSubmissionTenantPolicySql, [
          tenantUuid
        ]);
        const securityPolicy = dependencies.templateAssignmentSecurityPolicy(
          securityPolicyResult.rows[0]?.settings
        );
        const nowIso = input.now.toISOString();
        const externalUrl = dependencies.templateAssignmentLmsExternalUrl(input.assignmentId, integration)
          ?? `https://classroom.example.digentra.local/assignments/${input.assignmentId}`;
        const updatedAssignment = dependencies.applyAssignmentLmsSync({
          assignment,
          classroom,
          externalUrl,
          integration,
          now: nowIso,
          securityPolicy
        });
        const updateResult = await client.query(dependencies.assignmentDeliveryUpdateSql, [
          tenantUuid,
          input.assignmentId,
          updatedAssignment.status,
          updatedAssignment.deliveryStatus,
          dependencies.assignmentLmsSyncSettings({
            assignment: updatedAssignment,
            row: assignmentRow
          }),
          nowIso
        ]);

        if (!updateResult.rows[0]) {
          throw new Error("assignment_lms_sync_update_failed");
        }

        const lmsSyncRun = dependencies.createWorkerAssignmentLmsSyncRun({
          assignment: updatedAssignment,
          authority,
          classroom,
          externalUrl,
          integration,
          now: nowIso,
          tenantExternalKey: input.tenantExternalKey
        });

        await dependencies.upsertOperationalRecord({
          client,
          organizationUnitUuid: classroom.organizationUnitUuid ?? null,
          record: {
            completedAt: lmsSyncRun.completedAt ?? null,
            dueAt: null,
            externalKey: lmsSyncRun.id,
            occurredAt: lmsSyncRun.completedAt ?? nowIso,
            orderIndex: 0,
            payload: { ...lmsSyncRun },
            recordType: "lms_sync_run",
            relatedEntityId: updatedAssignment.id,
            relatedEntityType: "assignment",
            severity: null,
            startedAt: lmsSyncRun.startedAt ?? null,
            status: lmsSyncRun.status,
            title: `${updatedAssignment.title} LMS sync`
          },
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "assignment.lms_synced",
          authority,
          client,
          createdAt: input.now,
          entityId: input.assignmentId,
          entityType: "assignment",
          metadata: dependencies.assignmentLmsSyncedAuditMetadata({
            externalUrl,
            integration
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return {
          assignment: updatedAssignment,
          lmsSyncRun
        };
      }
    });
  }

  async function retryLmsSyncRunInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerLmsSyncRetryInput;
    requestId: string;
    runId: string;
    tenantExternalKey: string;
  }): Promise<WorkerAssignmentLmsSyncResult> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "lms_sync_retry_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "lms_sync_retry_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "assignment.lms_sync",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const runResult = await client.query(lmsSyncRunForRetryForUpdateSql, [
          tenantUuid,
          input.runId
        ]);
        const runRow = runResult.rows[0]
          ? dependencies.lmsSyncRunOperationalRowFromQueryRow(runResult.rows[0])
          : undefined;

        if (!runRow) {
          throw assignmentLmsSyncPayloadError(404, "lms_sync_run_not_found");
        }

        const run = await dependencies.retryableWorkerLmsSyncRunFromOperationalRow({
          row: runRow,
          runId: input.runId,
          tenantExternalKey: input.tenantExternalKey
        });
        const assignmentResult = await client.query(dependencies.assignmentDeliveryAssignmentForUpdateSql, [
          tenantUuid,
          run.assignmentId
        ]);
        const assignmentRow = assignmentResult.rows[0];

        if (!assignmentRow) {
          throw assignmentLmsSyncPayloadError(404, "assignment_not_found");
        }

        const assignment = dependencies.assignmentDeliveryAssignmentFromRow({
          row: assignmentRow,
          tenantExternalKey: input.tenantExternalKey
        });
        const classroomResult = await client.query(dependencies.templateAssignmentClassroomForUpdateSql, [
          tenantUuid,
          assignment.classroomId
        ]);
        const classroomRow = classroomResult.rows[0];

        if (!classroomRow) {
          throw assignmentLmsSyncPayloadError(404, "classroom_not_found");
        }

        const classroom = dependencies.templateAssignmentClassroomFromRow(classroomRow);
        dependencies.assertAssignmentLmsSyncActorScope({
          authority,
          classroom
        });

        const integrationId = input.requestBody.integrationId ?? run.integrationId;
        const requestedLmsResult = await client.query(dependencies.templateAssignmentRequestedLmsIntegrationSql, [
          tenantUuid,
          integrationId
        ]);
        const requestedLmsRow = requestedLmsResult.rows[0];

        if (!requestedLmsRow) {
          throw assignmentLmsSyncPayloadError(404, "lms_integration_not_found");
        }

        const integration = dependencies.templateAssignmentLmsIntegrationFromRow(requestedLmsRow);

        if (integration.status !== "connected") {
          throw assignmentLmsSyncPayloadError(409, "lms_integration_not_connected");
        }

        const securityPolicyResult = await client.query(dependencies.approvalSubmissionTenantPolicySql, [
          tenantUuid
        ]);
        const securityPolicy = dependencies.templateAssignmentSecurityPolicy(
          securityPolicyResult.rows[0]?.settings
        );
        const nowIso = input.now.toISOString();
        const externalUrl = dependencies.templateAssignmentLmsExternalUrl(run.assignmentId, integration)
          ?? `https://classroom.example.digentra.local/assignments/${run.assignmentId}`;
        const updatedAssignment = dependencies.applyAssignmentLmsSync({
          assignment,
          classroom,
          externalUrl,
          integration,
          now: nowIso,
          securityPolicy
        });
        const updateResult = await client.query(dependencies.assignmentDeliveryUpdateSql, [
          tenantUuid,
          run.assignmentId,
          updatedAssignment.status,
          updatedAssignment.deliveryStatus,
          dependencies.assignmentLmsSyncSettings({
            assignment: updatedAssignment,
            row: assignmentRow
          }),
          nowIso
        ]);

        if (!updateResult.rows[0]) {
          throw new Error("lms_sync_retry_assignment_update_failed");
        }

        const retriedRun = dependencies.applyWorkerRetriedLmsSyncRun({
          assignment: updatedAssignment,
          authority,
          externalUrl,
          integration,
          now: nowIso,
          run
        });

        await dependencies.upsertOperationalRecord({
          client,
          organizationUnitUuid: classroom.organizationUnitUuid ?? null,
          record: {
            completedAt: retriedRun.completedAt ?? null,
            dueAt: null,
            externalKey: retriedRun.id,
            occurredAt: retriedRun.completedAt ?? nowIso,
            orderIndex: 0,
            payload: { ...retriedRun },
            recordType: "lms_sync_run",
            relatedEntityId: updatedAssignment.id,
            relatedEntityType: "assignment",
            severity: null,
            startedAt: retriedRun.startedAt ?? null,
            status: retriedRun.status,
            title: `${updatedAssignment.title} LMS sync`
          },
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "assignment.lms_sync.retry",
          authority,
          client,
          createdAt: input.now,
          entityId: run.assignmentId,
          entityType: "assignment",
          metadata: dependencies.assignmentLmsSyncRetryAuditMetadata({
            integration,
            nextAttempt: retriedRun.attempt,
            runId: run.id
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "assignment.lms_synced",
          authority,
          client,
          createdAt: input.now,
          entityId: run.assignmentId,
          entityType: "assignment",
          metadata: dependencies.assignmentLmsSyncedAuditMetadata({
            externalUrl,
            integration
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return {
          assignment: updatedAssignment,
          lmsSyncRun: retriedRun
        };
      }
    });
  }

  async function hardenLmsReadinessInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerLmsReadinessHardeningInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<WorkerLmsReadinessHardeningResult> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid("enterprise_tenant", input.tenantExternalKey);
    const beginStatement: WorkerPostgresBeginStatement = "BEGIN ISOLATION LEVEL SERIALIZABLE";

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      beginStatement,
      clientEndError: "lms_readiness_hardening_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "lms_readiness_hardening_write_model_rollback_failed",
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

        return dependencies.hardenLmsReadinessInTransaction({
          authority,
          client,
          now: input.now,
          request: input.request,
          requestBody: input.requestBody,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
      }
    });
  }

  return {
    hardenLmsReadinessInPostgres,
    retryLmsSyncRunInPostgres,
    syncAssignmentToLmsInPostgres
  };
}
