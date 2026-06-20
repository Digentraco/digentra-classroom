import { randomUUID } from "crypto";
import type {
  AdminNotification,
  AuditAction,
  AuditLogEntry,
  CreateEnterpriseIncidentInput,
  EnterpriseIncident,
  EnterpriseIncidentMutationResult,
  EnterpriseSnapshot,
  LaunchWorkOrder,
  TeacherSeat,
  UpdateEnterpriseIncidentInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  buildEnterpriseIncidentQueueSummary,
  enterpriseIncidentSlaStatus,
  incidentDueAt
} from "./enterpriseIncidentReadModel";
import { buildIncidentRunbookSteps } from "./enterpriseIncidentRunbook";
import {
  validateCreateEnterpriseIncidentInput,
  validateUpdateEnterpriseIncidentInput
} from "./enterpriseIncidentValidation";
import {
  buildIncidentWorkOrder,
  incidentNotificationSeverity,
  incidentOwnerRole
} from "./enterpriseLaunchWorkOrderFactory";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { validateTenantAdminActor } from "./enterpriseTenantAdminValidation";

export interface EnterpriseIncidentMutationActor {
  id: string;
  name: string;
  tenantId?: string;
}

export interface EnterpriseIncidentOwner {
  id: string;
  name: string;
}

export interface BuildUpdatedEnterpriseIncidentInput {
  actor: EnterpriseIncidentMutationActor;
  incident: EnterpriseIncident;
  input: UpdateEnterpriseIncidentInput;
  now: string;
  owner?: EnterpriseIncidentOwner;
  timelineIdFactory?: () => string;
}

export interface UpdatedEnterpriseIncident {
  incident: EnterpriseIncident;
  runbookStepUpdated: boolean;
}

export interface ApplyEnterpriseIncidentSnapshotPatchInput {
  incidentId: string;
  nextIncident: EnterpriseIncident;
  now: string;
  previousIncident: EnterpriseIncident;
  snapshot: EnterpriseSnapshot;
}

export interface EnterpriseIncidentCreationArtifacts {
  incident: EnterpriseIncident;
  notification: AdminNotification;
  workOrder?: LaunchWorkOrder;
}

export interface EnterpriseIncidentWorkflowActor extends EnterpriseIncidentMutationActor {
  tenantId: string;
}

export interface EnterpriseIncidentWorkflowDependencies<
  Actor extends EnterpriseIncidentWorkflowActor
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
  persistEnterpriseIncidentMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function shouldUsePostgresAuthoritativeEnterpriseIncidentPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertEnterpriseIncidentPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  operation: "create" | "update";
  persistEnterpriseIncidentMutationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeEnterpriseIncidentPersistence()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      `PostgreSQL-authoritative enterprise incident ${input.operation} requires a PostgreSQL-backed base snapshot.`
    );
  }

  if (!input.persistEnterpriseIncidentMutationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      `PostgreSQL-authoritative enterprise incident persistence is required before incident ${input.operation} in production.`
    );
  }

  return true;
}

function validateEnterpriseIncidentWorkflowActor<
  Actor extends EnterpriseIncidentWorkflowActor
>(actor: Actor): Actor {
  const validatedActor = validateTenantAdminActor(
    actor,
    "Enterprise incident workflow actor is invalid"
  );

  return {
    ...actor,
    id: validatedActor.id,
    name: validatedActor.name,
    tenantId: validatedActor.tenantId
  };
}

function assertEnterpriseIncidentSnapshotTenantScoped(input: {
  actor: EnterpriseIncidentWorkflowActor;
  label: string;
  snapshot: EnterpriseSnapshot;
}): void {
  if (input.snapshot.tenant.id !== input.actor.tenantId) {
    throw new EnterpriseRepositoryError(
      403,
      `${input.label} is not scoped to the acting tenant.`
    );
  }
}

function assertEnterpriseIncidentRecordTenantScoped<
  Actor extends EnterpriseIncidentWorkflowActor
>(input: {
  actor: Actor;
  incident: EnterpriseIncident;
  label?: string;
  dependencies: Pick<
    EnterpriseIncidentWorkflowDependencies<Actor>,
    "assertTenantScoped"
  >;
}): void {
  if (input.incident.tenantId !== input.actor.tenantId) {
    throw new EnterpriseRepositoryError(
      403,
      `${input.label ?? "Enterprise incident record"} is not scoped to the acting tenant.`
    );
  }

  input.dependencies.assertTenantScoped(input.actor, input.incident.tenantId);
}

function assertEnterpriseIncidentWorkOrderTenantScoped<
  Actor extends EnterpriseIncidentWorkflowActor
>(input: {
  actor: Actor;
  label?: string;
  workOrder?: LaunchWorkOrder;
  dependencies: Pick<
    EnterpriseIncidentWorkflowDependencies<Actor>,
    "assertTenantScoped"
  >;
}): void {
  if (input.workOrder) {
    if (input.workOrder.tenantId !== input.actor.tenantId) {
      throw new EnterpriseRepositoryError(
        403,
        `${input.label ?? "Enterprise incident work order"} is not scoped to the acting tenant.`
      );
    }

    input.dependencies.assertTenantScoped(input.actor, input.workOrder.tenantId);
  }
}

export interface BuildEnterpriseIncidentCreationArtifactsInput {
  actor: EnterpriseIncidentMutationActor & { tenantId: string };
  idFactory?: {
    incidentId?: () => string;
    notificationId?: () => string;
    timelineId?: () => string;
  };
  input: CreateEnterpriseIncidentInput;
  now: string;
  owner?: EnterpriseIncidentOwner;
  snapshot: EnterpriseSnapshot;
}

export function resolveEnterpriseIncidentOwner(input: {
  actor: EnterpriseIncidentMutationActor;
  ownerUserId?: string;
  teachers: Pick<TeacherSeat, "id" | "name">[];
}): EnterpriseIncidentOwner | undefined {
  if (!input.ownerUserId) {
    return undefined;
  }

  if (input.ownerUserId === input.actor.id) {
    return {
      id: input.actor.id,
      name: input.actor.name
    };
  }

  const owner = input.teachers.find((teacher) => teacher.id === input.ownerUserId);

  if (!owner) {
    throw new EnterpriseRepositoryError(404, "Incident owner was not found.");
  }

  return {
    id: owner.id,
    name: owner.name
  };
}

export function buildEnterpriseIncidentCreationArtifacts(
  input: BuildEnterpriseIncidentCreationArtifactsInput
): EnterpriseIncidentCreationArtifacts {
  const title = input.input.title.trim();
  const description = input.input.description.trim();

  if (!title || !description) {
    throw new EnterpriseRepositoryError(400, "Incident title and description are required.");
  }

  const ownerRole = input.input.ownerRole ?? incidentOwnerRole(input.input.category);
  const notification: AdminNotification = {
    id: input.idFactory?.notificationId?.() ?? defaultIncidentNotificationId(),
    tenantId: input.actor.tenantId,
    category: "incident_response",
    severity: incidentNotificationSeverity(input.input.severity),
    status: "unread",
    title: `${input.input.severity.toUpperCase()} incident: ${title}`,
    message: input.input.note?.trim() || description,
    entityType: "enterprise_incident",
    createdAt: input.now
  };
  const incident: EnterpriseIncident = {
    id: input.idFactory?.incidentId?.() ?? defaultIncidentId(),
    tenantId: input.actor.tenantId,
    title,
    description,
    category: input.input.category,
    severity: input.input.severity,
    status: "open",
    impact: input.input.impact?.trim() || "Impact assessment pending.",
    ownerRole,
    ownerUserId: input.owner?.id,
    ownerName: input.owner?.name,
    sourceEntityType: input.input.sourceEntityType,
    sourceEntityId: input.input.sourceEntityId,
    notificationId: notification.id,
    dueAt: incidentDueAt(input.now, input.input.severity),
    runbookSteps: buildIncidentRunbookSteps({
      severity: input.input.severity,
      createdAt: input.now,
      ownerRole
    }),
    timeline: [
      {
        id: input.idFactory?.timelineId?.() ?? defaultIncidentTimelineId(),
        type: "created",
        actorId: input.actor.id,
        actorName: input.actor.name,
        message: input.input.note?.trim() || "Incident opened from enterprise command center.",
        createdAt: input.now
      }
    ],
    createdAt: input.now,
    updatedAt: input.now
  };
  incident.slaStatus = enterpriseIncidentSlaStatus(incident);
  const notificationWithEntity: AdminNotification = {
    ...notification,
    entityId: incident.id
  };
  const workOrder =
    input.input.createWorkOrder === false
      ? undefined
      : buildIncidentWorkOrder({ snapshot: input.snapshot, incident, actor: input.actor });
  const incidentWithWorkOrder = workOrder ? { ...incident, workOrderId: workOrder.id } : incident;

  return {
    incident: incidentWithWorkOrder,
    notification: notificationWithEntity,
    workOrder
  };
}

export function buildUpdatedEnterpriseIncident(
  input: BuildUpdatedEnterpriseIncidentInput
): UpdatedEnterpriseIncident {
  const nextStatus = input.input.status ?? input.incident.status;
  const nextSeverity = input.input.severity ?? input.incident.severity;
  const runbookStepUpdated = Boolean(input.input.runbookStepId && input.input.runbookStepStatus);
  const timelineId = input.timelineIdFactory ?? defaultIncidentTimelineId;
  const nextRunbookSteps = input.incident.runbookSteps.map((step) =>
    step.id === input.input.runbookStepId && input.input.runbookStepStatus
      ? {
          ...step,
          status: input.input.runbookStepStatus,
          evidence: input.input.evidence?.trim() || step.evidence,
          completedAt: input.input.runbookStepStatus === "completed" ? input.now : step.completedAt
        }
      : step
  );
  const timeline: EnterpriseIncident["timeline"] = [
    ...(input.input.status && input.input.status !== input.incident.status
      ? [
          {
            id: timelineId(),
            type: "status_changed" as const,
            actorId: input.actor.id,
            actorName: input.actor.name,
            message:
              input.input.note?.trim() ||
              `Status changed to ${input.input.status.replace(/_/g, " ")}.`,
            createdAt: input.now
          }
        ]
      : []),
    ...(input.owner && input.owner.id !== input.incident.ownerUserId
      ? [
          {
            id: timelineId(),
            type: "owner_changed" as const,
            actorId: input.actor.id,
            actorName: input.actor.name,
            message: input.input.note?.trim() || `Owner changed to ${input.owner.name}.`,
            createdAt: input.now
          }
        ]
      : []),
    ...(runbookStepUpdated
      ? [
          {
            id: timelineId(),
            type: "runbook_updated" as const,
            actorId: input.actor.id,
            actorName: input.actor.name,
            message: input.input.note?.trim() || "Incident runbook step was updated.",
            createdAt: input.now
          }
        ]
      : []),
    ...input.incident.timeline
  ];
  const nextIncident: EnterpriseIncident = {
    ...input.incident,
    status: nextStatus,
    severity: nextSeverity,
    ownerUserId: input.owner?.id ?? input.incident.ownerUserId,
    ownerName: input.input.ownerName?.trim() || input.owner?.name || input.incident.ownerName,
    dueAt: input.input.severity ? incidentDueAt(input.incident.createdAt, nextSeverity) : input.incident.dueAt,
    runbookSteps: nextRunbookSteps,
    timeline,
    acknowledgedAt:
      nextStatus === "triaging" && !input.incident.acknowledgedAt
        ? input.now
        : input.incident.acknowledgedAt,
    mitigatedAt:
      nextStatus === "mitigating" && !input.incident.mitigatedAt
        ? input.now
        : input.incident.mitigatedAt,
    resolvedAt:
      nextStatus === "resolved" && !input.incident.resolvedAt
        ? input.now
        : input.incident.resolvedAt,
    updatedAt: input.now
  };
  nextIncident.slaStatus = enterpriseIncidentSlaStatus(nextIncident);
  nextIncident.slaBreachedAt =
    nextIncident.slaStatus === "breached"
      ? nextIncident.slaBreachedAt ?? input.now
      : nextIncident.slaBreachedAt;

  return {
    incident: nextIncident,
    runbookStepUpdated
  };
}

export function applyEnterpriseIncidentCreationSnapshotPatch(input: {
  incident: EnterpriseIncident;
  notification: AdminNotification;
  snapshot: EnterpriseSnapshot;
  workOrder?: LaunchWorkOrder;
}): EnterpriseSnapshot {
  return {
    ...input.snapshot,
    adminNotifications: [input.notification, ...input.snapshot.adminNotifications],
    enterpriseIncidents: [input.incident, ...input.snapshot.enterpriseIncidents],
    launchWorkOrders: input.workOrder
      ? [input.workOrder, ...input.snapshot.launchWorkOrders]
      : input.snapshot.launchWorkOrders
  };
}

export function applyEnterpriseIncidentSnapshotPatch(
  input: ApplyEnterpriseIncidentSnapshotPatchInput
): EnterpriseSnapshot {
  return {
    ...input.snapshot,
    enterpriseIncidents: input.snapshot.enterpriseIncidents.map((item) =>
      item.id === input.incidentId ? input.nextIncident : item
    ),
    launchWorkOrders:
      input.nextIncident.status === "resolved" && input.previousIncident.workOrderId
        ? input.snapshot.launchWorkOrders.map((workOrder) =>
            workOrder.id === input.previousIncident.workOrderId
              ? {
                  ...workOrder,
                  status: "completed",
                  completedAt: input.now,
                  updatedAt: input.now
                }
              : workOrder
          )
        : input.snapshot.launchWorkOrders
  };
}

export function enterpriseIncidentCreatedAuditMetadata(input: {
  incident: EnterpriseIncident;
  workOrder?: LaunchWorkOrder;
}): Record<string, null | string> {
  return {
    category: input.incident.category,
    notificationId: input.incident.notificationId ?? null,
    severity: input.incident.severity,
    status: input.incident.status,
    workOrderId: input.workOrder?.id ?? null
  };
}

export function enterpriseIncidentWorkOrderCreatedAuditMetadata(
  incident: EnterpriseIncident
): Record<string, string> {
  return {
    category: incident.category,
    incidentId: incident.id,
    severity: incident.severity
  };
}

export function enterpriseIncidentRunbookAuditMetadata(
  input: UpdateEnterpriseIncidentInput
): Record<string, boolean | null | string> {
  return {
    runbookStepId: input.runbookStepId ?? null,
    runbookStepStatus: input.runbookStepStatus ?? null,
    evidenceAttached: Boolean(input.evidence?.trim())
  };
}

export function enterpriseIncidentUpdateAuditMetadata(
  incident: EnterpriseIncident
): Record<string, null | string> {
  return {
    status: incident.status,
    severity: incident.severity,
    slaStatus: incident.slaStatus ?? null,
    ownerUserId: incident.ownerUserId ?? null
  };
}

export async function runEnterpriseIncidentCreationWorkflow<
  Actor extends EnterpriseIncidentWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: EnterpriseIncidentWorkflowDependencies<Actor>;
  request: CreateEnterpriseIncidentInput;
}): Promise<EnterpriseIncidentMutationResult> {
  const request = validateCreateEnterpriseIncidentInput(input.request);
  const actor = validateEnterpriseIncidentWorkflowActor(input.actor);
  if (input.baseSnapshot) {
    assertEnterpriseIncidentSnapshotTenantScoped({
      actor,
      label: "Enterprise incident creation base snapshot",
      snapshot: input.baseSnapshot
    });
    input.dependencies.assertTenantScoped(actor, input.baseSnapshot.tenant.id);
  }
  const usePostgresAuthoritativePersistence =
    assertEnterpriseIncidentPersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      operation: "create",
      persistEnterpriseIncidentMutationToPostgres:
        input.dependencies.persistEnterpriseIncidentMutationToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  assertEnterpriseIncidentSnapshotTenantScoped({
    actor,
    label: "Enterprise incident creation baseline snapshot",
    snapshot: baselineSnapshot
  });
  input.dependencies.assertTenantScoped(actor, baselineSnapshot.tenant.id);

  const now = new Date().toISOString();
  const owner = resolveEnterpriseIncidentOwner({
    actor,
    ownerUserId: request.ownerUserId,
    teachers: baselineSnapshot.teachers
  });
  const { incident, notification, workOrder } = buildEnterpriseIncidentCreationArtifacts({
    actor,
    input: request,
    now,
    owner,
    snapshot: baselineSnapshot
  });

  if (usePostgresAuthoritativePersistence) {
    const snapshot = applyEnterpriseIncidentCreationSnapshotPatch({
      incident,
      notification,
      snapshot: baselineSnapshot,
      workOrder
    });
    assertEnterpriseIncidentSnapshotTenantScoped({
      actor,
      label: "Enterprise incident creation persistence snapshot",
      snapshot
    });
    input.dependencies.assertTenantScoped(actor, snapshot.tenant.id);
    assertEnterpriseIncidentRecordTenantScoped({
      actor,
      dependencies: input.dependencies,
      incident
    });
    assertEnterpriseIncidentWorkOrderTenantScoped({
      actor,
      dependencies: input.dependencies,
      workOrder
    });
    const auditLog = [
      ...(workOrder
        ? [
            input.dependencies.createAuditLogEntry(
              actor,
              "incident.work_order.created",
              "launch_work_order",
              workOrder.id,
              enterpriseIncidentWorkOrderCreatedAuditMetadata(incident)
            )
          ]
        : []),
      input.dependencies.createAuditLogEntry(
        actor,
        "incident.created",
        "enterprise_incident",
        incident.id,
        enterpriseIncidentCreatedAuditMetadata({ incident, workOrder })
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistEnterpriseIncidentMutationToPostgres!({
        auditLog,
        snapshot
      });
    assertEnterpriseIncidentSnapshotTenantScoped({
      actor,
      label: "Persisted enterprise incident creation snapshot",
      snapshot: persistedSnapshot
    });
    input.dependencies.assertTenantScoped(actor, persistedSnapshot.tenant.id);
    const nextIncident =
      persistedSnapshot.enterpriseIncidents.find((item) => item.id === incident.id) ??
      incident;
    assertEnterpriseIncidentRecordTenantScoped({
      actor,
      dependencies: input.dependencies,
      incident: nextIncident
    });
    const persistedWorkOrder = workOrder
      ? persistedSnapshot.launchWorkOrders.find((item) => item.id === workOrder.id) ??
        workOrder
      : undefined;
    assertEnterpriseIncidentWorkOrderTenantScoped({
      actor,
      dependencies: input.dependencies,
      workOrder: persistedWorkOrder
    });

    return {
      snapshot: persistedSnapshot,
      incident: nextIncident,
      queue: buildEnterpriseIncidentQueueSummary(persistedSnapshot),
      workOrder: persistedWorkOrder
    };
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    assertEnterpriseIncidentSnapshotTenantScoped({
      actor,
      label: "Enterprise incident creation live snapshot",
      snapshot: liveSnapshot
    });
    input.dependencies.assertTenantScoped(actor, liveSnapshot.tenant.id);
    assertEnterpriseIncidentRecordTenantScoped({
      actor,
      dependencies: input.dependencies,
      incident
    });
    assertEnterpriseIncidentWorkOrderTenantScoped({
      actor,
      dependencies: input.dependencies,
      workOrder
    });

    return {
      ...stateToUpdate,
      snapshot: applyEnterpriseIncidentCreationSnapshotPatch({
        incident,
        notification,
        snapshot: liveSnapshot,
        workOrder
      }),
      auditLog: [
        ...(workOrder
          ? [
              input.dependencies.createAuditLogEntry(
                actor,
                "incident.work_order.created",
                "launch_work_order",
                workOrder.id,
                enterpriseIncidentWorkOrderCreatedAuditMetadata(incident)
              )
            ]
          : []),
        input.dependencies.createAuditLogEntry(
          actor,
          "incident.created",
          "enterprise_incident",
          incident.id,
          enterpriseIncidentCreatedAuditMetadata({ incident, workOrder })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });
  assertEnterpriseIncidentSnapshotTenantScoped({
    actor,
    label: "Enterprise incident creation final snapshot",
    snapshot: state.snapshot
  });
  input.dependencies.assertTenantScoped(actor, state.snapshot.tenant.id);
  const nextIncident =
    state.snapshot.enterpriseIncidents.find((item) => item.id === incident.id) ?? incident;
  assertEnterpriseIncidentRecordTenantScoped({
    actor,
    dependencies: input.dependencies,
    incident: nextIncident
  });
  const savedWorkOrder = workOrder
    ? state.snapshot.launchWorkOrders.find((item) => item.id === workOrder.id) ?? workOrder
    : undefined;
  assertEnterpriseIncidentWorkOrderTenantScoped({
    actor,
    dependencies: input.dependencies,
    workOrder: savedWorkOrder
  });

  return {
    snapshot: state.snapshot,
    incident: nextIncident,
    queue: buildEnterpriseIncidentQueueSummary(state.snapshot),
    workOrder: savedWorkOrder
  };
}

export async function runEnterpriseIncidentUpdateWorkflow<
  Actor extends EnterpriseIncidentWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: EnterpriseIncidentWorkflowDependencies<Actor>;
  request: UpdateEnterpriseIncidentInput;
}): Promise<EnterpriseIncidentMutationResult> {
  const request = validateUpdateEnterpriseIncidentInput(input.request);
  const actor = validateEnterpriseIncidentWorkflowActor(input.actor);
  if (input.baseSnapshot) {
    assertEnterpriseIncidentSnapshotTenantScoped({
      actor,
      label: "Enterprise incident update base snapshot",
      snapshot: input.baseSnapshot
    });
    input.dependencies.assertTenantScoped(actor, input.baseSnapshot.tenant.id);
  }
  const usePostgresAuthoritativePersistence =
    assertEnterpriseIncidentPersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      operation: "update",
      persistEnterpriseIncidentMutationToPostgres:
        input.dependencies.persistEnterpriseIncidentMutationToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  assertEnterpriseIncidentSnapshotTenantScoped({
    actor,
    label: "Enterprise incident update baseline snapshot",
    snapshot: baselineSnapshot
  });
  input.dependencies.assertTenantScoped(actor, baselineSnapshot.tenant.id);
  const incident = baselineSnapshot.enterpriseIncidents.find(
    (item) => item.id === request.id
  );

  if (!incident) {
    throw new EnterpriseRepositoryError(404, "Enterprise incident was not found.");
  }

  input.dependencies.assertTenantScoped(actor, incident.tenantId);

  const now = new Date().toISOString();
  const owner = resolveEnterpriseIncidentOwner({
    actor,
    ownerUserId: request.ownerUserId,
    teachers: baselineSnapshot.teachers
  });
  const {
    incident: nextIncident,
    runbookStepUpdated
  } = buildUpdatedEnterpriseIncident({
    actor,
    incident,
    input: request,
    now,
    owner
  });

  if (usePostgresAuthoritativePersistence) {
    const snapshot = applyEnterpriseIncidentSnapshotPatch({
      incidentId: request.id,
      nextIncident,
      now,
      previousIncident: incident,
      snapshot: baselineSnapshot
    });
    assertEnterpriseIncidentSnapshotTenantScoped({
      actor,
      label: "Enterprise incident update persistence snapshot",
      snapshot
    });
    input.dependencies.assertTenantScoped(actor, snapshot.tenant.id);
    assertEnterpriseIncidentRecordTenantScoped({
      actor,
      dependencies: input.dependencies,
      incident: nextIncident
    });
    const auditLog = [
      ...(runbookStepUpdated
        ? [
            input.dependencies.createAuditLogEntry(
              actor,
              "incident.runbook_step.updated",
              "enterprise_incident",
              request.id,
              enterpriseIncidentRunbookAuditMetadata(request)
            )
          ]
        : []),
      input.dependencies.createAuditLogEntry(
        actor,
        "incident.updated",
        "enterprise_incident",
        request.id,
        enterpriseIncidentUpdateAuditMetadata(nextIncident)
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistEnterpriseIncidentMutationToPostgres!({
        auditLog,
        snapshot
      });
    assertEnterpriseIncidentSnapshotTenantScoped({
      actor,
      label: "Persisted enterprise incident update snapshot",
      snapshot: persistedSnapshot
    });
    input.dependencies.assertTenantScoped(actor, persistedSnapshot.tenant.id);
    const savedIncident =
      persistedSnapshot.enterpriseIncidents.find((item) => item.id === request.id) ??
      nextIncident;
    assertEnterpriseIncidentRecordTenantScoped({
      actor,
      dependencies: input.dependencies,
      incident: savedIncident
    });
    const persistedWorkOrder = savedIncident.workOrderId
      ? persistedSnapshot.launchWorkOrders.find(
          (item) => item.id === savedIncident.workOrderId
        )
      : undefined;
    assertEnterpriseIncidentWorkOrderTenantScoped({
      actor,
      dependencies: input.dependencies,
      workOrder: persistedWorkOrder
    });

    return {
      snapshot: persistedSnapshot,
      incident: savedIncident,
      queue: buildEnterpriseIncidentQueueSummary(persistedSnapshot),
      workOrder: persistedWorkOrder
    };
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot ?? stateToUpdate.snapshot;
    assertEnterpriseIncidentSnapshotTenantScoped({
      actor,
      label: "Enterprise incident update live snapshot",
      snapshot: liveSnapshot
    });
    input.dependencies.assertTenantScoped(actor, liveSnapshot.tenant.id);
    const liveIncident = liveSnapshot.enterpriseIncidents.find(
      (item) => item.id === request.id
    );

    if (!liveIncident) {
      throw new EnterpriseRepositoryError(404, "Enterprise incident was not found.");
    }

    input.dependencies.assertTenantScoped(actor, liveIncident.tenantId);
    const liveOwner = resolveEnterpriseIncidentOwner({
      actor,
      ownerUserId: request.ownerUserId,
      teachers: liveSnapshot.teachers
    });
    const {
      incident: liveNextIncident,
      runbookStepUpdated: liveRunbookStepUpdated
    } = buildUpdatedEnterpriseIncident({
      actor,
      incident: liveIncident,
      input: request,
      now,
      owner: liveOwner
    });
    assertEnterpriseIncidentRecordTenantScoped({
      actor,
      dependencies: input.dependencies,
      incident: liveNextIncident
    });

    return {
      ...stateToUpdate,
      snapshot: applyEnterpriseIncidentSnapshotPatch({
        incidentId: request.id,
        nextIncident: liveNextIncident,
        now,
        previousIncident: liveIncident,
        snapshot: liveSnapshot
      }),
      auditLog: [
        ...(liveRunbookStepUpdated
          ? [
              input.dependencies.createAuditLogEntry(
                actor,
                "incident.runbook_step.updated",
                "enterprise_incident",
                request.id,
                enterpriseIncidentRunbookAuditMetadata(request)
              )
            ]
          : []),
        input.dependencies.createAuditLogEntry(
          actor,
          "incident.updated",
          "enterprise_incident",
          request.id,
          enterpriseIncidentUpdateAuditMetadata(liveNextIncident)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });
  assertEnterpriseIncidentSnapshotTenantScoped({
    actor,
    label: "Enterprise incident update final snapshot",
    snapshot: state.snapshot
  });
  input.dependencies.assertTenantScoped(actor, state.snapshot.tenant.id);
  const savedIncident =
    state.snapshot.enterpriseIncidents.find((item) => item.id === request.id) ?? nextIncident;
  assertEnterpriseIncidentRecordTenantScoped({
    actor,
    dependencies: input.dependencies,
    incident: savedIncident
  });
  const savedWorkOrder = savedIncident.workOrderId
    ? state.snapshot.launchWorkOrders.find((item) => item.id === savedIncident.workOrderId)
    : undefined;
  assertEnterpriseIncidentWorkOrderTenantScoped({
    actor,
    dependencies: input.dependencies,
    workOrder: savedWorkOrder
  });

  return {
    snapshot: state.snapshot,
    incident: savedIncident,
    queue: buildEnterpriseIncidentQueueSummary(state.snapshot),
    workOrder: savedWorkOrder
  };
}

function defaultIncidentTimelineId(): string {
  return `incident_timeline_${randomUUID().slice(0, 8)}`;
}

function defaultIncidentId(): string {
  return `incident_${Date.now()}_${randomUUID().slice(0, 8)}`;
}

function defaultIncidentNotificationId(): string {
  return `notification_incident_${Date.now()}_${randomUUID().slice(0, 8)}`;
}
