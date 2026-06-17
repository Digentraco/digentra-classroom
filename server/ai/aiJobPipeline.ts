import { createHash } from "crypto";
import type { EnterpriseActor } from "../enterprise/enterpriseActor";
import {
  completeAiGenerationJob,
  createQueuedAiGenerationJob,
  markAiGenerationJobFailed,
  markAiGenerationJobSubmitted
} from "./aiJobRepository";
import {
  createAiProviderRegistry,
  type AiProviderRegistry
} from "./providers/providerRegistry";
import type { AiModality, AiProviderKey } from "./providers/types";
import type {
  SubmitEnterpriseAiJobInput,
  SubmitEnterpriseAiJobResult
} from "../../src/features/enterprise/enterpriseAiJobs";
import { assertEnterpriseIntegrationUrlAllowed } from "../enterprise/enterpriseIntegrationAllowlist";

export interface SubmitEnterpriseAiGenerationJobOptions {
  registry?: AiProviderRegistry;
}

export interface RunSynchronousEnterpriseAiJobOutput<Value> {
  costCents?: number;
  raw?: unknown;
  value: Value;
}

export interface RunSynchronousEnterpriseAiJobResult<Value> {
  job: SubmitEnterpriseAiJobResult["job"];
  value: Value;
}

function promptHash(input: SubmitEnterpriseAiJobInput): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        input: input.input,
        metadata: input.metadata,
        modelId: input.modelId,
        modality: input.modality,
        providerKey: input.providerKey
      })
    )
    .digest("hex");
}

export async function runSynchronousEnterpriseAiGenerationJob<Value>(
  input: SubmitEnterpriseAiJobInput,
  actor: EnterpriseActor,
  executor: () => Promise<RunSynchronousEnterpriseAiJobOutput<Value>>
): Promise<RunSynchronousEnterpriseAiJobResult<Value>> {
  const startedAt = Date.now();
  const providerKey = (input.providerKey ?? "openai") as AiProviderKey;
  const job = await createQueuedAiGenerationJob({
    ...input,
    providerKey,
    promptHash: promptHash(input),
    requestedByExternalKey: actor.id,
    tenantExternalKey: actor.tenantId
  });

  try {
    const output = await executor();
    const completedJob = await completeAiGenerationJob(job.id, {
      costCents: output.costCents,
      data: output.value,
      externalRequestId: job.externalRequestId ?? job.id,
      latencyMs: Date.now() - startedAt,
      providerKey,
      raw: output.raw ?? output.value,
      status: "succeeded"
    });

    return {
      job: completedJob,
      value: output.value
    };
  } catch (error) {
    await markAiGenerationJobFailed(job.id, error);
    throw error;
  }
}

export async function submitEnterpriseAiGenerationJob(
  input: SubmitEnterpriseAiJobInput,
  actor: EnterpriseActor,
  options: SubmitEnterpriseAiGenerationJobOptions = {}
): Promise<SubmitEnterpriseAiJobResult> {
  const registry = options.registry ?? createAiProviderRegistry();
  const provider = input.providerKey
    ? registry.get(input.providerKey as AiProviderKey)
    : registry.getDefaultProvider(input.modality as AiModality);

  const job = await createQueuedAiGenerationJob({
    ...input,
    providerKey: provider.providerKey,
    promptHash: promptHash(input),
    requestedByExternalKey: actor.id,
    tenantExternalKey: actor.tenantId
  });

  try {
    const webhookUrl = input.webhookUrl
      ? assertEnterpriseIntegrationUrlAllowed({
          allowLocalDevelopment: true,
          purpose: "ai_job_webhook",
          url: input.webhookUrl
        })
      : undefined;
    const submission = await provider.submit({
      input: input.input,
      metadata: input.metadata,
      modelId: input.modelId,
      priority: input.priority,
      startTimeoutSeconds: input.startTimeoutSeconds,
      webhookUrl
    });

    const submittedJob = await markAiGenerationJobSubmitted(job.id, submission);

    if (submission.result) {
      return {
        job: await completeAiGenerationJob(job.id, submission.result),
        submitted: true
      };
    }

    return {
      job: submittedJob,
      submitted: true
    };
  } catch (error) {
    await markAiGenerationJobFailed(job.id, error);
    throw error;
  }
}
