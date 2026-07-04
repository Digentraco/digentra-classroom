import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAiConfigWriteRoutes,
  type WorkerAiConfigWriteAuthorizationError,
  type WorkerAiConfigWriteRoutesConfig,
  type WorkerAiConfigWriteRoutesContext
} from "./aiConfigWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T20:00:00.000Z");

function aiConfigWriteConfig(
  overrides: Partial<WorkerAiConfigWriteRoutesConfig> = {}
): WorkerAiConfigWriteRoutesConfig {
  return {
    aiModelConfigsRollbackWriteModelEnabled: true,
    aiModelConfigsWriteModelEnabled: true,
    aiProviderCredentialsWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerAiConfigWriteRoutesConfig;
  env?: WorkerAiConfigWriteRoutesContext<WorkerAiConfigWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAiConfigWriteRoutesContext<WorkerAiConfigWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? aiConfigWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {};
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/ai/provider-credentials", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerAiConfigWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAiConfigWriteRoutesConfig | string {
    return key === "config" ? config : "req_ai_config_write_routes";
  }

  const context: WorkerAiConfigWriteRoutesContext<WorkerAiConfigWriteRoutesConfig> = {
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
          c: WorkerAiConfigWriteRoutesContext<WorkerAiConfigWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(`POST ${path}`, handler);
      },
      put(
        path: string,
        handler: (
          c: WorkerAiConfigWriteRoutesContext<WorkerAiConfigWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(`PUT ${path}`, handler);
      }
    },
    context,
    routes
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerAiConfigWriteRoutes<
    WorkerAiConfigWriteRoutesConfig,
    TestDependencies
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAiConfigWriteRoutes<
    WorkerAiConfigWriteRoutesConfig,
    TestDependencies
  >>[1] = {
    dependencies,
    isAuthorizationError: () => undefined,
    modelConfigFromRequest: vi.fn(async () => ({ provider: "google" })),
    now: () => fixedNow,
    pathParam: vi.fn((value) => value ?? ""),
    providerCredentialFromRequest: vi.fn(async () => ({ provider: "google" })),
    rollbackAiModelConfigPolicy: vi.fn(async () => ({ rollback: true })),
    rollbackFromRequest: vi.fn(async () => ({ rollbackReason: "Cost anomaly rollback." })),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    upsertAiModelConfig: vi.fn(async () => ({ id: "model_config_001" })),
    upsertAiProviderCredential: vi.fn(async () => ({ id: "credential_001" }))
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAiConfigWriteRoutes<
    WorkerAiConfigWriteRoutesConfig,
    TestDependencies
  >(harness.app, options);

  return options;
}

describe("Worker AI config write routes", () => {
  it("fails closed when provider credential writes are disabled", async () => {
    const upsertAiProviderCredential = vi.fn();
    const providerCredentialFromRequest = vi.fn();
    const harness = createRouteHarness({
      config: aiConfigWriteConfig({
        aiProviderCredentialsWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      providerCredentialFromRequest,
      upsertAiProviderCredential
    });

    const response = await harness.routes
      .get("PUT /api/enterprise/ai/provider-credentials")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_provider_credentials_write_model_route_disabled",
      success: false
    });
    expect(providerCredentialFromRequest).not.toHaveBeenCalled();
    expect(upsertAiProviderCredential).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before model config writes", async () => {
    const modelConfigFromRequest = vi.fn();
    const upsertAiModelConfig = vi.fn();
    const harness = createRouteHarness({
      env: {},
      request: new Request("https://api.digentra.example/api/enterprise/ai/model-configs", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    registerHarnessRoutes(harness, {
      modelConfigFromRequest,
      upsertAiModelConfig
    });

    const response = await harness.routes.get("PUT /api/enterprise/ai/model-configs")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(modelConfigFromRequest).not.toHaveBeenCalled();
    expect(upsertAiModelConfig).not.toHaveBeenCalled();
  });

  it("upserts provider credentials from the delegated parser and writer", async () => {
    const providerCredential = {
      provider: "google",
      secretRef: "kms://classroom-prod-ai-provider-credentials/google"
    };
    const providerCredentialFromRequest = vi.fn(async () => providerCredential);
    const upsertAiProviderCredential = vi.fn(async () => ({ id: "credential_google" }));
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      providerCredentialFromRequest,
      upsertAiProviderCredential
    });

    const response = await harness.routes
      .get("PUT /api/enterprise/ai/provider-credentials")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      providerCredential: {
        id: "credential_google"
      },
      success: true
    });
    expect(providerCredentialFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(upsertAiProviderCredential).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: aiConfigWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      providerCredential,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("upserts model configs from the delegated parser and writer", async () => {
    const modelConfig = {
      model: "gemini-2.5-pro",
      provider: "google"
    };
    const modelConfigFromRequest = vi.fn(async () => modelConfig);
    const upsertAiModelConfig = vi.fn(async () => ({ id: "model_config_google" }));
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/ai/model-configs", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    const options = registerHarnessRoutes(harness, {
      modelConfigFromRequest,
      upsertAiModelConfig
    });

    const response = await harness.routes.get("PUT /api/enterprise/ai/model-configs")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      modelConfig: {
        id: "model_config_google"
      },
      success: true
    });
    expect(modelConfigFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(upsertAiModelConfig).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: aiConfigWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      modelConfig,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("rolls back model config policies with sanitized model config ids", async () => {
    const rollback = {
      rollbackReason: "Cost anomaly rollback.",
      rollbackTicket: "AI-123"
    };
    const pathParam = vi.fn(() => "model_config_clean");
    const rollbackFromRequest = vi.fn(async () => rollback);
    const rollbackAiModelConfigPolicy = vi.fn(async () => ({ rollback: true }));
    const harness = createRouteHarness({
      params: {
        id: " model_config_clean "
      },
      request: new Request("https://api.digentra.example/api/enterprise/ai/model-configs/model_config_clean/rollback", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    const options = registerHarnessRoutes(harness, {
      pathParam,
      rollbackAiModelConfigPolicy,
      rollbackFromRequest
    });

    const response = await harness.routes
      .get("POST /api/enterprise/ai/model-configs/:id/rollback")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        rollback: true
      },
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith(" model_config_clean ");
    expect(rollbackFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(rollbackAiModelConfigPolicy).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: aiConfigWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      modelConfigId: "model_config_clean",
      now: fixedNow,
      request: harness.context.req.raw,
      rollback,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerAiConfigWriteAuthorizationError = {
      code: "enterprise_session_required",
      status: 401
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      upsertAiProviderCredential: vi.fn(async () => {
        throw new Error("simulated provider credential failure");
      })
    });

    const response = await harness.routes
      .get("PUT /api/enterprise/ai/provider-credentials")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated provider credential failure");
  });
});
