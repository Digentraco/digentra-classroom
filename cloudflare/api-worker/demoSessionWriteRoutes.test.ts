import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerDemoSessionWriteRoutes,
  type WorkerDemoSessionWriteAuthorizationError,
  type WorkerDemoSessionWriteRoutesConfig,
  type WorkerDemoSessionWriteRoutesContext
} from "./demoSessionWriteRoutes";

type TestDemoSessionInput = {
  deviceName: string;
  userId: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerDemoSessionWriteAuthorizationError["status"];

  constructor(status: WorkerDemoSessionWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";

function demoSessionWriteConfig(
  overrides: Partial<WorkerDemoSessionWriteRoutesConfig> = {}
): WorkerDemoSessionWriteRoutesConfig {
  return {
    demoSessionWriteModelEnabled: true,
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function demoSessionInput(): TestDemoSessionInput {
  return {
    deviceName: "Managed MacBook",
    userId: "user_teacher"
  };
}

function demoSessionRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/auth/demo-session", {
    body: JSON.stringify(demoSessionInput()),
    headers: {
      "Content-Type": "application/json",
      ...headers
    },
    method: "POST"
  });
}

function createRouteHarness(input: {
  config?: WorkerDemoSessionWriteRoutesConfig;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerDemoSessionWriteRoutesContext<WorkerDemoSessionWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? demoSessionWriteConfig();
  const request = input.request ?? demoSessionRequest();

  function getContextValue(key: "config"): WorkerDemoSessionWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerDemoSessionWriteRoutesConfig | string {
    return key === "config" ? config : "req_demo_session_routes";
  }

  const context: WorkerDemoSessionWriteRoutesContext<WorkerDemoSessionWriteRoutesConfig> = {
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
          c: WorkerDemoSessionWriteRoutesContext<WorkerDemoSessionWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerDemoSessionWriteRoutes<
    WorkerDemoSessionWriteRoutesConfig,
    TestDemoSessionInput
  >>[1]> = {}
) {
  const defaults: Parameters<typeof registerWorkerDemoSessionWriteRoutes<
    WorkerDemoSessionWriteRoutesConfig,
    TestDemoSessionInput
  >>[1] = {
    inputFromRequest: vi.fn(async () => demoSessionInput()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerDemoSessionWriteRoutes<
    WorkerDemoSessionWriteRoutesConfig,
    TestDemoSessionInput
  >(harness.app, options);

  return options;
}

describe("Worker demo-session write route", () => {
  it("fails closed when demo-session writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const harness = createRouteHarness({
      config: demoSessionWriteConfig({
        demoSessionWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/auth/demo-session")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_demo_session_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing demo-session bodies", async () => {
    const inputFromRequest = vi.fn();
    const harness = createRouteHarness({
      config: demoSessionWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/auth/demo-session")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
  });

  it("validates demo-session bodies but keeps minting hard-blocked", async () => {
    const inputFromRequest = vi.fn(async () => demoSessionInput());
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/auth/demo-session")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "demo_session_creation_disabled",
      success: false
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
  });

  it("does not require tenant headers or Hyperdrive binding for the closure path", async () => {
    const inputFromRequest = vi.fn(async () => demoSessionInput());
    const harness = createRouteHarness({
      request: demoSessionRequest()
    });
    registerHarnessRoutes(harness, {
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/auth/demo-session")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "demo_session_creation_disabled",
      success: false
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
  });

  it("preserves demo-session authorization failures from request validation", async () => {
    const inputFromRequest = vi.fn(async () => {
      throw new TestRouteError(400, "invalid_request_body");
    });
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/auth/demo-session")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
  });

  it("redacts unexpected demo-session failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const inputFromRequest = vi.fn(async () => {
      throw new Error("postgres://hyperdrive.internal/digentra_classroom");
    });
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      inputFromRequest
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/auth/demo-session")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "demo_session_unavailable",
        requestId: "req_demo_session_routes",
        success: false
      });
      expect(consoleError).toHaveBeenCalledTimes(1);
      expect(consoleError.mock.calls[0]?.[0]).toContain("demo_session_write_model_failed");
      expect(consoleError.mock.calls[0]?.[0]).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
