export type EnterpriseAiProviderKey = "openai" | "fal";

export type EnterpriseAiJobStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled";

export type EnterpriseAiJobModality =
  | "text"
  | "image"
  | "video"
  | "audio"
  | "multimodal"
  | "embedding";

export interface SubmitEnterpriseAiJobInput {
  providerKey?: EnterpriseAiProviderKey;
  modelId: string;
  modality: EnterpriseAiJobModality;
  input: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  priority?: "low" | "normal";
  startTimeoutSeconds?: number;
  webhookUrl?: string;
}

export interface EnterpriseAiJob {
  id: string;
  tenantId: string;
  requestedByUserId?: string;
  providerKey: EnterpriseAiProviderKey;
  modelId: string;
  modality: EnterpriseAiJobModality;
  status: EnterpriseAiJobStatus;
  externalRequestId?: string;
  externalGatewayRequestId?: string;
  promptHash?: string;
  input: Record<string, unknown>;
  output?: unknown;
  errorMessage?: string;
  costCents?: number;
  latencyMs?: number;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface SubmitEnterpriseAiJobResult {
  job: EnterpriseAiJob;
  submitted: boolean;
}
