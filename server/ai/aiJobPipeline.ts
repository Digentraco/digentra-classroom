import { createHash } from "crypto";
import type { EnterpriseActor } from "../enterprise/enterpriseActor";
import {
  completeAiGenerationJob,
  createQueuedAiGenerationJob,
  markAiGenerationJobFailed,
  markAiGenerationJobSubmitted,
  resolveEnterpriseAiProviderRuntimeCredential,
  type AiProviderCredentialSecretResolver,
  type EnterpriseAiProviderRuntimeCredential
} from "./aiJobRepository";
import {
  createAiProviderRegistry,
  type AiProviderRegistry
} from "./providers/providerRegistry";
import {
  redactAiProviderErrorMessage,
  redactAiProviderPayload
} from "./providers/providerResilience";
import type {
  AiModality,
  AiProviderAdapter,
  AiProviderKey,
  AiProviderResult,
  AiProviderSubmission
} from "./providers/types";
import type {
  EnterpriseAiProviderFailoverAttempt,
  EnterpriseAiProviderFailoverReport,
  SubmitEnterpriseAiJobInput,
  SubmitEnterpriseAiJobResult
} from "../../src/features/enterprise/enterpriseAiJobs";
import { assertEnterpriseIntegrationUrlAllowed } from "../enterprise/enterpriseIntegrationAllowlist";

export interface SubmitEnterpriseAiGenerationJobOptions {
  credentialSecretResolver?: AiProviderCredentialSecretResolver;
  registry?: AiProviderRegistry;
}

interface AiProviderFailoverPolicy {
  enabled: boolean;
  maxAttempts: number;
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

export interface RunSynchronousEnterpriseAiGenerationJobOptions {
  credentialSecretResolver?: AiProviderCredentialSecretResolver;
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

function boolFromEnv(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === "") {
    return fallback;
  }

  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}

function positiveIntegerFromEnv(value: string | undefined, fallback: number): number {
  const parsed = Number(value);

  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function aiProviderFailoverPolicy(
  env: NodeJS.ProcessEnv = process.env
): AiProviderFailoverPolicy {
  return {
    enabled: boolFromEnv(env.AI_PROVIDER_FAILOVER_ENABLED, true),
    maxAttempts: Math.min(
      positiveIntegerFromEnv(env.AI_PROVIDER_FAILOVER_MAX_ATTEMPTS, 2),
      5
    )
  };
}

function supportsModality(adapter: AiProviderAdapter, modality: AiModality): boolean {
  return !adapter.supportedModalities || adapter.supportedModalities.includes(modality);
}

function uniqueAdapters(adapters: AiProviderAdapter[]): AiProviderAdapter[] {
  const seen = new Set<AiProviderKey>();

  return adapters.filter((adapter) => {
    if (seen.has(adapter.providerKey)) {
      return false;
    }

    seen.add(adapter.providerKey);
    return true;
  });
}

export function buildAiProviderFailoverChain(input: {
  input: SubmitEnterpriseAiJobInput;
  policy?: AiProviderFailoverPolicy;
  registry: AiProviderRegistry;
}): AiProviderAdapter[] {
  const modality = input.input.modality as AiModality;
  const preferred = input.input.providerKey
    ? input.registry.get(input.input.providerKey as AiProviderKey)
    : input.registry.getDefaultProvider(modality);
  const policy = input.policy ?? aiProviderFailoverPolicy();

  if (!policy.enabled || input.input.providerKey) {
    return [preferred];
  }

  return uniqueAdapters([
    preferred,
    ...input.registry.list().map((providerKey) => input.registry.get(providerKey))
  ])
    .filter((adapter) => supportsModality(adapter, modality))
    .slice(0, policy.maxAttempts);
}

function failoverReport(input: {
  attempts: EnterpriseAiProviderFailoverAttempt[];
  explicitProviderRequested: boolean;
  policy: AiProviderFailoverPolicy;
  selectedProviderKey?: AiProviderKey;
}): EnterpriseAiProviderFailoverReport {
  return {
    attempts: input.attempts,
    enabled: input.policy.enabled,
    explicitProviderRequested: input.explicitProviderRequested,
    failoverUsed: input.attempts.length > 1,
    maxAttempts: input.policy.maxAttempts,
    selectedProviderKey: input.selectedProviderKey
  };
}

function rawWithFailoverMetadata(raw: unknown, report: EnterpriseAiProviderFailoverReport) {
  return redactAiProviderPayload({
    providerFailover: report,
    providerRaw: raw
  });
}

function failedSubmissionError(submission: AiProviderSubmission): Error {
  return new Error(`AI provider ${submission.providerKey} returned failed submission status.`);
}

function runtimeCredentialSubmissionFields(
  credential: EnterpriseAiProviderRuntimeCredential | undefined
): Pick<
  AiProviderSubmission,
  "credentialExternalKey" | "credentialId" | "credentialSecretRefPreview" | "credentialType"
> {
  if (!credential) {
    return {};
  }

  return {
    credentialExternalKey: credential.credentialExternalKey,
    credentialId: credential.credentialId,
    credentialSecretRefPreview: credential.credentialSecretRefPreview,
    credentialType: credential.credentialType
  };
}

function runtimeCredentialResultFields(
  credential: EnterpriseAiProviderRuntimeCredential | undefined
): Pick<
  AiProviderResult,
  "credentialExternalKey" | "credentialId" | "credentialSecretRefPreview" | "credentialType"
> {
  if (!credential) {
    return {};
  }

  return {
    credentialExternalKey: credential.credentialExternalKey,
    credentialId: credential.credentialId,
    credentialSecretRefPreview: credential.credentialSecretRefPreview,
    credentialType: credential.credentialType
  };
}

function shouldResolveRuntimeCredential(input: SubmitEnterpriseAiJobInput): boolean {
  return input.metadata?.demoGeneration !== true;
}

async function resolveRuntimeCredential(input: {
  credentialSecretResolver?: AiProviderCredentialSecretResolver;
  jobInput: SubmitEnterpriseAiJobInput;
  providerKey: AiProviderKey;
  tenantExternalKey: string;
}): Promise<EnterpriseAiProviderRuntimeCredential | undefined> {
  if (!shouldResolveRuntimeCredential(input.jobInput)) {
    return undefined;
  }

  return resolveEnterpriseAiProviderRuntimeCredential({
    modelId: input.jobInput.modelId,
    modality: input.jobInput.modality as AiModality,
    providerKey: input.providerKey,
    secretResolver: input.credentialSecretResolver,
    tenantExternalKey: input.tenantExternalKey
  });
}

export async function runSynchronousEnterpriseAiGenerationJob<Value>(
  input: SubmitEnterpriseAiJobInput,
  actor: EnterpriseActor,
  executor: (
    credential: EnterpriseAiProviderRuntimeCredential | undefined
  ) => Promise<RunSynchronousEnterpriseAiJobOutput<Value>>,
  options: RunSynchronousEnterpriseAiGenerationJobOptions = {}
): Promise<RunSynchronousEnterpriseAiJobResult<Value>> {
  const startedAt = Date.now();
  const providerKey = (input.providerKey ?? "google") as AiProviderKey;
  const runtimeCredential = await resolveRuntimeCredential({
    credentialSecretResolver: options.credentialSecretResolver,
    jobInput: input,
    providerKey,
    tenantExternalKey: actor.tenantId
  });
  const job = await createQueuedAiGenerationJob({
    ...input,
    providerKey,
    promptHash: promptHash(input),
    requestedByExternalKey: actor.id,
    tenantExternalKey: actor.tenantId
  });

  try {
    const output = await executor(runtimeCredential);
    const completedJob = await completeAiGenerationJob(
      job.id,
      {
        costCents: output.costCents,
        ...runtimeCredentialResultFields(runtimeCredential),
        data: output.value,
        externalRequestId: job.externalRequestId ?? job.id,
        latencyMs: Date.now() - startedAt,
        providerKey,
        raw: output.raw ?? output.value,
        status: "succeeded"
      },
      actor.tenantId
    );

    return {
      job: completedJob,
      value: output.value
    };
  } catch (error) {
    await markAiGenerationJobFailed(job.id, error, {}, actor.tenantId);
    throw error;
  }
}

export async function submitEnterpriseAiGenerationJob(
  input: SubmitEnterpriseAiJobInput,
  actor: EnterpriseActor,
  options: SubmitEnterpriseAiGenerationJobOptions = {}
): Promise<SubmitEnterpriseAiJobResult> {
  const registry = options.registry ?? createAiProviderRegistry();
  const policy = aiProviderFailoverPolicy();
  const providers = buildAiProviderFailoverChain({
    input,
    policy,
    registry
  });
  const provider = providers[0];
  const attempts: EnterpriseAiProviderFailoverAttempt[] = [];

  if (!provider) {
    throw new Error(`No AI provider adapter is registered for ${input.modality}.`);
  }

  const webhookUrl = input.webhookUrl
    ? assertEnterpriseIntegrationUrlAllowed({
        allowLocalDevelopment: true,
        purpose: "ai_job_webhook",
        url: input.webhookUrl
      })
    : undefined;

  const job = await createQueuedAiGenerationJob({
    ...input,
    providerKey: provider.providerKey,
    promptHash: promptHash(input),
    requestedByExternalKey: actor.id,
    tenantExternalKey: actor.tenantId,
    webhookUrl
  });

  try {
    let lastProviderError: unknown;

    for (const candidate of providers) {
      const startedAt = new Date().toISOString();

      try {
        const runtimeCredential = await resolveRuntimeCredential({
          credentialSecretResolver: options.credentialSecretResolver,
          jobInput: input,
          providerKey: candidate.providerKey,
          tenantExternalKey: actor.tenantId
        });
        const submission = await candidate.submit({
          credentials: runtimeCredential?.credentials,
          input: input.input,
          metadata: input.metadata,
          modelId: input.modelId,
          modality: input.modality as AiModality,
          priority: input.priority,
          startTimeoutSeconds: input.startTimeoutSeconds,
          webhookUrl
        });

        if (submission.status === "failed") {
          throw failedSubmissionError(submission);
        }

        const completedAt = new Date().toISOString();
        attempts.push({
          completedAt,
          providerKey: candidate.providerKey,
          startedAt,
          status: "succeeded"
        });

        const report = failoverReport({
          attempts,
          explicitProviderRequested: Boolean(input.providerKey),
          policy,
          selectedProviderKey: submission.providerKey
        });
        const submissionWithFailover: AiProviderSubmission = {
          ...submission,
          ...runtimeCredentialSubmissionFields(runtimeCredential),
          raw: rawWithFailoverMetadata(submission.raw, report),
          result: submission.result
            ? {
                ...submission.result,
                ...runtimeCredentialResultFields(runtimeCredential),
                raw: rawWithFailoverMetadata(submission.result.raw, report)
              }
            : undefined
        };
        const submittedJob = await markAiGenerationJobSubmitted(
          job.id,
          submissionWithFailover,
          actor.tenantId
        );

        if (submissionWithFailover.result) {
          return {
            job: await completeAiGenerationJob(
              job.id,
              submissionWithFailover.result,
              actor.tenantId
            ),
            submitted: true
          };
        }

        return {
          job: submittedJob,
          submitted: true
        };
      } catch (error) {
        lastProviderError = error;
        attempts.push({
          completedAt: new Date().toISOString(),
          errorMessage: redactAiProviderErrorMessage(
            error instanceof Error ? error.message : "AI provider request failed."
          ),
          providerKey: candidate.providerKey,
          startedAt,
          status: "failed"
        });
      }
    }

    throw lastProviderError instanceof Error
      ? lastProviderError
      : new Error("All configured AI provider failover attempts failed.");
  } catch (error) {
    await markAiGenerationJobFailed(job.id, error, {
      providerFailover: failoverReport({
        attempts,
        explicitProviderRequested: Boolean(input.providerKey),
        policy
      })
    }, actor.tenantId);
    throw error;
  }
}
