import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAiOutboxReadRoutes,
  type WorkerAiOutboxReadAuthorizationError,
  type WorkerAiOutboxReadRoutesConfig,
  type WorkerAiOutboxReadRoutesContext
} from "./aiOutboxReadRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T19:45:00.000Z");

function aiOutboxReadConfig(
  overrides: Partial<WorkerAiOutboxReadRoutesConfig> = {}
): WorkerAiOutboxReadRoutesConfig {
  return {
    aiOutboxEventsReadModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerAiOutboxReadRoutesConfig;
  env?: WorkerAiOutboxReadRoutesContext<WorkerAiOutboxReadRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAiOutboxReadRoutesContext<WorkerAiOutboxReadRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? aiOutboxReadConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/ai/outbox-events?status=pending", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerAiOutboxReadRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAiOutboxReadRoutesConfig | string {
    return key === "config" ? config : "req_ai_outbox_read_routes";
  }

  const context: WorkerAiOutboxReadRoutesContext<WorkerAiOutboxReadRoutesConfig> = {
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
      get(
        path: string,
        handler: (
          c: WorkerAiOutboxReadRoutesContext<WorkerAiOutboxReadRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerAiOutboxReadRoutes<
    WorkerAiOutboxReadRoutesConfig,
    TestDependencies
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAiOutboxReadRoutes<
    WorkerAiOutboxReadRoutesConfig,
    TestDependencies
  >>[1] = {
    dependencies,
    filtersFromRequest: vi.fn(() => ({ status: "pending" })),
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    readAiOutboxEvents: vi.fn(async () => [{ id: "outbox_event_001" }]),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAiOutboxReadRoutes<
    WorkerAiOutboxReadRoutesConfig,
    TestDependencies
  >(harness.app, options);

  return options;
}

describe("Worker AI outbox read routes", () => {
  it("fails closed when outbox event reads are disabled", async () => {
    const readAiOutboxEvents = vi.fn();
    const harness = createRouteHarness({
      config: aiOutboxReadConfig({
        aiOutboxEventsReadModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, { readAiOutboxEvents });

    const response = await harness.routes.get("/api/enterprise/ai/outbox-events")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_outbox_events_read_model_route_disabled",
      success: false
    });
    expect(readAiOutboxEvents).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before outbox event reads", async () => {
    const readAiOutboxEvents = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, { readAiOutboxEvents });

    const response = await harness.routes.get("/api/enterprise/ai/outbox-events")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(readAiOutboxEvents).not.toHaveBeenCalled();
  });

  it("passes parsed filters to the delegated reader", async () => {
    const filters = {
      provider: "fal",
      status: "pending"
    };
    const filtersFromRequest = vi.fn(() => filters);
    const readAiOutboxEvents = vi.fn(async () => [{ id: "outbox_event_002" }]);
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/ai/outbox-events?status=pending&provider=fal",
        {
          headers: {
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      )
    });
    const options = registerHarnessRoutes(harness, {
      filtersFromRequest,
      readAiOutboxEvents
    });

    const response = await harness.routes.get("/api/enterprise/ai/outbox-events")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      outboxEvents: [{ id: "outbox_event_002" }],
      success: true
    });
    expect(filtersFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(readAiOutboxEvents).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: aiOutboxReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      filters,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerAiOutboxReadAuthorizationError = {
      code: "enterprise_session_required",
      status: 401
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      readAiOutboxEvents: vi.fn(async () => {
        throw new Error("simulated outbox failure");
      })
    });

    const response = await harness.routes.get("/api/enterprise/ai/outbox-events")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated outbox failure");
  });
});
