import { randomUUID } from "crypto";
import type {
  Assignment,
  AssignmentRubric,
  AuditAction,
  AuditLogEntry,
  CurriculumStandard,
  EnterpriseRole,
  EnterpriseSnapshot,
  UpsertAssignmentRubricInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  validateLearningWorkflowActor,
  validateUpsertAssignmentRubricInput
} from "./enterpriseLearningValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";

export interface NormalizeEnterpriseAssignmentsInput {
  assignments: Assignment[];
  tenantId: string;
}

export interface BuildAssignmentRubricInput {
  assignment: Assignment;
  input: UpsertAssignmentRubricInput;
  now: string;
  requestedStandardIds: string[];
  rubricIdFactory: () => string;
  tenantId: string;
}

export interface ApplyAssignmentRubricStatePatchInput {
  assignmentId: string;
  auditEntries: AuditLogEntry[];
  rubric: AssignmentRubric;
  state: EnterpriseStateFile;
}

export interface AssignmentRubricUpsertActor {
  id: string;
  roles: EnterpriseRole[];
  tenantId: string;
}

export interface AssignmentRubricUpsertWorkflowDependencies<
  Actor extends AssignmentRubricUpsertActor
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
  now?: () => string;
  persistAssignmentRubricMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  rubricIdFactory?: () => string;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export function assignmentRubricRequestedStandardIds(
  input: UpsertAssignmentRubricInput
): string[] {
  return Array.from(
    new Set([
      ...input.standardIds,
      ...input.criteria.flatMap((criterion) => criterion.standardIds)
    ])
  );
}

export function assertKnownAssignmentRubricStandards(input: {
  curriculumStandards: Pick<CurriculumStandard, "id">[];
  requestedStandardIds: string[];
}): void {
  const knownStandardIds = new Set(input.curriculumStandards.map((standard) => standard.id));
  const unknownStandardIds = input.requestedStandardIds.filter((id) => !knownStandardIds.has(id));

  if (unknownStandardIds.length) {
    throw new EnterpriseRepositoryError(
      400,
      `Unknown curriculum standard id(s): ${unknownStandardIds.join(", ")}`
    );
  }
}

export function buildAssignmentRubric(input: BuildAssignmentRubricInput): AssignmentRubric {
  return {
    id: input.assignment.rubric?.id ?? input.rubricIdFactory(),
    tenantId: input.tenantId,
    assignmentId: input.assignment.id,
    title: input.input.title.trim(),
    standardIds: input.requestedStandardIds,
    createdAt: input.assignment.rubric?.createdAt ?? input.now,
    updatedAt: input.now,
    criteria: input.input.criteria.map((criterion, index) => ({
      id: criterion.id?.trim() || `crit_${Date.now()}_${index}`,
      label: criterion.label.trim(),
      description: criterion.description.trim(),
      maxScore: Math.max(1, Math.round(criterion.maxScore)),
      standardIds: Array.from(new Set(criterion.standardIds))
    }))
  };
}

export function applyAssignmentRubricSnapshotPatch(input: {
  assignmentId: string;
  rubric: AssignmentRubric;
  snapshot: EnterpriseSnapshot;
}): EnterpriseSnapshot {
  return {
    ...input.snapshot,
    assignments: input.snapshot.assignments.map((item) =>
      item.id === input.assignmentId
        ? {
            ...item,
            rubric: input.rubric,
            standardIds: input.rubric.standardIds
          }
        : item
    )
  };
}

export function applyAssignmentRubricStatePatch(
  input: ApplyAssignmentRubricStatePatchInput
): EnterpriseStateFile {
  return {
    ...input.state,
    snapshot: applyAssignmentRubricSnapshotPatch({
      assignmentId: input.assignmentId,
      rubric: input.rubric,
      snapshot: input.state.snapshot
    }),
    auditLog: [...input.auditEntries, ...input.state.auditLog]
  };
}

export function assignmentRubricUpdatedAuditMetadata(
  rubric: AssignmentRubric
): Record<string, number | string> {
  return {
    rubricId: rubric.id,
    criteria: rubric.criteria.length,
    standards: rubric.standardIds.length
  };
}

function canUpdateAssignmentRubric(input: {
  actor: AssignmentRubricUpsertActor;
  classroom?: { teacherId?: string };
}): boolean {
  const isTenantWideActor = input.actor.roles.some((role) =>
    ["owner", "school_admin", "curriculum_lead"].includes(role)
  );

  return isTenantWideActor || input.classroom?.teacherId === input.actor.id;
}

function assertAssignmentRubricUpsertAllowed(input: {
  actor: AssignmentRubricUpsertActor;
  assignment: Assignment;
  snapshot: EnterpriseSnapshot;
}): void {
  const classroom = input.snapshot.classrooms.find(
    (item) => item.id === input.assignment.classroomId
  );

  if (!canUpdateAssignmentRubric({ actor: input.actor, classroom })) {
    throw new EnterpriseRepositoryError(
      403,
      "Teachers can only update rubrics for their own classroom assignments."
    );
  }
}

function shouldUsePostgresAuthoritativeAssignmentRubricPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertAssignmentRubricPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistAssignmentRubricMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeAssignmentRubricPersistence()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistAssignmentRubricMutationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative assignment rubric upsert requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

function validateAssignmentRubricUpsertActor<
  Actor extends AssignmentRubricUpsertActor
>(actor: Actor): Actor {
  const validatedActor = validateLearningWorkflowActor(
    actor,
    "Enterprise assignment rubric actor is invalid"
  );

  return {
    ...actor,
    id: validatedActor.id,
    roles: validatedActor.roles,
    tenantId: validatedActor.tenantId
  };
}

export async function runAssignmentRubricUpsertWorkflow<
  Actor extends AssignmentRubricUpsertActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: AssignmentRubricUpsertWorkflowDependencies<Actor>;
  request: UpsertAssignmentRubricInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUpsertAssignmentRubricInput(input.request);
  const actor = validateAssignmentRubricUpsertActor(input.actor);
  const usePostgresAuthoritativePersistence = assertAssignmentRubricPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    persistAssignmentRubricMutationToPostgres:
      input.dependencies.persistAssignmentRubricMutationToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const assignment = baselineSnapshot.assignments.find(
    (item) => item.id === request.assignmentId
  );

  if (!assignment) {
    throw new EnterpriseRepositoryError(404, "Assignment was not found.");
  }

  input.dependencies.assertTenantScoped(actor, assignment.tenantId);
  assertAssignmentRubricUpsertAllowed({
    actor,
    assignment,
    snapshot: baselineSnapshot
  });

  const requestedStandardIds = assignmentRubricRequestedStandardIds(request);
  assertKnownAssignmentRubricStandards({
    curriculumStandards: baselineSnapshot.curriculumStandards,
    requestedStandardIds
  });

  const now = input.dependencies.now?.() ?? new Date().toISOString();
  let savedRubric: AssignmentRubric | undefined;

  if (usePostgresAuthoritativePersistence) {
    const rubric = buildAssignmentRubric({
      assignment,
      input: request,
      now,
      requestedStandardIds,
      rubricIdFactory:
        input.dependencies.rubricIdFactory ??
        (() => `rubric_${Date.now()}_${randomUUID().slice(0, 8)}`),
      tenantId: actor.tenantId
    });
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        actor,
        "assignment.rubric.updated",
        "assignment",
        assignment.id,
        assignmentRubricUpdatedAuditMetadata(rubric)
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistAssignmentRubricMutationToPostgres!({
        auditLog,
        snapshot: applyAssignmentRubricSnapshotPatch({
          assignmentId: assignment.id,
          rubric,
          snapshot: baselineSnapshot
        })
      });
    const persistedAssignment = persistedSnapshot.assignments.find(
      (item) => item.id === assignment.id
    );

    if (!persistedAssignment?.rubric) {
      throw new EnterpriseRepositoryError(500, "Assignment rubric was not persisted.");
    }

    input.dependencies.assertTenantScoped(actor, persistedAssignment.tenantId);

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          assignments: input.baseSnapshot.assignments,
          classrooms: input.baseSnapshot.classrooms,
          curriculumStandards: input.baseSnapshot.curriculumStandards
        }
      : stateToUpdate.snapshot;
    const liveAssignment = liveSnapshot.assignments.find(
      (item) => item.id === request.assignmentId
    );

    if (!liveAssignment) {
      throw new EnterpriseRepositoryError(404, "Assignment was not found.");
    }

    input.dependencies.assertTenantScoped(actor, liveAssignment.tenantId);
    assertAssignmentRubricUpsertAllowed({
      actor,
      assignment: liveAssignment,
      snapshot: liveSnapshot
    });
    assertKnownAssignmentRubricStandards({
      curriculumStandards: liveSnapshot.curriculumStandards,
      requestedStandardIds
    });

    const rubric = buildAssignmentRubric({
      assignment: liveAssignment,
      input: request,
      now,
      requestedStandardIds,
      rubricIdFactory:
        input.dependencies.rubricIdFactory ??
        (() => `rubric_${Date.now()}_${randomUUID().slice(0, 8)}`),
      tenantId: actor.tenantId
    });
    savedRubric = rubric;

    return applyAssignmentRubricStatePatch({
      assignmentId: liveAssignment.id,
      auditEntries: [
        input.dependencies.createAuditLogEntry(
          actor,
          "assignment.rubric.updated",
          "assignment",
          liveAssignment.id,
          assignmentRubricUpdatedAuditMetadata(rubric)
        )
      ],
      rubric,
      state: {
        ...stateToUpdate,
        snapshot: liveSnapshot
      }
    });
  });

  if (!savedRubric) {
    throw new EnterpriseRepositoryError(500, "Assignment rubric was not saved.");
  }

  return state.snapshot;
}

export function normalizeAssignmentRubric(
  rubric: AssignmentRubric | undefined,
  assignmentId: string,
  tenantId: string,
  fallbackStandardIds: string[]
): AssignmentRubric | undefined {
  if (!rubric) {
    return undefined;
  }

  const criteria = rubric.criteria.map((criterion, index) => ({
    ...criterion,
    id: criterion.id || `crit_${index + 1}`,
    label: criterion.label.trim(),
    description: criterion.description.trim(),
    maxScore: Math.max(1, Math.round(criterion.maxScore)),
    standardIds: Array.from(new Set(criterion.standardIds ?? []))
  }));
  const criteriaStandardIds = criteria.flatMap((criterion) => criterion.standardIds);

  return {
    ...rubric,
    tenantId: rubric.tenantId ?? tenantId,
    assignmentId,
    title: rubric.title.trim() || "Assignment Rubric",
    criteria,
    standardIds: Array.from(
      new Set([...(rubric.standardIds ?? []), ...fallbackStandardIds, ...criteriaStandardIds])
    ),
    createdAt: rubric.createdAt || new Date().toISOString()
  };
}

export function normalizeEnterpriseAssignments(
  input: NormalizeEnterpriseAssignmentsInput
): Assignment[] {
  return input.assignments.map((assignment) => {
    const standardIds = Array.from(
      new Set(assignment.standardIds ?? assignment.rubric?.standardIds ?? [])
    );
    const assignmentTenantId = assignment.tenantId ?? input.tenantId;

    return {
      ...assignment,
      tenantId: assignmentTenantId,
      standardIds,
      rubric: normalizeAssignmentRubric(
        assignment.rubric,
        assignment.id,
        assignmentTenantId,
        standardIds
      )
    };
  });
}
