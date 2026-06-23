import "../config/loadLocalEnv";
import { setTimeout as sleep } from "node:timers/promises";
import {
  claimAiGenerationJobsForProviderPolling,
  completeAiGenerationJob,
  markAiGenerationJobFailed
} from "./aiJobRepository";
import {
  dispatchEnterpriseAiOutboxBatch,
  type DispatchEnterpriseAiOutboxBatchResult
} from "./aiOutboxDispatcher";
import {
  assertConfiguredAiOutboxWebhookDelivery,
  dispatchAiOutboxEventToWebhook,
  hasConfiguredAiOutboxWebhookDestination
} from "./aiOutboxHttpDelivery";
import {
  createAiProviderRegistry,
  type AiProviderRegistry
} from "./providers/providerRegistry";
import type {
  AiProviderResult,
  AiProviderStatus
} from "./providers/types";
import type { EnterpriseAiJob } from "../../src/features/enterprise/enterpriseAiJobs";
import { closePostgresPool } from "../db/pool";
import { evaluateProductionRuntime } from "../config/productionRuntime";

export interface EnterpriseAiWorkerConfig {
  enabled: boolean;
  intervalMs: number;
  jobLimit: number;
  outboxLimit: number;
  pollProviderJobs: boolean;
  pollStaleSeconds: number;
  staleProcessingSeconds: number;
  tenantExternalKeys: string[];
}

export interface EnterpriseAiWorkerIterationResult {
  outbox: {
    claimed: number;
    failed: number;
    retrying: number;
    sent: number;
    skippedTenants: string[];
  };
  providerPolling: {
    claimed: number;
    completed: number;
    failed: number;
    pending: number;
    pollErrors: number;
  };
  tenants: number;
}

export interface EnterpriseAiWorkerDependencies {
  claimProviderJobs: typeof claimAiGenerationJobsForProviderPolling;
  close: () => Promise<void>;
  completeJob: typeof completeAiGenerationJob;
  dispatchOutbox: typeof dispatchEnterpriseAiOutboxBatch;
  failJob: typeof markAiGenerationJobFailed;
  assertOutboxDeliveryReady: typeof assertConfiguredAiOutboxWebhookDelivery;
  hasOutboxDestination: typeof hasConfiguredAiOutboxWebhookDestination;
  logger: Pick<typeof console, "error" | "log">;
  registry: AiProviderRegistry;
}

function boolFromEnv(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === "") {
    return fallback;
  }

  return ["1", "true", "yes", "on", "enabled"].includes(value.trim().toLowerCase());
}

function positiveIntegerFromEnv(input: {
  fallback: number;
  key: string;
  max: number;
  min: number;
  value: string | undefined;
}): number {
  const parsed = Number(input.value);

  if (!Number.isInteger(parsed)) {
    return input.fallback;
  }

  return Math.min(Math.max(parsed, input.min), input.max);
}

function listFromEnv(value: string | undefined): string[] {
  return Array.from(new Set(
    (value ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
  ));
}

export function loadEnterpriseAiWorkerConfig(
  env: NodeJS.ProcessEnv = process.env
): EnterpriseAiWorkerConfig {
  const productionRuntime = evaluateProductionRuntime(env);
  const enabled = boolFromEnv(env.ENTERPRISE_AI_WORKER_ENABLED, false);
  const tenantExternalKeys = listFromEnv(env.ENTERPRISE_AI_WORKER_TENANTS);
  const errors: string[] = [];

  if (productionRuntime.isProduction && !enabled) {
    errors.push("ENTERPRISE_AI_WORKER_ENABLED must be true in production.");
  }

  if (enabled && tenantExternalKeys.length === 0) {
    errors.push("ENTERPRISE_AI_WORKER_TENANTS must list at least one tenant when the AI worker is enabled.");
  }

  if (errors.length > 0) {
    throw new Error(`Invalid enterprise AI worker configuration:\n- ${errors.join("\n- ")}`);
  }

  return {
    enabled,
    intervalMs: positiveIntegerFromEnv({
      fallback: 15_000,
      key: "ENTERPRISE_AI_WORKER_INTERVAL_MS",
      max: 900_000,
      min: 1_000,
      value: env.ENTERPRISE_AI_WORKER_INTERVAL_MS
    }),
    jobLimit: positiveIntegerFromEnv({
      fallback: 25,
      key: "ENTERPRISE_AI_WORKER_JOB_LIMIT",
      max: 100,
      min: 1,
      value: env.ENTERPRISE_AI_WORKER_JOB_LIMIT
    }),
    outboxLimit: positiveIntegerFromEnv({
      fallback: 50,
      key: "ENTERPRISE_AI_WORKER_OUTBOX_LIMIT",
      max: 100,
      min: 1,
      value: env.ENTERPRISE_AI_WORKER_OUTBOX_LIMIT
    }),
    pollProviderJobs: boolFromEnv(env.ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS, true),
    pollStaleSeconds: positiveIntegerFromEnv({
      fallback: 60,
      key: "ENTERPRISE_AI_WORKER_POLL_STALE_SECONDS",
      max: 86_400,
      min: 5,
      value: env.ENTERPRISE_AI_WORKER_POLL_STALE_SECONDS
    }),
    staleProcessingSeconds: positiveIntegerFromEnv({
      fallback: 300,
      key: "ENTERPRISE_AI_WORKER_STALE_PROCESSING_SECONDS",
      max: 86_400,
      min: 5,
      value: env.ENTERPRISE_AI_WORKER_STALE_PROCESSING_SECONDS
    }),
    tenantExternalKeys
  };
}

export function createEnterpriseAiWorkerDependencies(
  overrides: Partial<EnterpriseAiWorkerDependencies> = {}
): EnterpriseAiWorkerDependencies {
  return {
    claimProviderJobs: claimAiGenerationJobsForProviderPolling,
    close: closePostgresPool,
    completeJob: completeAiGenerationJob,
    dispatchOutbox: dispatchEnterpriseAiOutboxBatch,
    failJob: markAiGenerationJobFailed,
    assertOutboxDeliveryReady: assertConfiguredAiOutboxWebhookDelivery,
    hasOutboxDestination: hasConfiguredAiOutboxWebhookDestination,
    logger: console,
    registry: createAiProviderRegistry(),
    ...overrides
  };
}

async function pollEnterpriseAiProviderJob(input: {
  dependencies: EnterpriseAiWorkerDependencies;
  job: EnterpriseAiJob;
}): Promise<"completed" | "failed" | "pending"> {
  const externalRequestId = input.job.externalRequestId;

  if (!externalRequestId) {
    return "pending";
  }

  const adapter = input.dependencies.registry.get(input.job.providerKey);
  const status = await adapter.status(input.job.modelId, externalRequestId);

  if (status.status === "succeeded") {
    const result = await adapter.result(input.job.modelId, externalRequestId);
    await input.dependencies.completeJob(
      input.job.id,
      {
        ...result,
        externalRequestId: result.externalRequestId || externalRequestId
      } satisfies AiProviderResult,
      input.job.tenantId
    );
    return "completed";
  }

  if (status.status === "failed" || status.status === "cancelled") {
    await input.dependencies.failJob(
      input.job.id,
      new Error(`AI provider ${input.job.providerKey} reported ${status.status}.`),
      {
        providerWorkerStatus: {
          externalRequestId: status.externalRequestId,
          providerKey: status.providerKey,
          raw: status.raw,
          status: status.status
        } satisfies AiProviderStatus
      },
      input.job.tenantId
    );
    return "failed";
  }

  return "pending";
}

export async function runEnterpriseAiWorkerIteration(
  config: EnterpriseAiWorkerConfig,
  dependencies: EnterpriseAiWorkerDependencies = createEnterpriseAiWorkerDependencies()
): Promise<EnterpriseAiWorkerIterationResult> {
  const result: EnterpriseAiWorkerIterationResult = {
    outbox: {
      claimed: 0,
      failed: 0,
      retrying: 0,
      sent: 0,
      skippedTenants: []
    },
    providerPolling: {
      claimed: 0,
      completed: 0,
      failed: 0,
      pending: 0,
      pollErrors: 0
    },
    tenants: config.tenantExternalKeys.length
  };

  if (!config.enabled) {
    return result;
  }

  for (const tenantExternalKey of config.tenantExternalKeys) {
    if (config.pollProviderJobs) {
      const jobs = await dependencies.claimProviderJobs({
        limit: config.jobLimit,
        pollStaleSeconds: config.pollStaleSeconds,
        tenantExternalKey
      });
      result.providerPolling.claimed += jobs.length;

      for (const job of jobs) {
        try {
          const outcome = await pollEnterpriseAiProviderJob({
            dependencies,
            job
          });
          result.providerPolling[outcome] += 1;
        } catch (error) {
          result.providerPolling.pollErrors += 1;
          dependencies.logger.error(
            "Enterprise AI worker provider polling failed.",
            error instanceof Error ? error.message : String(error)
          );
        }
      }
    }

    if (!dependencies.hasOutboxDestination()) {
      result.outbox.skippedTenants.push(tenantExternalKey);
      continue;
    }
    dependencies.assertOutboxDeliveryReady();

    const outboxResult: DispatchEnterpriseAiOutboxBatchResult = await dependencies.dispatchOutbox({
      dispatchEvent: dispatchAiOutboxEventToWebhook,
      limit: config.outboxLimit,
      staleProcessingSeconds: config.staleProcessingSeconds,
      tenantExternalKey
    });
    result.outbox.claimed += outboxResult.claimed;
    result.outbox.failed += outboxResult.failed;
    result.outbox.retrying += outboxResult.retrying;
    result.outbox.sent += outboxResult.sent;
  }

  return result;
}

export async function runEnterpriseAiWorker(input: {
  config?: EnterpriseAiWorkerConfig;
  dependencies?: EnterpriseAiWorkerDependencies;
  once?: boolean;
  signal?: AbortSignal;
} = {}): Promise<void> {
  const config = input.config ?? loadEnterpriseAiWorkerConfig();
  const dependencies = input.dependencies ?? createEnterpriseAiWorkerDependencies();

  if (!config.enabled) {
    dependencies.logger.log("Enterprise AI worker is disabled.");
    await dependencies.close();
    return;
  }

  try {
    do {
      const result = await runEnterpriseAiWorkerIteration(config, dependencies);
      dependencies.logger.log(JSON.stringify({
        message: "Enterprise AI worker iteration completed.",
        result
      }));

      if (input.once) {
        break;
      }

      await sleep(config.intervalMs, undefined, {
        signal: input.signal
      });
    } while (!input.signal?.aborted);
  } catch (error) {
    if (!(error instanceof Error && error.name === "AbortError")) {
      throw error;
    }
  } finally {
    await dependencies.close();
  }
}

export function registerEnterpriseAiWorkerSignals(input: {
  abortController: AbortController;
  logger?: Pick<typeof console, "log">;
  processTarget?: Pick<NodeJS.Process, "once">;
}): void {
  const logger = input.logger ?? console;
  const processTarget = input.processTarget ?? process;
  const shutdown = (signal: NodeJS.Signals) => {
    logger.log(`Enterprise AI worker received ${signal}; draining current iteration.`);
    input.abortController.abort();
  };

  processTarget.once("SIGTERM", shutdown);
  processTarget.once("SIGINT", shutdown);
}

if (require.main === module) {
  const abortController = new AbortController();
  registerEnterpriseAiWorkerSignals({ abortController });
  runEnterpriseAiWorker({
    once: process.argv.includes("--once"),
    signal: abortController.signal
  }).catch((error) => {
    console.error(error instanceof Error ? error.stack ?? error.message : String(error));
    process.exitCode = 1;
  });
}
