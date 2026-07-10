import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerWorkspaceModeWriteRoutes,
  type WorkerWorkspaceModeWriteAuthorizationError,
  type WorkerWorkspaceModeWriteRoutesConfig,
  type WorkerWorkspaceModeWriteRoutesContext
} from "./workspaceModeWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestWorkspaceModeInput = {
  mode: "teacher" | "student" | "school" | "creator";
};

type TestWorkspaceModeResult = {
  mode: TestWorkspaceModeInput["mode"];
  previousMode?: TestWorkspaceModeInput["mode"];
  tenantId: string;
  userId: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerWorkspaceModeWriteAuthorizationError["status"];

  constructor(status: WorkerWorkspaceModeWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T20:15:00.000Z");

function workspaceModeWriteConfig(
  overrides: Partial<WorkerWorkspaceModeWriteRoutesConfig> = {}
): WorkerWorkspaceModeWriteRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    workspaceModeWriteModelEnabled: true,
    ...overrides
  };
}

function workspaceModeInput(): TestWorkspaceModeInput {
  return {
    mode: "school"
  };
}

function workspaceModeResult(): TestWorkspaceModeResult {
  return {
    mode: "school",
    previousMode: "teacher",
    tenantId: "tenant_northview",
    userId: "user_admin"
  };
}

function createRouteHarness(input: {
  config?: WorkerWorkspaceModeWriteRoutesConfig;
  env?: WorkerWorkspaceModeWriteRoutesContext<WorkerWorkspaceModeWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerWorkspaceModeWriteRoutesContext<WorkerWorkspaceModeWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? workspaceModeWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/workspace-mode", {
      body: JSON.stringify(workspaceModeInput()),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "POST"
    });

  function getContextValue(key: "config"): WorkerWorkspaceModeWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerWorkspaceModeWriteRoutesConfig | string {
    return key === "config" ? config : "req_workspace_mode_routes";
  }

  const context: WorkerWorkspaceModeWriteRoutesContext<WorkerWorkspaceModeWriteRoutesConfig> = {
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
          c: WorkerWorkspaceModeWriteRoutesContext<WorkerWorkspaceModeWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerWorkspaceModeWriteRoutes<
    WorkerWorkspaceModeWriteRoutesConfig,
    TestDependencies,
    TestWorkspaceModeInput,
    TestWorkspaceModeResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerWorkspaceModeWriteRoutes<
    WorkerWorkspaceModeWriteRoutesConfig,
    TestDependencies,
    TestWorkspaceModeInput,
    TestWorkspaceModeResult
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => workspaceModeInput()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    updateWorkspaceMode: vi.fn(async () => workspaceModeResult())
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerWorkspaceModeWriteRoutes<
    WorkerWorkspaceModeWriteRoutesConfig,
    TestDependencies,
    TestWorkspaceModeInput,
    TestWorkspaceModeResult
  >(harness.app, options);

  return options;
}

describe("Worker workspace mode write route", () => {
  it("fails closed when workspace mode writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const updateWorkspaceMode = vi.fn();
    const harness = createRouteHarness({
      config: workspaceModeWriteConfig({
        workspaceModeWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateWorkspaceMode
    });

    const response = await harness.routes.get("/api/enterprise/workspace-mode")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_workspace_mode_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateWorkspaceMode).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing workspace mode bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateWorkspaceMode = vi.fn();
    const harness = createRouteHarness({
      config: workspaceModeWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateWorkspaceMode
    });

    const response = await harness.routes.get("/api/enterprise/workspace-mode")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateWorkspaceMode).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing workspace mode bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateWorkspaceMode = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateWorkspaceMode
    });

    const response = await harness.routes.get("/api/enterprise/workspace-mode")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateWorkspaceMode).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing workspace mode bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateWorkspaceMode = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/workspace-mode", {
        body: JSON.stringify(workspaceModeInput()),
        headers: {
          "Content-Type": "application/json"
        },
        method: "POST"
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateWorkspaceMode
    });

    const response = await harness.routes.get("/api/enterprise/workspace-mode")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateWorkspaceMode).not.toHaveBeenCalled();
  });

  it("updates workspace mode through the delegated write model", async () => {
    const requestBody = workspaceModeInput();
    const updateResult = workspaceModeResult();
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest: vi.fn(async () => requestBody),
      updateWorkspaceMode: vi.fn(async () => updateResult)
    });

    const response = await harness.routes.get("/api/enterprise/workspace-mode")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: updateResult,
      success: true
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.updateWorkspaceMode).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: workspaceModeWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_workspace_mode_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      updateWorkspaceMode: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_denied");
      })
    });

    const response = await harness.routes.get("/api/enterprise/workspace-mode")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
  });

  it("redacts unexpected failures from responses", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      updateWorkspaceMode: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/workspace-mode")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "workspace_mode_unavailable",
        requestId: "req_workspace_mode_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("password");
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "workspace_mode_write_model_failed",
          errorType: "Error",
          requestId: "req_workspace_mode_routes",
          service: serviceName
        })
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
