import { randomUUID } from "crypto";
import type {
  AuditAction,
  AuditLogEntry,
  DataRetentionRun,
  DataRetentionSummary,
  EnterpriseSnapshot,
  RunDataRetentionInput
} from "../../src/features/enterprise/types";
import { validateRunDataRetentionInput } from "./enterpriseDataGovernanceValidation";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface DataRetentionActor {
  id: string;
  tenantId: string;
  name: string;
}

export interface BuildDataRetentionRunPlanInput {
  actor: DataRetentionActor;
  input: RunDataRetentionInput;
  now: string;
  retentionRunId: string;
  state: EnterpriseStateFile;
}

export interface DataRetentionRunPlan {
  cutoffTime: number;
  retentionRun: DataRetentionRun;
  shouldApplyRemoval: boolean;
}

export interface DataRetentionWorkflowDependencies<Actor extends DataRetentionActor> {
  assertTenantScoped: (actor: Actor, tenantId?: string) => void;
  createAuditLogEntry: (
    actor: Actor,
    action: AuditAction,
    entityType: AuditLogEntry["entityType"],
    entityId?: string,
    metadata?: AuditLogEntry["metadata"]
  ) => AuditLogEntry;
  createRetentionRunId?: () => string;
  now?: () => string;
  persistDataRetentionRunToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
  updateState: (
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ) => Promise<EnterpriseStateFile>;
}

export interface ApplyDataRetentionStatePatchInput {
  auditEntry: AuditLogEntry;
  plan: DataRetentionRunPlan;
  state: EnterpriseStateFile;
}

export function emptyRetentionSummary(): DataRetentionSummary {
  return {
    auditLog: 0,
    policyDecisions: 0,
    policyViolations: 0,
    expiredSessions: 0,
    expiredInvitations: 0
  };
}

export function isBeforeRetentionCutoff(value: string | undefined, cutoffTime: number): boolean {
  return !!value && new Date(value).getTime() < cutoffTime;
}

export function calculateRetentionSummary(
  state: EnterpriseStateFile,
  cutoffTime: number
): DataRetentionSummary {
  return {
    auditLog: state.auditLog.filter((entry) =>
      isBeforeRetentionCutoff(entry.createdAt, cutoffTime)
    ).length,
    policyDecisions: state.snapshot.policyDecisions.filter((decision) =>
      isBeforeRetentionCutoff(decision.createdAt, cutoffTime)
    ).length,
    policyViolations: state.snapshot.policyViolations.filter((violation) =>
      isBeforeRetentionCutoff(violation.createdAt, cutoffTime)
    ).length,
    expiredSessions: state.snapshot.sessions.filter(
      (session) =>
        session.status !== "active" &&
        isBeforeRetentionCutoff(session.expiresAt || session.revokedAt, cutoffTime)
    ).length,
    expiredInvitations: state.snapshot.invitations.filter(
      (invitation) =>
        invitation.status !== "pending" &&
        isBeforeRetentionCutoff(
          invitation.revokedAt || invitation.acceptedAt || invitation.expiresAt,
          cutoffTime
        )
    ).length
  };
}

export function buildDataRetentionRunPlan(
  input: BuildDataRetentionRunPlanInput
): DataRetentionRunPlan {
  const retentionDays = input.state.snapshot.securityPolicy.dataRetentionDays;
  const nowTime = new Date(input.now).getTime();
  const cutoffDate = new Date(nowTime - retentionDays * DAY_MS).toISOString();
  const cutoffTime = new Date(cutoffDate).getTime();
  const summary = calculateRetentionSummary(input.state, cutoffTime);
  const legalHoldEnabled = input.state.snapshot.securityPolicy.legalHoldEnabled;
  const shouldApplyRemoval = input.input.mode === "apply" && !legalHoldEnabled;
  const removed = shouldApplyRemoval ? summary : emptyRetentionSummary();
  const retentionRun: DataRetentionRun = {
    id: input.retentionRunId,
    tenantId: input.actor.tenantId,
    mode: input.input.mode,
    status: "completed",
    retentionDays,
    cutoffDate,
    summary,
    removed,
    legalHoldEnabled,
    legalHoldReason: input.state.snapshot.securityPolicy.legalHoldReason,
    startedById: input.actor.id,
    startedByName: input.actor.name,
    createdAt: input.now,
    completedAt: input.now
  };

  return {
    cutoffTime,
    retentionRun,
    shouldApplyRemoval
  };
}

export function applyDataRetentionStatePatch(
  input: ApplyDataRetentionStatePatchInput
): EnterpriseStateFile {
  const nextAuditLog = input.plan.shouldApplyRemoval
    ? input.state.auditLog.filter(
        (entry) => !isBeforeRetentionCutoff(entry.createdAt, input.plan.cutoffTime)
      )
    : input.state.auditLog;
  const nextSnapshot = input.plan.shouldApplyRemoval
    ? {
        ...input.state.snapshot,
        policyDecisions: input.state.snapshot.policyDecisions.filter(
          (decision) => !isBeforeRetentionCutoff(decision.createdAt, input.plan.cutoffTime)
        ),
        policyViolations: input.state.snapshot.policyViolations.filter(
          (violation) => !isBeforeRetentionCutoff(violation.createdAt, input.plan.cutoffTime)
        ),
        sessions: input.state.snapshot.sessions.filter(
          (session) =>
            session.status === "active" ||
            !isBeforeRetentionCutoff(
              session.expiresAt || session.revokedAt,
              input.plan.cutoffTime
            )
        ),
        invitations: input.state.snapshot.invitations.filter(
          (invitation) =>
            invitation.status === "pending" ||
            !isBeforeRetentionCutoff(
              invitation.revokedAt || invitation.acceptedAt || invitation.expiresAt,
              input.plan.cutoffTime
            )
        )
      }
    : input.state.snapshot;

  return {
    ...input.state,
    snapshot: {
      ...nextSnapshot,
      retentionRuns: [input.plan.retentionRun, ...nextSnapshot.retentionRuns]
    },
    auditLog: [input.auditEntry, ...nextAuditLog]
  };
}

export function dataRetentionRunAuditMetadata(
  retentionRun: DataRetentionRun
): Record<string, boolean | null | number | string> {
  return {
    mode: retentionRun.mode,
    retentionDays: retentionRun.retentionDays,
    cutoffDate: retentionRun.cutoffDate,
    removedAuditLog: retentionRun.removed.auditLog,
    removedPolicyDecisions: retentionRun.removed.policyDecisions,
    removedPolicyViolations: retentionRun.removed.policyViolations,
    removedExpiredSessions: retentionRun.removed.expiredSessions,
    removedExpiredInvitations: retentionRun.removed.expiredInvitations,
    legalHoldEnabled: retentionRun.legalHoldEnabled ?? false,
    legalHoldReason: retentionRun.legalHoldReason ?? null
  };
}

function defaultRetentionRunId(): string {
  return `retention_${Date.now()}_${randomUUID().slice(0, 8)}`;
}

function shouldUsePostgresAuthoritativeDataRetentionPersistence(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

function assertDataRetentionPersistenceAuthority(input: {
  baseSnapshot?: EnterpriseSnapshot;
  persistDataRetentionRunToPostgres?: (input: {
    auditLog: AuditLogEntry[];
    snapshot: EnterpriseSnapshot;
  }) => Promise<EnterpriseSnapshot>;
}): boolean {
  if (!shouldUsePostgresAuthoritativeDataRetentionPersistence()) {
    return false;
  }

  if (!input.baseSnapshot || !input.persistDataRetentionRunToPostgres) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-authoritative data retention persistence requires a PostgreSQL-backed base snapshot and persistence dependency."
    );
  }

  return true;
}

export async function runDataRetentionWorkflow<Actor extends DataRetentionActor>(input: {
  actor: Actor;
  baseAuditLog?: AuditLogEntry[];
  baseSnapshot?: EnterpriseSnapshot;
  dependencies: DataRetentionWorkflowDependencies<Actor>;
  request: RunDataRetentionInput;
}): Promise<EnterpriseSnapshot> {
  const request = validateRunDataRetentionInput(input.request);
  const now = input.dependencies.now?.() ?? new Date().toISOString();
  const retentionRunId =
    input.dependencies.createRetentionRunId?.() ?? defaultRetentionRunId();

  if (input.baseSnapshot) {
    input.dependencies.assertTenantScoped(input.actor, input.baseSnapshot.tenant.id);
  }

  const usePostgresAuthoritativePersistence = assertDataRetentionPersistenceAuthority({
    baseSnapshot: input.baseSnapshot,
    persistDataRetentionRunToPostgres:
      input.dependencies.persistDataRetentionRunToPostgres
  });

  if (usePostgresAuthoritativePersistence) {
    const stateForPlan: EnterpriseStateFile = {
      schemaVersion: 1,
      updatedAt: now,
      auditLog: input.baseAuditLog ?? [],
      snapshot: input.baseSnapshot!
    };
    input.dependencies.assertTenantScoped(input.actor, stateForPlan.snapshot.tenant.id);
    const plan = buildDataRetentionRunPlan({
      actor: input.actor,
      input: request,
      now,
      retentionRunId,
      state: stateForPlan
    });
    const auditEntry = input.dependencies.createAuditLogEntry(
      input.actor,
      "data.retention.run",
      "retention_run",
      plan.retentionRun.id,
      dataRetentionRunAuditMetadata(plan.retentionRun)
    );
    const patchedState = applyDataRetentionStatePatch({
      auditEntry,
      plan,
      state: stateForPlan
    });
    const persistedSnapshot =
      await input.dependencies.persistDataRetentionRunToPostgres!({
        auditLog: [auditEntry],
        snapshot: patchedState.snapshot
      });
    const persistedRun = persistedSnapshot.retentionRuns.find(
      (item) => item.id === plan.retentionRun.id
    );

    if (!persistedRun) {
      throw new EnterpriseRepositoryError(500, "Data retention run was not persisted.");
    }

    input.dependencies.assertTenantScoped(input.actor, persistedRun.tenantId);

    return persistedSnapshot;
  }

  const state = await input.dependencies.updateState((stateToUpdate) => {
    const stateForPlan = {
      ...stateToUpdate,
      snapshot: input.baseSnapshot ?? stateToUpdate.snapshot
    };
    input.dependencies.assertTenantScoped(input.actor, stateForPlan.snapshot.tenant.id);
    const plan = buildDataRetentionRunPlan({
      actor: input.actor,
      input: request,
      now,
      retentionRunId,
      state: stateForPlan
    });
    const auditEntry = input.dependencies.createAuditLogEntry(
      input.actor,
      "data.retention.run",
      "retention_run",
      plan.retentionRun.id,
      dataRetentionRunAuditMetadata(plan.retentionRun)
    );

    return applyDataRetentionStatePatch({
      auditEntry,
      plan,
      state: stateForPlan
    });
  });

  return state.snapshot;
}
