import type { EnterpriseActor } from "./enterpriseActor";
import type {
  EnterpriseSnapshot,
  RetryLmsSyncRunInput,
  SyncAssignmentToLmsInput
} from "../../src/features/enterprise/types";
import {
  runAssignmentLmsSyncWorkflow,
  runLmsSyncRetryWorkflow
} from "./enterpriseLmsSync";
import {
  assertTenantScoped,
  createAuditLogEntry,
  loadState,
  updateState
} from "./enterpriseRepositoryKernel";
import {
  maybeMirrorEnterpriseLearningSnapshotToPostgres,
  mirrorEnterpriseLearningStateToPostgres
} from "./enterprisePostgresLearningWrites";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "./enterpriseRuntimeBackend";

function shouldUsePostgresAuthoritativeLmsSyncWrites(): boolean {
  return isEnterpriseProductionRuntime() && shouldUsePostgresEnterpriseState();
}

export async function syncAssignmentToLms(
  input: SyncAssignmentToLmsInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runAssignmentLmsSyncWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      persistLmsSyncMutationToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseLearningStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeLmsSyncWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseLearningSnapshotToPostgres(snapshot);
}

export async function retryLmsSyncRun(
  input: RetryLmsSyncRunInput,
  actor: EnterpriseActor,
  baseSnapshot?: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  const snapshot = await runLmsSyncRetryWorkflow({
    actor,
    baseSnapshot,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      persistLmsSyncMutationToPostgres: async ({ auditLog, snapshot }) => {
        await mirrorEnterpriseLearningStateToPostgres(snapshot, auditLog);
        return snapshot;
      },
      updateState
    },
    request: input
  });

  if (shouldUsePostgresAuthoritativeLmsSyncWrites()) {
    return snapshot;
  }

  return maybeMirrorEnterpriseLearningSnapshotToPostgres(snapshot);
}
