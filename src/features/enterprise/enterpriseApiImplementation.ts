import { API_BASE_URL } from "@/config/appConfig";
import {
  enterpriseFetch,
  enterpriseHeaders
} from "./enterpriseApiRuntime";
import {
  commitLocalEnterpriseState,
  localEnterpriseState
} from "./enterpriseApiLocalState";
import { runLocalImplementationChecklistItemUpdate } from "./enterpriseLocalImplementationChecklistItemUpdate";
import { parseEnterpriseSnapshotResponse } from "./enterpriseApiResponse";
import { createLocalAuditLogEntry } from "./enterpriseLocalAuditLogEntry";
import { buildUpdateImplementationChecklistItemRequestBody } from "./enterpriseImplementationRequest";
import type {
  EnterpriseSnapshot,
  UpdateImplementationChecklistItemInput
} from "./types";

export async function updateEnterpriseImplementationChecklistItem(
  input: UpdateImplementationChecklistItemInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalImplementationChecklistItemUpdate({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/implementation-checklist/${input.id}`,
    {
      method: "PATCH",
      headers: enterpriseHeaders(true),
      body: JSON.stringify(buildUpdateImplementationChecklistItemRequestBody(input))
    }
  );

  return parseEnterpriseSnapshotResponse(response);
}
