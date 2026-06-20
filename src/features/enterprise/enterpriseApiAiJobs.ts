import { API_BASE_URL } from "@/config/appConfig";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { parseEnterpriseResponse } from "./enterpriseApiResponse";
import { enterpriseFetch, enterpriseHeaders } from "./enterpriseApiRuntime";
import type {
  DispatchEnterpriseAiOutboxInput,
  DispatchEnterpriseAiOutboxResult,
  EnterpriseAiBudgetSummary,
  EnterpriseAiJob,
  EnterpriseAiJobModality,
  EnterpriseAiModelConfig,
  EnterpriseAiModelPolicyRollbackResult,
  EnterpriseAiEvaluationRegressionReport,
  EnterpriseAiOperationsEvidenceFilter,
  EnterpriseAiOperationsEvidenceResult,
  EnterpriseAiProviderObservabilityReport,
  EnterpriseAiProviderCredentialResponse,
  EnterpriseAiProviderKey,
  EnterpriseMediaAssetAccess,
  EnterpriseMediaAssetLifecycleInput,
  EnterpriseMediaAsset,
  EnterpriseOutboxEvent,
  EnterpriseOutboxEventStatus,
  RollbackEnterpriseAiModelPolicyInput,
  SubmitEnterpriseAiJobInput,
  SubmitEnterpriseAiJobResult,
  UpsertEnterpriseAiModelConfigInput,
  UpsertEnterpriseAiProviderCredentialInput
} from "./enterpriseAiJobs";
import type { PolicyDecision } from "./types";

function assertEnterpriseAiApiBaseUrl(): string {
  if (!API_BASE_URL) {
    throw new EnterpriseApiError(
      "Enterprise AI jobs require the backend API because provider credentials and PostgreSQL audit state stay server-side."
    );
  }

  return API_BASE_URL;
}

function buildQueryString(params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "") {
      query.set(key, String(value));
    }
  });

  return query.toString();
}

function enterpriseIdempotencyKey(scope: string): string {
  const randomId = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2, 14);

  return `${scope}:${Date.now()}:${randomId}`;
}

export async function listEnterpriseAiJobs(input: {
  limit?: number;
} = {}): Promise<EnterpriseAiJob[]> {
  const baseUrl = assertEnterpriseAiApiBaseUrl();
  const queryString = buildQueryString({ limit: input.limit });
  const response = await enterpriseFetch(
    `${baseUrl}/api/enterprise/ai/jobs${queryString ? `?${queryString}` : ""}`,
    {
      headers: enterpriseHeaders()
    }
  );

  return parseEnterpriseResponse<EnterpriseAiJob[]>(response, "jobs");
}

export async function getEnterpriseAiJob(jobId: string): Promise<EnterpriseAiJob> {
  const baseUrl = assertEnterpriseAiApiBaseUrl();
  const response = await enterpriseFetch(`${baseUrl}/api/enterprise/ai/jobs/${encodeURIComponent(jobId)}`, {
    headers: enterpriseHeaders()
  });

  return parseEnterpriseResponse<EnterpriseAiJob>(response, "job");
}

export async function listEnterpriseAiModelConfigs(input: {
  modality?: EnterpriseAiJobModality;
  providerKey?: EnterpriseAiProviderKey;
} = {}): Promise<EnterpriseAiModelConfig[]> {
  const baseUrl = assertEnterpriseAiApiBaseUrl();
  const queryString = buildQueryString({
    modality: input.modality,
    providerKey: input.providerKey
  });
  const response = await enterpriseFetch(
    `${baseUrl}/api/enterprise/ai/model-configs${queryString ? `?${queryString}` : ""}`,
    {
      headers: enterpriseHeaders()
    }
  );

  return parseEnterpriseResponse<EnterpriseAiModelConfig[]>(response, "modelConfigs");
}

export async function upsertEnterpriseAiModelConfig(
  input: UpsertEnterpriseAiModelConfigInput
): Promise<EnterpriseAiModelConfig> {
  const baseUrl = assertEnterpriseAiApiBaseUrl();
  const response = await enterpriseFetch(`${baseUrl}/api/enterprise/ai/model-configs`, {
    method: "PUT",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResponse<EnterpriseAiModelConfig>(response, "modelConfig");
}

export async function rollbackEnterpriseAiModelPolicy(
  modelConfigId: string,
  input: RollbackEnterpriseAiModelPolicyInput
): Promise<EnterpriseAiModelPolicyRollbackResult> {
  const baseUrl = assertEnterpriseAiApiBaseUrl();
  const response = await enterpriseFetch(
    `${baseUrl}/api/enterprise/ai/model-configs/${encodeURIComponent(modelConfigId)}/rollback`,
    {
      method: "POST",
      headers: enterpriseHeaders(true),
      body: JSON.stringify(input)
    }
  );

  return parseEnterpriseResponse<EnterpriseAiModelPolicyRollbackResult>(response, "result");
}

export async function listEnterpriseAiProviderCredentials(): Promise<EnterpriseAiProviderCredentialResponse[]> {
  const baseUrl = assertEnterpriseAiApiBaseUrl();
  const response = await enterpriseFetch(`${baseUrl}/api/enterprise/ai/provider-credentials`, {
    headers: enterpriseHeaders()
  });

  return parseEnterpriseResponse<EnterpriseAiProviderCredentialResponse[]>(response, "providerCredentials");
}

export async function upsertEnterpriseAiProviderCredential(
  input: UpsertEnterpriseAiProviderCredentialInput
): Promise<EnterpriseAiProviderCredentialResponse> {
  const baseUrl = assertEnterpriseAiApiBaseUrl();
  const response = await enterpriseFetch(`${baseUrl}/api/enterprise/ai/provider-credentials`, {
    method: "PUT",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResponse<EnterpriseAiProviderCredentialResponse>(response, "providerCredential");
}

export async function getEnterpriseAiBudgetSummary(): Promise<EnterpriseAiBudgetSummary> {
  const baseUrl = assertEnterpriseAiApiBaseUrl();
  const response = await enterpriseFetch(`${baseUrl}/api/enterprise/ai/budget`, {
    headers: enterpriseHeaders()
  });

  return parseEnterpriseResponse<EnterpriseAiBudgetSummary>(response, "budget");
}

export async function getEnterpriseAiProviderObservability(input: {
  windowHours?: number;
} = {}): Promise<EnterpriseAiProviderObservabilityReport> {
  const baseUrl = assertEnterpriseAiApiBaseUrl();
  const queryString = buildQueryString({ windowHours: input.windowHours });
  const response = await enterpriseFetch(
    `${baseUrl}/api/enterprise/ai/provider-observability${queryString ? `?${queryString}` : ""}`,
    {
      headers: enterpriseHeaders()
    }
  );

  return parseEnterpriseResponse<EnterpriseAiProviderObservabilityReport>(response, "observability");
}

export async function getEnterpriseAiEvaluationRegressionReport(): Promise<EnterpriseAiEvaluationRegressionReport> {
  const baseUrl = assertEnterpriseAiApiBaseUrl();
  const response = await enterpriseFetch(`${baseUrl}/api/enterprise/ai/evaluation-regressions`, {
    headers: enterpriseHeaders()
  });

  return parseEnterpriseResponse<EnterpriseAiEvaluationRegressionReport>(response, "report");
}

export async function listEnterpriseAiOperationsEvidence(
  input: EnterpriseAiOperationsEvidenceFilter = {}
): Promise<EnterpriseAiOperationsEvidenceResult> {
  const baseUrl = assertEnterpriseAiApiBaseUrl();
  const queryString = buildQueryString({
    category: input.category,
    exportProfile: input.exportProfile,
    limit: input.limit,
    releaseGate: input.releaseGate,
    status: input.status
  });
  const response = await enterpriseFetch(
    `${baseUrl}/api/enterprise/ai/operations-evidence${queryString ? `?${queryString}` : ""}`,
    {
      headers: enterpriseHeaders()
    }
  );

  return parseEnterpriseResponse<EnterpriseAiOperationsEvidenceResult>(response, "result");
}

export async function listEnterpriseAiPolicyDecisions(input: {
  limit?: number;
} = {}): Promise<PolicyDecision[]> {
  const baseUrl = assertEnterpriseAiApiBaseUrl();
  const queryString = buildQueryString({ limit: input.limit });
  const response = await enterpriseFetch(
    `${baseUrl}/api/enterprise/ai/policy-decisions${queryString ? `?${queryString}` : ""}`,
    {
      headers: enterpriseHeaders()
    }
  );

  return parseEnterpriseResponse<PolicyDecision[]>(response, "policyDecisions");
}

export async function listEnterpriseAiMediaAssets(input: {
  limit?: number;
} = {}): Promise<EnterpriseMediaAsset[]> {
  const baseUrl = assertEnterpriseAiApiBaseUrl();
  const queryString = buildQueryString({ limit: input.limit });
  const response = await enterpriseFetch(
    `${baseUrl}/api/enterprise/ai/media-assets${queryString ? `?${queryString}` : ""}`,
    {
      headers: enterpriseHeaders()
    }
  );

  return parseEnterpriseResponse<EnterpriseMediaAsset[]>(response, "mediaAssets");
}

export async function createEnterpriseAiMediaAssetAccess(
  mediaAssetId: string,
  input: { expiresInSeconds?: number } = {}
): Promise<EnterpriseMediaAssetAccess> {
  const baseUrl = assertEnterpriseAiApiBaseUrl();
  const queryString = buildQueryString({ expiresInSeconds: input.expiresInSeconds });
  const response = await enterpriseFetch(
    `${baseUrl}/api/enterprise/ai/media-assets/${encodeURIComponent(mediaAssetId)}/access${queryString ? `?${queryString}` : ""}`,
    {
      headers: enterpriseHeaders()
    }
  );

  return parseEnterpriseResponse<EnterpriseMediaAssetAccess>(response, "access");
}

export async function quarantineEnterpriseAiMediaAsset(
  mediaAssetId: string,
  input: EnterpriseMediaAssetLifecycleInput = {}
): Promise<EnterpriseMediaAsset> {
  const baseUrl = assertEnterpriseAiApiBaseUrl();
  const response = await enterpriseFetch(
    `${baseUrl}/api/enterprise/ai/media-assets/${encodeURIComponent(mediaAssetId)}/quarantine`,
    {
      method: "POST",
      headers: enterpriseHeaders(true),
      body: JSON.stringify(input)
    }
  );

  return parseEnterpriseResponse<EnterpriseMediaAsset>(response, "mediaAsset");
}

export async function deleteEnterpriseAiMediaAsset(
  mediaAssetId: string,
  input: EnterpriseMediaAssetLifecycleInput = {}
): Promise<EnterpriseMediaAsset> {
  const baseUrl = assertEnterpriseAiApiBaseUrl();
  const response = await enterpriseFetch(
    `${baseUrl}/api/enterprise/ai/media-assets/${encodeURIComponent(mediaAssetId)}`,
    {
      method: "DELETE",
      headers: enterpriseHeaders(true),
      body: JSON.stringify(input)
    }
  );

  return parseEnterpriseResponse<EnterpriseMediaAsset>(response, "mediaAsset");
}

export async function listEnterpriseAiOutboxEvents(input: {
  limit?: number;
  status?: EnterpriseOutboxEventStatus;
} = {}): Promise<EnterpriseOutboxEvent[]> {
  const baseUrl = assertEnterpriseAiApiBaseUrl();
  const queryString = buildQueryString({
    limit: input.limit,
    status: input.status
  });
  const response = await enterpriseFetch(
    `${baseUrl}/api/enterprise/ai/outbox-events${queryString ? `?${queryString}` : ""}`,
    {
      headers: enterpriseHeaders()
    }
  );

  return parseEnterpriseResponse<EnterpriseOutboxEvent[]>(response, "outboxEvents");
}

export async function dispatchEnterpriseAiOutbox(
  input: DispatchEnterpriseAiOutboxInput = {}
): Promise<DispatchEnterpriseAiOutboxResult> {
  const baseUrl = assertEnterpriseAiApiBaseUrl();
  const response = await enterpriseFetch(`${baseUrl}/api/enterprise/ai/outbox-events/dispatch`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  return parseEnterpriseResponse<DispatchEnterpriseAiOutboxResult>(response, "result");
}

export async function retryEnterpriseAiOutboxEvent(
  outboxEventId: string
): Promise<EnterpriseOutboxEvent> {
  const baseUrl = assertEnterpriseAiApiBaseUrl();
  const response = await enterpriseFetch(
    `${baseUrl}/api/enterprise/ai/outbox-events/${encodeURIComponent(outboxEventId)}/retry`,
    {
      method: "POST",
      headers: enterpriseHeaders(true),
      body: JSON.stringify({})
    }
  );

  return parseEnterpriseResponse<EnterpriseOutboxEvent>(response, "outboxEvent");
}

export async function submitEnterpriseAiJob(
  input: SubmitEnterpriseAiJobInput,
  options: { idempotencyKey?: string } = {}
): Promise<SubmitEnterpriseAiJobResult> {
  const baseUrl = assertEnterpriseAiApiBaseUrl();
  const response = await enterpriseFetch(`${baseUrl}/api/enterprise/ai/jobs`, {
    method: "POST",
    headers: {
      ...enterpriseHeaders(true),
      "Idempotency-Key": options.idempotencyKey ?? enterpriseIdempotencyKey("ai-job")
    },
    body: JSON.stringify(input)
  });

  return parseEnterpriseResponse<SubmitEnterpriseAiJobResult>(response, "result");
}
