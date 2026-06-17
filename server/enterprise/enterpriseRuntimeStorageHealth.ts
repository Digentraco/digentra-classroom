import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";
import {
  upsertEnterpriseStorageServiceHealthCheck,
  type EnterpriseStorageServiceHealthInput
} from "./enterpriseServiceHealth";
import { inspectEnterpriseStateStorage } from "./enterpriseStatePersistence";

export async function buildRuntimeStorageServiceHealthInput(
  stateFilePath: string,
  tenantId: string
): Promise<EnterpriseStorageServiceHealthInput> {
  const storageInspection = await inspectEnterpriseStateStorage(stateFilePath).then(
    (inspection) => ({ inspection }),
    (error) => ({
      errorMessage:
        error instanceof Error ? error.message : "Could not inspect enterprise state storage."
    })
  );

  return {
    ...storageInspection,
    tenantId
  };
}

export async function snapshotWithRuntimeStorageServiceHealth(
  snapshot: EnterpriseSnapshot,
  stateFilePath: string
): Promise<EnterpriseSnapshot> {
  const storageInput = await buildRuntimeStorageServiceHealthInput(stateFilePath, snapshot.tenant.id);

  return {
    ...snapshot,
    serviceHealthChecks: upsertEnterpriseStorageServiceHealthCheck(
      snapshot.serviceHealthChecks,
      storageInput
    )
  };
}
