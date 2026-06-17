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

export async function syncAssignmentToLms(
  input: SyncAssignmentToLmsInput,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  return runAssignmentLmsSyncWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    },
    request: input
  });
}

export async function retryLmsSyncRun(
  input: RetryLmsSyncRunInput,
  actor: EnterpriseActor
): Promise<EnterpriseSnapshot> {
  return runLmsSyncRetryWorkflow({
    actor,
    dependencies: {
      assertTenantScoped,
      createAuditLogEntry,
      loadState,
      updateState
    },
    request: input
  });
}
