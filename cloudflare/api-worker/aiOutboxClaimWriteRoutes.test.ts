import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAiOutboxClaimWriteRoutes,
  type WorkerAiOutboxClaimWriteAuthorizationError,
  type WorkerAiOutboxClaimWriteRoutesConfig,
  type WorkerAiOutboxClaimWriteRoutesContext
} from "./aiOutboxClaimWriteRoutes";
import type {
  AiOutboxDispatchQueueMessage,
  QueueBindingLike
} from "./aiOutboxQueue";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestAiOutboxClaimInput = {
  limit: number;
  staleProcessingSeconds: number;
};

type TestEnterpriseOutboxEvent = {
  aggregateType: string;
  attempts: number;
  availableAt: string;
  createdAt: string;
  eventType: string;
  id: string;
  lastAttemptedAt?: string;
  payload: Record<string, unknown>;
  status: "pending" | "processing" | "sent" | "failed";
  tenantId: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerAiOutboxClaimWriteAuthorizationError["status"];

  constructor(status: WorkerAiOutboxClaimWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T13:05:00.000Z");

function aiOutboxClaimWriteConfig(
  overrides: Partial<WorkerAiOutboxClaimWriteRoutesConfig> = {}
): WorkerAiOutboxClaimWriteRoutesConfig {
  return {
    aiOutboxClaimQueueEnqueueEnabled: false,
    aiOutboxClaimWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createQueueBinding(input: { failSendBatch?: boolean } = {}) {
  const queue: QueueBindingLike<AiOutboxDispatchQueueMessage> = {
    send: vi.fn(async () => undefined),
    sendBatch: vi.fn(async () => {
      if (input.failSendBatch) {
        throw new Error("queue-secret://must-not-leak");
      }

      return undefined;
    })
  };

  return queue;
}

function createRouteHarness(input: {
  config?: WorkerAiOutboxClaimWriteRoutesConfig;
  env?: WorkerAiOutboxClaimWriteRoutesContext<WorkerAiOutboxClaimWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAiOutboxClaimWriteRoutesContext<WorkerAiOutboxClaimWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? aiOutboxClaimWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
      body: JSON.stringify({
        limit: 2,
        staleProcessingSeconds: 60
      }),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "POST"
    });

  function getContextValue(key: "config"): WorkerAiOutboxClaimWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAiOutboxClaimWriteRoutesConfig | string {
    return key === "config" ? config : "req_ai_outbox_claim_routes";
  }

  const context: WorkerAiOutboxClaimWriteRoutesContext<WorkerAiOutboxClaimWriteRoutesConfig> = {
    env,
    req: {
      raw: request
    },
    get: getContextValue,
    json(body, status = 200) {
      return new Response(JSON.stringify(body), { status });
    }
  };

  return {
    app: {
      post(
        path: string,
        handler: (
          c: WorkerAiOutboxClaimWriteRoutesContext<WorkerAiOutboxClaimWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    routes
  };
}

function claimInput(): TestAiOutboxClaimInput {
  return {
    limit: 2,
    staleProcessingSeconds: 60
  };
}

function outboxEvent(): TestEnterpriseOutboxEvent {
  return {
    aggregateType: "ai_job",
    attempts: 2,
    availableAt: "2026-07-05T13:04:00.000Z",
    createdAt: "2026-07-05T13:00:00.000Z",
    eventType: "ai.generation.queued",
    id: "outbox_ai_generation_queued_001",
    lastAttemptedAt: "2026-07-05T13:04:30.000Z",
    payload: {
      jobId: "job_ai_generation_001",
      providerKey: "fal"
    },
    status: "processing",
    tenantId: "tenant_northview"
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerAiOutboxClaimWriteRoutes<
    WorkerAiOutboxClaimWriteRoutesConfig,
    TestDependencies,
    TestAiOutboxClaimInput,
    TestEnterpriseOutboxEvent
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAiOutboxClaimWriteRoutes<
    WorkerAiOutboxClaimWriteRoutesConfig,
    TestDependencies,
    TestAiOutboxClaimInput,
    TestEnterpriseOutboxEvent
  >>[1] = {
    claimOutboxEvents: vi.fn(async () => [outboxEvent()]),
    dependencies,
    enqueueDispatchQueueMessages: vi.fn(async () => 1),
    inputFromRequest: vi.fn(async () => claimInput()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAiOutboxClaimWriteRoutes<
    WorkerAiOutboxClaimWriteRoutesConfig,
    TestDependencies,
    TestAiOutboxClaimInput,
    TestEnterpriseOutboxEvent
  >(harness.app, options);

  return options;
}

describe("Worker AI outbox claim write route", () => {
  it("fails closed when claim writes are disabled", async () => {
    const claimOutboxEvents = vi.fn();
    const inputFromRequest = vi.fn();
    const harness = createRouteHarness({
      config: aiOutboxClaimWriteConfig({
        aiOutboxClaimWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      claimOutboxEvents,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/outbox-events/claim")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_outbox_claim_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(claimOutboxEvents).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing claim bodies", async () => {
    const claimOutboxEvents = vi.fn();
    const inputFromRequest = vi.fn();
    const harness = createRouteHarness({
      config: aiOutboxClaimWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      claimOutboxEvents,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/outbox-events/claim")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(claimOutboxEvents).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing claim bodies", async () => {
    const claimOutboxEvents = vi.fn();
    const inputFromRequest = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      claimOutboxEvents,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/outbox-events/claim")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(claimOutboxEvents).not.toHaveBeenCalled();
  });

  it("requires the Queue binding before parsing claim bodies when enqueue is enabled", async () => {
    const claimOutboxEvents = vi.fn();
    const inputFromRequest = vi.fn();
    const harness = createRouteHarness({
      config: aiOutboxClaimWriteConfig({
        aiOutboxClaimQueueEnqueueEnabled: true
      })
    });
    registerHarnessRoutes(harness, {
      claimOutboxEvents,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/outbox-events/claim")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_outbox_claim_queue_enqueue_binding_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(claimOutboxEvents).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing claim bodies", async () => {
    const claimOutboxEvents = vi.fn();
    const inputFromRequest = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
        body: JSON.stringify({
          limit: 2,
          staleProcessingSeconds: 60
        }),
        headers: {
          "Content-Type": "application/json"
        },
        method: "POST"
      })
    });
    registerHarnessRoutes(harness, {
      claimOutboxEvents,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/outbox-events/claim")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(claimOutboxEvents).not.toHaveBeenCalled();
  });

  it("delegates validated claim inputs to the PostgreSQL writer", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes
      .get("/api/enterprise/ai/outbox-events/claim")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(202);
    expect(body).toEqual({
      outboxEvents: [outboxEvent()],
      success: true
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.claimOutboxEvents).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      claim: claimInput(),
      config: harness.context.get("config"),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
    expect(options.enqueueDispatchQueueMessages).not.toHaveBeenCalled();
  });

  it("enqueues claimed events when queue enqueue is enabled", async () => {
    const queue = createQueueBinding();
    const harness = createRouteHarness({
      config: aiOutboxClaimWriteConfig({
        aiOutboxClaimQueueEnqueueEnabled: true
      }),
      env: {
        AI_OUTBOX_DISPATCH_QUEUE: queue,
        HYPERDRIVE: {
          connectionString: "postgres://hyperdrive.internal/digentra_classroom"
        }
      }
    });
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes
      .get("/api/enterprise/ai/outbox-events/claim")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(202);
    expect(body).toEqual({
      outboxEvents: [outboxEvent()],
      queuedDispatchMessages: 1,
      success: true
    });
    expect(options.enqueueDispatchQueueMessages).toHaveBeenCalledWith({
      outboxEvents: [outboxEvent()],
      queue
    });
  });

  it("preserves authorization errors from the claim parser and writer", async () => {
    const parserHarness = createRouteHarness();
    registerHarnessRoutes(parserHarness, {
      inputFromRequest: vi.fn(async () => {
        throw new TestRouteError(400, "invalid_request_body");
      })
    });

    const parserResponse = await parserHarness.routes
      .get("/api/enterprise/ai/outbox-events/claim")
      ?.(parserHarness.context);
    const parserBody = await parserResponse?.json();

    expect(parserResponse?.status).toBe(400);
    expect(parserBody).toEqual({
      error: "invalid_request_body",
      success: false
    });

    const writerHarness = createRouteHarness();
    registerHarnessRoutes(writerHarness, {
      claimOutboxEvents: vi.fn(async () => {
        throw new TestRouteError(429, "worker_rate_limit_exceeded");
      })
    });

    const writerResponse = await writerHarness.routes
      .get("/api/enterprise/ai/outbox-events/claim")
      ?.(writerHarness.context);
    const writerBody = await writerResponse?.json();

    expect(writerResponse?.status).toBe(429);
    expect(writerBody).toEqual({
      error: "worker_rate_limit_exceeded",
      success: false
    });
  });

  it("redacts unexpected claim writer failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      claimOutboxEvents: vi.fn(async () => {
        throw new Error("postgres://must-not-leak");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/ai/outbox-events/claim")
        ?.(harness.context);
      const body = await response?.json();
      const logged = consoleError.mock.calls.map((call) => String(call[0])).join("\n");

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "ai_outbox_claim_unavailable",
        requestId: "req_ai_outbox_claim_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(logged).toContain("ai_outbox_claim_write_model_failed");
      expect(logged).toContain("req_ai_outbox_claim_routes");
      expect(logged).not.toContain("postgres://must-not-leak");
    } finally {
      consoleError.mockRestore();
    }
  });

  it("redacts queue enqueue failures after a successful claim", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const queue = createQueueBinding({ failSendBatch: true });
    const harness = createRouteHarness({
      config: aiOutboxClaimWriteConfig({
        aiOutboxClaimQueueEnqueueEnabled: true
      }),
      env: {
        AI_OUTBOX_DISPATCH_QUEUE: queue,
        HYPERDRIVE: {
          connectionString: "postgres://hyperdrive.internal/digentra_classroom"
        }
      }
    });
    const options = registerHarnessRoutes(harness, {
      enqueueDispatchQueueMessages: vi.fn(async () => {
        throw new Error("queue-secret://must-not-leak");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/ai/outbox-events/claim")
        ?.(harness.context);
      const body = await response?.json();
      const logged = consoleError.mock.calls.map((call) => String(call[0])).join("\n");

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "ai_outbox_dispatch_queue_unavailable",
        requestId: "req_ai_outbox_claim_routes",
        success: false
      });
      expect(options.claimOutboxEvents).toHaveBeenCalledOnce();
      expect(options.enqueueDispatchQueueMessages).toHaveBeenCalledWith({
        outboxEvents: [outboxEvent()],
        queue
      });
      expect(logged).toContain("ai_outbox_claim_queue_enqueue_failed");
      expect(logged).toContain("req_ai_outbox_claim_routes");
      expect(logged).not.toContain("queue-secret://must-not-leak");
    } finally {
      consoleError.mockRestore();
    }
  });
});
