import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAiMediaWriteRoutes,
  type WorkerAiMediaWriteAuthorizationError,
  type WorkerAiMediaWriteRoutesConfig,
  type WorkerAiMediaWriteRoutesContext
} from "./aiMediaWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T20:15:00.000Z");

function aiMediaWriteConfig(
  overrides: Partial<WorkerAiMediaWriteRoutesConfig> = {}
): WorkerAiMediaWriteRoutesConfig {
  return {
    aiMediaAssetLifecycleWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerAiMediaWriteRoutesConfig;
  env?: WorkerAiMediaWriteRoutesContext<WorkerAiMediaWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAiMediaWriteRoutesContext<WorkerAiMediaWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? aiMediaWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "media_asset_001"
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/quarantine", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerAiMediaWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAiMediaWriteRoutesConfig | string {
    return key === "config" ? config : "req_ai_media_write_routes";
  }

  const context: WorkerAiMediaWriteRoutesContext<WorkerAiMediaWriteRoutesConfig> = {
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
      delete(
        path: string,
        handler: (
          c: WorkerAiMediaWriteRoutesContext<WorkerAiMediaWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(`DELETE ${path}`, handler);
      },
      post(
        path: string,
        handler: (
          c: WorkerAiMediaWriteRoutesContext<WorkerAiMediaWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(`POST ${path}`, handler);
      }
    },
    context,
    routes
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerAiMediaWriteRoutes<
    WorkerAiMediaWriteRoutesConfig,
    TestDependencies
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAiMediaWriteRoutes<
    WorkerAiMediaWriteRoutesConfig,
    TestDependencies
  >>[1] = {
    dependencies,
    isAuthorizationError: () => undefined,
    lifecycleFromRequest: vi.fn(async () => ({ reason: "policy_violation" })),
    mutateAiMediaAssetLifecycle: vi.fn(async () => ({ id: "media_asset_001" })),
    now: () => fixedNow,
    pathParam: vi.fn((value) => value ?? ""),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAiMediaWriteRoutes<WorkerAiMediaWriteRoutesConfig, TestDependencies>(
    harness.app,
    options
  );

  return options;
}

describe("Worker AI media write routes", () => {
  it("fails closed when media asset lifecycle writes are disabled", async () => {
    const lifecycleFromRequest = vi.fn();
    const mutateAiMediaAssetLifecycle = vi.fn();
    const harness = createRouteHarness({
      config: aiMediaWriteConfig({
        aiMediaAssetLifecycleWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      lifecycleFromRequest,
      mutateAiMediaAssetLifecycle
    });

    const response = await harness.routes
      .get("POST /api/enterprise/ai/media-assets/:id/quarantine")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_media_asset_lifecycle_write_model_route_disabled",
      success: false
    });
    expect(lifecycleFromRequest).not.toHaveBeenCalled();
    expect(mutateAiMediaAssetLifecycle).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before media asset lifecycle writes", async () => {
    const mutateAiMediaAssetLifecycle = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, { mutateAiMediaAssetLifecycle });

    const response = await harness.routes
      .get("POST /api/enterprise/ai/media-assets/:id/quarantine")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(mutateAiMediaAssetLifecycle).not.toHaveBeenCalled();
  });

  it("passes quarantine lifecycle writes to the delegated mutator", async () => {
    const lifecycle = {
      reason: "policy_violation"
    };
    const lifecycleFromRequest = vi.fn(async () => lifecycle);
    const mutateAiMediaAssetLifecycle = vi.fn(async () => ({ id: "media_asset_quarantine" }));
    const pathParam = vi.fn(() => "media_asset_clean");
    const harness = createRouteHarness({
      params: {
        id: " media_asset_clean "
      }
    });
    const options = registerHarnessRoutes(harness, {
      lifecycleFromRequest,
      mutateAiMediaAssetLifecycle,
      pathParam
    });

    const response = await harness.routes
      .get("POST /api/enterprise/ai/media-assets/:id/quarantine")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      mediaAsset: {
        id: "media_asset_quarantine"
      },
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith(" media_asset_clean ");
    expect(lifecycleFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(mutateAiMediaAssetLifecycle).toHaveBeenCalledWith({
      action: "quarantine",
      audience: "digentra-classroom-api",
      config: aiMediaWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      lifecycle,
      mediaAssetId: "media_asset_clean",
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("passes delete lifecycle writes to the delegated mutator", async () => {
    const lifecycle = {
      reason: "retention_policy"
    };
    const lifecycleFromRequest = vi.fn(async () => lifecycle);
    const mutateAiMediaAssetLifecycle = vi.fn(async () => ({ id: "media_asset_delete" }));
    const harness = createRouteHarness({
      params: {
        id: "media_asset_delete"
      },
      request: new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_delete", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    registerHarnessRoutes(harness, {
      lifecycleFromRequest,
      mutateAiMediaAssetLifecycle
    });

    const response = await harness.routes
      .get("DELETE /api/enterprise/ai/media-assets/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      mediaAsset: {
        id: "media_asset_delete"
      },
      success: true
    });
    expect(mutateAiMediaAssetLifecycle).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "delete",
        lifecycle,
        mediaAssetId: "media_asset_delete"
      })
    );
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerAiMediaWriteAuthorizationError = {
      code: "enterprise_session_required",
      status: 401
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      mutateAiMediaAssetLifecycle: vi.fn(async () => {
        throw new Error("simulated media lifecycle failure");
      })
    });

    const response = await harness.routes
      .get("POST /api/enterprise/ai/media-assets/:id/quarantine")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated media lifecycle failure");
  });
});
