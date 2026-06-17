import { API_BASE_URL } from "@/config/appConfig";
import {
  enterpriseFetch,
  enterpriseHeaders
} from "./enterpriseApiRuntime";
import {
  commitLocalEnterpriseState,
  localEnterpriseState
} from "./enterpriseApiLocalState";
import { runLocalLaunchWorkOrderUpdate } from "./enterpriseLocalLaunchWorkOrderUpdates";
import { parseEnterpriseSnapshotResponse } from "./enterpriseApiResponse";
import { createLocalAuditLogEntry } from "./enterpriseLocalAuditLogEntry";
import { buildUpdateLaunchWorkOrderRequestBody } from "./enterpriseImplementationRequest";
import type {
  EnterpriseSnapshot,
  UpdateLaunchWorkOrderInput
} from "./types";

export async function updateEnterpriseLaunchWorkOrder(
  input: UpdateLaunchWorkOrderInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalLaunchWorkOrderUpdate({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/launch-work-orders/${input.id}`, {
    method: "PATCH",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(buildUpdateLaunchWorkOrderRequestBody(input))
  });

  return parseEnterpriseSnapshotResponse(response);
}
