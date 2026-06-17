import { API_BASE_URL } from "@/config/appConfig";
import {
  enterpriseFetch,
  enterpriseHeaders
} from "./enterpriseApiRuntime";
import {
  commitLocalEnterpriseState,
  localEnterpriseState
} from "./enterpriseApiLocalState";
import {
  runLocalDataSubjectRequestCreation,
  runLocalDataSubjectRequestUpdate
} from "./enterpriseLocalDataSubjectRequests";
import { parseEnterpriseSnapshotResponse } from "./enterpriseApiResponse";
import { createLocalAuditLogEntry } from "./enterpriseLocalAuditLogEntry";
import { buildUpdateDataSubjectRequestBody } from "./enterpriseOperationalStatusRequest";
import type {
  CreateDataSubjectRequestInput,
  EnterpriseSnapshot,
  UpdateDataSubjectRequestInput
} from "./types";

export async function createEnterpriseDataSubjectRequest(
  input: CreateDataSubjectRequestInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalDataSubjectRequestCreation({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/data-governance/subject-requests`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseSnapshotResponse(response);
}

export async function updateEnterpriseDataSubjectRequest(
  input: UpdateDataSubjectRequestInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalDataSubjectRequestUpdate({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/data-governance/subject-requests/${input.id}`,
    {
      method: "PATCH",
      headers: enterpriseHeaders(true),
      body: JSON.stringify(buildUpdateDataSubjectRequestBody(input))
    }
  );

  return parseEnterpriseSnapshotResponse(response);
}
