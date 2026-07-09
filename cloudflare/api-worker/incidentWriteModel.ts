import type { QueryResultRow } from "pg";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import type { WorkerAdminNotificationStatus } from "./adminNotificationPrimitives";

/**
 * Slice S29 extracts the enterprise incident write boundary:
 * incident creation and incident updates. Shared incident/read-model and launch
 * work-order helpers stay injected from the Worker shell because S30+ read
 * models and launch domains still consume them.
 */

type AuditMetadata = Record<string, boolean | null | number | string>;
type JsonObject = Record<string, unknown>;
type WorkerAuthorizationStatus = 400 | 401 | 403 | 404 | 409 | 429 | 503;
type EnterpriseRole =
  | "owner"
  | "school_admin"
  | "curriculum_lead"
  | "teacher"
  | "student"
  | "reviewer";
type EnterpriseIncidentSeverity = "sev1" | "sev2" | "sev3" | "sev4";
type EnterpriseIncidentStatus =
  | "open"
  | "triaging"
  | "mitigating"
  | "resolved"
  | "postmortem_required";
type EnterpriseIncidentCategory =
  | "availability"
  | "security"
  | "identity"
  | "data_governance"
  | "ai_safety"
  | "content_delivery"
  | "lms_sync"
  | "policy"
  | "billing";
type EnterpriseIncidentRunbookStepStatus =
  | "pending"
  | "in_progress"
  | "completed"
  | "blocked";
type EnterpriseIncidentTimelineEventType =
  | "created"
  | "status_changed"
  | "owner_changed"
  | "runbook_updated"
  | "work_order_created";
type EnterpriseIncidentSlaStatus = "on_track" | "due_soon" | "breached" | "resolved";
type LaunchWorkOrderCategory =
  | "unit_activation"
  | "capacity_plan"
  | "review_triage"
  | "evidence_handoff"
  | "policy_remediation"
  | "incident_response";
type LaunchWorkOrderPriority = "normal" | "high" | "urgent";
type LaunchWorkOrderStatus = "open" | "in_progress" | "blocked" | "completed";
type LaunchWorkOrderSlaStatus = "on_track" | "due_soon" | "overdue" | "breached";
type LaunchWorkOrderSlaEventType =
  | "due_soon"
  | "overdue"
  | "breach_escalated"
  | "due_date_changed";
type OrganizationUnitStatus = "implementation" | "active" | "paused" | "archived";
type OrganizationUnitType = "district" | "school" | "department";
type WorkerAdminNotificationCategory =
  | "roster_sync"
  | "roster_import"
  | "launch_readiness"
  | "customer_success"
  | "review_queue"
  | "incident_response"
  | "service_health"
  | "security"
  | "policy"
  | "billing";
type WorkerAdminNotificationSeverity = "info" | "warning" | "critical";
export type WorkerSessionAuthority = JsonObject & {
  expiresAt: string;
  externalKey: string;
  organizationUnitId?: string;
  organizationUnitName?: string;
  roles: string[];
  userExternalKey: string;
  userName: string;
  userUuid: string;
};

export type WorkerOperationalRecordWrite = JsonObject & {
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

export type WorkerAdminNotification = {
  category: WorkerAdminNotificationCategory;
  createdAt: string;
  entityId?: string;
  entityType?: string;
  id: string;
  message: string;
  readAt?: string;
  resolvedAt?: string;
  severity: WorkerAdminNotificationSeverity;
  status: WorkerAdminNotificationStatus;
  tenantId: string;
  title: string;
};

export type WorkerOrganizationUnit = {
  id: string;
  name: string;
  parentId?: string;
  status: OrganizationUnitStatus;
  type: OrganizationUnitType;
};

export type LaunchWorkOrderAssignmentEvent = {
  actorId: string;
  actorName: string;
  createdAt: string;
  id: string;
  nextOwnerName: string;
  nextOwnerUserId: string;
  note?: string;
  previousOwnerName?: string;
  previousOwnerUserId?: string;
};

export type LaunchWorkOrderEscalationEvent = {
  actorId: string;
  actorName: string;
  createdAt: string;
  id: string;
  level: number;
  notificationId?: string;
  reason: string;
};

export type LaunchWorkOrderSlaEvent = {
  actorId: string;
  actorName: string;
  createdAt: string;
  id: string;
  message: string;
  nextDueAt?: string;
  notificationId?: string;
  previousDueAt?: string;
  type: LaunchWorkOrderSlaEventType;
};

export type LaunchWorkOrder = {
  assignmentHistory?: LaunchWorkOrderAssignmentEvent[];
  category: LaunchWorkOrderCategory;
  completedAt?: string;
  createdAt: string;
  description: string;
  dueAt: string;
  escalationHistory?: LaunchWorkOrderEscalationEvent[];
  escalationLevel?: number;
  id: string;
  organizationUnitId: string;
  organizationUnitName: string;
  ownerName?: string;
  ownerUserId?: string;
  priority: LaunchWorkOrderPriority;
  slaBreachedAt?: string;
  slaEvents?: LaunchWorkOrderSlaEvent[];
  slaStatus?: LaunchWorkOrderSlaStatus;
  sourceAction?: string;
  sourceApprovalRequirementId?: string;
  sourceNotificationId?: string;
  sourcePolicyViolationId?: string;
  status: LaunchWorkOrderStatus;
  tenantId: string;
  title: string;
  updatedAt?: string;
};

export type EnterpriseIncidentRunbookStep = {
  completedAt?: string;
  dueAt: string;
  evidence?: string;
  id: string;
  ownerRole: string;
  status: EnterpriseIncidentRunbookStepStatus;
  title: string;
};

export type EnterpriseIncidentTimelineEvent = {
  actorId: string;
  actorName: string;
  createdAt: string;
  id: string;
  message: string;
  type: EnterpriseIncidentTimelineEventType;
};

export type EnterpriseIncident = {
  acknowledgedAt?: string;
  category: EnterpriseIncidentCategory;
  createdAt: string;
  description: string;
  dueAt: string;
  id: string;
  impact: string;
  mitigatedAt?: string;
  notificationId?: string;
  ownerName?: string;
  ownerRole: string;
  ownerUserId?: string;
  resolvedAt?: string;
  runbookSteps: EnterpriseIncidentRunbookStep[];
  severity: EnterpriseIncidentSeverity;
  slaBreachedAt?: string;
  slaStatus?: EnterpriseIncidentSlaStatus;
  sourceEntityId?: string;
  sourceEntityType?: string;
  status: EnterpriseIncidentStatus;
  tenantId: string;
  timeline: EnterpriseIncidentTimelineEvent[];
  title: string;
  updatedAt?: string;
  workOrderId?: string;
};

export type WorkerEnterpriseIncidentUpdateInput = {
  evidence?: string;
  note?: string;
  ownerName?: string;
  ownerUserId?: string;
  runbookStepId?: string;
  runbookStepStatus?: EnterpriseIncidentRunbookStepStatus;
  severity?: EnterpriseIncidentSeverity;
  status?: EnterpriseIncidentStatus;
};

export type WorkerEnterpriseIncidentCreateInput = {
  category: EnterpriseIncidentCategory;
  createWorkOrder?: boolean;
  description: string;
  impact?: string;
  note?: string;
  ownerRole?: EnterpriseRole;
  ownerUserId?: string;
  severity: EnterpriseIncidentSeverity;
  sourceEntityId?: string;
  sourceEntityType?: string;
  title: string;
};

export type WorkerEnterpriseIncidentTargetOwner = {
  id: string;
  name: string;
  status: string;
};

export type EnterpriseIncidentQueueSummary = {
  active: number;
  breached: number;
  dueSoon: number;
  generatedAt: string;
  incidents: EnterpriseIncident[];
  mitigating: number;
  open: number;
  postmortemRequired: number;
  resolved: number;
  sev1: number;
  sev2: number;
  tenantId: string;
  total: number;
  triaging: number;
};

export type EnterpriseIncidentRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  payload_integrity_version: string | null;
  payload_sha256: string | null;
  record_type: string | null;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

export type LaunchWorkOrderRow = QueryResultRow & {
  external_key: string;
  organization_unit_external_key: string | null;
  organization_unit_name: string | null;
  payload: unknown;
  status: string | null;
  title: string | null;
  updated_at: Date | string | null;
};

export type IncidentWriteModelDependencies<Config> = {
  appendAuditLogEntry(input: {
    action: string;
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    createdAt: Date;
    entityId: string;
    entityType: string;
    metadata: AuditMetadata;
    request: Request;
    requestId: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<unknown>;
  applyWorkerEnterpriseIncidentUpdate(input: {
    authority: WorkerSessionAuthority;
    incident: EnterpriseIncident;
    now: string;
    requestBody: WorkerEnterpriseIncidentUpdateInput;
    targetOwner?: WorkerEnterpriseIncidentTargetOwner;
  }): {
    incident: EnterpriseIncident;
    ownerChanged: boolean;
    runbookStepUpdated: boolean;
  };
  assertOperationalRecordPayloadDigest(row: EnterpriseIncidentRow): Promise<unknown>;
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
  }): Promise<WorkerSessionAuthority>;
  buildEnterpriseIncidentQueueSummary(
    incidents: EnterpriseIncident[],
    tenantExternalKey: string
  ): EnterpriseIncidentQueueSummary;
  buildWorkerIncidentCreateArtifacts(input: {
    authority: WorkerSessionAuthority;
    now: Date;
    requestBody: WorkerEnterpriseIncidentCreateInput;
    targetOwner?: WorkerEnterpriseIncidentTargetOwner;
    tenantExternalKey: string;
  }): {
    incident: EnterpriseIncident;
    notification: WorkerAdminNotification;
  };
  createAuthorizationError(status: WorkerAuthorizationStatus, code: string): Error;
  enterpriseIncidentFromRow(
    row: EnterpriseIncidentRow,
    tenantExternalKey: string
  ): EnterpriseIncident;
  enterpriseIncidentRowFromQueryRow(row: QueryResultRow): EnterpriseIncidentRow;
  incidentCreatedAuditMetadata(input: {
    incident: EnterpriseIncident;
    workOrder?: LaunchWorkOrder;
  }): AuditMetadata;
  incidentForUpdateSql: string;
  incidentQueueReadModelSql: string;
  incidentRunbookUpdatedAuditMetadata(requestBody: WorkerEnterpriseIncidentUpdateInput): AuditMetadata;
  incidentUpdatedAuditMetadata(incident: EnterpriseIncident): AuditMetadata;
  incidentWorkOrderCreatedAuditMetadata(incident: EnterpriseIncident): AuditMetadata;
  launchWorkOrderForUpdateSql: string;
  launchWorkOrderFromRow(row: LaunchWorkOrderRow, tenantExternalKey: string): LaunchWorkOrder;
  launchWorkOrderOrganizationUnitsSql: string;
  requiredSessionProof(request: Request): string;
  resolveLaunchWorkOrderOrganizationUnitUuid(input: {
    client: PostgresClientLike;
    existingOrganizationUnitUuid?: string | null;
    organizationUnitId: string;
    tenantUuid: string;
  }): Promise<string>;
  resolveWorkerEnterpriseIncidentTargetOwner(input: {
    authority: WorkerSessionAuthority;
    client: PostgresClientLike;
    requestBody: WorkerEnterpriseIncidentUpdateInput;
    tenantUuid: string;
  }): Promise<WorkerEnterpriseIncidentTargetOwner | undefined>;
  serviceName: string;
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
  upsertOperationalRecord(input: {
    client: PostgresClientLike;
    organizationUnitUuid?: string | null;
    record: WorkerOperationalRecordWrite;
    tenantUuid: string;
  }): Promise<unknown>;
  workerAdminNotificationRecordWrite(input: {
    notification: WorkerAdminNotification;
    occurredAt: string;
  }): WorkerOperationalRecordWrite;
  workerEnterpriseIncidentRecordWrite(input: {
    incident: EnterpriseIncident;
    occurredAt: string;
  }): WorkerOperationalRecordWrite;
  workerIncidentWorkOrder(input: {
    incident: EnterpriseIncident;
    now: string;
    organizationUnit: WorkerOrganizationUnit;
    tenantExternalKey: string;
  }): LaunchWorkOrder;
  workerIncidentWorkOrderOrganizationUnit(
    organizationUnits: WorkerOrganizationUnit[]
  ): WorkerOrganizationUnit;
  workerOrganizationUnitFromRow(row: QueryResultRow): WorkerOrganizationUnit;
  workerLaunchWorkOrderRecordWrite(input: {
    occurredAt: string;
    workOrder: LaunchWorkOrder;
  }): WorkerOperationalRecordWrite;
};

export function createIncidentWriteModel<Config>(
  dependencies: IncidentWriteModelDependencies<Config>
): {
  createEnterpriseIncidentInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerEnterpriseIncidentCreateInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    incident: EnterpriseIncident;
    queue: EnterpriseIncidentQueueSummary;
    workOrder?: LaunchWorkOrder;
  }>;
  updateEnterpriseIncidentInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    incidentId: string;
    now: Date;
    request: Request;
    requestBody: WorkerEnterpriseIncidentUpdateInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    incident: EnterpriseIncident;
    queue: EnterpriseIncidentQueueSummary;
    workOrder?: LaunchWorkOrder;
  }>;
} {
  async function createEnterpriseIncidentInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestBody: WorkerEnterpriseIncidentCreateInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    incident: EnterpriseIncident;
    queue: EnterpriseIncidentQueueSummary;
    workOrder?: LaunchWorkOrder;
  }> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "incident_create_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "incident_create_write_model_rollback_failed",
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

        const targetOwner = await dependencies.resolveWorkerEnterpriseIncidentTargetOwner({
          authority,
          client,
          requestBody: {
            ...(input.requestBody.ownerUserId
              ? { ownerUserId: input.requestBody.ownerUserId }
              : {})
          },
          tenantUuid
        });
        const artifacts = dependencies.buildWorkerIncidentCreateArtifacts({
          authority,
          now: input.now,
          requestBody: input.requestBody,
          targetOwner,
          tenantExternalKey: input.tenantExternalKey
        });
        const nowIso = input.now.toISOString();
        let incident = artifacts.incident;
        let workOrder: LaunchWorkOrder | undefined;

        await dependencies.upsertOperationalRecord({
          client,
          record: dependencies.workerAdminNotificationRecordWrite({
            notification: artifacts.notification,
            occurredAt: nowIso
          }),
          tenantUuid
        });

        if (input.requestBody.createWorkOrder !== false) {
          const organizationUnitResult = await client.query(
            dependencies.launchWorkOrderOrganizationUnitsSql,
            [tenantUuid]
          );
          const organizationUnit = dependencies.workerIncidentWorkOrderOrganizationUnit(
            organizationUnitResult.rows.map(dependencies.workerOrganizationUnitFromRow)
          );
          workOrder = dependencies.workerIncidentWorkOrder({
            incident,
            now: nowIso,
            organizationUnit,
            tenantExternalKey: input.tenantExternalKey
          });
          incident = {
            ...incident,
            workOrderId: workOrder.id
          };
          const organizationUnitUuid =
            await dependencies.resolveLaunchWorkOrderOrganizationUnitUuid({
              client,
              organizationUnitId: organizationUnit.id,
              tenantUuid
            });

          await dependencies.upsertOperationalRecord({
            client,
            organizationUnitUuid,
            record: dependencies.workerLaunchWorkOrderRecordWrite({
              occurredAt: nowIso,
              workOrder
            }),
            tenantUuid
          });
          await dependencies.appendAuditLogEntry({
            action: "incident.work_order.created",
            authority,
            client,
            createdAt: input.now,
            entityId: workOrder.id,
            entityType: "launch_work_order",
            metadata: dependencies.incidentWorkOrderCreatedAuditMetadata(incident),
            request: input.request,
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });
        }

        await dependencies.upsertOperationalRecord({
          client,
          record: dependencies.workerEnterpriseIncidentRecordWrite({
            incident,
            occurredAt: nowIso
          }),
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "incident.created",
          authority,
          client,
          createdAt: input.now,
          entityId: incident.id,
          entityType: "enterprise_incident",
          metadata: dependencies.incidentCreatedAuditMetadata({ incident, workOrder }),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const queueResult = await client.query(dependencies.incidentQueueReadModelSql, [tenantUuid]);
        const queueIncidents = queueResult.rows
          .map((row) =>
            dependencies.enterpriseIncidentFromRow(
              dependencies.enterpriseIncidentRowFromQueryRow(row),
              input.tenantExternalKey
            )
          )
          .filter((item) => item.id !== incident.id);
        const queue = dependencies.buildEnterpriseIncidentQueueSummary(
          [incident, ...queueIncidents],
          input.tenantExternalKey
        );

        return {
          incident,
          queue,
          ...(workOrder ? { workOrder } : {})
        };
      }
    });
  }

  async function updateEnterpriseIncidentInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    incidentId: string;
    now: Date;
    request: Request;
    requestBody: WorkerEnterpriseIncidentUpdateInput;
    requestId: string;
    tenantExternalKey: string;
  }): Promise<{
    incident: EnterpriseIncident;
    queue: EnterpriseIncidentQueueSummary;
    workOrder?: LaunchWorkOrder;
  }> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "incident_update_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "incident_update_write_model_rollback_failed",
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

        const incidentResult = await client.query(dependencies.incidentForUpdateSql, [
          tenantUuid,
          input.incidentId
        ]);
        const incidentRow = incidentResult.rows[0]
          ? dependencies.enterpriseIncidentRowFromQueryRow(incidentResult.rows[0])
          : undefined;

        if (!incidentRow) {
          throw dependencies.createAuthorizationError(404, "enterprise_incident_not_found");
        }

        await dependencies.assertOperationalRecordPayloadDigest(incidentRow);
        const incident = dependencies.enterpriseIncidentFromRow(incidentRow, input.tenantExternalKey);

        if (
          incident.id !== input.incidentId ||
          incident.tenantId !== input.tenantExternalKey
        ) {
          throw dependencies.createAuthorizationError(403, "enterprise_incident_scope_denied");
        }

        const targetOwner = await dependencies.resolveWorkerEnterpriseIncidentTargetOwner({
          authority,
          client,
          requestBody: input.requestBody,
          tenantUuid
        });
        const nowIso = input.now.toISOString();
        const {
          incident: updatedIncident,
          runbookStepUpdated
        } = dependencies.applyWorkerEnterpriseIncidentUpdate({
          authority,
          incident,
          now: nowIso,
          requestBody: input.requestBody,
          targetOwner
        });
        let updatedWorkOrder: LaunchWorkOrder | undefined;

        await dependencies.upsertOperationalRecord({
          client,
          record: dependencies.workerEnterpriseIncidentRecordWrite({
            incident: updatedIncident,
            occurredAt: nowIso
          }),
          tenantUuid
        });

        if (updatedIncident.status === "resolved" && incident.workOrderId) {
          const workOrderResult = await client.query(dependencies.launchWorkOrderForUpdateSql, [
            tenantUuid,
            incident.workOrderId
          ]);
          const workOrderRow = workOrderResult.rows[0] as
            | (LaunchWorkOrderRow & { organization_unit_uuid?: string | null })
            | undefined;
          const workOrder = workOrderRow
            ? dependencies.launchWorkOrderFromRow(workOrderRow, input.tenantExternalKey)
            : undefined;

          if (workOrder) {
            updatedWorkOrder = {
              ...workOrder,
              completedAt: workOrder.completedAt ?? nowIso,
              status: "completed",
              updatedAt: nowIso
            };
            await dependencies.upsertOperationalRecord({
              client,
              organizationUnitUuid: workOrderRow?.organization_unit_uuid ?? null,
              record: dependencies.workerLaunchWorkOrderRecordWrite({
                occurredAt: nowIso,
                workOrder: updatedWorkOrder
              }),
              tenantUuid
            });
          }
        }

        if (runbookStepUpdated) {
          await dependencies.appendAuditLogEntry({
            action: "incident.runbook_step.updated",
            authority,
            client,
            createdAt: input.now,
            entityId: updatedIncident.id,
            entityType: "enterprise_incident",
            metadata: dependencies.incidentRunbookUpdatedAuditMetadata(input.requestBody),
            request: input.request,
            requestId: input.requestId,
            tenantExternalKey: input.tenantExternalKey,
            tenantUuid
          });
        }

        await dependencies.appendAuditLogEntry({
          action: "incident.updated",
          authority,
          client,
          createdAt: input.now,
          entityId: updatedIncident.id,
          entityType: "enterprise_incident",
          metadata: dependencies.incidentUpdatedAuditMetadata(updatedIncident),
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const queueResult = await client.query(dependencies.incidentQueueReadModelSql, [tenantUuid]);
        const queueIncidents = queueResult.rows
          .map((row) =>
            dependencies.enterpriseIncidentFromRow(
              dependencies.enterpriseIncidentRowFromQueryRow(row),
              input.tenantExternalKey
            )
          )
          .filter((item) => item.id !== updatedIncident.id);
        const queue = dependencies.buildEnterpriseIncidentQueueSummary(
          [updatedIncident, ...queueIncidents],
          input.tenantExternalKey
        );

        return {
          incident: updatedIncident,
          queue,
          ...(updatedWorkOrder ? { workOrder: updatedWorkOrder } : {})
        };
      }
    });
  }

  return {
    createEnterpriseIncidentInPostgres,
    updateEnterpriseIncidentInPostgres
  };
}
