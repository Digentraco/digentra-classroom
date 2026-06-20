import { randomUUID } from "crypto";
import type {
  AdminNotification,
  AuditAction,
  AuditLogEntry,
  CreateLaunchApprovalWorkOrdersInput,
  CreatePolicyViolationWorkOrdersInput,
  DistrictLaunchConsole,
  DistrictLaunchUnitActionInput,
  DistrictLaunchUnitActionResult,
  EnterpriseIncident,
  EnterpriseRole,
  EnterpriseSnapshot,
  LaunchApprovalGateRequirement,
  LaunchApprovalWorkOrderResult,
  LaunchEvidencePacket,
  LaunchWorkOrder,
  OrganizationUnit,
  PolicyViolationWorkOrderResult,
  PolicyViolation
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { buildDistrictLaunchConsole } from "./enterpriseDistrictLaunchConsole";
import { buildLaunchWorkOrderQueueSummary } from "./enterpriseLaunchOperations";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import {
  validateCreateLaunchApprovalWorkOrdersInput,
  validateCreatePolicyViolationWorkOrdersInput,
  validateDistrictLaunchUnitActionInput
} from "./enterpriseLaunchWorkOrderValidation";

export interface LaunchWorkOrderFactoryActor {
  id: string;
  tenantId: string;
  name: string;
  organizationUnitId?: string;
}

export interface LaunchApprovalWorkOrderWorkflowActor extends LaunchWorkOrderFactoryActor {
  roles: EnterpriseRole[];
}

export interface LaunchApprovalWorkOrderWorkflowDependencies<
  Actor extends LaunchApprovalWorkOrderWorkflowActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  buildEnterpriseLaunchEvidencePacket: (
    snapshot: EnterpriseSnapshot,
    auditLog: AuditLogEntry[]
  ) => LaunchEvidencePacket;
  canManageAllLaunchWorkOrders: (actor: Actor) => boolean;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  persistLaunchWorkOrderCreationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface PolicyViolationWorkOrderWorkflowDependencies<
  Actor extends LaunchApprovalWorkOrderWorkflowActor
> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  canManageAllLaunchWorkOrders: (actor: Actor) => boolean;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  loadState: () => Promise<EnterpriseStateFile>;
  persistLaunchWorkOrderCreationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface DistrictLaunchUnitActionWorkflowDependencies<
  Actor extends LaunchWorkOrderFactoryActor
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
  persistDistrictLaunchUnitActionToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function shouldUsePostgresAuthoritativeDistrictLaunchUnitActionPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertDistrictLaunchUnitActionPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistDistrictLaunchUnitActionToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeDistrictLaunchUnitActionPersistence()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative district launch unit action requires a PostgreSQL-backed base snapshot."
    );
  }

  if (!input.persistDistrictLaunchUnitActionToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative district launch unit action persistence is required in production."
    );
  }

  return true;
}

function shouldUsePostgresAuthoritativeLaunchWorkOrderCreationPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertLaunchWorkOrderCreationPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  operation: "approval" | "policy_violation";
  persistLaunchWorkOrderCreationToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeLaunchWorkOrderCreationPersistence()) {
    return false;
  }

  if (!input.baseSnapshot) {
    throw new EnterpriseRepositoryError(
      503,
      `PostgreSQL-authoritative launch work-order ${input.operation} creation requires a PostgreSQL-backed base snapshot.`
    );
  }

  if (!input.persistLaunchWorkOrderCreationToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      `PostgreSQL-authoritative launch work-order persistence is required before ${input.operation} work-order creation in production.`
    );
  }

  return true;
}

export function incidentPriority(severity: EnterpriseIncident["severity"]): LaunchWorkOrder["priority"] {
  return severity === "sev1" ? "urgent" : severity === "sev2" ? "high" : "normal";
}

export function incidentNotificationSeverity(
  severity: EnterpriseIncident["severity"]
): AdminNotification["severity"] {
  return severity === "sev1" || severity === "sev2" ? "critical" : "warning";
}

export function incidentOwnerRole(category: EnterpriseIncident["category"]): EnterpriseRole {
  if (category === "ai_safety" || category === "content_delivery") {
    return "curriculum_lead";
  }

  return "school_admin";
}

function defaultOrganizationUnitId(snapshot: EnterpriseSnapshot): string | undefined {
  return (
    snapshot.organizationUnits.find((unit) => unit.type === "school" && unit.status !== "archived")?.id ??
    snapshot.organizationUnits[0]?.id
  );
}

function organizationUnitNameFor(
  snapshot: EnterpriseSnapshot,
  organizationUnitId?: string
): string | undefined {
  return organizationUnitId
    ? snapshot.organizationUnits.find((unit) => unit.id === organizationUnitId)?.name
    : undefined;
}

export function buildIncidentWorkOrder(input: {
  snapshot: EnterpriseSnapshot;
  incident: EnterpriseIncident;
  actor: LaunchWorkOrderFactoryActor;
}): LaunchWorkOrder {
  const organizationUnitId =
    input.actor.organizationUnitId ??
    defaultOrganizationUnitId(input.snapshot) ??
    input.snapshot.organizationUnits[0]?.id;
  const organizationUnitName =
    organizationUnitNameFor(input.snapshot, organizationUnitId) ?? input.snapshot.tenant.name;

  return {
    id: `launch_work_order_incident_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: input.actor.tenantId,
    organizationUnitId: organizationUnitId ?? input.actor.tenantId,
    organizationUnitName,
    category: "incident_response",
    title: `Incident response: ${input.incident.title}`,
    description: `${input.incident.description} Impact: ${input.incident.impact}`,
    priority: incidentPriority(input.incident.severity),
    status: "open",
    ownerUserId: input.incident.ownerUserId,
    ownerName: input.incident.ownerName,
    dueAt: input.incident.dueAt,
    sourceNotificationId: input.incident.notificationId,
    assignmentHistory: [],
    escalationLevel: 0,
    escalationHistory: [],
    slaStatus: "on_track",
    slaEvents: [],
    createdAt: input.incident.createdAt,
    updatedAt: input.incident.createdAt
  };
}

export function buildLaunchWorkOrderForUnitAction(
  input: DistrictLaunchUnitActionInput,
  unit: OrganizationUnit,
  actor: LaunchWorkOrderFactoryActor,
  now: string,
  notificationId?: string
): LaunchWorkOrder {
  const dueAt =
    input.action === "open_review_triage"
      ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      : input.action === "create_capacity_plan"
        ? new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString()
        : now;
  const base = {
    id: `launch_work_order_${input.action}_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: unit.tenantId ?? actor.tenantId,
    organizationUnitId: unit.id,
    organizationUnitName: unit.name,
    ownerUserId: actor.id,
    ownerName: actor.name,
    dueAt,
    sourceAction: input.action,
    sourceNotificationId: notificationId,
    createdAt: now,
    updatedAt: now
  };

  if (input.action === "open_review_triage") {
    return {
      ...base,
      category: "review_triage",
      title: `Triage launch reviews for ${unit.name}`,
      description:
        input.note?.trim() ||
        `Resolve curriculum review SLA and AI safety items blocking launch for ${unit.name}.`,
      priority: "urgent",
      status: "open"
    };
  }

  if (input.action === "create_capacity_plan") {
    return {
      ...base,
      category: "capacity_plan",
      title: `Create rollout capacity plan for ${unit.name}`,
      description:
        input.note?.trim() ||
        `Confirm seats, roster coverage, classrooms, and launch owner capacity for ${unit.name}.`,
      priority: "high",
      status: "open"
    };
  }

  return {
    ...base,
    category: "unit_activation",
    title:
      input.action === "activate_unit"
        ? `Activate ${unit.name} for rollout`
        : `Pause ${unit.name} rollout`,
    description:
      input.note?.trim() ||
      (input.action === "activate_unit"
        ? `${unit.name} was activated from the district launch console.`
        : `${unit.name} was paused from the district launch console.`),
    priority: input.action === "activate_unit" ? "high" : "normal",
    status: "completed",
    completedAt: now
  };
}

export function districtLaunchUnitActionNextStatus(
  action: DistrictLaunchUnitActionInput["action"]
): OrganizationUnit["status"] | undefined {
  if (action === "activate_unit") {
    return "active";
  }

  if (action === "pause_unit") {
    return "paused";
  }

  return undefined;
}

export function buildDistrictLaunchUnitActionNotification(input: {
  actionInput: DistrictLaunchUnitActionInput;
  actor: LaunchWorkOrderFactoryActor;
  idFactory?: () => string;
  now: string;
  unit: OrganizationUnit;
}): AdminNotification | undefined {
  if (input.actionInput.action === "create_capacity_plan") {
    return {
      id: input.idFactory?.() ?? `notification_capacity_${Date.now()}_${randomUUID().slice(0, 8)}`,
      tenantId: input.actor.tenantId,
      category: "billing",
      severity: "warning",
      status: "unread",
      title: `Capacity plan needed for ${input.unit.name}`,
      message:
        input.actionInput.note?.trim() ||
        `${input.unit.name} needs a launch capacity plan before district rollout can proceed.`,
      entityType: "organization_unit",
      entityId: input.unit.id,
      createdAt: input.now
    };
  }

  if (input.actionInput.action === "open_review_triage") {
    return {
      id: input.idFactory?.() ?? `notification_review_triage_${Date.now()}_${randomUUID().slice(0, 8)}`,
      tenantId: input.actor.tenantId,
      category: "review_queue",
      severity: "warning",
      status: "unread",
      title: `Review triage opened for ${input.unit.name}`,
      message:
        input.actionInput.note?.trim() ||
        `Curriculum review SLA and AI safety items need triage for ${input.unit.name}.`,
      entityType: "organization_unit",
      entityId: input.unit.id,
      createdAt: input.now
    };
  }

  return undefined;
}

export function applyDistrictLaunchUnitActionSnapshotPatch(input: {
  nextStatus?: OrganizationUnit["status"];
  notification?: AdminNotification;
  now: string;
  snapshot: EnterpriseSnapshot;
  unitId: string;
  workOrder: LaunchWorkOrder;
}): EnterpriseSnapshot {
  const nextStatus = input.nextStatus;

  return {
    ...input.snapshot,
    organizationUnits: nextStatus
      ? input.snapshot.organizationUnits.map((organizationUnit) =>
          organizationUnit.id === input.unitId
            ? {
                ...organizationUnit,
                status: nextStatus,
                updatedAt: input.now
              }
            : organizationUnit
        )
      : input.snapshot.organizationUnits,
    adminNotifications: input.notification
      ? [input.notification, ...input.snapshot.adminNotifications]
      : input.snapshot.adminNotifications,
    launchWorkOrders: [input.workOrder, ...(input.snapshot.launchWorkOrders ?? [])]
  };
}

export function districtLaunchUnitActionAuditMetadata(input: {
  actionInput: DistrictLaunchUnitActionInput;
  nextStatus?: OrganizationUnit["status"];
  notification?: AdminNotification;
  previousStatus: OrganizationUnit["status"];
  unit: OrganizationUnit;
  workOrder: LaunchWorkOrder;
}): Record<string, null | string> {
  return {
    action: input.actionInput.action,
    nextStatus: input.nextStatus ?? input.previousStatus,
    note: input.actionInput.note?.trim() || null,
    notificationId: input.notification?.id ?? null,
    organizationUnitName: input.unit.name,
    previousStatus: input.previousStatus,
    workOrderId: input.workOrder.id
  };
}

export function districtLaunchWorkOrderCreatedAuditMetadata(input: {
  actionInput: DistrictLaunchUnitActionInput;
  unit: OrganizationUnit;
  workOrder: LaunchWorkOrder;
}): Record<string, string> {
  return {
    action: input.actionInput.action,
    category: input.workOrder.category,
    organizationUnitId: input.unit.id,
    priority: input.workOrder.priority,
    status: input.workOrder.status
  };
}

export async function runDistrictLaunchUnitActionWorkflow<
  Actor extends LaunchWorkOrderFactoryActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: DistrictLaunchUnitActionWorkflowDependencies<Actor>;
  request: DistrictLaunchUnitActionInput;
}): Promise<DistrictLaunchUnitActionResult> {
  const request = validateDistrictLaunchUnitActionInput(input.request);
  const usePostgresAuthoritativePersistence =
    assertDistrictLaunchUnitActionPersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      persistDistrictLaunchUnitActionToPostgres:
        input.dependencies.persistDistrictLaunchUnitActionToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const unit = baselineSnapshot.organizationUnits.find(
    (organizationUnit) => organizationUnit.id === request.organizationUnitId
  );

  if (!unit) {
    throw new EnterpriseRepositoryError(404, "Organization unit was not found.");
  }

  input.dependencies.assertTenantScoped(input.actor, unit.tenantId);

  const now = new Date().toISOString();
  const nextStatus = districtLaunchUnitActionNextStatus(request.action);
  const notification = buildDistrictLaunchUnitActionNotification({
    actionInput: request,
    actor: input.actor,
    now,
    unit
  });
  const workOrder = buildLaunchWorkOrderForUnitAction(
    request,
    unit,
    input.actor,
    now,
    notification?.id
  );

  if (usePostgresAuthoritativePersistence) {
    const snapshot = applyDistrictLaunchUnitActionSnapshotPatch({
      nextStatus,
      notification,
      now,
      snapshot: baselineSnapshot,
      unitId: unit.id,
      workOrder
    });
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "district_launch.unit_action",
        "organization_unit",
        unit.id,
        districtLaunchUnitActionAuditMetadata({
          actionInput: request,
          nextStatus,
          notification,
          previousStatus: unit.status,
          unit,
          workOrder
        })
      ),
      input.dependencies.createAuditLogEntry(
        input.actor,
        "launch.work_order.created",
        "launch_work_order",
        workOrder.id,
        districtLaunchWorkOrderCreatedAuditMetadata({
          actionInput: request,
          unit,
          workOrder
        })
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistDistrictLaunchUnitActionToPostgres!({
        auditLog,
        snapshot
      });

    return {
      snapshot: persistedSnapshot,
      console: buildDistrictLaunchConsole(persistedSnapshot) as DistrictLaunchConsole,
      workOrder
    };
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          adminNotifications: input.baseSnapshot.adminNotifications,
          launchWorkOrders: input.baseSnapshot.launchWorkOrders,
          organizationUnits: input.baseSnapshot.organizationUnits,
          tenant: input.baseSnapshot.tenant
        }
      : stateToUpdate.snapshot;

    return {
      ...stateToUpdate,
      snapshot: applyDistrictLaunchUnitActionSnapshotPatch({
        nextStatus,
        notification,
        now,
        snapshot: liveSnapshot,
        unitId: unit.id,
        workOrder
      }),
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "district_launch.unit_action",
          "organization_unit",
          unit.id,
          districtLaunchUnitActionAuditMetadata({
            actionInput: request,
            nextStatus,
            notification,
            previousStatus: unit.status,
            unit,
            workOrder
          })
        ),
        input.dependencies.createAuditLogEntry(
          input.actor,
          "launch.work_order.created",
            "launch_work_order",
            workOrder.id,
            districtLaunchWorkOrderCreatedAuditMetadata({
              actionInput: request,
              unit,
              workOrder
            })
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return {
    snapshot: state.snapshot,
    console: buildDistrictLaunchConsole(state.snapshot) as DistrictLaunchConsole,
    workOrder
  };
}

export function launchApprovalWorkOrderCategory(
  requirement: LaunchApprovalGateRequirement
): LaunchWorkOrder["category"] {
  if (requirement.id === "launch_blockers_clear") {
    return "review_triage";
  }

  if (requirement.id === "tenant_activation") {
    return "unit_activation";
  }

  return "evidence_handoff";
}

export function launchApprovalWorkOrderUnit(
  snapshot: EnterpriseSnapshot,
  actor: LaunchWorkOrderFactoryActor
): OrganizationUnit {
  const actorUnit = actor.organizationUnitId
    ? snapshot.organizationUnits.find((unit) => unit.id === actor.organizationUnitId)
    : undefined;
  const districtUnit = snapshot.organizationUnits.find((unit) => unit.type === "district");
  const fallbackUnit = snapshot.organizationUnits[0];
  const unit = actorUnit ?? districtUnit ?? fallbackUnit;

  if (!unit) {
    throw new EnterpriseRepositoryError(409, "Launch work order scope is not configured.");
  }

  return unit;
}

export function buildLaunchApprovalRequirementWorkOrder(input: {
  requirement: LaunchApprovalGateRequirement;
  snapshot: EnterpriseSnapshot;
  actor: LaunchWorkOrderFactoryActor;
  now: string;
  notificationId: string;
  note?: string;
}): LaunchWorkOrder {
  const unit = launchApprovalWorkOrderUnit(input.snapshot, input.actor);
  const priority: LaunchWorkOrder["priority"] =
    input.requirement.status === "blocked" ? "urgent" : "high";
  const dueHours = priority === "urgent" ? 24 : 48;
  const dueAt = new Date(Date.now() + dueHours * 60 * 60 * 1000).toISOString();

  return {
    id: `launch_work_order_approval_${input.requirement.id}_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: input.actor.tenantId,
    organizationUnitId: unit.id,
    organizationUnitName: unit.name,
    category: launchApprovalWorkOrderCategory(input.requirement),
    title: `Resolve approval gate: ${input.requirement.label}`,
    description: input.note?.trim()
      ? `${input.note.trim()} ${input.requirement.message}`
      : input.requirement.evidence
        ? `${input.requirement.message} Evidence: ${input.requirement.evidence}`
        : input.requirement.message,
    priority,
    status: "open",
    ownerUserId: input.actor.id,
    ownerName: input.actor.name,
    dueAt,
    sourceApprovalRequirementId: input.requirement.id,
    sourceNotificationId: input.notificationId,
    createdAt: input.now,
    updatedAt: input.now
  };
}

export function selectLaunchApprovalRequirementsForWorkOrders(input: {
  existingWorkOrders: LaunchWorkOrder[];
  requirements: LaunchApprovalGateRequirement[];
}): {
  requirementsToCreate: LaunchApprovalGateRequirement[];
  skippedRequirementIds: string[];
  unmetRequirements: LaunchApprovalGateRequirement[];
} {
  const openRequirementWorkOrderIds = new Set(
    input.existingWorkOrders
      .filter((workOrder) => workOrder.status !== "completed" && workOrder.sourceApprovalRequirementId)
      .map((workOrder) => workOrder.sourceApprovalRequirementId)
  );
  const unmetRequirements = input.requirements.filter((requirement) => requirement.status !== "met");

  return {
    unmetRequirements,
    requirementsToCreate: unmetRequirements.filter(
      (requirement) => !openRequirementWorkOrderIds.has(requirement.id)
    ),
    skippedRequirementIds: unmetRequirements
      .filter((requirement) => openRequirementWorkOrderIds.has(requirement.id))
      .map((requirement) => requirement.id)
  };
}

export function buildLaunchApprovalWorkOrderArtifacts(input: {
  actor: LaunchWorkOrderFactoryActor;
  notificationIdFactory?: (requirement: LaunchApprovalGateRequirement) => string;
  note?: string;
  now: string;
  requirements: LaunchApprovalGateRequirement[];
  snapshot: EnterpriseSnapshot;
}): {
  notifications: AdminNotification[];
  workOrders: LaunchWorkOrder[];
} {
  const workOrders = input.requirements.map((requirement) =>
    buildLaunchApprovalRequirementWorkOrder({
      requirement,
      snapshot: input.snapshot,
      actor: input.actor,
      now: input.now,
      notificationId:
        input.notificationIdFactory?.(requirement) ??
        `notification_launch_approval_${requirement.id}_${Date.now()}_${randomUUID().slice(0, 8)}`,
      note: input.note
    })
  );

  return {
    workOrders,
    notifications: workOrders.map((workOrder) => ({
      id: workOrder.sourceNotificationId ?? `notification_launch_approval_${workOrder.id}`,
      tenantId: input.actor.tenantId,
      category: "launch_readiness",
      severity: workOrder.priority === "urgent" ? "critical" : "warning",
      status: "unread",
      title: workOrder.title,
      message: workOrder.description,
      entityType: "launch_work_order",
      entityId: workOrder.id,
      createdAt: input.now
    }))
  };
}

export function policyViolationWorkOrderUnit(
  snapshot: EnterpriseSnapshot,
  actor: LaunchWorkOrderFactoryActor,
  violation: PolicyViolation
): OrganizationUnit {
  const entityUnit =
    violation.entityType === "organization_unit" && violation.entityId
      ? snapshot.organizationUnits.find((unit) => unit.id === violation.entityId)
      : undefined;
  const actorUnit = actor.organizationUnitId
    ? snapshot.organizationUnits.find((unit) => unit.id === actor.organizationUnitId)
    : undefined;
  const districtUnit = snapshot.organizationUnits.find((unit) => unit.type === "district");
  const fallbackUnit = snapshot.organizationUnits[0];
  const unit = entityUnit ?? actorUnit ?? districtUnit ?? fallbackUnit;

  if (!unit) {
    throw new EnterpriseRepositoryError(409, "Policy remediation work order scope is not configured.");
  }

  return unit;
}

export function buildPolicyViolationWorkOrder(input: {
  violation: PolicyViolation;
  snapshot: EnterpriseSnapshot;
  actor: LaunchWorkOrderFactoryActor;
  now: string;
  notificationId: string;
  note?: string;
}): LaunchWorkOrder {
  const unit = policyViolationWorkOrderUnit(input.snapshot, input.actor, input.violation);
  const priority: LaunchWorkOrder["priority"] =
    input.violation.severity === "critical"
      ? "urgent"
      : input.violation.severity === "warning"
        ? "high"
        : "normal";
  const dueHours = priority === "urgent" ? 24 : priority === "high" ? 48 : 72;
  const reason = input.violation.reasons.join(" ") || "Policy violation requires administrator review.";

  return {
    id: `launch_work_order_policy_${input.violation.id}_${Date.now()}_${randomUUID().slice(0, 8)}`,
    tenantId: input.actor.tenantId,
    organizationUnitId: unit.id,
    organizationUnitName: unit.name,
    category: "policy_remediation",
    title: `Remediate policy violation: ${input.violation.action}`,
    description: input.note?.trim()
      ? `${input.note.trim()} ${reason}`
      : `${reason} Actor: ${input.violation.actorName}. Entity: ${input.violation.entityType}${input.violation.entityId ? ` ${input.violation.entityId}` : ""}.`,
    priority,
    status: "open",
    ownerUserId: input.actor.id,
    ownerName: input.actor.name,
    dueAt: new Date(Date.now() + dueHours * 60 * 60 * 1000).toISOString(),
    sourcePolicyViolationId: input.violation.id,
    sourceNotificationId: input.notificationId,
    createdAt: input.now,
    updatedAt: input.now
  };
}

export function selectPolicyViolationsForWorkOrders(input: {
  existingWorkOrders: LaunchWorkOrder[];
  requestedViolationIds?: Set<string>;
  violations: PolicyViolation[];
}): {
  openViolations: PolicyViolation[];
  skippedViolationIds: string[];
  violationsToCreate: PolicyViolation[];
} {
  const requestedViolationIds = input.requestedViolationIds ?? new Set<string>();
  const openViolations = input.violations.filter(
    (violation) =>
      violation.status === "open" &&
      (!requestedViolationIds.size || requestedViolationIds.has(violation.id))
  );
  const activeViolationWorkOrderIds = new Set(
    input.existingWorkOrders
      .filter((workOrder) => workOrder.status !== "completed" && workOrder.sourcePolicyViolationId)
      .map((workOrder) => workOrder.sourcePolicyViolationId)
  );

  return {
    openViolations,
    violationsToCreate: openViolations.filter(
      (violation) => !activeViolationWorkOrderIds.has(violation.id)
    ),
    skippedViolationIds: openViolations
      .filter((violation) => activeViolationWorkOrderIds.has(violation.id))
      .map((violation) => violation.id)
  };
}

export function buildPolicyViolationWorkOrderArtifacts(input: {
  actor: LaunchWorkOrderFactoryActor;
  notificationIdFactory?: (violation: PolicyViolation) => string;
  note?: string;
  now: string;
  snapshot: EnterpriseSnapshot;
  violations: PolicyViolation[];
}): {
  notifications: AdminNotification[];
  workOrders: LaunchWorkOrder[];
} {
  const workOrders = input.violations.map((violation) =>
    buildPolicyViolationWorkOrder({
      violation,
      snapshot: input.snapshot,
      actor: input.actor,
      now: input.now,
      notificationId:
        input.notificationIdFactory?.(violation) ??
        `notification_policy_remediation_${violation.id}_${Date.now()}_${randomUUID().slice(0, 8)}`,
      note: input.note
    })
  );

  return {
    workOrders,
    notifications: workOrders.map((workOrder) => ({
      id: workOrder.sourceNotificationId ?? `notification_policy_remediation_${workOrder.id}`,
      tenantId: input.actor.tenantId,
      category: "security",
      severity: workOrder.priority === "urgent" ? "critical" : "warning",
      status: "unread",
      title: workOrder.title,
      message: workOrder.description,
      entityType: "launch_work_order",
      entityId: workOrder.id,
      createdAt: input.now
    }))
  };
}

export function applyLaunchWorkOrderCreationSnapshotPatch(input: {
  notifications: AdminNotification[];
  snapshot: EnterpriseSnapshot;
  workOrders: LaunchWorkOrder[];
}): EnterpriseSnapshot {
  return {
    ...input.snapshot,
    adminNotifications: [...input.notifications, ...input.snapshot.adminNotifications],
    launchWorkOrders: [...input.workOrders, ...input.snapshot.launchWorkOrders]
  };
}

export function launchApprovalWorkOrdersCreatedAuditMetadata(input: {
  approvalGateStatus: string;
  requirementsToCreate: LaunchApprovalGateRequirement[];
  skippedRequirementIds: string[];
  workOrders: LaunchWorkOrder[];
}): Record<string, number | string> {
  return {
    approvalGateStatus: input.approvalGateStatus,
    created: input.workOrders.length,
    requirementIds: input.requirementsToCreate.map((requirement) => requirement.id).join(","),
    skipped: input.skippedRequirementIds.length
  };
}

export function launchApprovalWorkOrderCreatedAuditMetadata(
  workOrder: LaunchWorkOrder
): Record<string, null | string> {
  return {
    category: workOrder.category,
    dueAt: workOrder.dueAt,
    priority: workOrder.priority,
    sourceApprovalRequirementId: workOrder.sourceApprovalRequirementId ?? null,
    status: workOrder.status
  };
}

export async function runLaunchApprovalWorkOrderCreationWorkflow<
  Actor extends LaunchApprovalWorkOrderWorkflowActor
>(input: {
  actor: Actor;
  baseAuditLog?: AuditLogEntry[];
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: LaunchApprovalWorkOrderWorkflowDependencies<Actor>;
  request: CreateLaunchApprovalWorkOrdersInput;
}): Promise<LaunchApprovalWorkOrderResult> {
  const request = validateCreateLaunchApprovalWorkOrdersInput(input.request);
  const usePostgresAuthoritativePersistence =
    assertLaunchWorkOrderCreationPersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      operation: "approval",
      persistLaunchWorkOrderCreationToPostgres:
        input.dependencies.persistLaunchWorkOrderCreationToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const baselineAuditLog = input.baseAuditLog ?? currentState?.auditLog ?? [];
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);

  if (!input.dependencies.canManageAllLaunchWorkOrders(input.actor)) {
    throw new EnterpriseRepositoryError(
      403,
      "Only tenant launch owners can create approval gate work orders."
    );
  }

  const packet = input.dependencies.buildEnterpriseLaunchEvidencePacket(
    baselineSnapshot,
    baselineAuditLog
  );
  const { requirementsToCreate, skippedRequirementIds } =
    selectLaunchApprovalRequirementsForWorkOrders({
      existingWorkOrders: baselineSnapshot.launchWorkOrders,
      requirements: packet.approvalGate.requirements
    });

  if (!requirementsToCreate.length) {
    return {
      snapshot: baselineSnapshot,
      packet,
      queue: buildLaunchWorkOrderQueueSummary(baselineSnapshot, input.actor),
      workOrders: [],
      skippedRequirementIds
    };
  }

  const now = new Date().toISOString();
  const { notifications, workOrders } = buildLaunchApprovalWorkOrderArtifacts({
    actor: input.actor,
    note: request.note,
    now,
    requirements: requirementsToCreate,
    snapshot: baselineSnapshot
  });

  if (usePostgresAuthoritativePersistence) {
    const snapshot = applyLaunchWorkOrderCreationSnapshotPatch({
      notifications,
      snapshot: baselineSnapshot,
      workOrders
    });
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "launch.approval_work_orders.created",
        "enterprise",
        baselineSnapshot.tenant.id,
        launchApprovalWorkOrdersCreatedAuditMetadata({
          approvalGateStatus: packet.approvalGate.status,
          requirementsToCreate,
          skippedRequirementIds,
          workOrders
        })
      ),
      ...workOrders.map((workOrder) =>
        input.dependencies.createAuditLogEntry(
          input.actor,
          "launch.work_order.created",
          "launch_work_order",
          workOrder.id,
          launchApprovalWorkOrderCreatedAuditMetadata(workOrder)
        )
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistLaunchWorkOrderCreationToPostgres!({
        auditLog,
        snapshot
      });

    return {
      snapshot: persistedSnapshot,
      packet: input.dependencies.buildEnterpriseLaunchEvidencePacket(
        persistedSnapshot,
        [...auditLog, ...baselineAuditLog]
      ),
      queue: buildLaunchWorkOrderQueueSummary(persistedSnapshot, input.actor),
      workOrders,
      skippedRequirementIds
    };
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          adminNotifications: input.baseSnapshot.adminNotifications,
          launchWorkOrders: input.baseSnapshot.launchWorkOrders,
          organizationUnits: input.baseSnapshot.organizationUnits,
          tenant: input.baseSnapshot.tenant
        }
      : stateToUpdate.snapshot;

    return {
      ...stateToUpdate,
      snapshot: applyLaunchWorkOrderCreationSnapshotPatch({
        notifications,
        snapshot: liveSnapshot,
        workOrders
      }),
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "launch.approval_work_orders.created",
          "enterprise",
          liveSnapshot.tenant.id,
          launchApprovalWorkOrdersCreatedAuditMetadata({
            approvalGateStatus: packet.approvalGate.status,
            requirementsToCreate,
            skippedRequirementIds,
            workOrders
          })
        ),
        ...workOrders.map((workOrder) =>
          input.dependencies.createAuditLogEntry(
            input.actor,
            "launch.work_order.created",
            "launch_work_order",
            workOrder.id,
            launchApprovalWorkOrderCreatedAuditMetadata(workOrder)
          )
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return {
    snapshot: state.snapshot,
    packet: input.dependencies.buildEnterpriseLaunchEvidencePacket(
      state.snapshot,
      state.auditLog
    ),
    queue: buildLaunchWorkOrderQueueSummary(state.snapshot, input.actor),
    workOrders,
    skippedRequirementIds
  };
}

export function policyViolationWorkOrdersCreatedAuditMetadata(input: {
  skippedViolationIds: string[];
  violationsToCreate: PolicyViolation[];
  workOrders: LaunchWorkOrder[];
}): Record<string, number | string> {
  return {
    created: input.workOrders.length,
    skipped: input.skippedViolationIds.length,
    violationIds: input.violationsToCreate.map((violation) => violation.id).join(",")
  };
}

export async function runPolicyViolationWorkOrderCreationWorkflow<
  Actor extends LaunchApprovalWorkOrderWorkflowActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: PolicyViolationWorkOrderWorkflowDependencies<Actor>;
  request: CreatePolicyViolationWorkOrdersInput;
}): Promise<PolicyViolationWorkOrderResult> {
  const request = validateCreatePolicyViolationWorkOrdersInput(input.request);
  const usePostgresAuthoritativePersistence =
    assertLaunchWorkOrderCreationPersistenceAuthority({
      baseSnapshot: input.baseSnapshot,
      operation: "policy_violation",
      persistLaunchWorkOrderCreationToPostgres:
        input.dependencies.persistLaunchWorkOrderCreationToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  input.dependencies.assertTenantScoped(input.actor, baselineSnapshot.tenant.id);

  if (!input.dependencies.canManageAllLaunchWorkOrders(input.actor)) {
    throw new EnterpriseRepositoryError(
      403,
      "Only tenant launch owners can create policy remediation work orders."
    );
  }

  const requestedViolationIds = new Set(request.violationIds?.filter(Boolean) ?? []);
  const { skippedViolationIds, violationsToCreate } = selectPolicyViolationsForWorkOrders({
    existingWorkOrders: baselineSnapshot.launchWorkOrders,
    requestedViolationIds,
    violations: baselineSnapshot.policyViolations
  });

  if (!violationsToCreate.length) {
    return {
      snapshot: baselineSnapshot,
      queue: buildLaunchWorkOrderQueueSummary(baselineSnapshot, input.actor),
      workOrders: [],
      skippedViolationIds
    };
  }

  const now = new Date().toISOString();
  const { notifications, workOrders } = buildPolicyViolationWorkOrderArtifacts({
    actor: input.actor,
    note: request.note,
    now,
    snapshot: baselineSnapshot,
    violations: violationsToCreate
  });

  if (usePostgresAuthoritativePersistence) {
    const snapshot = applyLaunchWorkOrderCreationSnapshotPatch({
      notifications,
      snapshot: baselineSnapshot,
      workOrders
    });
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "policy.violation.work_orders.created",
        "enterprise",
        baselineSnapshot.tenant.id,
        policyViolationWorkOrdersCreatedAuditMetadata({
          skippedViolationIds,
          violationsToCreate,
          workOrders
        })
      ),
      ...workOrders.map((workOrder) =>
        input.dependencies.createAuditLogEntry(
          input.actor,
          "launch.work_order.created",
          "launch_work_order",
          workOrder.id,
          policyViolationWorkOrderCreatedAuditMetadata(workOrder)
        )
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistLaunchWorkOrderCreationToPostgres!({
        auditLog,
        snapshot
      });

    return {
      snapshot: persistedSnapshot,
      queue: buildLaunchWorkOrderQueueSummary(persistedSnapshot, input.actor),
      workOrders,
      skippedViolationIds
    };
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          adminNotifications: input.baseSnapshot.adminNotifications,
          launchWorkOrders: input.baseSnapshot.launchWorkOrders,
          policyViolations: input.baseSnapshot.policyViolations
        }
      : stateToUpdate.snapshot;

    return {
      ...stateToUpdate,
      snapshot: applyLaunchWorkOrderCreationSnapshotPatch({
        notifications,
        snapshot: liveSnapshot,
        workOrders
      }),
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "policy.violation.work_orders.created",
          "enterprise",
          liveSnapshot.tenant.id,
          policyViolationWorkOrdersCreatedAuditMetadata({
            skippedViolationIds,
            violationsToCreate,
            workOrders
          })
        ),
        ...workOrders.map((workOrder) =>
          input.dependencies.createAuditLogEntry(
            input.actor,
            "launch.work_order.created",
            "launch_work_order",
            workOrder.id,
            policyViolationWorkOrderCreatedAuditMetadata(workOrder)
          )
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return {
    snapshot: state.snapshot,
    queue: buildLaunchWorkOrderQueueSummary(state.snapshot, input.actor),
    workOrders,
    skippedViolationIds
  };
}

export function policyViolationWorkOrderCreatedAuditMetadata(
  workOrder: LaunchWorkOrder
): Record<string, null | string> {
  return {
    category: workOrder.category,
    dueAt: workOrder.dueAt,
    priority: workOrder.priority,
    sourcePolicyViolationId: workOrder.sourcePolicyViolationId ?? null,
    status: workOrder.status
  };
}
