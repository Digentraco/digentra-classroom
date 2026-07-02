import {
  aiModelConfigModality,
  aiModelConfigProviderKey,
  type WorkerAiJobModality,
  type WorkerAiModelConfig,
  type WorkerAiProviderKey
} from "./aiModelConfigPrimitives";
import { isRecord, nonEmptyString } from "./requestPrimitives";

export type WorkerAiProviderSlaStatus =
  | "on_track"
  | "degraded"
  | "breached"
  | "insufficient_data";

export type WorkerAiProviderObservabilityPolicy = {
  costAnomalyMultiplier: number;
  failureRateThreshold: number;
  latencySlaMs: number;
  minimumSampleSize: number;
};

export type WorkerAiObservedJobStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled";

export type WorkerAiObservedJob = {
  costCents?: number;
  id: string;
  latencyMs?: number;
  metadata: Record<string, unknown>;
  modality: WorkerAiJobModality;
  modelId: string;
  providerKey: WorkerAiProviderKey;
  status: WorkerAiObservedJobStatus;
};

export type WorkerAiProviderSlaMetric = {
  averageCostCents: number;
  averageLatencyMs: number;
  completedJobs: number;
  failedJobs: number;
  failureRate: number;
  failureRateThreshold: number;
  jobCount: number;
  latencySlaMs: number;
  minimumSampleSize: number;
  modality: WorkerAiJobModality;
  modelId: string;
  p95LatencyMs: number;
  providerKey: WorkerAiProviderKey;
  status: WorkerAiProviderSlaStatus;
  succeededJobs: number;
  totalCostCents: number;
  windowHours: number;
};

export type WorkerAiCostAnomaly = {
  actualCostCents: number;
  detectedAt: string;
  expectedCostCents: number;
  jobId: string;
  modality: WorkerAiJobModality;
  modelId: string;
  providerKey: WorkerAiProviderKey;
  ratio: number;
  recommendedAction: string;
  severity: "warning" | "critical";
};

export type WorkerAiProviderObservabilityReport = {
  costAnomalies: WorkerAiCostAnomaly[];
  generatedAt: string;
  periodEnd: string;
  periodStart: string;
  recommendations: string[];
  slaMetrics: WorkerAiProviderSlaMetric[];
  windowHours: number;
};

export const workerAiProviderSlaStatuses = new Set<WorkerAiProviderSlaStatus>([
  "on_track",
  "degraded",
  "breached",
  "insufficient_data"
]);

export const defaultProviderObservabilityPolicy: WorkerAiProviderObservabilityPolicy = {
  costAnomalyMultiplier: 2,
  failureRateThreshold: 0.1,
  latencySlaMs: 60_000,
  minimumSampleSize: 5
};

const costAnomalySeverityRank: Record<WorkerAiCostAnomaly["severity"], number> = {
  critical: 2,
  warning: 1
};

export function modelObservabilityKey(input: {
  modality: WorkerAiJobModality;
  modelId: string;
  providerKey: WorkerAiProviderKey;
}): string {
  return JSON.stringify([input.providerKey, input.modelId, input.modality]);
}

export function modelObservabilityKeyParts(key: string): [
  WorkerAiProviderKey,
  string,
  WorkerAiJobModality
] {
  const parsed = JSON.parse(key) as unknown;

  if (!Array.isArray(parsed) || parsed.length !== 3) {
    throw new Error("invalid_ai_provider_observability_payload");
  }

  const providerKey = aiModelConfigProviderKey(parsed[0]);
  const modelId = nonEmptyString(parsed[1]);
  const modality = aiModelConfigModality(parsed[2]);

  if (!modelId) {
    throw new Error("invalid_ai_provider_observability_payload");
  }

  return [providerKey, modelId, modality];
}

export function numericPolicyValue(
  policy: Record<string, unknown>,
  key: string,
  fallback: number
): number {
  const value = policy[key];

  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value;
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);

    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }

  return fallback;
}

export function policyForObservedModel(
  config: WorkerAiModelConfig | undefined
): WorkerAiProviderObservabilityPolicy {
  if (!config) {
    return defaultProviderObservabilityPolicy;
  }

  return {
    costAnomalyMultiplier: numericPolicyValue(
      config.costPolicy,
      "costAnomalyMultiplier",
      defaultProviderObservabilityPolicy.costAnomalyMultiplier
    ),
    failureRateThreshold: numericPolicyValue(
      config.safetyPolicy,
      "providerFailureRateThreshold",
      defaultProviderObservabilityPolicy.failureRateThreshold
    ),
    latencySlaMs: numericPolicyValue(
      config.safetyPolicy,
      "providerLatencySlaMs",
      defaultProviderObservabilityPolicy.latencySlaMs
    ),
    minimumSampleSize: Math.max(
      1,
      Math.trunc(
        numericPolicyValue(
          config.safetyPolicy,
          "providerMinimumSampleSize",
          defaultProviderObservabilityPolicy.minimumSampleSize
        )
      )
    )
  };
}

export function observedQuantile(values: number[], percentile: number): number {
  if (!values.length) {
    return 0;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.max(0, Math.ceil(sorted.length * percentile) - 1);

  return sorted[index] ?? 0;
}

export function observedAverage(values: number[]): number {
  if (!values.length) {
    return 0;
  }

  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

export function roundedRatio(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

export function providerSlaStatus(input: {
  completedJobs: number;
  failureRate: number;
  p95LatencyMs: number;
  policy: WorkerAiProviderObservabilityPolicy;
}): WorkerAiProviderSlaStatus {
  const status = input.completedJobs < input.policy.minimumSampleSize
    ? "insufficient_data"
    : input.failureRate >= input.policy.failureRateThreshold ||
        input.p95LatencyMs > input.policy.latencySlaMs
      ? "breached"
      : input.failureRate >= input.policy.failureRateThreshold * 0.8 ||
          input.p95LatencyMs > input.policy.latencySlaMs * 0.8
        ? "degraded"
        : "on_track";

  if (!workerAiProviderSlaStatuses.has(status)) {
    throw new Error("invalid_ai_provider_observability_payload");
  }

  return status;
}

export function expectedCostCentsForObservedJob(
  job: WorkerAiObservedJob,
  config: WorkerAiModelConfig | undefined
): number | undefined {
  const aiBudget = job.metadata.aiBudget;

  if (isRecord(aiBudget)) {
    const estimated = numericPolicyValue(aiBudget, "estimatedCostCents", 0);

    if (estimated > 0) {
      return estimated;
    }
  }

  if (!config) {
    return undefined;
  }

  const estimated =
    numericPolicyValue(config.costPolicy, "estimatedCostCents", 0) ||
    numericPolicyValue(config.costPolicy, "costCentsPerRun", 0);

  return estimated > 0 ? estimated : undefined;
}

export function costAnomalyForObservedJob(input: {
  config: WorkerAiModelConfig | undefined;
  generatedAt: string;
  job: WorkerAiObservedJob;
  policy: WorkerAiProviderObservabilityPolicy;
}): WorkerAiCostAnomaly | undefined {
  const actualCostCents = input.job.costCents;

  if (actualCostCents === undefined || actualCostCents <= 0) {
    return undefined;
  }

  const expectedCostCents = expectedCostCentsForObservedJob(input.job, input.config);

  if (!expectedCostCents || actualCostCents <= expectedCostCents) {
    return undefined;
  }

  const ratio = actualCostCents / expectedCostCents;

  if (ratio < input.policy.costAnomalyMultiplier) {
    return undefined;
  }

  return {
    actualCostCents,
    detectedAt: input.generatedAt,
    expectedCostCents,
    jobId: input.job.id,
    modality: input.job.modality,
    modelId: input.job.modelId,
    providerKey: input.job.providerKey,
    ratio: roundedRatio(ratio),
    recommendedAction:
      "Review model cost policy, provider billing evidence, and rollback or disable the model if variance is unexplained.",
    severity: ratio >= input.policy.costAnomalyMultiplier * 2 ? "critical" : "warning"
  };
}

export function buildAiProviderObservabilityReport(input: {
  generatedAt?: string;
  jobs: WorkerAiObservedJob[];
  modelConfigs: WorkerAiModelConfig[];
  periodEnd: string;
  periodStart: string;
  windowHours: number;
}): WorkerAiProviderObservabilityReport {
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  const configsByModel = new Map(
    input.modelConfigs.map((config) => [modelObservabilityKey(config), config])
  );
  const jobsByModel = new Map<string, WorkerAiObservedJob[]>();

  for (const job of input.jobs) {
    const key = modelObservabilityKey(job);
    jobsByModel.set(key, [...(jobsByModel.get(key) ?? []), job]);
  }

  const slaMetrics: WorkerAiProviderSlaMetric[] = [];
  const costAnomalies: WorkerAiCostAnomaly[] = [];

  for (const [key, jobs] of jobsByModel) {
    const config = configsByModel.get(key);
    const policy = policyForObservedModel(config);
    const completedJobs = jobs.filter((job) =>
      ["succeeded", "failed", "cancelled"].includes(job.status)
    );
    const succeededJobs = completedJobs.filter((job) => job.status === "succeeded").length;
    const failedJobs = completedJobs.length - succeededJobs;
    const latencies = completedJobs
      .map((job) => job.latencyMs)
      .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
    const costs = completedJobs
      .map((job) => job.costCents)
      .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
    const [providerKey, modelId, modality] = modelObservabilityKeyParts(key);
    const p95LatencyMs = observedQuantile(latencies, 0.95);
    const failureRate = completedJobs.length ? failedJobs / completedJobs.length : 0;

    slaMetrics.push({
      averageCostCents: observedAverage(costs),
      averageLatencyMs: observedAverage(latencies),
      completedJobs: completedJobs.length,
      failedJobs,
      failureRate: roundedRatio(failureRate),
      failureRateThreshold: policy.failureRateThreshold,
      jobCount: jobs.length,
      latencySlaMs: policy.latencySlaMs,
      minimumSampleSize: policy.minimumSampleSize,
      modality,
      modelId,
      p95LatencyMs,
      providerKey,
      status: providerSlaStatus({
        completedJobs: completedJobs.length,
        failureRate,
        p95LatencyMs,
        policy
      }),
      succeededJobs,
      totalCostCents: costs.reduce((sum, value) => sum + value, 0),
      windowHours: input.windowHours
    });

    for (const job of jobs) {
      const anomaly = costAnomalyForObservedJob({
        config,
        generatedAt,
        job,
        policy
      });

      if (anomaly) {
        costAnomalies.push(anomaly);
      }
    }
  }

  slaMetrics.sort((left, right) =>
    left.providerKey.localeCompare(right.providerKey) ||
    left.modelId.localeCompare(right.modelId) ||
    left.modality.localeCompare(right.modality)
  );
  costAnomalies.sort((left, right) =>
    costAnomalySeverityRank[right.severity] - costAnomalySeverityRank[left.severity] ||
    right.ratio - left.ratio ||
    left.providerKey.localeCompare(right.providerKey)
  );

  return {
    costAnomalies,
    generatedAt,
    periodEnd: input.periodEnd,
    periodStart: input.periodStart,
    recommendations: [
      ...slaMetrics
        .filter((metric) => metric.status === "breached")
        .map((metric) =>
          `Review ${metric.providerKey}/${metric.modelId} SLA breach before approving additional production traffic.`
        ),
      ...costAnomalies
        .slice(0, 5)
        .map((anomaly) =>
          `Investigate ${anomaly.providerKey}/${anomaly.modelId} job ${anomaly.jobId} cost variance (${anomaly.ratio}x expected).`
        )
    ],
    slaMetrics,
    windowHours: input.windowHours
  };
}
