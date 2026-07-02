import { describe, expect, it } from "vitest";
import {
  buildAiProviderObservabilityReport,
  costAnomalyForObservedJob,
  defaultProviderObservabilityPolicy,
  expectedCostCentsForObservedJob,
  modelObservabilityKey,
  modelObservabilityKeyParts,
  observedAverage,
  observedQuantile,
  policyForObservedModel,
  providerSlaStatus,
  type WorkerAiObservedJob
} from "./aiProviderObservabilityPrimitives";
import type { WorkerAiModelConfig } from "./aiModelConfigPrimitives";

function observedJob(overrides: Partial<WorkerAiObservedJob> = {}): WorkerAiObservedJob {
  return {
    costCents: 2,
    id: "job_observed_001",
    latencyMs: 800,
    metadata: {
      modality: "text"
    },
    modality: "text",
    modelId: "gemini-3.5-flash",
    providerKey: "google",
    status: "succeeded",
    ...overrides
  };
}

function modelConfig(overrides: Partial<WorkerAiModelConfig> = {}): WorkerAiModelConfig {
  return {
    capabilities: {
      textGeneration: true
    },
    costPolicy: {
      costAnomalyMultiplier: 2,
      estimatedCostCents: 3
    },
    createdAt: "2026-06-25T08:00:00.000Z",
    displayName: "Gemini 3.5 Flash",
    id: "model_config_google_gemini_35_flash",
    modality: "text",
    modelId: "gemini-3.5-flash",
    providerKey: "google",
    safetyPolicy: {
      providerFailureRateThreshold: 0.2,
      providerLatencySlaMs: 1000,
      providerMinimumSampleSize: 2
    },
    status: "approved",
    tenantId: "tenant_northview",
    updatedAt: "2026-06-25T09:00:00.000Z",
    ...overrides
  };
}

describe("Worker AI provider observability primitives", () => {
  it("builds deterministic SLA metrics and critical cost anomalies", () => {
    const report = buildAiProviderObservabilityReport({
      generatedAt: "2026-06-25T12:00:00.000Z",
      jobs: [
        observedJob({
          costCents: 12,
          id: "job_cost_anomaly",
          latencyMs: 1500,
          metadata: {
            aiBudget: {
              estimatedCostCents: 3
            },
            modality: "text"
          }
        }),
        observedJob({
          costCents: 2,
          id: "job_failed",
          latencyMs: 900,
          status: "failed"
        }),
        observedJob({
          costCents: 2,
          id: "job_success_two",
          latencyMs: 800
        }),
        observedJob({
          costCents: 1,
          id: "job_success_three",
          latencyMs: 700
        })
      ],
      modelConfigs: [modelConfig()],
      periodEnd: "2026-06-25T12:00:00.000Z",
      periodStart: "2026-06-23T12:00:00.000Z",
      windowHours: 48
    });

    expect(report.slaMetrics).toEqual([
      expect.objectContaining({
        averageCostCents: 4,
        averageLatencyMs: 975,
        completedJobs: 4,
        failedJobs: 1,
        failureRate: 0.25,
        failureRateThreshold: 0.2,
        jobCount: 4,
        latencySlaMs: 1000,
        minimumSampleSize: 2,
        modelId: "gemini-3.5-flash",
        p95LatencyMs: 1500,
        providerKey: "google",
        status: "breached",
        succeededJobs: 3,
        totalCostCents: 17,
        windowHours: 48
      })
    ]);
    expect(report.costAnomalies).toEqual([
      expect.objectContaining({
        actualCostCents: 12,
        expectedCostCents: 3,
        jobId: "job_cost_anomaly",
        ratio: 4,
        severity: "critical"
      })
    ]);
    expect(report.recommendations).toEqual([
      "Review google/gemini-3.5-flash SLA breach before approving additional production traffic.",
      "Investigate google/gemini-3.5-flash job job_cost_anomaly cost variance (4x expected)."
    ]);
  });

  it("classifies insufficient, degraded, breached, and on-track SLA states", () => {
    const policy = {
      costAnomalyMultiplier: 2,
      failureRateThreshold: 0.1,
      latencySlaMs: 1000,
      minimumSampleSize: 5
    };

    expect(providerSlaStatus({
      completedJobs: 4,
      failureRate: 0,
      p95LatencyMs: 10,
      policy
    })).toBe("insufficient_data");
    expect(providerSlaStatus({
      completedJobs: 5,
      failureRate: 0.09,
      p95LatencyMs: 500,
      policy
    })).toBe("degraded");
    expect(providerSlaStatus({
      completedJobs: 5,
      failureRate: 0,
      p95LatencyMs: 801,
      policy
    })).toBe("degraded");
    expect(providerSlaStatus({
      completedJobs: 5,
      failureRate: 0.1,
      p95LatencyMs: 500,
      policy
    })).toBe("breached");
    expect(providerSlaStatus({
      completedJobs: 5,
      failureRate: 0.01,
      p95LatencyMs: 500,
      policy
    })).toBe("on_track");
  });

  it("normalizes policies, ratios, quantiles, averages, keys, and expected costs", () => {
    const config = modelConfig({
      costPolicy: {
        costAnomalyMultiplier: "3",
        costCentsPerRun: "4.5",
        estimatedCostCents: "2.5"
      },
      safetyPolicy: {
        providerFailureRateThreshold: "0.3",
        providerLatencySlaMs: "900",
        providerMinimumSampleSize: "2.9"
      }
    });

    expect(policyForObservedModel(config)).toEqual({
      costAnomalyMultiplier: 3,
      failureRateThreshold: 0.3,
      latencySlaMs: 900,
      minimumSampleSize: 2
    });
    expect(policyForObservedModel(undefined)).toEqual(defaultProviderObservabilityPolicy);
    expect(observedQuantile([100, 300, 200], 0.95)).toBe(300);
    expect(observedAverage([100, 200, 301])).toBe(200);

    const key = modelObservabilityKey(config);
    expect(modelObservabilityKeyParts(key)).toEqual(["google", "gemini-3.5-flash", "text"]);
    expect(() => modelObservabilityKeyParts(JSON.stringify(["google", "", "text"]))).toThrow(
      "invalid_ai_provider_observability_payload"
    );
    expect(() => modelObservabilityKeyParts(JSON.stringify(["unknown", "m", "text"]))).toThrow(
      "invalid_ai_model_config_payload"
    );
    expect(expectedCostCentsForObservedJob(
      observedJob({
        metadata: {
          aiBudget: {
            estimatedCostCents: "9.5"
          }
        }
      }),
      config
    )).toBe(9.5);
    expect(expectedCostCentsForObservedJob(
      observedJob({
        metadata: {}
      }),
      config
    )).toBe(2.5);
    expect(costAnomalyForObservedJob({
      config,
      generatedAt: "2026-06-25T12:00:00.000Z",
      job: observedJob({
        costCents: 8,
        metadata: {}
      }),
      policy: policyForObservedModel(config)
    })).toMatchObject({
      actualCostCents: 8,
      expectedCostCents: 2.5,
      ratio: 3.2,
      severity: "warning"
    });
  });

  it("orders model metrics and anomalies deterministically", () => {
    const report = buildAiProviderObservabilityReport({
      generatedAt: "2026-06-25T12:00:00.000Z",
      jobs: [
        observedJob({
          costCents: 4,
          id: "job_google_warning",
          metadata: {},
          modelId: "gemini-3.5-flash"
        }),
        observedJob({
          costCents: 11,
          id: "job_openai_critical",
          latencyMs: 100,
          metadata: {},
          modelId: "gpt-image-2",
          modality: "image",
          providerKey: "openai"
        }),
        observedJob({
          id: "job_openai_ok",
          latencyMs: 120,
          metadata: {},
          modelId: "gpt-image-2",
          modality: "image",
          providerKey: "openai"
        })
      ],
      modelConfigs: [
        modelConfig({
          costPolicy: {
            costAnomalyMultiplier: 2,
            estimatedCostCents: 2
          }
        }),
        modelConfig({
          costPolicy: {
            costAnomalyMultiplier: 2,
            estimatedCostCents: 2
          },
          displayName: "GPT Image 2",
          id: "model_config_openai_image",
          modality: "image",
          modelId: "gpt-image-2",
          providerKey: "openai",
          safetyPolicy: {
            providerFailureRateThreshold: 0.5,
            providerLatencySlaMs: 1000,
            providerMinimumSampleSize: 1
          }
        })
      ],
      periodEnd: "2026-06-25T12:00:00.000Z",
      periodStart: "2026-06-24T12:00:00.000Z",
      windowHours: 24
    });

    expect(report.slaMetrics.map((metric) => `${metric.providerKey}:${metric.modelId}`)).toEqual([
      "google:gemini-3.5-flash",
      "openai:gpt-image-2"
    ]);
    expect(report.costAnomalies.map((anomaly) => anomaly.jobId)).toEqual([
      "job_openai_critical",
      "job_google_warning"
    ]);
  });
});
