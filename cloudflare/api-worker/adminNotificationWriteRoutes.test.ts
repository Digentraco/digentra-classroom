import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAdminNotificationWriteRoutes,
  type WorkerAdminNotificationWriteAuthorizationError,
  type WorkerAdminNotificationWriteRoutesConfig,
  type WorkerAdminNotificationWriteRoutesContext
} from "./adminNotificationWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T21:00:00.000Z");

function adminNotificationWriteConfig(
  overrides: Partial<WorkerAdminNotificationWriteRoutesConfig> = {}
): WorkerAdminNotificationWriteRoutesConfig {
  return {
    adminNotificationStatusWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerAdminNotificationWriteRoutesConfig;
  env?: WorkerAdminNotificationWriteRoutesContext<WorkerAdminNotificationWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAdminNotificationWriteRoutesContext<WorkerAdminNotificationWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? adminNotificationWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "notification_001"
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/admin-notifications/notification_001", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerAdminNotificationWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAdminNotificationWriteRoutesConfig | string {
    return key === "config" ? config : "req_admin_notification_routes";
  }

  const context: WorkerAdminNotificationWriteRoutesContext<WorkerAdminNotificationWriteRoutesConfig> = {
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
      patch(
        path: string,
        handler: (
          c: WorkerAdminNotificationWriteRoutesContext<WorkerAdminNotificationWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerAdminNotificationWriteRoutes<
    WorkerAdminNotificationWriteRoutesConfig,
    TestDependencies
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAdminNotificationWriteRoutes<
    WorkerAdminNotificationWriteRoutesConfig,
    TestDependencies
  >>[1] = {
    dependencies,
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value ?? ""),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    statusInputFromRequest: vi.fn(async () => ({ status: "dismissed" })),
    updateAdminNotificationStatus: vi.fn(async () => ({ id: "notification_001" }))
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAdminNotificationWriteRoutes<
    WorkerAdminNotificationWriteRoutesConfig,
    TestDependencies
  >(harness.app, options);

  return options;
}

describe("Worker admin notification write route", () => {
  it("fails closed when admin notification status writes are disabled", async () => {
    const statusInputFromRequest = vi.fn();
    const updateAdminNotificationStatus = vi.fn();
    const harness = createRouteHarness({
      config: adminNotificationWriteConfig({
        adminNotificationStatusWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      statusInputFromRequest,
      updateAdminNotificationStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/admin-notifications/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_admin_notification_status_write_model_route_disabled",
      success: false
    });
    expect(statusInputFromRequest).not.toHaveBeenCalled();
    expect(updateAdminNotificationStatus).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing notification status bodies", async () => {
    const statusInputFromRequest = vi.fn();
    const updateAdminNotificationStatus = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      statusInputFromRequest,
      updateAdminNotificationStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/admin-notifications/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(statusInputFromRequest).not.toHaveBeenCalled();
    expect(updateAdminNotificationStatus).not.toHaveBeenCalled();
  });

  it("updates notification statuses with sanitized ids", async () => {
    const statusInputFromRequest = vi.fn(async () => ({ status: "dismissed" }));
    const updateAdminNotificationStatus = vi.fn(async () => ({ id: "notification_clean" }));
    const pathParam = vi.fn(() => "notification_clean");
    const harness = createRouteHarness({
      params: {
        id: " notification_clean "
      }
    });
    const options = registerHarnessRoutes(harness, {
      pathParam,
      statusInputFromRequest,
      updateAdminNotificationStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/admin-notifications/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        notification: {
          id: "notification_clean"
        }
      },
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith(" notification_clean ");
    expect(statusInputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(updateAdminNotificationStatus).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: adminNotificationWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      notificationId: "notification_clean",
      now: fixedNow,
      request: harness.context.req.raw,
      requestId: "req_admin_notification_routes",
      status: "dismissed",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerAdminNotificationWriteAuthorizationError = {
      code: "enterprise_session_required",
      status: 401
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      updateAdminNotificationStatus: vi.fn(async () => {
        throw new Error("simulated admin notification failure");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/admin-notifications/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated admin notification failure");
  });
});
