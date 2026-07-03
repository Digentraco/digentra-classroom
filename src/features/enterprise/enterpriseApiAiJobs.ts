import { API_BASE_URL } from "@/config/appConfig";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { parseEnterpriseResponse } from "./enterpriseApiResponse";
import {
  enterpriseFetch,
  enterpriseHeaders,
  enterpriseIdempotencyKey
} from "./enterpriseApiRuntime";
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

const aiProviderCredentialStatuses = ["active", "disabled", "rotating"] as const;
const aiProviderCredentialTypes = ["env", "encrypted_secret", "external_vault"] as const;
const aiProviderKeys = ["openai", "fal", "google"] as const;
const aiModalities = ["text", "image", "video", "audio", "model3d", "multimodal", "embedding"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function requiredStringField(record: Record<string, unknown>, field: string): string {
  const value = record[field];

  if (typeof value !== "string" || !value.trim()) {
    throw new EnterpriseApiError(`Enterprise AI provider credential response omitted ${field}.`);
  }

  return value.trim();
}

function optionalStringField(record: Record<string, unknown>, field: string): string | undefined {
  const value = record[field];

  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function enumField<T extends string>(
  record: Record<string, unknown>,
  field: string,
  allowedValues: readonly T[]
): T {
  const value = requiredStringField(record, field);

  if (!allowedValues.includes(value as T)) {
    throw new EnterpriseApiError(`Enterprise AI provider credential response used unsupported ${field}.`);
  }

  return value as T;
}

function safeCredentialSecretReference(value: string, credentialType: string): string {
  const trimmed = value.trim();
  const configuredReferencePattern = /^[a-z0-9_-]+:configured:[a-z0-9._-]{1,80}$/i;

  if (configuredReferencePattern.test(trimmed)) {
    return trimmed;
  }

  const scheme =
    trimmed.match(/^([a-z0-9_-]+):\/\//i)?.[1] ??
    trimmed.match(/^([a-z0-9_-]+):/i)?.[1] ??
    credentialType;

  return `${scheme.toLowerCase()}:configured:redacted`;
}

function safeCredentialModalities(value: unknown): EnterpriseAiJobModality[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is EnterpriseAiJobModality =>
    typeof item === "string" && aiModalities.includes(item as EnterpriseAiJobModality)
  );
}

export function sanitizeEnterpriseAiProviderCredentialResponse(
  value: unknown
): EnterpriseAiProviderCredentialResponse {
  if (!isRecord(value)) {
    throw new EnterpriseApiError("Enterprise AI provider credential response was malformed.");
  }

  const credentialType = enumField(value, "credentialType", aiProviderCredentialTypes);

  return {
    id: requiredStringField(value, "id"),
    tenantId: requiredStringField(value, "tenantId"),
    providerKey: enumField(value, "providerKey", aiProviderKeys),
    externalKey: optionalStringField(value, "externalKey"),
    displayName: requiredStringField(value, "displayName"),
    status: enumField(value, "status", aiProviderCredentialStatuses),
    credentialType,
    secretRef: safeCredentialSecretReference(requiredStringField(value, "secretRef"), credentialType),
    allowedModalities: safeCredentialModalities(value.allowedModalities),
    metadata: {},
    rotatedFromCredentialId: optionalStringField(value, "rotatedFromCredentialId"),
    rotationReason: optionalStringField(value, "rotationReason"),
    rotationDueAt: optionalStringField(value, "rotationDueAt"),
    rotatedAt: optionalStringField(value, "rotatedAt"),
    lastUsedAt: optionalStringField(value, "lastUsedAt"),
    disabledAt: optionalStringField(value, "disabledAt"),
    createdAt: requiredStringField(value, "createdAt"),
    updatedAt: requiredStringField(value, "updatedAt")
  };
}

export function sanitizeEnterpriseAiProviderCredentialResponses(
  value: unknown
): EnterpriseAiProviderCredentialResponse[] {
  if (!Array.isArray(value)) {
    throw new EnterpriseApiError("Enterprise AI provider credential response list was malformed.");
  }

  return value.map(sanitizeEnterpriseAiProviderCredentialResponse);
}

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

  return sanitizeEnterpriseAiProviderCredentialResponses(
    await parseEnterpriseResponse<unknown[]>(response, "providerCredentials")
  );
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

  return sanitizeEnterpriseAiProviderCredentialResponse(
    await parseEnterpriseResponse<unknown>(response, "providerCredential")
  );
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
      headers: {
        ...enterpriseHeaders(true),
        "Idempotency-Key": enterpriseIdempotencyKey("ai-media-quarantine")
      },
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
      headers: {
        ...enterpriseHeaders(true),
        "Idempotency-Key": enterpriseIdempotencyKey("ai-media-delete")
      },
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
    headers: {
      ...enterpriseHeaders(true),
      "Idempotency-Key": enterpriseIdempotencyKey("ai-outbox-dispatch")
    },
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
      headers: {
        ...enterpriseHeaders(true),
        "Idempotency-Key": enterpriseIdempotencyKey("ai-outbox-retry")
      },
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
