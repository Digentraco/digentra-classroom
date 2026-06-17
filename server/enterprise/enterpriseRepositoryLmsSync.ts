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
import { maybeMirrorEnterpriseOperationalSnapshotToPostgres } from "./enterprisePostgresOperationalRecords";

export async function syncAssignmentToLms(
  input: SyncAssignmentToLmsInput,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  const snapshot = await runAssignmentLmsSyncWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}

export async function retryLmsSyncRun(
  input: RetryLmsSyncRunInput,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  const snapshot = await runLmsSyncRetryWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    },
    request: input
  });

  return maybeMirrorEnterpriseOperationalSnapshotToPostgres(snapshot);
}
