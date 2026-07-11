import type { QueryResultRow } from "pg";
import type {
  WorkerDistrictLaunchUnitAction as DistrictLaunchUnitAction,
  WorkerDistrictLaunchUnitActionInput as DistrictLaunchUnitActionInput
} from "./districtLaunchUnitActionPrimitives";
import type {
  LaunchWorkOrderPriority as DistrictLaunchWorkOrderPriority
} from "./launchWorkOrderUpdatePrimitives";
import { nonEmptyString } from "./requestPrimitives";
import { withWorkerPostgresTransaction, type PostgresClientLike } from "./postgresTransaction";

export type {
  WorkerDistrictLaunchUnitAction as DistrictLaunchUnitAction,
  WorkerDistrictLaunchUnitActionInput as DistrictLaunchUnitActionInput
} from "./districtLaunchUnitActionPrimitives";
export type {
  LaunchWorkOrderPriority as DistrictLaunchWorkOrderPriority
} from "./launchWorkOrderUpdatePrimitives";

export type DistrictLaunchOrganizationUnitType = "district" | "school" | "department";
export type DistrictLaunchWorkerOrganizationUnitStatus =
  | "implementation"
  | "active"
  | "paused"
  | "archived";
export type DistrictLaunchWorkerOrganizationUnit = {
  id: string;
  name: string;
  parentId?: string;
  status: DistrictLaunchWorkerOrganizationUnitStatus;
  type: DistrictLaunchOrganizationUnitType;
};

export type DistrictLaunchWorkerSessionAuthority = {
  externalKey?: string;
  expiresAt?: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  roles: string[];
  userExternalKey: string;
  userName: string;
  userUuid?: string;
};

export type DistrictLaunchAdminNotification = {
  category: "billing" | "review_queue";
  createdAt: string;
  entityId?: string;
  entityType?: string;
  id: string;
  message: string;
  severity: "warning";
  status: "unread";
  tenantId: string;
  title: string;
};

export type DistrictLaunchWorkOrderCategory =
  | "unit_activation"
  | "capacity_plan"
  | "review_triage";
export type DistrictLaunchWorkOrderStatus = "open" | "completed";

export type DistrictLaunchWorkOrder = {
  category: DistrictLaunchWorkOrderCategory;
  completedAt?: string;
  createdAt: string;
  description: string;
  dueAt: string;
  id: string;
  organizationUnitId: string;
  organizationUnitName: string;
  ownerName?: string;
  ownerUserId?: string;
  priority: DistrictLaunchWorkOrderPriority;
  sourceAction?: string;
  sourceNotificationId?: string;
  status: DistrictLaunchWorkOrderStatus;
  tenantId: string;
  title: string;
  updatedAt: string;
};

export type DistrictLaunchOperationalRecordWrite = {
  completedAt?: string | null;
  dueAt?: string | null;
  externalKey: string;
  occurredAt?: string | null;
  orderIndex: number;
  payload: Record<string, unknown>;
  recordType: string;
  relatedEntityId?: string | null;
  relatedEntityType?: string | null;
  severity?: string | null;
  startedAt?: string | null;
  status?: string | null;
  title?: string | null;
};

export type DistrictLaunchUnitActionPostgresWriteModelInput<Config> = {
  audience: string;
  config: Config;
  connectionString: string;
  createPostgresClient(connectionString: string): PostgresClientLike;
  now: Date;
  request: Request;
  requestBody: DistrictLaunchUnitActionInput;
  requestId: string;
  tenantExternalKey: string;
};

export type DistrictLaunchUnitActionAuthorizationStatus =
  | 400
  | 401
  | 403
  | 404
  | 409
  | 429
  | 503;

export type DistrictLaunchAuditLogInput = {
  action: string;
  authority: DistrictLaunchWorkerSessionAuthority;
  client: PostgresClientLike;
  createdAt: Date;
  entityId: string;
  entityType: string;
  metadata: Record<string, string | number | boolean | null>;
  request: Request;
  requestId: string;
  tenantExternalKey: string;
  tenantUuid: string;
};

export type DistrictLaunchUnitActionPostgresWriteModelDependencies<Config> = {
  adminNotificationRecordWrite(input: {
    notification: DistrictLaunchAdminNotification;
    occurredAt: string;
  }): DistrictLaunchOperationalRecordWrite;
  appendAuditLogEntry(input: DistrictLaunchAuditLogInput): Promise<unknown>;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: "implementation.manage";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<DistrictLaunchWorkerSessionAuthority>;
  createAuthorizationError(
    status: DistrictLaunchUnitActionAuthorizationStatus,
    code: string
  ): unknown;
  launchWorkOrderRecordWrite(input: {
    occurredAt: string;
    workOrder: DistrictLaunchWorkOrder;
  }): DistrictLaunchOperationalRecordWrite;
  launchWorkOrderScopeIdsForAuthority(
    organizationUnits: DistrictLaunchWorkerOrganizationUnit[],
    authority: DistrictLaunchWorkerSessionAuthority
  ): Set<string> | undefined;
  organizationUnitForUpdateSql: string;
  organizationUnitFromRow(row: QueryResultRow): DistrictLaunchWorkerOrganizationUnit;
  organizationUnitsSql: string;
  resolveLaunchWorkOrderOrganizationUnitUuid(input: {
    client: PostgresClientLike;
    existingOrganizationUnitUuid?: string | null;
    organizationUnitId: string;
    tenantUuid: string;
  }): Promise<string>;
  requiredSessionProof(request: Request): string;
  serviceName: string;
  statusUpdateSql: string;
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
  timestampMs(value: unknown): number | undefined;
  upsertOperationalRecord(input: {
    client: PostgresClientLike;
    organizationUnitUuid?: string | null;
    record: DistrictLaunchOperationalRecordWrite;
    tenantUuid: string;
  }): Promise<void>;
};

export function districtLaunchUnitActionNextStatus(
  action: DistrictLaunchUnitAction
): DistrictLaunchWorkerOrganizationUnitStatus | undefined {
  if (action === "activate_unit") {
    return "active";
  }

  if (action === "pause_unit") {
    return "paused";
  }

  return undefined;
}

function workerDistrictLaunchUnitActionDueAt(input: {
  action: DistrictLaunchUnitAction;
  now: string;
  nowMs: number;
}): string {
  if (input.action === "open_review_triage") {
    return new Date(input.nowMs + 24 * 60 * 60 * 1000).toISOString();
  }

  if (input.action === "create_capacity_plan") {
    return new Date(input.nowMs + 48 * 60 * 60 * 1000).toISOString();
  }

  return input.now;
}

export function workerDistrictLaunchUnitActionNotification(input: {
  now: string;
  nowMs: number;
  requestBody: DistrictLaunchUnitActionInput;
  tenantExternalKey: string;
  unit: DistrictLaunchWorkerOrganizationUnit;
}): DistrictLaunchAdminNotification | undefined {
  if (input.requestBody.action === "create_capacity_plan") {
    return {
      category: "billing",
      createdAt: input.now,
      entityId: input.unit.id,
      entityType: "organization_unit",
      id: `notification_capacity_${input.nowMs}_${crypto.randomUUID().slice(0, 8)}`,
      message:
        input.requestBody.note?.trim() ||
        `${input.unit.name} needs a launch capacity plan before district rollout can proceed.`,
      severity: "warning",
      status: "unread",
      tenantId: input.tenantExternalKey,
      title: `Capacity plan needed for ${input.unit.name}`
    };
  }

  if (input.requestBody.action === "open_review_triage") {
    return {
      category: "review_queue",
      createdAt: input.now,
      entityId: input.unit.id,
      entityType: "organization_unit",
      id: `notification_review_triage_${input.nowMs}_${crypto.randomUUID().slice(0, 8)}`,
      message:
        input.requestBody.note?.trim() ||
        `Curriculum review SLA and AI safety items need triage for ${input.unit.name}.`,
      severity: "warning",
      status: "unread",
      tenantId: input.tenantExternalKey,
      title: `Review triage opened for ${input.unit.name}`
    };
  }

  return undefined;
}

export function buildWorkerDistrictLaunchUnitActionWorkOrder(input: {
  authority: DistrictLaunchWorkerSessionAuthority;
  notification?: DistrictLaunchAdminNotification;
  now: string;
  nowMs: number;
  requestBody: DistrictLaunchUnitActionInput;
  tenantExternalKey: string;
  unit: DistrictLaunchWorkerOrganizationUnit;
}): DistrictLaunchWorkOrder {
  const base = {
    createdAt: input.now,
    dueAt: workerDistrictLaunchUnitActionDueAt({
      action: input.requestBody.action,
      now: input.now,
      nowMs: input.nowMs
    }),
    id: `launch_work_order_${input.requestBody.action}_${input.nowMs}_${crypto.randomUUID().slice(0, 8)}`,
    organizationUnitId: input.unit.id,
    organizationUnitName: input.unit.name,
    ownerName: input.authority.userName,
    ownerUserId: input.authority.userExternalKey,
    sourceAction: input.requestBody.action,
    sourceNotificationId: input.notification?.id,
    tenantId: input.tenantExternalKey,
    updatedAt: input.now
  };

  if (input.requestBody.action === "open_review_triage") {
    return {
      ...base,
      category: "review_triage",
      description:
        input.requestBody.note?.trim() ||
        `Resolve curriculum review SLA and AI safety items blocking launch for ${input.unit.name}.`,
      priority: "urgent",
      status: "open",
      title: `Triage launch reviews for ${input.unit.name}`
    };
  }

  if (input.requestBody.action === "create_capacity_plan") {
    return {
      ...base,
      category: "capacity_plan",
      description:
        input.requestBody.note?.trim() ||
        `Confirm seats, roster coverage, classrooms, and launch owner capacity for ${input.unit.name}.`,
      priority: "high",
      status: "open",
      title: `Create rollout capacity plan for ${input.unit.name}`
    };
  }

  return {
    ...base,
    category: "unit_activation",
    completedAt: input.now,
    description:
      input.requestBody.note?.trim() ||
      (input.requestBody.action === "activate_unit"
        ? `${input.unit.name} was activated from the district launch console.`
        : `${input.unit.name} was paused from the district launch console.`),
    priority: input.requestBody.action === "activate_unit" ? "high" : "normal",
    status: "completed",
    title:
      input.requestBody.action === "activate_unit"
        ? `Activate ${input.unit.name} for rollout`
        : `Pause ${input.unit.name} rollout`
  };
}

export function districtLaunchUnitActionAuditMetadata(input: {
  nextStatus?: DistrictLaunchWorkerOrganizationUnitStatus;
  notification?: DistrictLaunchAdminNotification;
  previousStatus: DistrictLaunchWorkerOrganizationUnitStatus;
  requestBody: DistrictLaunchUnitActionInput;
  unit: DistrictLaunchWorkerOrganizationUnit;
  workOrder: DistrictLaunchWorkOrder;
}): Record<string, string | number | boolean | null> {
  return {
    action: input.requestBody.action,
    nextStatus: input.nextStatus ?? input.previousStatus,
    note: input.requestBody.note?.trim() || null,
    notificationId: input.notification?.id ?? null,
    organizationUnitName: input.unit.name,
    previousStatus: input.previousStatus,
    workOrderId: input.workOrder.id
  };
}

export function districtLaunchWorkOrderCreatedAuditMetadata(input: {
  requestBody: DistrictLaunchUnitActionInput;
  unit: DistrictLaunchWorkerOrganizationUnit;
  workOrder: DistrictLaunchWorkOrder;
}): Record<string, string | number | boolean | null> {
  return {
    action: input.requestBody.action,
    category: input.workOrder.category,
    organizationUnitId: input.unit.id,
    priority: input.workOrder.priority,
    status: input.workOrder.status
  };
}

export function createDistrictLaunchUnitActionPostgresWriteModel<Config>(
  dependencies: DistrictLaunchUnitActionPostgresWriteModelDependencies<Config>
): (
  input: DistrictLaunchUnitActionPostgresWriteModelInput<Config>
) => Promise<{ workOrder: DistrictLaunchWorkOrder }> {
  return async function applyDistrictLaunchUnitActionInPostgres(input) {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "district_launch_unit_action_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "district_launch_unit_action_write_model_rollback_failed",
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

        const unitResult = await client.query(dependencies.organizationUnitForUpdateSql, [
          tenantUuid,
          input.requestBody.organizationUnitId
        ]);
        const unitRow = unitResult.rows[0];

        if (!unitRow) {
          throw dependencies.createAuthorizationError(404, "organization_unit_not_found");
        }

        const unit = dependencies.organizationUnitFromRow(unitRow);

        if (unit.status === "archived") {
          throw dependencies.createAuthorizationError(409, "organization_unit_archived");
        }

        const organizationUnitResult = await client.query(dependencies.organizationUnitsSql, [
          tenantUuid
        ]);
        const organizationUnits = organizationUnitResult.rows.map(
          dependencies.organizationUnitFromRow
        );
        const visibleScopeIds = dependencies.launchWorkOrderScopeIdsForAuthority(
          organizationUnits,
          authority
        );

        if (visibleScopeIds && !visibleScopeIds.has(unit.id)) {
          throw dependencies.createAuthorizationError(403, "district_launch_unit_scope_denied");
        }

        const nowIso = input.now.toISOString();
        const nowMs = dependencies.timestampMs(nowIso) ?? input.now.getTime();
        const nextStatus = districtLaunchUnitActionNextStatus(input.requestBody.action);
        const notification = workerDistrictLaunchUnitActionNotification({
          now: nowIso,
          nowMs,
          requestBody: input.requestBody,
          tenantExternalKey: input.tenantExternalKey,
          unit
        });
        const workOrder = buildWorkerDistrictLaunchUnitActionWorkOrder({
          authority,
          ...(notification ? { notification } : {}),
          now: nowIso,
          nowMs,
          requestBody: input.requestBody,
          tenantExternalKey: input.tenantExternalKey,
          unit
        });

        if (nextStatus) {
          const statusUpdateResult = await client.query(dependencies.statusUpdateSql, [
            tenantUuid,
            unit.id,
            nextStatus,
            nowIso
          ]);
          const updatedStatus = nonEmptyString(statusUpdateResult.rows[0]?.status);

          if (updatedStatus !== nextStatus) {
            throw new Error("invalid_district_launch_unit_status_update");
          }
        }

        const organizationUnitUuid = await dependencies.resolveLaunchWorkOrderOrganizationUnitUuid({
          client,
          existingOrganizationUnitUuid: nonEmptyString(unitRow.organization_unit_uuid),
          organizationUnitId: unit.id,
          tenantUuid
        });

        await dependencies.upsertOperationalRecord({
          client,
          organizationUnitUuid,
          record: dependencies.launchWorkOrderRecordWrite({
            occurredAt: nowIso,
            workOrder
          }),
          tenantUuid
        });

        if (notification) {
          await dependencies.upsertOperationalRecord({
            client,
            record: dependencies.adminNotificationRecordWrite({
              notification,
              occurredAt: nowIso
            }),
            tenantUuid
          });
        }

        await dependencies.appendAuditLogEntry({
          action: "district_launch.unit_action",
          authority,
          client,
          createdAt: input.now,
          entityId: unit.id,
          entityType: "organization_unit",
          metadata: districtLaunchUnitActionAuditMetadata({
            ...(nextStatus ? { nextStatus } : {}),
            ...(notification ? { notification } : {}),
            previousStatus: unit.status,
            requestBody: input.requestBody,
            unit,
            workOrder
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "launch.work_order.created",
          authority,
          client,
          createdAt: input.now,
          entityId: workOrder.id,
          entityType: "launch_work_order",
          metadata: districtLaunchWorkOrderCreatedAuditMetadata({
            requestBody: input.requestBody,
            unit,
            workOrder
          }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return {
          workOrder
        };
      }
    });
  };
}
