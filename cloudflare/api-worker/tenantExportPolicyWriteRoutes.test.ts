import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerTenantExportPolicyWriteRoutes,
  type WorkerTenantExportPolicyWriteAuthorizationError,
  type WorkerTenantExportPolicyWriteRoutesConfig,
  type WorkerTenantExportPolicyWriteRoutesContext
} from "./tenantExportPolicyWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestTenantExportPolicyInput = {
  allowTeacherPdfThemeOverride: boolean;
  defaultPaperSize: string;
  defaultPdfTheme: string;
  forceSchoolBranding: boolean;
  includeFooterNote: boolean;
  includeTeacherReviewNote: boolean;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T00:30:00.000Z");

function tenantExportPolicyWriteConfig(
  overrides: Partial<WorkerTenantExportPolicyWriteRoutesConfig> = {}
): WorkerTenantExportPolicyWriteRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    tenantExportPolicyWriteModelEnabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerTenantExportPolicyWriteRoutesConfig;
  env?: WorkerTenantExportPolicyWriteRoutesContext<WorkerTenantExportPolicyWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerTenantExportPolicyWriteRoutesContext<WorkerTenantExportPolicyWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? tenantExportPolicyWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/export-policy", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerTenantExportPolicyWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerTenantExportPolicyWriteRoutesConfig | string {
    return key === "config" ? config : "req_tenant_export_policy_routes";
  }

  const context: WorkerTenantExportPolicyWriteRoutesContext<WorkerTenantExportPolicyWriteRoutesConfig> = {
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
      patch(
        path: string,
        handler: (
          c: WorkerTenantExportPolicyWriteRoutesContext<WorkerTenantExportPolicyWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    routes
  };
}

function exportPolicyInput(): TestTenantExportPolicyInput {
  return {
    allowTeacherPdfThemeOverride: false,
    defaultPaperSize: "letter",
    defaultPdfTheme: "school",
    forceSchoolBranding: true,
    includeFooterNote: true,
    includeTeacherReviewNote: true
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerTenantExportPolicyWriteRoutes<
    WorkerTenantExportPolicyWriteRoutesConfig,
    TestDependencies,
    TestTenantExportPolicyInput
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerTenantExportPolicyWriteRoutes<
    WorkerTenantExportPolicyWriteRoutesConfig,
    TestDependencies,
    TestTenantExportPolicyInput
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => exportPolicyInput()),
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    updateTenantExportPolicy: vi.fn(async () => ({ defaultPdfTheme: "school" }))
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerTenantExportPolicyWriteRoutes<
    WorkerTenantExportPolicyWriteRoutesConfig,
    TestDependencies,
    TestTenantExportPolicyInput
  >(harness.app, options);

  return options;
}

describe("Worker tenant export policy write route", () => {
  it("fails closed when tenant export policy writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const updateTenantExportPolicy = vi.fn();
    const harness = createRouteHarness({
      config: tenantExportPolicyWriteConfig({
        tenantExportPolicyWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateTenantExportPolicy
    });

    const response = await harness.routes.get("/api/enterprise/export-policy")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_tenant_export_policy_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateTenantExportPolicy).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing tenant export policy bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateTenantExportPolicy = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateTenantExportPolicy
    });

    const response = await harness.routes.get("/api/enterprise/export-policy")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateTenantExportPolicy).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing tenant export policy bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateTenantExportPolicy = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/export-policy")
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateTenantExportPolicy
    });

    const response = await harness.routes.get("/api/enterprise/export-policy")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateTenantExportPolicy).not.toHaveBeenCalled();
  });

  it("updates tenant export policy through the delegated write model", async () => {
    const requestBody = exportPolicyInput();
    const inputFromRequest = vi.fn(async () => requestBody);
    const updateTenantExportPolicy = vi.fn(async () => ({ defaultPdfTheme: "school" }));
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      updateTenantExportPolicy
    });

    const response = await harness.routes.get("/api/enterprise/export-policy")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        exportPolicy: {
          defaultPdfTheme: "school"
        }
      },
      success: true
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(updateTenantExportPolicy).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: tenantExportPolicyWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_tenant_export_policy_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerTenantExportPolicyWriteAuthorizationError = {
      code: "enterprise_permission_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      updateTenantExportPolicy: vi.fn(async () => {
        throw new Error("simulated tenant export policy failure");
      })
    });

    const response = await harness.routes.get("/api/enterprise/export-policy")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated tenant export policy failure");
  });
});
