import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import {
  aiModelConfigModality,
  aiModelConfigProviderKey,
  aiModelConfigStatus,
  workerAiModelConfigStatuses,
  type WorkerAiJobModality as EnterpriseAiJobModality,
  type WorkerAiModelConfigStatus as EnterpriseAiModelConfigStatus,
  type WorkerAiProviderKey as EnterpriseAiProviderKey
} from "./aiModelConfigPrimitives";
import { isRecord, nonEmptyString } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type AiModelConfigWriteInput = {
  capabilities?: Record<string, unknown>;
  costPolicy?: Record<string, unknown>;
  displayName: string;
  modality: EnterpriseAiJobModality;
  modelId: string;
  providerKey: EnterpriseAiProviderKey;
  safetyPolicy?: Record<string, unknown>;
  status?: EnterpriseAiModelConfigStatus;
};

export type AiModelConfigPolicyRollbackInput = {
  capabilities?: Record<string, unknown>;
  costPolicy?: Record<string, unknown>;
  rollbackReason: string;
  rollbackTicket?: string;
  safetyPolicy?: Record<string, unknown>;
  status?: EnterpriseAiModelConfigStatus;
};

export function aiModelConfigWriteString(
  body: Record<string, unknown>,
  key: string,
  maxLength: number
): string {
  const value = body[key];

  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const trimmed = value.trim();

  if (!trimmed || trimmed.length > maxLength) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return trimmed;
}

function aiModelConfigPolicyInputObject(value: unknown): Record<string, unknown> | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (!isRecord(value)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  assertNoOutboxSecretFields(
    value,
    () => new WorkerAuthorizationError(400, "invalid_request_body")
  );

  return value;
}

export async function aiModelConfigWriteInputFromRequest(
  request: Request
): Promise<AiModelConfigWriteInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 16_384) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!request.body) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (!rawBody.trim() || rawBody.length > 16_384) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (
    keys.some((key) =>
      key !== "capabilities" &&
      key !== "costPolicy" &&
      key !== "displayName" &&
      key !== "modality" &&
      key !== "modelId" &&
      key !== "providerKey" &&
      key !== "safetyPolicy" &&
      key !== "status"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let providerKey: EnterpriseAiProviderKey;
  let modality: EnterpriseAiJobModality;
  let status: EnterpriseAiModelConfigStatus | undefined;

  try {
    providerKey = aiModelConfigProviderKey(parsed.providerKey);
    modality = aiModelConfigModality(parsed.modality);
    status = parsed.status === undefined ? undefined : aiModelConfigStatus(parsed.status);
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    capabilities: aiModelConfigPolicyInputObject(parsed.capabilities),
    costPolicy: aiModelConfigPolicyInputObject(parsed.costPolicy),
    displayName: aiModelConfigWriteString(parsed, "displayName", 240),
    modality,
    modelId: aiModelConfigWriteString(parsed, "modelId", 240),
    providerKey,
    safetyPolicy: aiModelConfigPolicyInputObject(parsed.safetyPolicy),
    ...(status ? { status } : {})
  };
}

function aiModelConfigOptionalWriteString(
  body: Record<string, unknown>,
  key: string,
  maxLength: number
): string | undefined {
  const value = body[key];

  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const trimmed = value.trim();

  if (!trimmed || trimmed.length > maxLength) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return trimmed;
}

function aiModelConfigWriteStatus(value: unknown): EnterpriseAiModelConfigStatus {
  const candidate = nonEmptyString(value);

  if (
    !candidate ||
    !workerAiModelConfigStatuses.has(candidate as EnterpriseAiModelConfigStatus)
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return candidate as EnterpriseAiModelConfigStatus;
}

export async function aiModelConfigPolicyRollbackInputFromRequest(
  request: Request
): Promise<AiModelConfigPolicyRollbackInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 16_384) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!request.body) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (!rawBody.trim() || rawBody.length > 16_384) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (
    keys.some((key) =>
      key !== "capabilities" &&
      key !== "costPolicy" &&
      key !== "rollbackReason" &&
      key !== "rollbackTicket" &&
      key !== "safetyPolicy" &&
      key !== "status"
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rollbackReason = aiModelConfigWriteString(parsed, "rollbackReason", 500);
  const rollbackTicket = aiModelConfigOptionalWriteString(parsed, "rollbackTicket", 160);
  const status = parsed.status === undefined ? undefined : aiModelConfigWriteStatus(parsed.status);

  return {
    capabilities: aiModelConfigPolicyInputObject(parsed.capabilities),
    costPolicy: aiModelConfigPolicyInputObject(parsed.costPolicy),
    rollbackReason,
    ...(rollbackTicket ? { rollbackTicket } : {}),
    safetyPolicy: aiModelConfigPolicyInputObject(parsed.safetyPolicy),
    ...(status ? { status } : {})
  };
}
