import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAiMediaReadRoutes,
  type WorkerAiMediaReadAuthorizationError,
  type WorkerAiMediaReadRoutesConfig,
  type WorkerAiMediaReadRoutesContext
} from "./aiMediaReadRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T19:30:00.000Z");

function aiMediaReadConfig(
  overrides: Partial<WorkerAiMediaReadRoutesConfig> = {}
): WorkerAiMediaReadRoutesConfig {
  return {
    aiMediaAssetAccessReadModelEnabled: true,
    aiMediaAssetsReadModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerAiMediaReadRoutesConfig;
  env?: WorkerAiMediaReadRoutesContext<WorkerAiMediaReadRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAiMediaReadRoutesContext<WorkerAiMediaReadRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? aiMediaReadConfig();
  const env = input.env ?? {
    ENTERPRISE_MEDIA_STORAGE_BUCKET: "digentra-media",
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {};
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/ai/media-assets?limit=5", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerAiMediaReadRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(key: "config" | "requestId"): WorkerAiMediaReadRoutesConfig | string {
    return key === "config" ? config : "req_ai_media_read_routes";
  }

  const context: WorkerAiMediaReadRoutesContext<WorkerAiMediaReadRoutesConfig> = {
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
      get(
        path: string,
        handler: (
          c: WorkerAiMediaReadRoutesContext<WorkerAiMediaReadRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerAiMediaReadRoutes<
    WorkerAiMediaReadRoutesConfig,
    TestDependencies
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAiMediaReadRoutes<
    WorkerAiMediaReadRoutesConfig,
    TestDependencies
  >>[1] = {
    createMediaStorageError: (status, code) => new Error(`${status}:${code}`),
    createSignedMediaAssetAccess: vi.fn(async () => ({
      method: "GET",
      url: "https://media.example/asset.png"
    })),
    dependencies,
    expiresFromRequest: vi.fn(() => 300),
    isAuthorizationError: () => undefined,
    mediaAssetsLimitFromRequest: vi.fn(() => 5),
    now: () => fixedNow,
    pathParam: vi.fn((value) => value ?? ""),
    readAiMediaAssetForAccess: vi.fn(async () => ({
      storageKey: "tenant/media/asset.png",
      storageProvider: "r2" as const
    })),
    readAiMediaAssets: vi.fn(async () => [{ id: "media_asset_001" }]),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAiMediaReadRoutes<WorkerAiMediaReadRoutesConfig, TestDependencies>(
    harness.app,
    options
  );

  return options;
}

describe("Worker AI media read routes", () => {
  it("fails closed when media asset reads are disabled", async () => {
    const readAiMediaAssets = vi.fn();
    const harness = createRouteHarness({
      config: aiMediaReadConfig({
        aiMediaAssetsReadModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, { readAiMediaAssets });

    const response = await harness.routes.get("/api/enterprise/ai/media-assets")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_media_assets_read_model_route_disabled",
      success: false
    });
    expect(readAiMediaAssets).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before media asset access reads", async () => {
    const readAiMediaAssetForAccess = vi.fn();
    const harness = createRouteHarness({
      env: {},
      params: {
        id: "media_asset_001"
      },
      request: new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/access", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    registerHarnessRoutes(harness, { readAiMediaAssetForAccess });

    const response = await harness.routes
      .get("/api/enterprise/ai/media-assets/:id/access")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(readAiMediaAssetForAccess).not.toHaveBeenCalled();
  });

  it("passes media asset list limits through the existing parser dependency", async () => {
    const mediaAssetsLimitFromRequest = vi.fn(() => 2);
    const readAiMediaAssets = vi.fn(async () => [{ id: "media_asset_002" }]);
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/ai/media-assets?limit=2", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    const options = registerHarnessRoutes(harness, {
      mediaAssetsLimitFromRequest,
      readAiMediaAssets
    });

    const response = await harness.routes.get("/api/enterprise/ai/media-assets")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      mediaAssets: [{ id: "media_asset_002" }],
      success: true
    });
    expect(mediaAssetsLimitFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(readAiMediaAssets).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: aiMediaReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      limit: 2,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("creates signed access from the delegated reader result", async () => {
    const readNow = new Date("2026-07-04T19:31:00.000Z");
    const signNow = new Date("2026-07-04T19:31:01.000Z");
    const now = vi.fn()
      .mockReturnValueOnce(readNow)
      .mockReturnValueOnce(signNow);
    const expiresFromRequest = vi.fn(() => 120);
    const pathParam = vi.fn(() => "media_asset_clean");
    const mediaAsset = {
      storageKey: "tenant/media/asset.png",
      storageProvider: "r2" as const
    };
    const readAiMediaAssetForAccess = vi.fn(async () => mediaAsset);
    const createSignedMediaAssetAccess = vi.fn(async () => ({
      method: "GET",
      url: "https://media.example/tenant/media/asset.png"
    }));
    const harness = createRouteHarness({
      params: {
        id: " media_asset_clean "
      },
      request: new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_clean/access?expires=120", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    const options = registerHarnessRoutes(harness, {
      createSignedMediaAssetAccess,
      expiresFromRequest,
      now,
      pathParam,
      readAiMediaAssetForAccess
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/media-assets/:id/access")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      access: {
        method: "GET",
        url: "https://media.example/tenant/media/asset.png"
      },
      success: true
    });
    expect(expiresFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(pathParam).toHaveBeenCalledWith(" media_asset_clean ");
    expect(readAiMediaAssetForAccess).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: aiMediaReadConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      mediaAssetId: "media_asset_clean",
      now: readNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
    expect(createSignedMediaAssetAccess).toHaveBeenCalledWith({
      asset: mediaAsset,
      createError: options.createMediaStorageError,
      env: harness.context.env,
      expiresInSeconds: 120,
      now: signNow
    });
  });

  it("preserves media storage authorization errors without leaking internals", async () => {
    const storageError = new Error("409:ai_media_asset_storage_not_configured");
    const authorizationError: WorkerAiMediaReadAuthorizationError = {
      code: "ai_media_asset_storage_not_configured",
      status: 409
    };
    const harness = createRouteHarness({
      params: {
        id: "media_asset_001"
      },
      request: new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/access", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      })
    });
    registerHarnessRoutes(harness, {
      createMediaStorageError: () => storageError,
      createSignedMediaAssetAccess: vi.fn(async ({ createError }) => {
        throw createError(409, "ai_media_asset_storage_not_configured");
      }),
      isAuthorizationError: (error) => (error === storageError ? authorizationError : undefined)
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/media-assets/:id/access")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "ai_media_asset_storage_not_configured",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("409:");
  });
});
