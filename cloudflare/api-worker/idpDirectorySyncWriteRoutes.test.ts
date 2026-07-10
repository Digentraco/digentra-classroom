import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerIdpDirectorySyncWriteRoutes,
  type WorkerIdpDirectorySyncWriteAuthorizationError,
  type WorkerIdpDirectorySyncWriteRoutesConfig,
  type WorkerIdpDirectorySyncWriteRoutesContext
} from "./idpDirectorySyncWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestRunInput = {
  mode: "apply" | "dry_run";
  providerName: string;
};

type TestIdpDirectorySyncRun = {
  id: string;
  status: "completed" | "running";
};

type TestEnterpriseSnapshot = {
  idpDirectorySyncRuns: TestIdpDirectorySyncRun[];
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerIdpDirectorySyncWriteAuthorizationError["status"];

  constructor(status: WorkerIdpDirectorySyncWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/security/idp-directory-sync";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T18:10:00.000Z");

function syncConfig(
  overrides: Partial<WorkerIdpDirectorySyncWriteRoutesConfig> = {}
): WorkerIdpDirectorySyncWriteRoutesConfig {
  return {
    idpDirectorySyncWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function runInput(mode: TestRunInput["mode"] = "apply"): TestRunInput {
  return {
    mode,
    providerName: "Google Workspace"
  };
}

function syncRun(status: TestIdpDirectorySyncRun["status"] = "completed"): TestIdpDirectorySyncRun {
  return {
    id: "idp_sync_run_google_workspace_manual",
    status
  };
}

function enterpriseSnapshot(): TestEnterpriseSnapshot {
  return {
    idpDirectorySyncRuns: [syncRun()]
  };
}

function syncRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/security/idp-directory-sync", {
    body: JSON.stringify({
      mode: "apply",
      providerName: "Google Workspace",
      users: [
        {
          email: "teacher@northview.example",
          status: "active"
        }
      ]
    }),
    headers: {
      "Content-Type": "application/json",
      "X-Digentra-Tenant-Id": "tenant_northview",
      ...headers
    },
    method: "POST"
  });
}

function createRouteHarness(input: {
  config?: WorkerIdpDirectorySyncWriteRoutesConfig;
  env?: WorkerIdpDirectorySyncWriteRoutesContext<
    WorkerIdpDirectorySyncWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerIdpDirectorySyncWriteRoutesContext<WorkerIdpDirectorySyncWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? syncConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? syncRequest();

  function getContextValue(key: "config"): WorkerIdpDirectorySyncWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerIdpDirectorySyncWriteRoutesConfig | string {
    return key === "config" ? config : "req_idp_directory_sync_routes";
  }

  const context: WorkerIdpDirectorySyncWriteRoutesContext<
    WorkerIdpDirectorySyncWriteRoutesConfig
  > = {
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
          c: WorkerIdpDirectorySyncWriteRoutesContext<WorkerIdpDirectorySyncWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerIdpDirectorySyncWriteRoutes<
    WorkerIdpDirectorySyncWriteRoutesConfig,
    TestDependencies,
    TestRunInput,
    TestEnterpriseSnapshot,
    TestIdpDirectorySyncRun
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerIdpDirectorySyncWriteRoutes<
    WorkerIdpDirectorySyncWriteRoutesConfig,
    TestDependencies,
    TestRunInput,
    TestEnterpriseSnapshot,
    TestIdpDirectorySyncRun
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => runInput()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    readEnterpriseSnapshot: vi.fn(async () => enterpriseSnapshot()),
    runIdpDirectorySync: vi.fn(async () => syncRun()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerIdpDirectorySyncWriteRoutes<
    WorkerIdpDirectorySyncWriteRoutesConfig,
    TestDependencies,
    TestRunInput,
    TestEnterpriseSnapshot,
    TestIdpDirectorySyncRun
  >(harness.app, options);

  return options;
}

describe("Worker IdP directory sync write route", () => {
  it("fails closed when direct IdP directory sync writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const runIdpDirectorySync = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: syncConfig({
        idpDirectorySyncWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      runIdpDirectorySync
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_idp_directory_sync_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(runIdpDirectorySync).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing sync bodies", async () => {
    const inputFromRequest = vi.fn();
    const runIdpDirectorySync = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: syncConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      runIdpDirectorySync
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(runIdpDirectorySync).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing sync bodies", async () => {
    const inputFromRequest = vi.fn();
    const runIdpDirectorySync = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      runIdpDirectorySync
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
    expect(runIdpDirectorySync).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing sync bodies", async () => {
    const inputFromRequest = vi.fn();
    const runIdpDirectorySync = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      request: syncRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      runIdpDirectorySync
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(runIdpDirectorySync).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("runs direct IdP directory sync and returns created evidence for completed apply mode", async () => {
    const parsedBody = runInput("apply");
    const inputFromRequest = vi.fn(async () => parsedBody);
    const result = syncRun("completed");
    const runIdpDirectorySync = vi.fn(async () => result);
    const readEnterpriseSnapshot = vi.fn(async () => enterpriseSnapshot());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      runIdpDirectorySync
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      snapshot: enterpriseSnapshot(),
      success: true,
      syncRun: result
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(runIdpDirectorySync).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: syncConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_idp_directory_sync_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(readEnterpriseSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: syncConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
  });

  it("returns ok when direct IdP directory sync is dry run or still running", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      inputFromRequest: vi.fn(async () => runInput("dry_run")),
      runIdpDirectorySync: vi.fn(async () => syncRun("running"))
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toMatchObject({
      success: true,
      syncRun: syncRun("running")
    });
  });

  it("preserves delegated authorization errors", async () => {
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      readEnterpriseSnapshot,
      runIdpDirectorySync: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_required");
      })
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_required",
      success: false
    });
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("redacts unexpected direct sync failures from responses", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      readEnterpriseSnapshot,
      runIdpDirectorySync: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "idp_directory_sync_unavailable",
        requestId: "req_idp_directory_sync_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('"error":"idp_directory_sync_write_model_failed"')
      );
      expect(consoleError.mock.calls.flat().join(" ")).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
