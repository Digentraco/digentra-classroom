import path from "path";
import type {
  EnterpriseSnapshot,
  PolicyAction,
  PolicyDecision
} from "../../src/features/enterprise/types";
import type { EnterpriseActor } from "./enterpriseActor";
import {
  assertEnterpriseTenantScoped as assertTenantScoped,
  createEnterpriseAuditLogEntry as createAuditLogEntry
} from "./enterpriseAuditTrail";
import {
  assertEnterpriseOrganizationPlanCapacity,
  assertEnterpriseStaffSeatCapacity,
  assertEnterpriseStudentCapacity
} from "./enterprisePlanLimitWorkflow";
import {
  applyEnterprisePolicyDecision,
  type PolicyContext
} from "./enterprisePolicyDecision";
import {
  createInitialEnterpriseRepositoryState,
  normalizeEnterpriseRepositoryStateFile,
  normalizeEnterpriseRepositoryStateForUpdate
} from "./enterpriseRepositoryStateNormalization";
import {
  createEnterpriseStateStore,
  type EnterpriseStateFile
} from "./enterpriseStateStore";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";
import {
  actorFromSessionSubject,
  createSessionRecord,
  recordBlockedSessionAttempt as recordBlockedSessionPolicyAttempt,
  sessionPolicyBlockReason,
  type BlockedSessionAttemptInput,
  type EnterpriseSessionRequestContext
} from "./enterpriseSessionPolicy";
import { sanitizeEnterpriseStateSecrets } from "./enterpriseSnapshotScope";

export {
  actorFromSessionSubject,
  assertTenantScoped,
  createAuditLogEntry,
  createSessionRecord,
  sessionPolicyBlockReason
};
export type { EnterpriseSessionRequestContext, EnterpriseStateFile, PolicyContext };

export const stateFilePath =
  process.env.ENTERPRISE_STATE_FILE ||
  path.resolve(process.cwd(), "server/data/enterprise-state.json");

const enterpriseStateStore = createEnterpriseStateStore({
  createInitialState: createInitialEnterpriseRepositoryState,
  normalizeLoadedState: normalizeEnterpriseRepositoryStateFile,
  normalizeUpdatedState: normalizeEnterpriseRepositoryStateForUpdate,
  sanitizeState: sanitizeEnterpriseStateSecrets,
  stateFilePath
});

export const loadState = enterpriseStateStore.loadState;
export const updateState = enterpriseStateStore.updateState;

function shouldUsePostgresAuthoritativeKernelWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

async function createPostgresOperationalStateAdapter(snapshot: EnterpriseSnapshot) {
  const [
    { createPostgresAuthoritativeStateAdapter, enterpriseStateFileFromPostgresSnapshot },
    { mirrorEnterpriseOperationalStateToPostgres }
  ] = await Promise.all([
    import("./enterprisePostgresAuthoritativeState"),
    import("./enterprisePostgresOperationalRecords")
  ]);

  return createPostgresAuthoritativeStateAdapter({
    persist: ({ auditLog, snapshot }) =>
      mirrorEnterpriseOperationalStateToPostgres(snapshot, auditLog),
    state: enterpriseStateFileFromPostgresSnapshot({ snapshot })
  });
}

async function createPostgresGovernanceStateAdapter() {
  const [
    { createPostgresAuthoritativeStateAdapter, loadPostgresAuthoritativeRepositoryState },
    { mirrorEnterpriseGovernanceStateToPostgres }
  ] = await Promise.all([
    import("./enterprisePostgresAuthoritativeState"),
    import("./enterprisePostgresGovernanceWrites")
  ]);
  const state = await loadPostgresAuthoritativeRepositoryState();

  return createPostgresAuthoritativeStateAdapter({
    persist: ({ auditLog, snapshot }) =>
      mirrorEnterpriseGovernanceStateToPostgres(snapshot, auditLog),
    state
  });
}

export async function recordBlockedSessionAttempt(
  input: BlockedSessionAttemptInput
): Promise<void> {
  const postgresState = shouldUsePostgresAuthoritativeKernelWrites()
    ? await createPostgresOperationalStateAdapter(input.snapshot)
    : undefined;

  await recordBlockedSessionPolicyAttempt({
    ...input,
    dependencies: {
      createAuditLogEntry,
      updateState: postgresState?.updateState ?? updateState
    }
  });
}

async function planLimitWorkflowDependencies(snapshot: EnterpriseSnapshot) {
  const postgresState = shouldUsePostgresAuthoritativeKernelWrites()
    ? await createPostgresOperationalStateAdapter(snapshot)
    : undefined;

  return {
    createAuditLogEntry,
    updateState: postgresState?.updateState ?? updateState
  };
}

export async function assertStaffSeatCapacity(
  snapshot: EnterpriseSnapshot,
  actor: EnterpriseActor,
  projectedAdditionalSeats: number,
  organizationUnitId?: string
): Promise<void> {
  return assertEnterpriseStaffSeatCapacity({
    actor,
    dependencies: await planLimitWorkflowDependencies(snapshot),
    organizationUnitId,
    projectedAdditionalSeats,
    snapshot
  });
}

export async function assertStudentCapacity(
  snapshot: EnterpriseSnapshot,
  actor: EnterpriseActor,
  projectedAdditionalStudents: number,
  organizationUnitId?: string
): Promise<void> {
  return assertEnterpriseStudentCapacity({
    actor,
    dependencies: await planLimitWorkflowDependencies(snapshot),
    organizationUnitId,
    projectedAdditionalStudents,
    snapshot
  });
}

export async function assertOrganizationPlanCapacity(
  snapshot: EnterpriseSnapshot,
  actor: EnterpriseActor,
  organizationUnitId: string,
  teacherSeatLimit: number,
  studentLimit: number
): Promise<void> {
  return assertEnterpriseOrganizationPlanCapacity({
    actor,
    dependencies: await planLimitWorkflowDependencies(snapshot),
    organizationUnitId,
    snapshot,
    studentLimit,
    teacherSeatLimit
  });
}

export async function applyPolicyDecision(
  action: PolicyAction,
  actor: EnterpriseActor,
  context: PolicyContext
): Promise<PolicyDecision> {
  const postgresState = shouldUsePostgresAuthoritativeKernelWrites()
    ? await createPostgresGovernanceStateAdapter()
    : undefined;

  return applyEnterprisePolicyDecision({
    action,
    actor,
    context,
    dependencies: {
      createAuditLogEntry,
      loadState: postgresState?.loadState ?? loadState,
      updateState: postgresState?.updateState ?? updateState
    }
  });
}
