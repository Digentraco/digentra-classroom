import { EnterpriseApiError } from "./enterpriseApiErrors";
import { buildLocalDistrictLaunchConsole } from "./enterpriseLocalDistrictLaunchConsole";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import { buildLocalLaunchWorkOrderForUnitAction } from "./enterpriseLocalLaunchWorkOrders";
import {
  AdminNotification,
  AuditLogEntry,
  DistrictLaunchUnitActionInput,
  DistrictLaunchUnitActionResult,
  EnterpriseSnapshot
} from "./types";

export interface RunLocalDistrictLaunchUnitActionInput {
  input: DistrictLaunchUnitActionInput;
  snapshot: EnterpriseSnapshot;
  auditLog: AuditLogEntry[];
  now?: string;
  createAuditLogEntry: (
    action: AuditLogEntry["action"],
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
}

export interface RunLocalDistrictLaunchUnitActionResult extends DistrictLaunchUnitActionResult {
  auditLog: AuditLogEntry[];
}

function buildLocalDistrictLaunchActionNotification(
  input: DistrictLaunchUnitActionInput,
  snapshot: EnterpriseSnapshot,
  unit: EnterpriseSnapshot["organizationUnits"][number],
  now: string,
  note?: string
): AdminNotification | undefined {
  if (input.action === "create_capacity_plan") {
    return {
      id: `local_notification_capacity_${Date.now()}`,
      tenantId: snapshot.tenant.id,
      category: "billing",
      severity: "warning",
      status: "unread",
      title: `Capacity plan needed for ${unit.name}`,
      message:
        note ||
        `${unit.name} needs a launch capacity plan before district rollout can proceed.`,
      entityType: "organization_unit",
      entityId: unit.id,
      createdAt: now
    };
  }

  if (input.action === "open_review_triage") {
    return {
      id: `local_notification_review_triage_${Date.now()}`,
      tenantId: snapshot.tenant.id,
      category: "review_queue",
      severity: "warning",
      status: "unread",
      title: `Review triage opened for ${unit.name}`,
      message:
        note ||
        `Curriculum review SLA and AI safety items need triage for ${unit.name}.`,
      entityType: "organization_unit",
      entityId: unit.id,
      createdAt: now
    };
  }

  return undefined;
}

export function runLocalDistrictLaunchUnitAction({
  input,
  snapshot,
  auditLog,
  now = new Date().toISOString(),
  createAuditLogEntry
}: RunLocalDistrictLaunchUnitActionInput): RunLocalDistrictLaunchUnitActionResult {
  const unit = snapshot.organizationUnits.find(
    (organizationUnit) => organizationUnit.id === input.organizationUnitId
  );

  if (!unit) {
    throw new EnterpriseApiError("Organization unit was not found.");
  }

  const note = input.note?.trim();
  const nextStatus =
    input.action === "activate_unit"
      ? "active"
      : input.action === "pause_unit"
        ? "paused"
        : undefined;
  const notification = buildLocalDistrictLaunchActionNotification(input, snapshot, unit, now, note);
  const workOrder = buildLocalLaunchWorkOrderForUnitAction(
    snapshot,
    input,
    unit,
    now,
    notification?.id
  );
  const nextSnapshot = recomputeApprovalQueue({
    ...snapshot,
    organizationUnits: nextStatus
      ? snapshot.organizationUnits.map((organizationUnit) =>
          organizationUnit.id === unit.id
            ? {
                ...organizationUnit,
                status: nextStatus,
                updatedAt: now
              }
            : organizationUnit
        )
      : snapshot.organizationUnits,
    adminNotifications: notification
      ? [notification, ...snapshot.adminNotifications]
      : snapshot.adminNotifications,
    launchWorkOrders: [workOrder, ...snapshot.launchWorkOrders]
  });
  const nextAuditLog = [
    createAuditLogEntry("district_launch.unit_action", "organization_unit", unit.id, {
      action: input.action,
      organizationUnitName: unit.name,
      previousStatus: unit.status,
      nextStatus: nextStatus ?? unit.status,
      note: note || null,
      notificationId: notification?.id ?? null,
      workOrderId: workOrder.id
    }),
    createAuditLogEntry("launch.work_order.created", "launch_work_order", workOrder.id, {
      action: input.action,
      category: workOrder.category,
      organizationUnitId: unit.id,
      status: workOrder.status,
      priority: workOrder.priority
    }),
    ...auditLog
  ];

  return {
    snapshot: nextSnapshot,
    auditLog: nextAuditLog,
    console: buildLocalDistrictLaunchConsole(nextSnapshot),
    workOrder
  };
}
