import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAiConfigReadRoutes,
  type WorkerAiConfigReadAuthorizationError,
  type WorkerAiConfigReadRoutesConfig,
  type WorkerAiConfigReadRoutesContext
} from "./aiConfigReadRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T17:00:00.000Z");

function aiConfigReadConfig(
  overrides: Partial<WorkerAiConfigReadRoutesConfig> = {}
): WorkerAiConfigReadRoutesConfig {
  return {
    aiBudgetReadModelEnabled: true,
    aiModelConfigsReadModelEnabled: true,
    aiProviderCredentialsReadModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerAiConfigReadRoutesConfig;
  env?: WorkerAiConfigReadRoutesContext<WorkerAiConfigReadRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAiConfigReadRoutesContext<WorkerAiConfigReadRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? aiConfigReadConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/ai/provider-credentials", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerAiConfigReadRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAiConfigReadRoutesConfig | string {
    return key === "config" ? config : "req_ai_config_read_routes";
  }

  const context: WorkerAiConfigReadRoutesContext<WorkerAiConfigReadRoutesConfig> = {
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
          c: WorkerAiConfigReadRoutesContext<WorkerAiConfigReadRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerAiConfigReadRoutes<
    WorkerAiConfigReadRoutesConfig,
    TestDependencies,
    string,
    string
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAiConfigReadRoutes<
    WorkerAiConfigReadRoutesConfig,
    TestDependencies,
    string,
    string
  >>[1] = {
    dependencies,
    isAuthorizationError: () => undefined,
    modalityFromQuery: vi.fn((value) => value ?? undefined),
    now: () => fixedNow,
    providerKeyFromQuery: vi.fn((value) => value ?? undefined),
    readAiBudget: vi.fn(async () => ({ monthlyLimitCents: 1000 })),
    readAiModelConfigs: vi.fn(async () => [{ id: "model_config_001" }]),
    readAiProviderCredentials: vi.fn(async () => [{ providerKey: "google" }]),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAiConfigReadRoutes<
    WorkerAiConfigReadRoutesConfig,
    TestDependencies,
    string,
    string
  >(harness.app, options);

  return options;
}

describe("Worker AI config read routes", () => {
  it("fails closed when provider credential reads are disabled", async () => {
    const readAiProviderCredentials = vi.fn();
    const harness = createRouteHarness({
      config: aiConfigReadConfig({
        aiProviderCredentialsReadModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, { readAiProviderCredentials });

    const response = await harness.routes
      .get("/api/enterprise/ai/provider-credentials")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_provider_credentials_read_model_route_disabled",
      success: false
    });
    expect(readAiProviderCredentials).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before AI budget reads", async () => {
    const readAiBudget = vi.fn();
    const harness = createRouteHarness({
      env: {},
      request: new Request("https://api.digentra.example/api/enterprise/ai/budget", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    registerHarnessRoutes(harness, { readAiBudget });

    const response = await harness.routes.get("/api/enterprise/ai/budget")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(readAiBudget).not.toHaveBeenCalled();
  });

  it("requires explicit tenant headers before model config reads", async () => {
    const readAiModelConfigs = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/ai/model-configs")
    });
    registerHarnessRoutes(harness, { readAiModelConfigs });

    const response = await harness.routes
      .get("/api/enterprise/ai/model-configs")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(readAiModelConfigs).not.toHaveBeenCalled();
  });

  it("returns AI budget summaries from the delegated reader", async () => {
    const readAiBudget = vi.fn(async () => ({ monthlyLimitCents: 2000 }));
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/ai/budget", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    const options = registerHarnessRoutes(harness, { readAiBudget });

    const response = await harness.routes.get("/api/enterprise/ai/budget")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      budget: {
        monthlyLimitCents: 2000
      },
      success: true
    });
    expect(readAiBudget).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: aiConfigReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("passes model-config query filters through the existing parser dependencies", async () => {
    const modalityFromQuery = vi.fn(() => "text");
    const providerKeyFromQuery = vi.fn(() => "google");
    const readAiModelConfigs = vi.fn(async () => [{ id: "model_config_google_text" }]);
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/ai/model-configs?providerKey=google&modality=text",
        {
          headers: {
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      )
    });
    const options = registerHarnessRoutes(harness, {
      modalityFromQuery,
      providerKeyFromQuery,
      readAiModelConfigs
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/model-configs")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      modelConfigs: [{ id: "model_config_google_text" }],
      success: true
    });
    expect(providerKeyFromQuery).toHaveBeenCalledWith("google");
    expect(modalityFromQuery).toHaveBeenCalledWith("text");
    expect(readAiModelConfigs).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: aiConfigReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      modality: "text",
      now: fixedNow,
      providerKey: "google",
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerAiConfigReadAuthorizationError = {
      code: "enterprise_permission_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      readAiProviderCredentials: vi.fn(async () => {
        throw new Error("simulated credential read failure");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/provider-credentials")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated credential read failure");
  });
});
