import { describe, expect, it, vi } from "vitest";
import {
  createEnterpriseAiWorkerDependencies,
  loadEnterpriseAiWorkerConfig,
  registerEnterpriseAiWorkerSignals,
  runEnterpriseAiWorker,
  runEnterpriseAiWorkerIteration,
  type EnterpriseAiWorkerDependencies
} from "./enterpriseAiWorker";
import {
  claimAiGenerationJobsForProviderPolling,
  completeAiGenerationJob,
  markAiGenerationJobFailed
} from "./aiJobRepository";
import { dispatchEnterpriseAiOutboxBatch } from "./aiOutboxDispatcher";
import {
  assertConfiguredAiOutboxWebhookDelivery,
  dispatchAiOutboxEventToWebhook,
  hasConfiguredAiOutboxWebhookDestination
} from "./aiOutboxHttpDelivery";
import { closePostgresPool } from "../db/pool";
import type { EnterpriseAiJob } from "../../src/features/enterprise/enterpriseAiJobs";
import type {
  AiProviderAdapter,
  AiProviderKey,
  AiProviderResult,
  AiProviderStatus
} from "./providers/types";

function runningJob(overrides: Partial<EnterpriseAiJob> = {}): EnterpriseAiJob {
  return {
    createdAt: "2026-06-23T00:00:00.000Z",
    externalRequestId: "fal_req_worker_001",
    id: "job_worker_001",
    input: {},
    metadata: {},
    modality: "video",
    modelId: "fal-ai/video",
    providerKey: "fal",
    status: "running",
    tenantId: "tenant_northview",
    updatedAt: "2026-06-23T00:01:00.000Z",
    ...overrides
  };
}

function dependencies(
  overrides: Partial<EnterpriseAiWorkerDependencies> = {}
): EnterpriseAiWorkerDependencies {
  const status = vi.fn<AiProviderAdapter["status"]>(async (_modelId, externalRequestId) => ({
    externalRequestId,
    providerKey: "fal",
    raw: { state: "COMPLETED" },
    status: "succeeded"
  } satisfies AiProviderStatus));
  const result = vi.fn<AiProviderAdapter["result"]>(async (_modelId, externalRequestId) => ({
    data: { mediaAssets: [] },
    externalRequestId,
    providerKey: "fal",
    raw: { data: { redacted: true } },
    status: "succeeded"
  } satisfies AiProviderResult));
  const adapter: AiProviderAdapter = {
    providerKey: "fal",
    result,
    status,
    submit: vi.fn()
  };

  return {
    assertOutboxDeliveryReady: vi.fn(() => undefined),
    claimProviderJobs: vi.fn(async () => [runningJob()]),
    close: vi.fn(async () => undefined),
    completeJob: vi.fn(async (jobId, providerResult, tenantExternalKey) => ({
      ...runningJob({
        completedAt: "2026-06-23T00:02:00.000Z",
        id: jobId,
        output: providerResult.data,
        status: "succeeded",
        tenantId: tenantExternalKey ?? "tenant_northview"
      })
    })),
    dispatchOutbox: vi.fn(async () => ({
      attempts: [],
      claimed: 2,
      failed: 0,
      retrying: 1,
      sent: 1
    })),
    failJob: vi.fn(async (jobId, error, _metadata, tenantExternalKey) => ({
      ...runningJob({
        completedAt: "2026-06-23T00:02:00.000Z",
        errorMessage: error instanceof Error ? error.message : String(error),
        id: jobId,
        status: "failed",
        tenantId: tenantExternalKey ?? "tenant_northview"
      })
    })),
    hasOutboxDestination: vi.fn(() => true),
    logger: {
      error: vi.fn(),
      log: vi.fn()
    },
    registry: {
      get: vi.fn(() => adapter),
      getDefaultProvider: vi.fn(() => adapter),
      list: vi.fn((): AiProviderKey[] => ["fal"])
    },
    ...overrides
  } satisfies EnterpriseAiWorkerDependencies;
}

describe("enterprise AI worker config", () => {
  it("requires an enabled tenant-scoped worker in production", () => {
    expect(() =>
      loadEnterpriseAiWorkerConfig({
        NODE_ENV: "production"
      })
    ).toThrow("ENTERPRISE_AI_WORKER_ENABLED must be true in production");

    expect(() =>
      loadEnterpriseAiWorkerConfig({
        ENTERPRISE_AI_WORKER_ENABLED: "true",
        NODE_ENV: "production"
      })
    ).toThrow("ENTERPRISE_AI_WORKER_TENANTS must list at least one tenant");

    expect(loadEnterpriseAiWorkerConfig({
      ENTERPRISE_AI_WORKER_ENABLED: "true",
      ENTERPRISE_AI_WORKER_TENANTS: " tenant_northview,tenant_northview,tenant_south ",
      NODE_ENV: "production"
    })).toMatchObject({
      enabled: true,
      tenantExternalKeys: ["tenant_northview", "tenant_south"]
    });
  });
});

describe("enterprise AI worker iteration", () => {
  it("wires default runtime dependencies to PostgreSQL jobs, outbox, delivery, and pool drain", () => {
    const deps = createEnterpriseAiWorkerDependencies();

    expect(deps.claimProviderJobs).toBe(claimAiGenerationJobsForProviderPolling);
    expect(deps.completeJob).toBe(completeAiGenerationJob);
    expect(deps.failJob).toBe(markAiGenerationJobFailed);
    expect(deps.dispatchOutbox).toBe(dispatchEnterpriseAiOutboxBatch);
    expect(deps.assertOutboxDeliveryReady).toBe(assertConfiguredAiOutboxWebhookDelivery);
    expect(deps.hasOutboxDestination).toBe(hasConfiguredAiOutboxWebhookDestination);
    expect(deps.close).toBe(closePostgresPool);
    expect(deps.registry.list()).toEqual(expect.arrayContaining(["fal"]));
  });

  it("polls provider jobs and dispatches outbox per configured tenant", async () => {
    const deps = dependencies();
    const result = await runEnterpriseAiWorkerIteration({
      enabled: true,
      intervalMs: 1_000,
      jobLimit: 10,
      outboxLimit: 20,
      pollProviderJobs: true,
      pollStaleSeconds: 60,
      staleProcessingSeconds: 300,
      tenantExternalKeys: ["tenant_northview"]
    }, deps);

    expect(deps.claimProviderJobs).toHaveBeenCalledWith({
      limit: 10,
      pollStaleSeconds: 60,
      tenantExternalKey: "tenant_northview"
    });
    expect(deps.completeJob).toHaveBeenCalledWith(
      "job_worker_001",
      expect.objectContaining({
        data: { mediaAssets: [] },
        externalRequestId: "fal_req_worker_001",
        status: "succeeded"
      }),
      "tenant_northview"
    );
    expect(deps.dispatchOutbox).toHaveBeenCalledWith(expect.objectContaining({
      dispatchEvent: dispatchAiOutboxEventToWebhook,
      limit: 20,
      staleProcessingSeconds: 300,
      tenantExternalKey: "tenant_northview"
    }));
    expect(result).toMatchObject({
      outbox: {
        claimed: 2,
        retrying: 1,
        sent: 1
      },
      providerPolling: {
        claimed: 1,
        completed: 1,
        failed: 0,
        pending: 0,
        pollErrors: 0
      },
      tenants: 1
    });
  });

  it("skips outbox dispatch without a configured destination but still polls providers", async () => {
    const deps = dependencies({
      hasOutboxDestination: vi.fn(() => false)
    });
    const result = await runEnterpriseAiWorkerIteration({
      enabled: true,
      intervalMs: 1_000,
      jobLimit: 10,
      outboxLimit: 20,
      pollProviderJobs: true,
      pollStaleSeconds: 60,
      staleProcessingSeconds: 300,
      tenantExternalKeys: ["tenant_northview"]
    }, deps);

    expect(deps.dispatchOutbox).not.toHaveBeenCalled();
    expect(result.outbox.skippedTenants).toEqual(["tenant_northview"]);
    expect(result.providerPolling.completed).toBe(1);
  });

  it("fails closed before dispatching outbox when the signing secret is missing", async () => {
    const deps = dependencies({
      assertOutboxDeliveryReady: vi.fn(() => {
        throw new Error("Enterprise AI outbox webhook signing secret is not configured.");
      }),
      hasOutboxDestination: vi.fn(() => true)
    });

    await expect(runEnterpriseAiWorkerIteration({
      enabled: true,
      intervalMs: 1_000,
      jobLimit: 10,
      outboxLimit: 20,
      pollProviderJobs: true,
      pollStaleSeconds: 60,
      staleProcessingSeconds: 300,
      tenantExternalKeys: ["tenant_northview"]
    }, deps)).rejects.toThrow("Enterprise AI outbox webhook signing secret is not configured.");

    expect(deps.dispatchOutbox).not.toHaveBeenCalled();
    expect(deps.claimProviderJobs).toHaveBeenCalled();
  });

  it("marks failed provider terminal states without blocking outbox dispatch", async () => {
    const deps = dependencies({
      registry: {
        get: vi.fn(() => ({
          providerKey: "fal",
          result: vi.fn(),
          status: vi.fn(async () => ({
            externalRequestId: "fal_req_worker_001",
            providerKey: "fal",
            raw: { state: "FAILED" },
            status: "failed"
          })),
          submit: vi.fn()
        })),
        getDefaultProvider: vi.fn(),
        list: vi.fn((): AiProviderKey[] => ["fal"])
      } as unknown as EnterpriseAiWorkerDependencies["registry"]
    });
    const result = await runEnterpriseAiWorkerIteration({
      enabled: true,
      intervalMs: 1_000,
      jobLimit: 10,
      outboxLimit: 20,
      pollProviderJobs: true,
      pollStaleSeconds: 60,
      staleProcessingSeconds: 300,
      tenantExternalKeys: ["tenant_northview"]
    }, deps);

    expect(deps.failJob).toHaveBeenCalledWith(
      "job_worker_001",
      expect.any(Error),
      expect.objectContaining({
        providerWorkerStatus: expect.objectContaining({
          status: "failed"
        })
      }),
      "tenant_northview"
    );
    expect(deps.dispatchOutbox).toHaveBeenCalled();
    expect(result.providerPolling.failed).toBe(1);
  });
});

describe("enterprise AI worker lifecycle", () => {
  it("runs once and closes dependencies", async () => {
    const deps = dependencies();

    await runEnterpriseAiWorker({
      config: {
        enabled: true,
        intervalMs: 1_000,
        jobLimit: 1,
        outboxLimit: 1,
        pollProviderJobs: false,
        pollStaleSeconds: 60,
        staleProcessingSeconds: 300,
        tenantExternalKeys: ["tenant_northview"]
      },
      dependencies: deps,
      once: true
    });

    expect(deps.dispatchOutbox).toHaveBeenCalledTimes(1);
    expect(deps.close).toHaveBeenCalledTimes(1);
  });

  it("registers SIGTERM and SIGINT abort handlers", () => {
    const abortController = new AbortController();
    const listeners = new Map<string, (...args: unknown[]) => void>();
    const processTarget = {
      once: ((
        signal: string,
        listener: (...args: unknown[]) => void
      ) => {
        listeners.set(signal, listener);
        return process;
      }) as NodeJS.Process["once"]
    };

    registerEnterpriseAiWorkerSignals({
      abortController,
      processTarget
    });

    listeners.get("SIGTERM")?.("SIGTERM");

    expect(abortController.signal.aborted).toBe(true);
    expect(listeners.has("SIGINT")).toBe(true);
  });
});
