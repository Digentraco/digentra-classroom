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

export async function recordBlockedSessionAttempt(
  input: BlockedSessionAttemptInput
): Promise<void> {
  await recordBlockedSessionPolicyAttempt({
    ...input,
    dependencies: {
      createAuditLogEntry,
      updateState
    }
  });
}

function planLimitWorkflowDependencies() {
  return {
    createAuditLogEntry,
    updateState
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
    dependencies: planLimitWorkflowDependencies(),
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
    dependencies: planLimitWorkflowDependencies(),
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
    dependencies: planLimitWorkflowDependencies(),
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
  return applyEnterprisePolicyDecision({
    action,
    actor,
    context,
    dependencies: {
      createAuditLogEntry,
      loadState,
      updateState
    }
  });
}
