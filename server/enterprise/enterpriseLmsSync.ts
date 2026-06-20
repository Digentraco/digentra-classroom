import { randomUUID } from "crypto";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  Assignment,
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  ImplementationChecklistItem,
  LmsIntegration,
  LmsSyncQueueSummary,
  LmsSyncRun,
  RetryLmsSyncRunInput,
  SyncAssignmentToLmsInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { computeAssignmentDeliveryReadiness } from "./enterpriseAssignmentDelivery";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  validateRetryLmsSyncRunInput,
  validateSyncAssignmentToLmsInput
} from "./enterpriseLearningValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";

export interface LmsSyncActorContext {
  id: string;
  name: string;
}

export interface LmsSyncWorkflowActor extends LmsSyncActorContext {
  tenantId: string;
}

export interface LmsSyncWorkflowDependencies<Actor extends LmsSyncWorkflowActor> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  persistLmsSyncMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  syncRunIdFactory?: () => string;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export function normalizeLmsSyncRuns(
  runs: LmsSyncRun[] | undefined,
  snapshot: Partial<EnterpriseSnapshot>,
  tenantId = enterpriseSnapshot.tenant.id
): LmsSyncRun[] {
  const assignments = snapshot.assignments ?? enterpriseSnapshot.assignments;
  const classrooms = snapshot.classrooms ?? enterpriseSnapshot.classrooms;
  const integrations = snapshot.integrations ?? enterpriseSnapshot.integrations;

  return (runs ?? enterpriseSnapshot.lmsSyncRuns).map((run) => {
    const assignment = assignments.find((item) => item.id === run.assignmentId);
    const classroom = classrooms.find((item) => item.id === (run.classroomId ?? assignment?.classroomId));
    const integration = integrations.find((item) => item.id === run.integrationId);

    return {
      ...run,
      tenantId: run.tenantId ?? tenantId,
      assignmentTitle: run.assignmentTitle || assignment?.title || "Assignment",
      classroomId: run.classroomId ?? assignment?.classroomId,
      classroomName: run.classroomName ?? classroom?.name,
      integrationName: run.integrationName ?? integration?.name ?? "Google Classroom",
      status: run.status ?? "queued",
      attempt: run.attempt ?? 1,
      maxAttempts: run.maxAttempts ?? 3,
      queuedAt: run.queuedAt || new Date().toISOString()
    };
  }).sort((a, b) => {
    const aTime = new Date(a.completedAt ?? a.startedAt ?? a.queuedAt).getTime();
    const bTime = new Date(b.completedAt ?? b.startedAt ?? b.queuedAt).getTime();
    return bTime - aTime;
  });
}

export function buildLmsSyncQueueSummary(snapshot: EnterpriseSnapshot): LmsSyncQueueSummary {
  const runs = normalizeLmsSyncRuns(snapshot.lmsSyncRuns, snapshot, snapshot.tenant.id);

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    queued: runs.filter((run) => run.status === "queued").length,
    failed: runs.filter((run) => run.status === "failed").length,
    synced: runs.filter((run) => run.status === "synced").length,
    retrying: runs.filter((run) => run.status === "retrying").length,
    retryable: runs.filter((run) => run.status === "failed" && run.attempt < run.maxAttempts).length,
    runs
  };
}

export function requireConnectedLmsIntegration(input: {
  integrationId?: string;
  snapshot: EnterpriseSnapshot;
}): LmsIntegration {
  const integration = input.integrationId
    ? input.snapshot.integrations.find((item) => item.id === input.integrationId)
    : input.snapshot.integrations.find((item) => item.status === "connected");

  if (!integration) {
    throw new EnterpriseRepositoryError(
      input.integrationId ? 404 : 409,
      input.integrationId
        ? "Requested LMS integration was not found."
        : "A connected LMS integration is required before LMS readiness can be hardened."
    );
  }

  if (integration.status !== "connected") {
    throw new EnterpriseRepositoryError(
      409,
      "LMS integration must be connected before LMS readiness can be hardened."
    );
  }

  return integration;
}

export function retryableLmsSyncRuns(runs: LmsSyncRun[]): LmsSyncRun[] {
  return runs.filter(
    (run) => ["failed", "retrying"].includes(run.status) && run.attempt < run.maxAttempts
  );
}

export function assignmentsReadyForLmsSync(snapshot: EnterpriseSnapshot): Assignment[] {
  return snapshot.assignments.filter((assignment) => {
    if (assignment.deliveryStatus === "closed" || assignment.lmsSyncStatus === "synced") {
      return false;
    }

    const readiness = computeAssignmentDeliveryReadiness(snapshot, assignment);

    return (
      assignment.studentVisible ||
      assignment.deliveryStatus === "delivered" ||
      readiness.status === "ready" ||
      readiness.status === "delivered"
    );
  });
}

export function incompleteLmsChecklistItems(
  snapshot: EnterpriseSnapshot
): ImplementationChecklistItem[] {
  return snapshot.implementationChecklist.filter(
    (item) => item.category === "lms" && item.status !== "completed"
  );
}

export function lmsReadinessHardenedAuditMetadata(input: {
  completedChecklistItemIds: string[];
  integration: LmsIntegration;
  note: string;
  retriedRunIds: string[];
  syncedAssignmentIds: string[];
}): Record<string, number | string> {
  return {
    integrationId: input.integration.id,
    integrationName: input.integration.name,
    retriedRuns: input.retriedRunIds.length,
    syncedAssignments: input.syncedAssignmentIds.length,
    completedChecklistItems: input.completedChecklistItemIds.length,
    note: input.note
  };
}

export function assertRetryableLmsSyncRun(input: {
  assignment?: Assignment;
  integration?: LmsIntegration;
  run?: LmsSyncRun;
}): { assignment: Assignment; integration: LmsIntegration; run: LmsSyncRun } {
  if (!input.run) {
    throw new EnterpriseRepositoryError(404, "LMS sync run was not found.");
  }

  if (input.run.status === "synced") {
    throw new EnterpriseRepositoryError(409, "LMS sync run is already synced.");
  }

  if (input.run.attempt >= input.run.maxAttempts) {
    throw new EnterpriseRepositoryError(409, "LMS sync run has reached the retry limit.");
  }

  if (!input.assignment) {
    throw new EnterpriseRepositoryError(404, "Assignment was not found.");
  }

  if (!input.integration) {
    throw new EnterpriseRepositoryError(404, "LMS integration was not found.");
  }

  if (input.integration.status !== "connected") {
    throw new EnterpriseRepositoryError(
      409,
      "LMS integration must be connected before retrying assignment sync."
    );
  }

  return {
    assignment: input.assignment,
    integration: input.integration,
    run: input.run
  };
}

export function lmsAssignmentExternalUrl(assignmentId: string): string {
  return `https://classroom.example.digentra.local/assignments/${assignmentId}`;
}

export function createLmsSyncRun(
  snapshot: EnterpriseSnapshot,
  assignment: Assignment,
  integrationId: string,
  actor: LmsSyncWorkflowActor,
  status: LmsSyncRun["status"],
  options?: {
    attempt?: number;
    errorMessage?: string;
    externalUrl?: string;
    id?: string;
  }
): LmsSyncRun {
  const integration = snapshot.integrations.find((item) => item.id === integrationId);
  const classroom = snapshot.classrooms.find((item) => item.id === assignment.classroomId);
  const now = new Date().toISOString();

  return {
    id: options?.id ?? `lms_run_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: actor.tenantId,
    assignmentId: assignment.id,
    assignmentTitle: assignment.title,
    classroomId: assignment.classroomId,
    classroomName: classroom?.name,
    integrationId,
    integrationName: integration?.name ?? assignment.lmsName ?? "Google Classroom",
    status,
    attempt: options?.attempt ?? 1,
    maxAttempts: 3,
    queuedAt: now,
    startedAt: now,
    completedAt: status === "queued" || status === "retrying" ? undefined : now,
    nextRetryAt:
      status === "failed" ? new Date(Date.now() + 30 * 60 * 1000).toISOString() : undefined,
    externalUrl: options?.externalUrl,
    errorMessage: options?.errorMessage,
    triggeredById: actor.id,
    triggeredByName: actor.name
  };
}

export function applyRetriedLmsSyncRun(input: {
  actor: LmsSyncActorContext;
  assignment: Assignment;
  externalUrl: string;
  integration: LmsIntegration;
  run: LmsSyncRun;
  snapshot: EnterpriseSnapshot;
  syncedAt: string;
}): EnterpriseSnapshot {
  const nextAttempt = input.run.attempt + 1;

  return {
    ...input.snapshot,
    assignments: input.snapshot.assignments.map((item) =>
      item.id === input.assignment.id
        ? applySyncedLmsAssignment({
            assignment: item,
            externalUrl: input.externalUrl,
            integration: input.integration,
            snapshot: input.snapshot,
            syncedAt: input.syncedAt
          })
        : item
    ),
    lmsSyncRuns: input.snapshot.lmsSyncRuns.map((item) =>
      item.id === input.run.id
        ? {
            ...item,
            integrationId: input.integration.id,
            integrationName: input.integration.name,
            status: "synced" as const,
            attempt: nextAttempt,
            startedAt: input.syncedAt,
            completedAt: input.syncedAt,
            nextRetryAt: undefined,
            externalUrl: input.externalUrl,
            errorMessage: undefined,
            triggeredById: input.actor.id,
            triggeredByName: input.actor.name
          }
        : item
    )
  };
}

export function applySyncedAssignmentToLmsSnapshotPatch(input: {
  assignmentId: string;
  externalUrl: string;
  integration: LmsIntegration;
  snapshot: EnterpriseSnapshot;
  syncRun: LmsSyncRun;
  syncedAt: string;
}): EnterpriseSnapshot {
  return {
    ...input.snapshot,
    assignments: input.snapshot.assignments.map((item) =>
      item.id === input.assignmentId
        ? applySyncedLmsAssignment({
            assignment: item,
            externalUrl: input.externalUrl,
            integration: input.integration,
            snapshot: input.snapshot,
            syncedAt: input.syncedAt
          })
        : item
    ),
    lmsSyncRuns: [input.syncRun, ...input.snapshot.lmsSyncRuns]
  };
}

export function applySyncedAssignmentToLmsStatePatch(input: {
  assignmentId: string;
  auditEntries: AuditLogEntry[];
  externalUrl: string;
  integration: LmsIntegration;
  state: EnterpriseStateFile;
  syncRun: LmsSyncRun;
  syncedAt: string;
}): EnterpriseStateFile {
  return {
    ...input.state,
    snapshot: applySyncedAssignmentToLmsSnapshotPatch({
      assignmentId: input.assignmentId,
      externalUrl: input.externalUrl,
      integration: input.integration,
      snapshot: input.state.snapshot,
      syncRun: input.syncRun,
      syncedAt: input.syncedAt
    }),
    auditLog: [...input.auditEntries, ...input.state.auditLog]
  };
}

export function lmsSyncRetryAuditMetadata(input: {
  integration: LmsIntegration;
  nextAttempt: number;
  runId: string;
}): Record<string, number | string> {
  return {
    runId: input.runId,
    attempt: input.nextAttempt,
    integrationId: input.integration.id,
    integrationName: input.integration.name
  };
}

export function lmsSyncedAuditMetadata(input: {
  externalUrl: string;
  integration: LmsIntegration;
}): Record<string, string> {
  return {
    integrationId: input.integration.id,
    integrationName: input.integration.name,
    lmsExternalUrl: input.externalUrl
  };
}

function shouldUsePostgresAuthoritativeLmsSyncMutation(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertLmsSyncMutationAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  operation: "assignment sync" | "sync retry";
  persistLmsSyncMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeLmsSyncMutation()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistLmsSyncMutationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      `PostgreSQL-authoritative LMS ${input.operation} requires a PostgreSQL-backed base snapshot and persistence dependency.`
    );
  }

  return true;
}

export async function runAssignmentLmsSyncWorkflow<Actor extends LmsSyncWorkflowActor>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: LmsSyncWorkflowDependencies<Actor>;
  request: SyncAssignmentToLmsInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateSyncAssignmentToLmsInput(input.request);
  const usePostgresAuthoritativePersistence = assertLmsSyncMutationAuthority({
    baseSnapshot: input.baseSnapshot,
    operation: "assignment sync",
    persistLmsSyncMutationToPostgres: input.dependencies.persistLmsSyncMutationToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const source = resolveAssignmentLmsSyncSource({
    actor: input.actor,
    assertTenantScoped: input.dependencies.assertTenantScoped,
    request,
    snapshot: baselineSnapshot
  });
  const syncedAt = new Date().toISOString();
  const externalUrl = lmsAssignmentExternalUrl(source.assignment.id);

  if (usePostgresAuthoritativePersistence) {
    const syncRun = createLmsSyncRun(
      baselineSnapshot,
      source.assignment,
      source.integration.id,
      input.actor,
      "synced",
      {
        externalUrl,
        id: input.dependencies.syncRunIdFactory?.()
      }
    );
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "assignment.lms_synced",
        "assignment",
        source.assignment.id,
        lmsSyncedAuditMetadata({
          externalUrl,
          integration: source.integration
        })
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistLmsSyncMutationToPostgres!({
        auditLog,
        snapshot: applySyncedAssignmentToLmsSnapshotPatch({
          assignmentId: request.assignmentId,
          externalUrl,
          integration: source.integration,
          snapshot: baselineSnapshot,
          syncRun,
          syncedAt
        })
      });
    input.dependencies.assertTenantScoped(input.actor, persistedSnapshot.tenant.id);
    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          assignments: input.baseSnapshot.assignments,
          classrooms: input.baseSnapshot.classrooms,
          integrations: input.baseSnapshot.integrations,
          lmsSyncRuns: input.baseSnapshot.lmsSyncRuns,
          securityPolicy: input.baseSnapshot.securityPolicy
        }
      : stateToUpdate.snapshot;
    const liveSource = resolveAssignmentLmsSyncSource({
      actor: input.actor,
      assertTenantScoped: input.dependencies.assertTenantScoped,
      request,
      snapshot: liveSnapshot
    });
    const syncRun = createLmsSyncRun(
      liveSnapshot,
      liveSource.assignment,
      liveSource.integration.id,
      input.actor,
      "synced",
      {
        externalUrl,
        id: input.dependencies.syncRunIdFactory?.()
      }
    );

    return applySyncedAssignmentToLmsStatePatch({
      assignmentId: request.assignmentId,
      auditEntries: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "assignment.lms_synced",
          "assignment",
          liveSource.assignment.id,
          lmsSyncedAuditMetadata({
            externalUrl,
            integration: liveSource.integration
          })
        )
      ],
      externalUrl,
      integration: liveSource.integration,
      state: {
        ...stateToUpdate,
        snapshot: liveSnapshot
      },
      syncRun,
      syncedAt
    });
  });

  return state.snapshot;
}

export async function runLmsSyncRetryWorkflow<Actor extends LmsSyncWorkflowActor>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: LmsSyncWorkflowDependencies<Actor>;
  request: RetryLmsSyncRunInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateRetryLmsSyncRunInput(input.request);
  const usePostgresAuthoritativePersistence = assertLmsSyncMutationAuthority({
    baseSnapshot: input.baseSnapshot,
    operation: "sync retry",
    persistLmsSyncMutationToPostgres: input.dependencies.persistLmsSyncMutationToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const source = resolveRetryableLmsSyncSource({
    actor: input.actor,
    assertTenantScoped: input.dependencies.assertTenantScoped,
    request,
    snapshot: baselineSnapshot
  });
  const syncedAt = new Date().toISOString();
  const externalUrl = lmsAssignmentExternalUrl(source.assignment.id);

  if (usePostgresAuthoritativePersistence) {
    const nextAttempt = source.run.attempt + 1;
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "assignment.lms_sync.retry",
        "assignment",
        source.assignment.id,
        lmsSyncRetryAuditMetadata({
          runId: source.run.id,
          nextAttempt,
          integration: source.integration
        })
      ),
      input.dependencies.createAuditLogEntry(
        input.actor,
        "assignment.lms_synced",
        "assignment",
        source.assignment.id,
        lmsSyncedAuditMetadata({
          externalUrl,
          integration: source.integration
        })
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistLmsSyncMutationToPostgres!({
        auditLog,
        snapshot: applyRetriedLmsSyncRun({
          actor: input.actor,
          assignment: source.assignment,
          externalUrl,
          integration: source.integration,
          run: source.run,
          snapshot: baselineSnapshot,
          syncedAt
        })
      });
    input.dependencies.assertTenantScoped(input.actor, persistedSnapshot.tenant.id);
    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          assignments: input.baseSnapshot.assignments,
          classrooms: input.baseSnapshot.classrooms,
          integrations: input.baseSnapshot.integrations,
          lmsSyncRuns: input.baseSnapshot.lmsSyncRuns,
          securityPolicy: input.baseSnapshot.securityPolicy
        }
      : stateToUpdate.snapshot;
    const liveSource = resolveRetryableLmsSyncSource({
      actor: input.actor,
      assertTenantScoped: input.dependencies.assertTenantScoped,
      request,
      snapshot: liveSnapshot
    });
    const nextAttempt = liveSource.run.attempt + 1;

    return {
      ...stateToUpdate,
      snapshot: applyRetriedLmsSyncRun({
        actor: input.actor,
        assignment: liveSource.assignment,
        externalUrl,
        integration: liveSource.integration,
        run: liveSource.run,
        snapshot: liveSnapshot,
        syncedAt
      }),
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "assignment.lms_sync.retry",
          "assignment",
          liveSource.assignment.id,
          lmsSyncRetryAuditMetadata({
            runId: liveSource.run.id,
            nextAttempt,
            integration: liveSource.integration
          })
        ),
        input.dependencies.createAuditLogEntry(
          input.actor,
          "assignment.lms_synced",
          "assignment",
          liveSource.assignment.id,
          lmsSyncedAuditMetadata({
            externalUrl,
            integration: liveSource.integration
          })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}

function applySyncedLmsAssignment(input: {
  assignment: Assignment;
  externalUrl: string;
  integration: LmsIntegration;
  snapshot: EnterpriseSnapshot;
  syncedAt: string;
}): Assignment {
  const nextAssignment = {
    ...input.assignment,
    lmsSyncStatus: "synced",
    lmsIntegrationId: input.integration.id,
    lmsName: input.integration.name,
    lmsSyncedAt: input.syncedAt,
    lmsExternalUrl: input.externalUrl
  } as Assignment;
  const deliveryReadiness = computeAssignmentDeliveryReadiness(input.snapshot, nextAssignment);

  return {
    ...nextAssignment,
    deliveryReadiness,
    deliveryStatus:
      nextAssignment.deliveryStatus === "closed"
        ? "closed"
        : nextAssignment.studentVisible
          ? "delivered"
          : deliveryReadiness.status
  };
}

function resolveAssignmentLmsSyncSource<Actor extends LmsSyncWorkflowActor>(input: {
  actor: Actor;
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  request: SyncAssignmentToLmsInput;
  snapshot: EnterpriseSnapshot;
}): { assignment: Assignment; integration: LmsIntegration } {
  const assignment = input.snapshot.assignments.find(
    (item) => item.id === input.request.assignmentId
  );
  const integration = input.snapshot.integrations.find(
    (item) => item.id === input.request.integrationId
  );

  if (!assignment) {
    throw new EnterpriseRepositoryError(404, "Assignment was not found.");
  }

  input.assertTenantScoped(input.actor, assignment.tenantId);

  if (!integration) {
    throw new EnterpriseRepositoryError(404, "LMS integration was not found.");
  }

  if (integration.status !== "connected") {
    throw new EnterpriseRepositoryError(
      409,
      "LMS integration must be connected before syncing assignments."
    );
  }

  return {
    assignment,
    integration
  };
}

function resolveRetryableLmsSyncSource<Actor extends LmsSyncWorkflowActor>(input: {
  actor: Actor;
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  request: RetryLmsSyncRunInput;
  snapshot: EnterpriseSnapshot;
}): { assignment: Assignment; integration: LmsIntegration; run: LmsSyncRun } {
  const run = input.snapshot.lmsSyncRuns.find((item) => item.id === input.request.runId);

  if (run) {
    input.assertTenantScoped(input.actor, run.tenantId);
  }

  const source = assertRetryableLmsSyncRun({
    assignment: run
      ? input.snapshot.assignments.find((item) => item.id === run.assignmentId)
      : undefined,
    integration: run
      ? input.snapshot.integrations.find(
          (item) => item.id === (input.request.integrationId ?? run.integrationId)
        )
      : undefined,
    run
  });

  input.assertTenantScoped(input.actor, source.assignment.tenantId);

  return source;
}
