import type {
  AdminNotification,
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  RosterImportIssueQueueItem,
  UpdateAdminNotificationInput,
  UpdateRosterImportIssueInput
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  validateUpdateAdminNotificationInput,
  validateUpdateRosterImportIssueInput
} from "./enterpriseOperationsValidation";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface OperationalStatusMutationActor {
  id: string;
  name: string;
  tenantId: string;
}

export interface OperationalStatusMutationWorkflowDependencies<
  Actor extends OperationalStatusMutationActor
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
  persistRosterImportIssueStatusUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  persistAdminNotificationStatusUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

function findRosterImportIssueOrThrow(
  snapshot: EnterpriseSnapshot,
  issueId: string
): RosterImportIssueQueueItem {
  const issue = snapshot.rosterImportIssueQueue.find((item) => item.id === issueId);

  if (!issue) {
    throw new EnterpriseRepositoryError(404, "Roster import issue was not found.");
  }

  return issue;
}

function findAdminNotificationOrThrow(
  snapshot: EnterpriseSnapshot,
  notificationId: string
): AdminNotification {
  const notification = snapshot.adminNotifications.find(
    (item) => item.id === notificationId
  );

  if (!notification) {
    throw new EnterpriseRepositoryError(404, "Admin notification was not found.");
  }

  return notification;
}

export function applyRosterImportIssueStatusUpdate(input: {
  actorName: string;
  issue: RosterImportIssueQueueItem;
  now: string;
  request: UpdateRosterImportIssueInput;
}): RosterImportIssueQueueItem {
  return {
    ...input.issue,
    status: input.request.status,
    updatedAt: input.now,
    resolvedAt: input.now,
    resolvedByName: input.actorName,
    resolutionNote: input.request.resolutionNote?.trim() || undefined
  };
}

export function rosterImportIssueUpdatedAuditMetadata(
  request: UpdateRosterImportIssueInput
): AuditLogEntry["metadata"] {
  return {
    status: request.status,
    resolutionNote: request.resolutionNote?.trim() || null
  };
}

export function applyAdminNotificationStatusUpdate(input: {
  notification: AdminNotification;
  now: string;
  request: UpdateAdminNotificationInput;
}): AdminNotification {
  return {
    ...input.notification,
    status: input.request.status,
    readAt:
      input.request.status === "read"
        ? input.notification.readAt ?? input.now
        : input.notification.readAt,
    resolvedAt:
      input.request.status === "resolved"
        ? input.now
        : input.notification.resolvedAt
  };
}

export function adminNotificationUpdatedAuditMetadata(
  notification: AdminNotification,
  request: UpdateAdminNotificationInput
): AuditLogEntry["metadata"] {
  return {
    status: request.status,
    category: notification.category,
    severity: notification.severity
  };
}

function shouldUsePostgresAuthoritativeAdminNotificationStatusUpdate(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function shouldUsePostgresAuthoritativeRosterImportIssueStatusUpdate(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertRosterImportIssueStatusUpdateAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistRosterImportIssueStatusUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeRosterImportIssueStatusUpdate()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistRosterImportIssueStatusUpdateToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative roster import issue status update requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

function assertAdminNotificationStatusUpdateAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistAdminNotificationStatusUpdateToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeAdminNotificationStatusUpdate()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistAdminNotificationStatusUpdateToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative admin notification status update requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

export async function runRosterImportIssueStatusUpdateWorkflow<
  Actor extends OperationalStatusMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: OperationalStatusMutationWorkflowDependencies<Actor>;
  request: UpdateRosterImportIssueInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUpdateRosterImportIssueInput(input.request);
  const usePostgresAuthoritativePersistence =
    assertRosterImportIssueStatusUpdateAuthority({
      baseSnapshot: input.baseSnapshot,
      persistRosterImportIssueStatusUpdateToPostgres:
        input.dependencies.persistRosterImportIssueStatusUpdateToPostgres
    });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const issue = findRosterImportIssueOrThrow(baselineSnapshot, request.id);

  input.dependencies.assertTenantScoped(input.actor, issue.tenantId);

  if (usePostgresAuthoritativePersistence) {
    const now = new Date().toISOString();
    const updatedIssue = applyRosterImportIssueStatusUpdate({
      actorName: input.actor.name,
      issue,
      now,
      request
    });
    const nextSnapshot = {
      ...baselineSnapshot,
      rosterImportIssueQueue: baselineSnapshot.rosterImportIssueQueue.map((item) =>
        item.id === request.id ? updatedIssue : item
      )
    };
    const persistedSnapshot =
      await input.dependencies.persistRosterImportIssueStatusUpdateToPostgres!({
        auditLog: [
          input.dependencies.createAuditLogEntry(
            input.actor,
            "roster.import_issue.updated",
            "roster_import",
            request.id,
            rosterImportIssueUpdatedAuditMetadata(request)
          )
        ],
        snapshot: nextSnapshot
      });
    input.dependencies.assertTenantScoped(input.actor, persistedSnapshot.tenant.id);
    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          rosterImportIssueQueue: input.baseSnapshot.rosterImportIssueQueue
        }
      : stateToUpdate.snapshot;
    const liveIssue = findRosterImportIssueOrThrow(
      liveSnapshot,
      request.id
    );

    input.dependencies.assertTenantScoped(input.actor, liveIssue.tenantId);

    const now = new Date().toISOString();
    const updatedIssue = applyRosterImportIssueStatusUpdate({
      actorName: input.actor.name,
      issue: liveIssue,
      now,
      request
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        rosterImportIssueQueue: liveSnapshot.rosterImportIssueQueue.map((item) =>
          item.id === request.id ? updatedIssue : item
        )
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "roster.import_issue.updated",
          "roster_import",
          request.id,
          rosterImportIssueUpdatedAuditMetadata(request)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}

export async function runAdminNotificationStatusUpdateWorkflow<
  Actor extends OperationalStatusMutationActor
>(input: {
  actor: Actor;
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: OperationalStatusMutationWorkflowDependencies<Actor>;
  request: UpdateAdminNotificationInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateUpdateAdminNotificationInput(input.request);
  const usePostgresAuthoritativePersistence = assertAdminNotificationStatusUpdateAuthority({
    baseSnapshot: input.baseSnapshot,
    persistAdminNotificationStatusUpdateToPostgres:
      input.dependencies.persistAdminNotificationStatusUpdateToPostgres
  });
  const currentState = usePostgresAuthoritativePersistence
    ? undefined
    : await input.dependencies.loadState();
  const baselineSnapshot = input.baseSnapshot ?? currentState!.snapshot;
  const notification = findAdminNotificationOrThrow(
    baselineSnapshot,
    request.id
  );

  input.dependencies.assertTenantScoped(input.actor, notification.tenantId);

  if (usePostgresAuthoritativePersistence) {
    const now = new Date().toISOString();
    const updatedNotification = applyAdminNotificationStatusUpdate({
      notification,
      now,
      request
    });
    const nextSnapshot = {
      ...baselineSnapshot,
      adminNotifications: baselineSnapshot.adminNotifications.map((item) =>
        item.id === request.id ? updatedNotification : item
      )
    };
    const auditLog = [
      input.dependencies.createAuditLogEntry(
        input.actor,
        "admin.notification.updated",
        "notification",
        request.id,
        adminNotificationUpdatedAuditMetadata(notification, request)
      )
    ];
    const persistedSnapshot =
      await input.dependencies.persistAdminNotificationStatusUpdateToPostgres!({
        auditLog,
        snapshot: nextSnapshot
      });
    input.dependencies.assertTenantScoped(input.actor, persistedSnapshot.tenant.id);
    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const liveSnapshot = input.baseSnapshot
      ? {
          ...stateToUpdate.snapshot,
          adminNotifications: input.baseSnapshot.adminNotifications
        }
      : stateToUpdate.snapshot;
    const liveNotification = findAdminNotificationOrThrow(
      liveSnapshot,
      request.id
    );

    input.dependencies.assertTenantScoped(input.actor, liveNotification.tenantId);

    const now = new Date().toISOString();
    const updatedNotification = applyAdminNotificationStatusUpdate({
      notification: liveNotification,
      now,
      request
    });

    return {
      ...stateToUpdate,
      snapshot: {
        ...liveSnapshot,
        adminNotifications: liveSnapshot.adminNotifications.map((item) =>
          item.id === request.id ? updatedNotification : item
        )
      },
      auditLog: [
        input.dependencies.createAuditLogEntry(
          input.actor,
          "admin.notification.updated",
          "notification",
          request.id,
          adminNotificationUpdatedAuditMetadata(liveNotification, request)
        ),
        ...stateToUpdate.auditLog
      ]
    };
  });

  return state.snapshot;
}
