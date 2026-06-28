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
import {
  parseEnterpriseJsonPayload
} from "./enterpriseApiResponse";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import type { EnterpriseDataSubjectRequestMutationWireResult } from "./enterpriseDataSubjectRequestMutationResult";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import { createLocalAuditLogEntry } from "./enterpriseLocalAuditLogEntry";
import { buildUpdateDataSubjectRequestBody } from "./enterpriseOperationalStatusRequest";
import type {
  DataSubjectRequest,
  CreateDataSubjectRequestInput,
  EnterpriseSnapshot,
  UpdateDataSubjectRequestInput
} from "./types";

async function parseDataSubjectRequestMutationResponse(
  response: Response,
  failureMessage: string
): Promise<EnterpriseSnapshot | EnterpriseDataSubjectRequestMutationWireResult> {
  const payload = await parseEnterpriseJsonPayload(response);

  if (!response.ok || payload.success !== true) {
    throw new EnterpriseApiError(
      typeof payload.error === "string"
        ? payload.error
        : `${failureMessage} failed with status ${response.status}.`
    );
  }

  if (payload.snapshot) {
    return withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot);
  }

  const result = payload.result;

  if (
    typeof result !== "object" ||
    result === null ||
    !("request" in result)
  ) {
    throw new EnterpriseApiError(`${failureMessage} failed with status ${response.status}.`);
  }

  return {
    request: (result as { request: DataSubjectRequest }).request
  };
}

export async function createEnterpriseDataSubjectRequest(
  input: CreateDataSubjectRequestInput
): Promise<EnterpriseSnapshot | EnterpriseDataSubjectRequestMutationWireResult> {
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

  return parseDataSubjectRequestMutationResponse(
    response,
    "Enterprise data subject request creation"
  );
}

export async function updateEnterpriseDataSubjectRequest(
  input: UpdateDataSubjectRequestInput
): Promise<EnterpriseSnapshot | EnterpriseDataSubjectRequestMutationWireResult> {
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

  return parseDataSubjectRequestMutationResponse(
    response,
    "Enterprise data subject request update"
  );
}
