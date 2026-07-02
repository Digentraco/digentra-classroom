import {
  isRecord,
  isoTimestamp,
  nonEmptyString
} from "./requestPrimitives";

export type WorkerAiProviderKey = "openai" | "fal" | "google";
export type WorkerAiJobModality =
  | "text"
  | "image"
  | "video"
  | "audio"
  | "model3d"
  | "multimodal"
  | "embedding";
export type WorkerAiModelConfigStatus = "sandbox" | "approved" | "disabled";

export type WorkerAiModelConfig = {
  capabilities: Record<string, unknown>;
  costPolicy: Record<string, unknown>;
  createdAt: string;
  displayName: string;
  id: string;
  modality: WorkerAiJobModality;
  modelId: string;
  providerKey: WorkerAiProviderKey;
  safetyPolicy: Record<string, unknown>;
  status: WorkerAiModelConfigStatus;
  tenantId?: string;
  updatedAt: string;
};

export type WorkerAiModelConfigRow = Record<string, unknown> & {
  capabilities: unknown;
  cost_policy: unknown;
  created_at: unknown;
  display_name: unknown;
  id: unknown;
  modality: unknown;
  model_id: unknown;
  provider_key: unknown;
  safety_policy: unknown;
  status: unknown;
  tenant_external_key: unknown;
  updated_at: unknown;
};

const workerAiProviderKeys = new Set<WorkerAiProviderKey>(["openai", "fal", "google"]);
const workerAiJobModalities = new Set<WorkerAiJobModality>([
  "text",
  "image",
  "video",
  "audio",
  "model3d",
  "multimodal",
  "embedding"
]);
export const workerAiModelConfigStatuses = new Set<WorkerAiModelConfigStatus>([
  "sandbox",
  "approved",
  "disabled"
]);

function aiModelConfigPayloadError(): Error {
  return new Error("invalid_ai_model_config_payload");
}

export function aiModelConfigProviderKey(value: unknown): WorkerAiProviderKey {
  const candidate = nonEmptyString(value);

  if (!candidate || !workerAiProviderKeys.has(candidate as WorkerAiProviderKey)) {
    throw aiModelConfigPayloadError();
  }

  return candidate as WorkerAiProviderKey;
}

export function aiModelConfigModality(value: unknown): WorkerAiJobModality {
  const candidate = nonEmptyString(value);

  if (!candidate || !workerAiJobModalities.has(candidate as WorkerAiJobModality)) {
    throw aiModelConfigPayloadError();
  }

  return candidate as WorkerAiJobModality;
}

export function aiModelConfigStatus(value: unknown): WorkerAiModelConfigStatus {
  const candidate = nonEmptyString(value);

  if (!candidate || !workerAiModelConfigStatuses.has(candidate as WorkerAiModelConfigStatus)) {
    throw aiModelConfigPayloadError();
  }

  return candidate as WorkerAiModelConfigStatus;
}

export function aiModelConfigPolicyObject(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw aiModelConfigPayloadError();
  }

  return value;
}

export function aiModelConfigFromRow(
  row: WorkerAiModelConfigRow,
  tenantExternalKey: string
): WorkerAiModelConfig {
  const id = nonEmptyString(row.id);
  const modelId = nonEmptyString(row.model_id);
  const displayName = nonEmptyString(row.display_name);
  const tenantId = nonEmptyString(row.tenant_external_key);
  const createdAt = isoTimestamp(row.created_at);
  const updatedAt = isoTimestamp(row.updated_at);

  if (
    !id ||
    !modelId ||
    !displayName ||
    !createdAt ||
    !updatedAt ||
    (tenantId !== undefined && tenantId !== tenantExternalKey)
  ) {
    throw aiModelConfigPayloadError();
  }

  return {
    capabilities: aiModelConfigPolicyObject(row.capabilities),
    costPolicy: aiModelConfigPolicyObject(row.cost_policy),
    createdAt,
    displayName,
    id,
    modality: aiModelConfigModality(row.modality),
    modelId,
    providerKey: aiModelConfigProviderKey(row.provider_key),
    safetyPolicy: aiModelConfigPolicyObject(row.safety_policy),
    status: aiModelConfigStatus(row.status),
    ...(tenantId ? { tenantId } : {}),
    updatedAt
  };
}
