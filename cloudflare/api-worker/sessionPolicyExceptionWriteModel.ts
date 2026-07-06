import type { QueryResultRow } from "pg";
import { isRecord, isoTimestamp, nonEmptyString, stringArray } from "./requestPrimitives";
import { sha256Hex } from "./cryptoPrimitives";
import { buildEnterpriseSessionRiskAssessment } from "../../src/features/enterprise/enterpriseSessionSecurityPolicy";
import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";

/**
 * These types are shared with dozens of other still-inline monolith read
 * routes and flows (session risk assessment, audit-log authority
 * construction, the operational-record write pipeline, and the
 * request-body parser for the status route all reuse the same
 * session/authority/operational-record shapes), so this module defines its
 * own structurally-compatible local copies instead of importing the
 * monolith's, per the "shared types stay, new module gets a compatible
 * local copy" rule (established in Slice S2).
 *
 * `SessionPolicyExceptionApprovalStatus` itself also stays in the monolith
 * (it is referenced by `SessionPolicyExceptionStatusInput`, which the
 * still-inline `sessionPolicyExceptionStatusInputFromRequest` parser needs
 * as a return type), so this module's local copy is structurally
 * compatible rather than imported.
 */
export type EnterpriseRole =
  | "owner"
  | "school_admin"
  | "curriculum_lead"
  | "teacher"
  | "student"
  | "reviewer";

export type EnterpriseDeviceTrustLevel = "managed" | "trusted" | "untrusted";
export type EnterpriseSessionStatus = "active" | "revoked" | "expired";

export type EnterpriseSession = {
  createdAt: string;
  deviceName: string;
  deviceTrustAttestedAt?: string;
  deviceTrustLevel?: EnterpriseDeviceTrustLevel;
  expiresAt: string;
  id: string;
  ipAddress: string;
  lastSeenAt: string;
  reauthRequiredAt?: string;
  revokedAt?: string;
  roles: EnterpriseRole[];
  status: EnterpriseSessionStatus;
  tenantId: string;
  userEmail?: string;
  userId: string;
  userName: string;
};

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

export type WorkerOperationalRecordWrite = {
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

export type OperationalRecordDigestRow = QueryResultRow & {
  external_key: string;
  payload: unknown;
  payload_integrity_version: string | null;
  payload_sha256: string | null;
  record_type: string | null;
};

export type ReviewTaskPriority = "low" | "normal" | "high" | "urgent";

export type SessionPolicyExceptionApprovalStatus = "pending" | "approved" | "rejected";
export type SessionPolicyExceptionRiskLevel = "medium" | "high" | "critical";

export type SessionPolicyExceptionApproval = {
  createdAt: string;
  deviceName: string;
  exceptionExpiresAt?: string;
  exceptionTtlHours: number;
  id: string;
  ipAddress: string;
  mobileRecoveryRequired: boolean;
  privilegedSession: boolean;
  reasonCodes: string[];
  recommendedAction: string;
  requestedById: string;
  requestedByName: string;
  reviewDueAt: string;
  reviewedAt?: string;
  reviewedById?: string;
  reviewedByName?: string;
  reviewerNote?: string;
  riskLevel: SessionPolicyExceptionRiskLevel;
  riskScore: number;
  sessionId: string;
  status: SessionPolicyExceptionApprovalStatus;
  tenantId: string;
  userId: string;
  userName: string;
};

const sessionPolicyExceptionApprovalStatuses = new Set<SessionPolicyExceptionApprovalStatus>([
  "pending",
  "approved",
  "rejected"
]);

const sessionPolicyExceptionActiveApprovalForUpdateSql = `
SELECT records.external_key, records.status, records.payload
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'session_policy_exception_approval'
  AND records.payload->>'sessionId' = $2
  AND records.status IN ('pending', 'approved')
  AND records.deleted_at IS NULL
FOR UPDATE
`;
const sessionPolicyExceptionApprovalForStatusForUpdateSql = `
SELECT records.external_key, records.record_type, records.status, records.title,
  records.payload, records.payload_sha256, records.payload_integrity_version
FROM enterprise_operational_records records
WHERE records.tenant_id = $1
  AND records.record_type = 'session_policy_exception_approval'
  AND records.external_key = $2
  AND records.deleted_at IS NULL
FOR UPDATE
`;

function sessionPolicyExceptionDueHours(riskLevel: SessionPolicyExceptionRiskLevel): number {
  if (riskLevel === "critical") {
    return 4;
  }

  return riskLevel === "high" ? 12 : 24;
}

function sessionPolicyExceptionTtlHours(input: {
  privileged: boolean;
  riskLevel: SessionPolicyExceptionRiskLevel;
}): number {
  if (input.privileged || input.riskLevel === "critical") {
    return 8;
  }

  return input.riskLevel === "high" ? 24 : 48;
}

function sessionPolicyExceptionPriority(riskLevel: SessionPolicyExceptionRiskLevel): ReviewTaskPriority {
  return riskLevel === "critical" ? "urgent" : riskLevel === "high" ? "high" : "normal";
}

function sessionPolicyExceptionSeverity(
  riskLevel: SessionPolicyExceptionRiskLevel
): "critical" | "warning" {
  return riskLevel === "critical" ? "critical" : "warning";
}

function sessionPolicyExceptionApprovalPayloadError(): Error {
  return new Error("invalid_session_policy_exception_approval_payload");
}

function sessionPolicyExceptionApprovalString(
  payload: Record<string, unknown>,
  key: keyof SessionPolicyExceptionApproval
): string {
  const value = nonEmptyString(payload[key]);

  if (!value) {
    throw sessionPolicyExceptionApprovalPayloadError();
  }

  return value;
}

function sessionPolicyExceptionApprovalBoolean(
  payload: Record<string, unknown>,
  key: keyof SessionPolicyExceptionApproval
): boolean {
  const value = payload[key];

  if (typeof value !== "boolean") {
    throw sessionPolicyExceptionApprovalPayloadError();
  }

  return value;
}

function sessionPolicyExceptionApprovalRiskLevel(value: unknown): SessionPolicyExceptionRiskLevel {
  const candidate = nonEmptyString(value);

  if (candidate === "medium" || candidate === "high" || candidate === "critical") {
    return candidate;
  }

  throw sessionPolicyExceptionApprovalPayloadError();
}

function sessionPolicyExceptionApprovalStatusValue(value: unknown): SessionPolicyExceptionApprovalStatus {
  const candidate = nonEmptyString(value);

  if (
    candidate &&
    sessionPolicyExceptionApprovalStatuses.has(candidate as SessionPolicyExceptionApprovalStatus)
  ) {
    return candidate as SessionPolicyExceptionApprovalStatus;
  }

  throw sessionPolicyExceptionApprovalPayloadError();
}

function sessionPolicyExceptionApprovalBoundedInteger(value: unknown, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw sessionPolicyExceptionApprovalPayloadError();
  }

  return value;
}

/**
 * Every dependency below is shared with dozens of other still-inline
 * monolith read routes and flows, so it follows the same
 * shared-dependency-injection pattern used by every prior write-model
 * slice. `assertOperationalRecordPayloadDigest` and `upsertOperationalRecord`
 * in particular are the exact same monolith-local functions injected into
 * every prior slice's factory (bound to `assertOperationalRecordPayloadDigest`
 * / `upsertWorkerOperationalRecord`); `createAuthorizationError` matches
 * the monolith's `sessionPolicyExceptionError` behavior exactly (both just
 * construct a `WorkerAuthorizationError`), so no separate binding is needed.
 */
export type SessionPolicyExceptionWriteModelDependencies<Config> = {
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
  assertOperationalRecordPayloadDigest(row: OperationalRecordDigestRow): Promise<void>;
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: "security.manage";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<WorkerSessionAuthority>;
  createAuthorizationError(status: 400 | 401 | 403 | 404 | 409 | 503, code: string): Error;
  enterpriseSessionForRevokeSql: string;
  enterpriseSessionFromRow(row: QueryResultRow, tenantExternalKey: string): EnterpriseSession;
  requiredSessionProof(request: Request): string;
  serviceName: string;
  tenantExternalKeyToUuid(scope: string, externalKey: string | undefined): Promise<string>;
  timestampMs(value: unknown): number | undefined;
  upsertOperationalRecord(input: {
    client: PostgresClientLike;
    record: WorkerOperationalRecordWrite;
    tenantUuid: string;
  }): Promise<void>;
};

export function createSessionPolicyExceptionWriteModel<Config>(
  dependencies: SessionPolicyExceptionWriteModelDependencies<Config>
): {
  createSessionPolicyExceptionApprovalInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestId: string;
    reviewerNote?: string;
    sessionId: string;
    tenantExternalKey: string;
  }): Promise<SessionPolicyExceptionApproval>;
  updateSessionPolicyExceptionStatusInPostgres(input: {
    approvalId: string;
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestId: string;
    reviewerNote?: string;
    status: Exclude<SessionPolicyExceptionApprovalStatus, "pending">;
    tenantExternalKey: string;
  }): Promise<SessionPolicyExceptionApproval>;
} {
  async function sessionPolicyExceptionApprovalFromOperationalRow(input: {
    approvalId: string;
    row: OperationalRecordDigestRow;
    tenantExternalKey: string;
  }): Promise<SessionPolicyExceptionApproval> {
    await dependencies.assertOperationalRecordPayloadDigest(input.row);

    if (input.row.record_type !== "session_policy_exception_approval" || !isRecord(input.row.payload)) {
      throw sessionPolicyExceptionApprovalPayloadError();
    }

    const payload = input.row.payload;
    const id = sessionPolicyExceptionApprovalString(payload, "id");
    const tenantId = sessionPolicyExceptionApprovalString(payload, "tenantId");
    const status = sessionPolicyExceptionApprovalStatusValue(payload.status ?? input.row.status);
    const createdAt = isoTimestamp(payload.createdAt);
    const reviewDueAt = isoTimestamp(payload.reviewDueAt);
    const exceptionExpiresAt = isoTimestamp(payload.exceptionExpiresAt);
    const reviewedAt = isoTimestamp(payload.reviewedAt);
    const createdAtMs = createdAt ? dependencies.timestampMs(createdAt) : undefined;
    const reviewDueAtMs = reviewDueAt ? dependencies.timestampMs(reviewDueAt) : undefined;
    const exceptionExpiresAtMs = exceptionExpiresAt
      ? dependencies.timestampMs(exceptionExpiresAt)
      : undefined;
    const reviewedAtMs = reviewedAt ? dependencies.timestampMs(reviewedAt) : undefined;
    const riskScore = sessionPolicyExceptionApprovalBoundedInteger(payload.riskScore, 0, 100);
    const exceptionTtlHours = sessionPolicyExceptionApprovalBoundedInteger(
      payload.exceptionTtlHours,
      1,
      168
    );
    const reasonCodes = stringArray(payload.reasonCodes);

    if (
      id !== input.approvalId ||
      id !== input.row.external_key ||
      tenantId !== input.tenantExternalKey ||
      input.row.status !== status ||
      !createdAt ||
      !reviewDueAt ||
      createdAtMs === undefined ||
      reviewDueAtMs === undefined ||
      createdAtMs > Date.now() + 300_000 ||
      reviewDueAtMs < createdAtMs ||
      reasonCodes.length === 0 ||
      (status !== "pending" && (!reviewedAt || reviewedAtMs === undefined)) ||
      (status === "approved" && (!exceptionExpiresAt || exceptionExpiresAtMs === undefined)) ||
      (exceptionExpiresAtMs !== undefined && exceptionExpiresAtMs < createdAtMs)
    ) {
      throw sessionPolicyExceptionApprovalPayloadError();
    }

    return {
      createdAt,
      deviceName: sessionPolicyExceptionApprovalString(payload, "deviceName"),
      ...(exceptionExpiresAt ? { exceptionExpiresAt } : {}),
      exceptionTtlHours,
      id,
      ipAddress: sessionPolicyExceptionApprovalString(payload, "ipAddress"),
      mobileRecoveryRequired: sessionPolicyExceptionApprovalBoolean(payload, "mobileRecoveryRequired"),
      privilegedSession: sessionPolicyExceptionApprovalBoolean(payload, "privilegedSession"),
      reasonCodes,
      recommendedAction: sessionPolicyExceptionApprovalString(payload, "recommendedAction"),
      requestedById: sessionPolicyExceptionApprovalString(payload, "requestedById"),
      requestedByName: sessionPolicyExceptionApprovalString(payload, "requestedByName"),
      reviewDueAt,
      ...(reviewedAt ? { reviewedAt } : {}),
      ...(nonEmptyString(payload.reviewedById) ? { reviewedById: nonEmptyString(payload.reviewedById) } : {}),
      ...(nonEmptyString(payload.reviewedByName)
        ? { reviewedByName: nonEmptyString(payload.reviewedByName) }
        : {}),
      ...(nonEmptyString(payload.reviewerNote) ? { reviewerNote: nonEmptyString(payload.reviewerNote) } : {}),
      riskLevel: sessionPolicyExceptionApprovalRiskLevel(payload.riskLevel),
      riskScore,
      sessionId: sessionPolicyExceptionApprovalString(payload, "sessionId"),
      status,
      tenantId,
      userId: sessionPolicyExceptionApprovalString(payload, "userId"),
      userName: sessionPolicyExceptionApprovalString(payload, "userName")
    };
  }

  async function buildWorkerSessionPolicyExceptionApprovalArtifacts(input: {
    authority: WorkerSessionAuthority;
    now: Date;
    requestId: string;
    reviewerNote?: string;
    session: EnterpriseSession;
    tenantExternalKey: string;
  }): Promise<{
    approval: SessionPolicyExceptionApproval;
    notification: WorkerOperationalRecordWrite;
    task: WorkerOperationalRecordWrite;
  }> {
    if (!input.session.ipAddress) {
      throw dependencies.createAuthorizationError(409, "session_policy_exception_session_ip_required");
    }

    const nowIso = input.now.toISOString();
    const nowMs = input.now.getTime();
    const assessment = buildEnterpriseSessionRiskAssessment(input.session, nowMs);

    if (assessment.reasonCodes.includes("expired_session")) {
      throw dependencies.createAuthorizationError(409, "session_policy_exception_expired_session");
    }

    if (assessment.riskLevel === "low") {
      throw dependencies.createAuthorizationError(409, "session_policy_exception_not_required");
    }

    const riskLevel = assessment.riskLevel as SessionPolicyExceptionRiskLevel;
    const privileged = input.session.roles.some((role) => role !== "student");
    const dueHours = sessionPolicyExceptionDueHours(riskLevel);
    const exceptionTtlHours = sessionPolicyExceptionTtlHours({
      privileged,
      riskLevel
    });
    const reviewDueAt = new Date(nowMs + dueHours * 60 * 60 * 1000).toISOString();
    const mobileRecoveryRequired =
      privileged || riskLevel === "critical" || assessment.reasonCodes.includes("reauth_due");
    const approvalHash = await sha256Hex(
      [
        input.tenantExternalKey,
        input.session.id,
        input.authority.userExternalKey,
        input.requestId,
        nowIso
      ].join(":")
    );
    const approvalId = `session_policy_exception_${approvalHash.slice(0, 32)}`;
    const reviewerNote = input.reviewerNote?.trim() || undefined;
    const approval: SessionPolicyExceptionApproval = {
      createdAt: nowIso,
      deviceName: assessment.deviceName,
      exceptionTtlHours,
      id: approvalId,
      ipAddress: input.session.ipAddress,
      mobileRecoveryRequired,
      privilegedSession: privileged,
      reasonCodes: assessment.reasonCodes,
      recommendedAction: assessment.recommendedAction,
      requestedById: input.authority.userExternalKey,
      requestedByName: input.authority.userName,
      reviewDueAt,
      ...(reviewerNote ? { reviewerNote } : {}),
      riskLevel,
      riskScore: assessment.riskScore,
      sessionId: input.session.id,
      status: "pending",
      tenantId: input.tenantExternalKey,
      userId: input.session.userId,
      userName: input.session.userName
    };
    const priority = sessionPolicyExceptionPriority(riskLevel);
    const taskId = `task_${approvalId}`;
    const notificationId = `notification_${approvalId}`;
    const taskPayload: Record<string, unknown> = {
      approvalId,
      approvalRequestType: "session_policy_exception",
      assignedRole: privileged ? "owner" : "school_admin",
      createdAt: nowIso,
      dueAt: reviewDueAt,
      escalationNote: privileged
        ? "Privileged session anomaly requires owner review, mobile recovery, and short-lived exception expiry."
        : riskLevel === "critical"
          ? "Critical session risk requires security owner approval or session revocation."
          : "Review the device trust exception before the next access attestation.",
      id: taskId,
      notificationId,
      priority,
      slaHours: dueHours,
      status: "open",
      taskType: "session_policy_exception_approval",
      tenantId: input.tenantExternalKey,
      title: `${privileged ? "Privileged" : "Session"} policy exception review for ${input.session.userName}`
    };
    const notificationPayload: Record<string, unknown> = {
      category: "security",
      createdAt: nowIso,
      entityId: taskId,
      entityType: "review_task",
      id: notificationId,
      message: privileged
        ? `${input.session.userName} has a privileged session anomaly; require owner approval, mobile recovery, and an ${exceptionTtlHours}-hour exception expiry review.`
        : `${input.session.userName} has ${assessment.reasonCodes.join(", ")} and needs a security owner approval decision before the ${exceptionTtlHours}-hour expiry window.`,
      severity: sessionPolicyExceptionSeverity(riskLevel),
      status: "unread",
      tenantId: input.tenantExternalKey,
      title: privileged
        ? "Privileged session anomaly requires approval"
        : "Session policy exception requires approval"
    };

    return {
      approval,
      notification: {
        externalKey: notificationId,
        occurredAt: nowIso,
        orderIndex: 2,
        payload: notificationPayload,
        recordType: "admin_notification",
        relatedEntityId: taskId,
        relatedEntityType: "review_task",
        severity: String(notificationPayload.severity),
        status: "unread",
        title: String(notificationPayload.title)
      },
      task: {
        dueAt: reviewDueAt,
        externalKey: taskId,
        occurredAt: nowIso,
        orderIndex: 1,
        payload: taskPayload,
        recordType: "review_task",
        relatedEntityId: approvalId,
        status: "open",
        title: String(taskPayload.title),
        severity: priority
      }
    };
  }

  function buildWorkerSessionPolicyExceptionStatusArtifacts(input: {
    approval: SessionPolicyExceptionApproval;
    authority: WorkerSessionAuthority;
    now: Date;
    reviewerNote?: string;
    status: Exclude<SessionPolicyExceptionApprovalStatus, "pending">;
  }): {
    approval: SessionPolicyExceptionApproval;
    notification: WorkerOperationalRecordWrite;
    task: WorkerOperationalRecordWrite;
  } {
    if (input.approval.status !== "pending") {
      throw dependencies.createAuthorizationError(
        409,
        "session_policy_exception_approval_already_reviewed"
      );
    }

    const nowIso = input.now.toISOString();
    const nowMs = input.now.getTime();
    const reviewerNote = input.reviewerNote?.trim() || input.approval.reviewerNote;
    const exceptionExpiresAt =
      input.status === "approved"
        ? new Date(nowMs + input.approval.exceptionTtlHours * 60 * 60 * 1000).toISOString()
        : input.approval.exceptionExpiresAt;
    const nextApproval: SessionPolicyExceptionApproval = {
      ...input.approval,
      ...(exceptionExpiresAt ? { exceptionExpiresAt } : {}),
      reviewedAt: nowIso,
      reviewedById: input.authority.userExternalKey,
      reviewedByName: input.authority.userName,
      ...(reviewerNote ? { reviewerNote } : {}),
      status: input.status
    };
    const taskId = `task_${input.approval.id}`;
    const notificationId = `notification_${input.approval.id}`;
    const priority = sessionPolicyExceptionPriority(input.approval.riskLevel);
    const dueHours = sessionPolicyExceptionDueHours(input.approval.riskLevel);
    const taskPayload: Record<string, unknown> = {
      approvalId: input.approval.id,
      approvalRequestType: "session_policy_exception",
      assignedRole: input.approval.privilegedSession ? "owner" : "school_admin",
      completedAt: nowIso,
      completedById: input.authority.userExternalKey,
      completedByName: input.authority.userName,
      createdAt: input.approval.createdAt,
      dueAt: input.approval.reviewDueAt,
      escalationNote: input.approval.privilegedSession
        ? "Privileged session anomaly requires owner review, mobile recovery, and short-lived exception expiry."
        : input.approval.riskLevel === "critical"
          ? "Critical session risk requires security owner approval or session revocation."
          : "Review the device trust exception before the next access attestation.",
      id: taskId,
      notificationId,
      priority,
      slaHours: dueHours,
      status: "completed",
      taskType: "session_policy_exception_approval",
      tenantId: input.approval.tenantId,
      title: `${input.approval.privilegedSession ? "Privileged" : "Session"} policy exception review for ${input.approval.userName}`
    };
    const notificationPayload: Record<string, unknown> = {
      category: "security",
      createdAt: input.approval.createdAt,
      entityId: taskId,
      entityType: "review_task",
      id: notificationId,
      message: input.approval.privilegedSession
        ? `${input.approval.userName} has a privileged session anomaly; require owner approval, mobile recovery, and an ${input.approval.exceptionTtlHours}-hour exception expiry review.`
        : `${input.approval.userName} has ${input.approval.reasonCodes.join(", ")} and needs a security owner approval decision before the ${input.approval.exceptionTtlHours}-hour expiry window.`,
      readAt: nowIso,
      resolvedAt: nowIso,
      severity: sessionPolicyExceptionSeverity(input.approval.riskLevel),
      status: "resolved",
      tenantId: input.approval.tenantId,
      title: input.approval.privilegedSession
        ? "Privileged session anomaly review completed"
        : "Session policy exception review completed"
    };

    return {
      approval: nextApproval,
      notification: {
        completedAt: nowIso,
        externalKey: notificationId,
        occurredAt: input.approval.createdAt,
        orderIndex: 2,
        payload: notificationPayload,
        recordType: "admin_notification",
        relatedEntityId: taskId,
        relatedEntityType: "review_task",
        severity: String(notificationPayload.severity),
        status: "resolved",
        title: String(notificationPayload.title)
      },
      task: {
        completedAt: nowIso,
        dueAt: input.approval.reviewDueAt,
        externalKey: taskId,
        occurredAt: input.approval.createdAt,
        orderIndex: 1,
        payload: taskPayload,
        recordType: "review_task",
        relatedEntityId: input.approval.id,
        relatedEntityType: null,
        severity: input.approval.riskLevel,
        status: "completed",
        title: String(taskPayload.title)
      }
    };
  }

  async function createSessionPolicyExceptionApprovalInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestId: string;
    reviewerNote?: string;
    sessionId: string;
    tenantExternalKey: string;
  }): Promise<SessionPolicyExceptionApproval> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "session_policy_exception_approval_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "session_policy_exception_approval_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "security.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const sessionResult = await client.query(dependencies.enterpriseSessionForRevokeSql, [
          tenantUuid,
          input.sessionId
        ]);
        const session = sessionResult.rows[0]
          ? dependencies.enterpriseSessionFromRow(sessionResult.rows[0], input.tenantExternalKey)
          : undefined;

        if (!session) {
          throw dependencies.createAuthorizationError(404, "session_not_found");
        }

        if (session.status !== "active") {
          throw dependencies.createAuthorizationError(409, "session_policy_exception_session_not_active");
        }

        const duplicateResult = await client.query(sessionPolicyExceptionActiveApprovalForUpdateSql, [
          tenantUuid,
          input.sessionId
        ]);

        if (duplicateResult.rows.length > 0) {
          throw dependencies.createAuthorizationError(409, "session_policy_exception_approval_exists");
        }

        const artifacts = await buildWorkerSessionPolicyExceptionApprovalArtifacts({
          authority,
          now: input.now,
          requestId: input.requestId,
          reviewerNote: input.reviewerNote,
          session,
          tenantExternalKey: input.tenantExternalKey
        });
        const approvalPayload: Record<string, unknown> = { ...artifacts.approval };

        await dependencies.upsertOperationalRecord({
          client,
          record: {
            dueAt: artifacts.approval.reviewDueAt,
            externalKey: artifacts.approval.id,
            occurredAt: artifacts.approval.createdAt,
            orderIndex: 0,
            payload: approvalPayload,
            recordType: "session_policy_exception_approval",
            severity: artifacts.approval.riskLevel,
            status: artifacts.approval.status,
            title: artifacts.approval.id
          },
          tenantUuid
        });
        await dependencies.upsertOperationalRecord({
          client,
          record: artifacts.task,
          tenantUuid
        });
        await dependencies.upsertOperationalRecord({
          client,
          record: artifacts.notification,
          tenantUuid
        });

        await dependencies.appendAuditLogEntry({
          action: "review.task.created",
          authority,
          client,
          createdAt: input.now,
          entityId: String(artifacts.task.payload.id),
          entityType: "review_task",
          metadata: {
            approvalId: artifacts.approval.id,
            assignedRole: String(artifacts.task.payload.assignedRole),
            dueAt: artifacts.approval.reviewDueAt,
            exceptionTtlHours: artifacts.approval.exceptionTtlHours,
            mobileRecoveryRequired: artifacts.approval.mobileRecoveryRequired,
            priority: String(artifacts.task.payload.priority),
            privilegedSession: artifacts.approval.privilegedSession,
            requestType: "session_policy_exception"
          },
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "session.policy_exception.requested",
          authority,
          client,
          createdAt: input.now,
          entityId: artifacts.approval.sessionId,
          entityType: "session",
          metadata: {
            approvalId: artifacts.approval.id,
            exceptionTtlHours: artifacts.approval.exceptionTtlHours,
            mobileRecoveryRequired: artifacts.approval.mobileRecoveryRequired,
            privilegedSession: artifacts.approval.privilegedSession,
            riskLevel: artifacts.approval.riskLevel,
            riskScore: artifacts.approval.riskScore,
            status: artifacts.approval.status
          },
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return artifacts.approval;
      }
    });
  }

  async function updateSessionPolicyExceptionStatusInPostgres(input: {
    approvalId: string;
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    request: Request;
    requestId: string;
    reviewerNote?: string;
    status: Exclude<SessionPolicyExceptionApprovalStatus, "pending">;
    tenantExternalKey: string;
  }): Promise<SessionPolicyExceptionApproval> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "session_policy_exception_status_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "session_policy_exception_status_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "security.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const approvalResult = await client.query(sessionPolicyExceptionApprovalForStatusForUpdateSql, [
          tenantUuid,
          input.approvalId
        ]);
        const approvalRow = approvalResult.rows[0] as OperationalRecordDigestRow | undefined;

        if (!approvalRow) {
          throw dependencies.createAuthorizationError(
            404,
            "session_policy_exception_approval_not_found"
          );
        }

        const approval = await sessionPolicyExceptionApprovalFromOperationalRow({
          approvalId: input.approvalId,
          row: approvalRow,
          tenantExternalKey: input.tenantExternalKey
        });
        const artifacts = buildWorkerSessionPolicyExceptionStatusArtifacts({
          approval,
          authority,
          now: input.now,
          reviewerNote: input.reviewerNote,
          status: input.status
        });
        const approvalPayload: Record<string, unknown> = { ...artifacts.approval };

        await dependencies.upsertOperationalRecord({
          client,
          record: {
            completedAt: artifacts.approval.reviewedAt ?? input.now.toISOString(),
            dueAt: artifacts.approval.reviewDueAt,
            externalKey: artifacts.approval.id,
            occurredAt: artifacts.approval.createdAt,
            orderIndex: 0,
            payload: approvalPayload,
            recordType: "session_policy_exception_approval",
            severity: artifacts.approval.riskLevel,
            status: artifacts.approval.status,
            title: artifacts.approval.id
          },
          tenantUuid
        });
        await dependencies.upsertOperationalRecord({
          client,
          record: artifacts.task,
          tenantUuid
        });
        await dependencies.upsertOperationalRecord({
          client,
          record: artifacts.notification,
          tenantUuid
        });

        await dependencies.appendAuditLogEntry({
          action: "review.task.completed",
          authority,
          client,
          createdAt: input.now,
          entityId: String(artifacts.task.payload.id),
          entityType: "review_task",
          metadata: {
            approvalId: artifacts.approval.id,
            approvalStatus: artifacts.approval.status,
            completedAt: input.now.toISOString(),
            exceptionExpiresAt: artifacts.approval.exceptionExpiresAt ?? null,
            mobileRecoveryRequired: artifacts.approval.mobileRecoveryRequired
          },
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });
        await dependencies.appendAuditLogEntry({
          action: "session.policy_exception.reviewed",
          authority,
          client,
          createdAt: input.now,
          entityId: artifacts.approval.sessionId,
          entityType: "session",
          metadata: {
            approvalId: artifacts.approval.id,
            exceptionExpiresAt: artifacts.approval.exceptionExpiresAt ?? null,
            mobileRecoveryRequired: artifacts.approval.mobileRecoveryRequired,
            privilegedSession: artifacts.approval.privilegedSession,
            riskLevel: artifacts.approval.riskLevel,
            riskScore: artifacts.approval.riskScore,
            status: artifacts.approval.status
          },
          request: input.request,
          requestId: input.requestId,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        return artifacts.approval;
      }
    });
  }

  return {
    createSessionPolicyExceptionApprovalInPostgres,
    updateSessionPolicyExceptionStatusInPostgres
  };
}
