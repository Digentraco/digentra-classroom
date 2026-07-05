import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAiOutboxDispatchResultWriteRoutes,
  type WorkerAiOutboxDispatchResultWriteAuthorizationError,
  type WorkerAiOutboxDispatchResultWriteRoutesConfig,
  type WorkerAiOutboxDispatchResultWriteRoutesContext
} from "./aiOutboxDispatchResultWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestDispatchResultInput = {
  errorMessage?: string;
  outcome: "sent" | "retrying" | "failed";
  retryAfterSeconds: number;
};

type TestEnterpriseOutboxEvent = {
  attempts: number;
  eventType: string;
  id: string;
  status: "sent" | "pending" | "failed";
  tenantId: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerAiOutboxDispatchResultWriteAuthorizationError["status"];

  constructor(status: WorkerAiOutboxDispatchResultWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/ai/outbox-events/:id/dispatch-result";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-07T11:25:00.000Z");

function dispatchResultConfig(
  overrides: Partial<WorkerAiOutboxDispatchResultWriteRoutesConfig> = {}
): WorkerAiOutboxDispatchResultWriteRoutesConfig {
  return {
    aiOutboxDispatchResultWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function dispatchResultInput(
  overrides: Partial<TestDispatchResultInput> = {}
): TestDispatchResultInput {
  return {
    outcome: "sent",
    retryAfterSeconds: 60,
    ...overrides
  };
}

function outboxEvent(
  overrides: Partial<TestEnterpriseOutboxEvent> = {}
): TestEnterpriseOutboxEvent {
  return {
    attempts: 1,
    eventType: "ai.generation.queued",
    id: "outbox_ai_generation_queued_001",
    status: "sent",
    tenantId: "tenant_northview",
    ...overrides
  };
}

function dispatchResultRequest(headers: Record<string, string> = {}) {
  return new Request(
    "https://api.digentra.example/api/enterprise/ai/outbox-events/outbox_ai_generation_queued_001/dispatch-result",
    {
      body: JSON.stringify(dispatchResultInput()),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview",
        ...headers
      },
      method: "POST"
    }
  );
}

function createRouteHarness(input: {
  config?: WorkerAiOutboxDispatchResultWriteRoutesConfig;
  env?: WorkerAiOutboxDispatchResultWriteRoutesContext<
    WorkerAiOutboxDispatchResultWriteRoutesConfig
  >["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAiOutboxDispatchResultWriteRoutesContext<
        WorkerAiOutboxDispatchResultWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? dispatchResultConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "outbox_ai_generation_queued_001"
  };
  const request = input.request ?? dispatchResultRequest();

  function getContextValue(key: "config"): WorkerAiOutboxDispatchResultWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAiOutboxDispatchResultWriteRoutesConfig | string {
    return key === "config" ? config : "req_ai_outbox_dispatch_result_routes";
  }

  const context: WorkerAiOutboxDispatchResultWriteRoutesContext<
    WorkerAiOutboxDispatchResultWriteRoutesConfig
  > = {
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
          c: WorkerAiOutboxDispatchResultWriteRoutesContext<
            WorkerAiOutboxDispatchResultWriteRoutesConfig
          >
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
  overrides: Partial<Parameters<typeof registerWorkerAiOutboxDispatchResultWriteRoutes<
    WorkerAiOutboxDispatchResultWriteRoutesConfig,
    TestDependencies,
    TestDispatchResultInput,
    TestEnterpriseOutboxEvent
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAiOutboxDispatchResultWriteRoutes<
    WorkerAiOutboxDispatchResultWriteRoutesConfig,
    TestDependencies,
    TestDispatchResultInput,
    TestEnterpriseOutboxEvent
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => dispatchResultInput()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value?.trim() ?? ""),
    recordDispatchResult: vi.fn(async () => outboxEvent()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAiOutboxDispatchResultWriteRoutes<
    WorkerAiOutboxDispatchResultWriteRoutesConfig,
    TestDependencies,
    TestDispatchResultInput,
    TestEnterpriseOutboxEvent
  >(harness.app, options);

  return options;
}

describe("Worker AI outbox dispatch-result write route", () => {
  it("fails closed when dispatch-result writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const pathParam = vi.fn();
    const recordDispatchResult = vi.fn();
    const harness = createRouteHarness({
      config: dispatchResultConfig({
        aiOutboxDispatchResultWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      pathParam,
      recordDispatchResult
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_outbox_dispatch_result_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(pathParam).not.toHaveBeenCalled();
    expect(recordDispatchResult).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing dispatch-result bodies", async () => {
    const inputFromRequest = vi.fn();
    const pathParam = vi.fn();
    const recordDispatchResult = vi.fn();
    const harness = createRouteHarness({
      config: dispatchResultConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      pathParam,
      recordDispatchResult
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(pathParam).not.toHaveBeenCalled();
    expect(recordDispatchResult).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing dispatch-result bodies", async () => {
    const inputFromRequest = vi.fn();
    const pathParam = vi.fn();
    const recordDispatchResult = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      pathParam,
      recordDispatchResult
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(pathParam).not.toHaveBeenCalled();
    expect(recordDispatchResult).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing dispatch-result bodies", async () => {
    const inputFromRequest = vi.fn();
    const pathParam = vi.fn();
    const recordDispatchResult = vi.fn();
    const harness = createRouteHarness({
      request: dispatchResultRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      pathParam,
      recordDispatchResult
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(pathParam).not.toHaveBeenCalled();
    expect(recordDispatchResult).not.toHaveBeenCalled();
  });

  it("records dispatch results through the delegated PostgreSQL command", async () => {
    const resultInput = dispatchResultInput({ outcome: "sent" });
    const dispatchedEvent = outboxEvent({ status: "sent" });
    const inputFromRequest = vi.fn(async () => resultInput);
    const pathParam = vi.fn((value: string | undefined) => `${value ?? ""}`.trim());
    const recordDispatchResult = vi.fn(async () => dispatchedEvent);
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      pathParam,
      recordDispatchResult
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(202);
    expect(body).toEqual({
      outboxEvent: dispatchedEvent,
      success: true
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(pathParam).toHaveBeenCalledWith("outbox_ai_generation_queued_001");
    expect(recordDispatchResult).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: dispatchResultConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      eventId: "outbox_ai_generation_queued_001",
      now: fixedNow,
      request: harness.context.req.raw,
      result: resultInput,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated dispatch-result authorization errors", async () => {
    const recordDispatchResult = vi.fn(async () => {
      throw new TestRouteError(404, "ai_outbox_event_not_claimable");
    });
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      recordDispatchResult
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(404);
    expect(body).toEqual({
      error: "ai_outbox_event_not_claimable",
      success: false
    });
  });

  it("redacts unexpected dispatch-result persistence failures", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      recordDispatchResult: vi.fn(async () => {
        throw new Error("postgres://secret.internal leaked");
      })
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "ai_outbox_dispatch_result_unavailable",
        requestId: "req_ai_outbox_dispatch_result_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(errorSpy).toHaveBeenCalledWith(
        JSON.stringify({
          error: "ai_outbox_dispatch_result_write_model_failed",
          errorType: "Error",
          requestId: "req_ai_outbox_dispatch_result_routes",
          service: serviceName
        })
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
