import { sha256Hex } from "./cryptoPrimitives";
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
export type WorkerAiProviderCredentialStatus = "active" | "disabled" | "rotating";
export type WorkerAiProviderCredentialType = "env" | "encrypted_secret" | "external_vault";

export type WorkerAiProviderCredentialResponse = {
  allowedModalities: WorkerAiJobModality[];
  createdAt: string;
  credentialType: WorkerAiProviderCredentialType;
  disabledAt?: string;
  displayName: string;
  externalKey?: string;
  id: string;
  lastUsedAt?: string;
  metadata: Record<string, unknown>;
  providerKey: WorkerAiProviderKey;
  rotatedAt?: string;
  rotatedFromCredentialId?: string;
  rotationDueAt?: string;
  rotationReason?: string;
  secretRef: string;
  status: WorkerAiProviderCredentialStatus;
  tenantId: string;
  updatedAt: string;
};

export type WorkerAiProviderCredentialRow = Record<string, unknown> & {
  allowed_modalities: unknown;
  created_at: unknown;
  credential_type: unknown;
  disabled_at: unknown;
  display_name: unknown;
  external_key: unknown;
  id: unknown;
  last_used_at: unknown;
  metadata: unknown;
  provider_key: unknown;
  rotated_at: unknown;
  rotated_from_credential_id: unknown;
  rotation_due_at: unknown;
  rotation_reason: unknown;
  secret_ref: unknown;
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
const workerAiProviderCredentialStatuses = new Set<WorkerAiProviderCredentialStatus>([
  "active",
  "disabled",
  "rotating"
]);
const workerAiProviderCredentialTypes = new Set<WorkerAiProviderCredentialType>([
  "encrypted_secret",
  "env",
  "external_vault"
]);

function aiProviderCredentialPayloadError(): Error {
  return new Error("invalid_ai_provider_credential_payload");
}

export function aiProviderCredentialProviderKey(value: unknown): WorkerAiProviderKey {
  const candidate = nonEmptyString(value);

  if (!candidate || !workerAiProviderKeys.has(candidate as WorkerAiProviderKey)) {
    throw aiProviderCredentialPayloadError();
  }

  return candidate as WorkerAiProviderKey;
}

export function aiProviderCredentialStatus(value: unknown): WorkerAiProviderCredentialStatus {
  const candidate = nonEmptyString(value);

  if (
    !candidate ||
    !workerAiProviderCredentialStatuses.has(candidate as WorkerAiProviderCredentialStatus)
  ) {
    throw aiProviderCredentialPayloadError();
  }

  return candidate as WorkerAiProviderCredentialStatus;
}

export function aiProviderCredentialType(value: unknown): WorkerAiProviderCredentialType {
  const candidate = nonEmptyString(value);

  if (!candidate || !workerAiProviderCredentialTypes.has(candidate as WorkerAiProviderCredentialType)) {
    throw aiProviderCredentialPayloadError();
  }

  return candidate as WorkerAiProviderCredentialType;
}

export function aiProviderCredentialModalities(value: unknown): WorkerAiJobModality[] {
  if (!Array.isArray(value)) {
    throw aiProviderCredentialPayloadError();
  }

  const modalities = value.map((item) => {
    const candidate = nonEmptyString(item);

    if (!candidate || !workerAiJobModalities.has(candidate as WorkerAiJobModality)) {
      throw aiProviderCredentialPayloadError();
    }

    return candidate as WorkerAiJobModality;
  });

  return [...new Set(modalities)];
}

export function safeAiProviderCredentialMetadata(metadata: unknown): Record<string, unknown> {
  if (!isRecord(metadata)) {
    throw aiProviderCredentialPayloadError();
  }

  const credentialRotation = isRecord(metadata.credentialRotation)
    ? metadata.credentialRotation
    : undefined;

  if (!credentialRotation) {
    return {};
  }

  return {
    credentialRotation: {
      rotatedAt: nonEmptyString(credentialRotation.rotatedAt),
      rotatedFromCredentialId: nonEmptyString(credentialRotation.rotatedFromCredentialId),
      rotatedToCredentialId: nonEmptyString(credentialRotation.rotatedToCredentialId),
      rotationDueAt: nonEmptyString(credentialRotation.rotationDueAt),
      rotationReason: nonEmptyString(credentialRotation.rotationReason)
    }
  };
}

export async function aiProviderCredentialSecretPreview(secretRef: string): Promise<string> {
  const scheme = secretRef.includes("://")
    ? secretRef.split("://")[0]?.toLowerCase() || "secret"
    : "env";

  return `${scheme}:configured:${(await sha256Hex(secretRef)).slice(0, 12)}`;
}

export async function aiProviderCredentialFromRow(
  row: WorkerAiProviderCredentialRow,
  tenantExternalKey: string
): Promise<WorkerAiProviderCredentialResponse> {
  const id = nonEmptyString(row.id);
  const tenantId = nonEmptyString(row.tenant_external_key);
  const displayName = nonEmptyString(row.display_name);
  const secretRef = nonEmptyString(row.secret_ref);
  const status = aiProviderCredentialStatus(row.status);
  const disabledAt = isoTimestamp(row.disabled_at);
  const rotatedFromCredentialId = nonEmptyString(row.rotated_from_credential_id);
  const rotationReason = nonEmptyString(row.rotation_reason);
  const rotationDueAt = isoTimestamp(row.rotation_due_at);
  const rotatedAt = isoTimestamp(row.rotated_at);
  const createdAt = isoTimestamp(row.created_at);
  const updatedAt = isoTimestamp(row.updated_at);
  const lastUsedAt = isoTimestamp(row.last_used_at);

  if (
    !id ||
    tenantId !== tenantExternalKey ||
    !displayName ||
    !secretRef ||
    !createdAt ||
    !updatedAt
  ) {
    throw aiProviderCredentialPayloadError();
  }

  if (
    (status === "disabled" && !disabledAt) ||
    (status !== "disabled" && disabledAt)
  ) {
    throw aiProviderCredentialPayloadError();
  }

  if (rotatedFromCredentialId && (!rotatedAt || !rotationReason)) {
    throw aiProviderCredentialPayloadError();
  }

  return {
    allowedModalities: aiProviderCredentialModalities(row.allowed_modalities),
    createdAt,
    credentialType: aiProviderCredentialType(row.credential_type),
    ...(disabledAt ? { disabledAt } : {}),
    displayName,
    ...(nonEmptyString(row.external_key) ? { externalKey: nonEmptyString(row.external_key) } : {}),
    id,
    ...(lastUsedAt ? { lastUsedAt } : {}),
    metadata: safeAiProviderCredentialMetadata(row.metadata),
    providerKey: aiProviderCredentialProviderKey(row.provider_key),
    ...(rotatedAt ? { rotatedAt } : {}),
    ...(rotatedFromCredentialId ? { rotatedFromCredentialId } : {}),
    ...(rotationDueAt ? { rotationDueAt } : {}),
    ...(rotationReason ? { rotationReason } : {}),
    secretRef: await aiProviderCredentialSecretPreview(secretRef),
    status,
    tenantId,
    updatedAt
  };
}
