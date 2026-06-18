import { describe, expect, it } from "vitest";
import type {
  EnterpriseAiJob,
  EnterpriseAiModelConfig
} from "../../src/features/enterprise/enterpriseAiJobs";
import { buildEnterpriseAiProviderObservabilityReport } from "./aiProviderObservability";

function job(overrides: Partial<EnterpriseAiJob>): EnterpriseAiJob {
  return {
    createdAt: "2026-06-18T00:00:00.000Z",
    id: "job_unit",
    input: {},
    metadata: {
      aiBudget: {
        estimatedCostCents: 100
      },
      modality: "text"
    },
    modality: "text",
    modelId: "gpt-5.4",
    providerKey: "openai",
    status: "succeeded",
    tenantId: "tenant_prod",
    updatedAt: "2026-06-18T00:00:01.000Z",
    ...overrides
  };
}

const modelConfig: EnterpriseAiModelConfig = {
  capabilities: {},
  costPolicy: {
    costAnomalyMultiplier: 2,
    estimatedCostCents: 100
  },
  createdAt: "2026-06-18T00:00:00.000Z",
  displayName: "GPT 5.4",
  id: "model_config_1",
  modality: "text",
  modelId: "gpt-5.4",
  providerKey: "openai",
  safetyPolicy: {
    providerFailureRateThreshold: 0.2,
    providerLatencySlaMs: 1_000,
    providerMinimumSampleSize: 3
  },
  status: "approved",
  tenantId: "tenant_prod",
  updatedAt: "2026-06-18T00:00:00.000Z"
};

describe("enterprise AI provider observability", () => {
  it("detects provider SLA breaches and cost anomalies from the AI job ledger", () => {
    const report = buildEnterpriseAiProviderObservabilityReport({
      generatedAt: "2026-06-18T12:00:00.000Z",
      jobs: [
        job({ id: "job_fast", costCents: 90, latencyMs: 400 }),
        job({ id: "job_slow", costCents: 100, latencyMs: 2_000 }),
        job({
          id: "job_failed",
          costCents: 450,
          errorMessage: "provider failed",
          latencyMs: 1_500,
          status: "failed"
        })
      ],
      modelConfigs: [modelConfig],
      periodEnd: "2026-06-18T12:00:00.000Z",
      periodStart: "2026-06-17T12:00:00.000Z",
      windowHours: 24
    });

    expect(report.slaMetrics).toEqual([
      expect.objectContaining({
        completedJobs: 3,
        failedJobs: 1,
        failureRate: 0.3333,
        modelId: "gpt-5.4",
        p95LatencyMs: 2_000,
        providerKey: "openai",
        status: "breached",
        succeededJobs: 2
      })
    ]);
    expect(report.costAnomalies).toEqual([
      expect.objectContaining({
        actualCostCents: 450,
        expectedCostCents: 100,
        jobId: "job_failed",
        ratio: 4.5,
        severity: "critical"
      })
    ]);
    expect(report.recommendations).toEqual(
      expect.arrayContaining([
        expect.stringContaining("SLA breach"),
        expect.stringContaining("cost variance")
      ])
    );
  });

  it("marks small samples as insufficient data without raising SLA breach", () => {
    const report = buildEnterpriseAiProviderObservabilityReport({
      jobs: [job({ id: "job_one", latencyMs: 10_000 })],
      modelConfigs: [modelConfig],
      periodEnd: "2026-06-18T12:00:00.000Z",
      periodStart: "2026-06-17T12:00:00.000Z",
      windowHours: 24
    });

    expect(report.slaMetrics[0]).toMatchObject({
      completedJobs: 1,
      minimumSampleSize: 3,
      status: "insufficient_data"
    });
    expect(report.recommendations).toEqual([]);
  });
});
