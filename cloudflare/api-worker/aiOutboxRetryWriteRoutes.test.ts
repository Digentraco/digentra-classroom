import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAiOutboxRetryWriteRoutes,
  type WorkerAiOutboxRetryWriteAuthorizationError,
  type WorkerAiOutboxRetryWriteRoutesConfig,
  type WorkerAiOutboxRetryWriteRoutesContext
} from "./aiOutboxRetryWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestEnterpriseOutboxEvent = {
  attempts: number;
  eventType: string;
  id: string;
  status: "pending";
  tenantId: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerAiOutboxRetryWriteAuthorizationError["status"];

  constructor(status: WorkerAiOutboxRetryWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T10:15:00.000Z");

function aiOutboxRetryWriteConfig(
  overrides: Partial<WorkerAiOutboxRetryWriteRoutesConfig> = {}
): WorkerAiOutboxRetryWriteRoutesConfig {
  return {
    aiOutboxRetryWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function outboxEvent(): TestEnterpriseOutboxEvent {
  return {
    attempts: 1,
    eventType: "ai.generation.queued",
    id: "outbox_ai_generation_queued_001",
    status: "pending",
    tenantId: "tenant_northview"
  };
}

function aiOutboxRetryRequest(headers: Record<string, string> = {}) {
  return new Request(
    "https://api.digentra.example/api/enterprise/ai/outbox-events/outbox_ai_generation_queued_001/retry",
    {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview",
        ...headers
      },
      method: "POST"
    }
  );
}

function createRouteHarness(input: {
  config?: WorkerAiOutboxRetryWriteRoutesConfig;
  env?: WorkerAiOutboxRetryWriteRoutesContext<WorkerAiOutboxRetryWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAiOutboxRetryWriteRoutesContext<WorkerAiOutboxRetryWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? aiOutboxRetryWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "outbox_ai_generation_queued_001"
  };
  const request = input.request ?? aiOutboxRetryRequest();

  function getContextValue(key: "config"): WorkerAiOutboxRetryWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAiOutboxRetryWriteRoutesConfig | string {
    return key === "config" ? config : "req_ai_outbox_retry_routes";
  }

  const context: WorkerAiOutboxRetryWriteRoutesContext<WorkerAiOutboxRetryWriteRoutesConfig> = {
    env,
    req: {
      raw: request,
      param(name) {
        return params[name];
      }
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
          c: WorkerAiOutboxRetryWriteRoutesContext<WorkerAiOutboxRetryWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    routes
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerAiOutboxRetryWriteRoutes<
    WorkerAiOutboxRetryWriteRoutesConfig,
    TestDependencies,
    TestEnterpriseOutboxEvent
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAiOutboxRetryWriteRoutes<
    WorkerAiOutboxRetryWriteRoutesConfig,
    TestDependencies,
    TestEnterpriseOutboxEvent
  >>[1] = {
    dependencies,
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value?.trim() ?? ""),
    retryOutboxEvent: vi.fn(async () => outboxEvent()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAiOutboxRetryWriteRoutes<
    WorkerAiOutboxRetryWriteRoutesConfig,
    TestDependencies,
    TestEnterpriseOutboxEvent
  >(harness.app, options);

  return options;
}

describe("Worker AI outbox retry write route", () => {
  it("fails closed when AI outbox retry writes are disabled", async () => {
    const retryOutboxEvent = vi.fn();
    const pathParam = vi.fn();
    const harness = createRouteHarness({
      config: aiOutboxRetryWriteConfig({
        aiOutboxRetryWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      pathParam,
      retryOutboxEvent
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/outbox-events/:id/retry")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_outbox_retry_write_model_route_disabled",
      success: false
    });
    expect(pathParam).not.toHaveBeenCalled();
    expect(retryOutboxEvent).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before retrying AI outbox events", async () => {
    const retryOutboxEvent = vi.fn();
    const pathParam = vi.fn();
    const harness = createRouteHarness({
      config: aiOutboxRetryWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      pathParam,
      retryOutboxEvent
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/outbox-events/:id/retry")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(pathParam).not.toHaveBeenCalled();
    expect(retryOutboxEvent).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before retrying AI outbox events", async () => {
    const retryOutboxEvent = vi.fn();
    const pathParam = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      pathParam,
      retryOutboxEvent
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/outbox-events/:id/retry")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(pathParam).not.toHaveBeenCalled();
    expect(retryOutboxEvent).not.toHaveBeenCalled();
  });

  it("requires a tenant header before retrying AI outbox events", async () => {
    const retryOutboxEvent = vi.fn();
    const pathParam = vi.fn();
    const harness = createRouteHarness({
      request: aiOutboxRetryRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      pathParam,
      retryOutboxEvent
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/outbox-events/:id/retry")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(pathParam).not.toHaveBeenCalled();
    expect(retryOutboxEvent).not.toHaveBeenCalled();
  });

  it("delegates AI outbox retry requests with path and production session config", async () => {
    const retryOutboxEvent = vi.fn(async () => outboxEvent());
    const pathParam = vi.fn((value: string | undefined) => `${value ?? ""}`.trim());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      pathParam,
      retryOutboxEvent
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/outbox-events/:id/retry")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      outboxEvent: outboxEvent(),
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith("outbox_ai_generation_queued_001");
    expect(retryOutboxEvent).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: aiOutboxRetryWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      eventId: "outbox_ai_generation_queued_001",
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves AI outbox retry authorization failures", async () => {
    const retryOutboxEvent = vi.fn(async () => {
      throw new TestRouteError(404, "ai_outbox_event_not_retryable");
    });
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      retryOutboxEvent
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/outbox-events/:id/retry")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(404);
    expect(body).toEqual({
      error: "ai_outbox_event_not_retryable",
      success: false
    });
  });

  it("preserves invalid path parameter failures before retrying AI outbox events", async () => {
    const retryOutboxEvent = vi.fn();
    const pathParam = vi.fn(() => {
      throw new TestRouteError(400, "invalid_path_parameter");
    });
    const harness = createRouteHarness({
      params: {
        id: "bad,event"
      }
    });
    registerHarnessRoutes(harness, {
      pathParam,
      retryOutboxEvent
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/outbox-events/:id/retry")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(retryOutboxEvent).not.toHaveBeenCalled();
  });

  it("redacts unexpected AI outbox retry failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const retryOutboxEvent = vi.fn(async () => {
      throw new Error("postgres://hyperdrive.internal/digentra_classroom");
    });
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      retryOutboxEvent
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/ai/outbox-events/:id/retry")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "ai_outbox_retry_unavailable",
        requestId: "req_ai_outbox_retry_routes",
        success: false
      });
      expect(consoleError).toHaveBeenCalledTimes(1);
      expect(consoleError.mock.calls[0]?.[0]).toContain("ai_outbox_retry_write_model_failed");
      expect(consoleError.mock.calls[0]?.[0]).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
