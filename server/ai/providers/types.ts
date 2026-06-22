export type AiProviderKey = "openai" | "fal" | "google";

export type AiJobStatus = "queued" | "running" | "succeeded" | "failed" | "cancelled";

export type AiModality =
  | "text"
  | "image"
  | "video"
  | "audio"
  | "model3d"
  | "multimodal"
  | "embedding";

export interface AiProviderRequest {
  input: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  modelId: string;
  modality?: AiModality;
  priority?: "low" | "normal";
  startTimeoutSeconds?: number;
  webhookUrl?: string;
}

export interface AiProviderSubmission {
  externalGatewayRequestId?: string;
  externalRequestId: string;
  providerKey: AiProviderKey;
  raw: unknown;
  result?: AiProviderResult;
  status: AiJobStatus;
}

export interface AiProviderStatus {
  externalRequestId: string;
  logs?: unknown[];
  providerKey: AiProviderKey;
  raw: unknown;
  status: AiJobStatus;
}

export interface AiProviderResult {
  costCents?: number;
  data: unknown;
  externalRequestId: string;
  latencyMs?: number;
  providerKey: AiProviderKey;
  raw: unknown;
  status: AiJobStatus;
}

export interface AiProviderAdapter {
  providerKey: AiProviderKey;
  supportedModalities?: AiModality[];
  result(modelId: string, externalRequestId: string): Promise<AiProviderResult>;
  status(modelId: string, externalRequestId: string): Promise<AiProviderStatus>;
  submit(request: AiProviderRequest): Promise<AiProviderSubmission>;
  cancel?(modelId: string, externalRequestId: string): Promise<void>;
}
