import type {
  EnterpriseAiCostAnomaly,
  EnterpriseAiJob,
  EnterpriseAiJobModality,
  EnterpriseAiModelConfig,
  EnterpriseAiProviderKey,
  EnterpriseAiProviderObservabilityReport,
  EnterpriseAiProviderSlaMetric,
  EnterpriseAiProviderSlaStatus
} from "../../src/features/enterprise/enterpriseAiJobs";

interface ProviderObservabilityPolicy {
  costAnomalyMultiplier: number;
  failureRateThreshold: number;
  latencySlaMs: number;
  minimumSampleSize: number;
}

interface BuildProviderObservabilityReportInput {
  generatedAt?: string;
  jobs: EnterpriseAiJob[];
  modelConfigs: EnterpriseAiModelConfig[];
  periodEnd: string;
  periodStart: string;
  windowHours: number;
}

type ModelObservabilityKey = [
  EnterpriseAiProviderKey,
  string,
  EnterpriseAiJobModality
];

const defaultPolicy: ProviderObservabilityPolicy = {
  costAnomalyMultiplier: 2,
  failureRateThreshold: 0.1,
  latencySlaMs: 60_000,
  minimumSampleSize: 5
};

function numericPolicyValue(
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

function modelKey(input: {
  modality: EnterpriseAiJobModality;
  modelId: string;
  providerKey: EnterpriseAiProviderKey;
}): string {
  return JSON.stringify([
    input.providerKey,
    input.modelId,
    input.modality
  ] satisfies ModelObservabilityKey);
}

function modelKeyParts(key: string): ModelObservabilityKey {
  const parsed = JSON.parse(key);

  if (!Array.isArray(parsed) || parsed.length !== 3) {
    throw new Error("Invalid enterprise AI provider observability model key.");
  }

  return parsed as ModelObservabilityKey;
}

function policyForModel(
  config: EnterpriseAiModelConfig | undefined
): ProviderObservabilityPolicy {
  if (!config) {
    return defaultPolicy;
  }

  return {
    costAnomalyMultiplier: numericPolicyValue(
      config.costPolicy,
      "costAnomalyMultiplier",
      defaultPolicy.costAnomalyMultiplier
    ),
    failureRateThreshold: numericPolicyValue(
      config.safetyPolicy,
      "providerFailureRateThreshold",
      defaultPolicy.failureRateThreshold
    ),
    latencySlaMs: numericPolicyValue(
      config.safetyPolicy,
      "providerLatencySlaMs",
      defaultPolicy.latencySlaMs
    ),
    minimumSampleSize: Math.max(
      1,
      Math.trunc(
        numericPolicyValue(
          config.safetyPolicy,
          "providerMinimumSampleSize",
          defaultPolicy.minimumSampleSize
        )
      )
    )
  };
}

function quantile(values: number[], percentile: number): number {
  if (!values.length) {
    return 0;
  }

  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.max(0, Math.ceil(sorted.length * percentile) - 1);

  return sorted[index] ?? 0;
}

function average(values: number[]): number {
  if (!values.length) {
    return 0;
  }

  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function roundedRatio(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function slaStatus(input: {
  completedJobs: number;
  failureRate: number;
  p95LatencyMs: number;
  policy: ProviderObservabilityPolicy;
}): EnterpriseAiProviderSlaStatus {
  if (input.completedJobs < input.policy.minimumSampleSize) {
    return "insufficient_data";
  }

  if (
    input.failureRate >= input.policy.failureRateThreshold ||
    input.p95LatencyMs > input.policy.latencySlaMs
  ) {
    return "breached";
  }

  if (
    input.failureRate >= input.policy.failureRateThreshold * 0.8 ||
    input.p95LatencyMs > input.policy.latencySlaMs * 0.8
  ) {
    return "degraded";
  }

  return "on_track";
}

function expectedCostCentsForJob(
  job: EnterpriseAiJob,
  config: EnterpriseAiModelConfig | undefined
): number | undefined {
  const aiBudget = job.metadata.aiBudget;

  if (aiBudget && typeof aiBudget === "object" && !Array.isArray(aiBudget)) {
    const estimated = numericPolicyValue(
      aiBudget as Record<string, unknown>,
      "estimatedCostCents",
      0
    );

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

function costAnomalyForJob(input: {
  config: EnterpriseAiModelConfig | undefined;
  generatedAt: string;
  job: EnterpriseAiJob;
  policy: ProviderObservabilityPolicy;
}): EnterpriseAiCostAnomaly | undefined {
  const actualCostCents = input.job.costCents;

  if (actualCostCents === undefined || actualCostCents <= 0) {
    return undefined;
  }

  const expectedCostCents = expectedCostCentsForJob(input.job, input.config);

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
    modelId: input.job.modelId,
    modality: input.job.modality,
    providerKey: input.job.providerKey,
    ratio: roundedRatio(ratio),
    recommendedAction:
      "Review model cost policy, provider billing evidence, and rollback or disable the model if variance is unexplained.",
    severity: ratio >= input.policy.costAnomalyMultiplier * 2 ? "critical" : "warning"
  };
}

export function buildEnterpriseAiProviderObservabilityReport(
  input: BuildProviderObservabilityReportInput
): EnterpriseAiProviderObservabilityReport {
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  const configsByModel = new Map(
    input.modelConfigs.map((config) => [modelKey(config), config])
  );
  const jobsByModel = new Map<string, EnterpriseAiJob[]>();

  for (const job of input.jobs) {
    const key = modelKey(job);
    jobsByModel.set(key, [...(jobsByModel.get(key) ?? []), job]);
  }

  const slaMetrics: EnterpriseAiProviderSlaMetric[] = [];
  const costAnomalies: EnterpriseAiCostAnomaly[] = [];

  for (const [key, jobs] of jobsByModel) {
    const config = configsByModel.get(key);
    const policy = policyForModel(config);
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
    const p95LatencyMs = quantile(latencies, 0.95);
    const failureRate = completedJobs.length ? failedJobs / completedJobs.length : 0;
    const [providerKey, modelId, modality] = modelKeyParts(key);

    slaMetrics.push({
      averageCostCents: average(costs),
      averageLatencyMs: average(latencies),
      completedJobs: completedJobs.length,
      failedJobs,
      failureRate: roundedRatio(failureRate),
      failureRateThreshold: policy.failureRateThreshold,
      jobCount: jobs.length,
      latencySlaMs: policy.latencySlaMs,
      minimumSampleSize: policy.minimumSampleSize,
      modelId,
      modality,
      p95LatencyMs,
      providerKey,
      status: slaStatus({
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
      const anomaly = costAnomalyForJob({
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
    right.severity.localeCompare(left.severity) ||
    right.ratio - left.ratio ||
    left.providerKey.localeCompare(right.providerKey)
  );

  const recommendations = [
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
  ];

  return {
    costAnomalies,
    generatedAt,
    periodEnd: input.periodEnd,
    periodStart: input.periodStart,
    recommendations,
    slaMetrics,
    windowHours: input.windowHours
  };
}
