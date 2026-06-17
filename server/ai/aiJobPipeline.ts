import { createHash } from "crypto";
import type { EnterpriseActor } from "../enterprise/enterpriseActor";
import {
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

export interface SubmitEnterpriseAiGenerationJobOptions {
  registry?: AiProviderRegistry;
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
    const submission = await provider.submit({
      input: input.input,
      metadata: input.metadata,
      modelId: input.modelId,
      priority: input.priority,
      startTimeoutSeconds: input.startTimeoutSeconds,
      webhookUrl: input.webhookUrl
    });

    return {
      job: await markAiGenerationJobSubmitted(job.id, submission),
      submitted: true
    };
  } catch (error) {
    await markAiGenerationJobFailed(job.id, error);
    throw error;
  }
}
