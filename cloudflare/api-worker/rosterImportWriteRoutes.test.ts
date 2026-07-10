import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerRosterImportWriteRoutes,
  type WorkerRosterImportWriteAuthorizationError,
  type WorkerRosterImportWriteRoutesConfig,
  type WorkerRosterImportWriteRoutesContext
} from "./rosterImportWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestRosterImportInput = {
  idempotencyKey?: string;
  mode: "apply" | "dry_run";
  source: "csv" | "manual" | "sis";
};

type TestRosterImportRun = {
  id: string;
  idempotentReplayOf?: string;
  mode: "apply" | "dry_run";
  source: "csv" | "manual" | "sis";
  status: "applied" | "blocked" | "validated";
};

type TestEnterpriseSnapshot = {
  rosterImportRuns: {
    id: string;
  }[];
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerRosterImportWriteAuthorizationError["status"];

  constructor(status: WorkerRosterImportWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/roster/imports";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T18:05:00.000Z");

function rosterImportConfig(
  overrides: Partial<WorkerRosterImportWriteRoutesConfig> = {}
): WorkerRosterImportWriteRoutesConfig {
  return {
    rosterImportWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function rosterImportInput(
  overrides: Partial<TestRosterImportInput> = {}
): TestRosterImportInput {
  return {
    mode: "apply",
    source: "manual",
    ...overrides
  };
}

function rosterImportRun(
  overrides: Partial<TestRosterImportRun> = {}
): TestRosterImportRun {
  return {
    id: "roster_import_run_manual_apply",
    mode: "apply",
    source: "manual",
    status: "applied",
    ...overrides
  };
}

function enterpriseSnapshot(): TestEnterpriseSnapshot {
  return {
    rosterImportRuns: [
      {
        id: "roster_import_run_manual_apply"
      }
    ]
  };
}

function rosterImportRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/roster/imports", {
    body: JSON.stringify(rosterImportInput()),
    headers: {
      "Content-Type": "application/json",
      "X-Digentra-Tenant-Id": "tenant_northview",
      ...headers
    },
    method: "POST"
  });
}

function createRouteHarness(input: {
  config?: WorkerRosterImportWriteRoutesConfig;
  env?: WorkerRosterImportWriteRoutesContext<WorkerRosterImportWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerRosterImportWriteRoutesContext<WorkerRosterImportWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? rosterImportConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? rosterImportRequest();

  function getContextValue(key: "config"): WorkerRosterImportWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerRosterImportWriteRoutesConfig | string {
    return key === "config" ? config : "req_roster_import_routes";
  }

  const context: WorkerRosterImportWriteRoutesContext<
    WorkerRosterImportWriteRoutesConfig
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
          c: WorkerRosterImportWriteRoutesContext<WorkerRosterImportWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerRosterImportWriteRoutes<
    WorkerRosterImportWriteRoutesConfig,
    TestDependencies,
    TestRosterImportInput,
    TestRosterImportRun,
    TestEnterpriseSnapshot
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerRosterImportWriteRoutes<
    WorkerRosterImportWriteRoutesConfig,
    TestDependencies,
    TestRosterImportInput,
    TestRosterImportRun,
    TestEnterpriseSnapshot
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => rosterImportInput()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    readEnterpriseSnapshot: vi.fn(async () => enterpriseSnapshot()),
    runRosterImport: vi.fn(async () => rosterImportRun()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerRosterImportWriteRoutes<
    WorkerRosterImportWriteRoutesConfig,
    TestDependencies,
    TestRosterImportInput,
    TestRosterImportRun,
    TestEnterpriseSnapshot
  >(harness.app, options);

  return options;
}

describe("Worker roster import write route", () => {
  it("fails closed when roster import writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const runRosterImport = vi.fn();
    const harness = createRouteHarness({
      config: rosterImportConfig({
        rosterImportWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      runRosterImport
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_roster_import_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(runRosterImport).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing import bodies", async () => {
    const inputFromRequest = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const runRosterImport = vi.fn();
    const harness = createRouteHarness({
      config: rosterImportConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      runRosterImport
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(runRosterImport).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing import bodies", async () => {
    const inputFromRequest = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const runRosterImport = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      runRosterImport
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
    expect(runRosterImport).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing import bodies", async () => {
    const inputFromRequest = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const runRosterImport = vi.fn();
    const harness = createRouteHarness({
      request: rosterImportRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      runRosterImport
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(runRosterImport).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("creates applied roster imports and hydrates the enterprise snapshot", async () => {
    const requestBody = rosterImportInput({ mode: "apply" });
    const importRun = rosterImportRun({
      mode: "apply",
      status: "applied"
    });
    const inputFromRequest = vi.fn(async () => requestBody);
    const readEnterpriseSnapshot = vi.fn(async () => enterpriseSnapshot());
    const runRosterImport = vi.fn(async () => importRun);
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      runRosterImport
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      importRun,
      snapshot: enterpriseSnapshot(),
      success: true
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(runRosterImport).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: rosterImportConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_roster_import_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(readEnterpriseSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: rosterImportConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
  });

  it("returns ok for blocked roster imports", async () => {
    const requestBody = rosterImportInput({ mode: "apply" });
    const importRun = rosterImportRun({
      mode: "apply",
      status: "blocked"
    });
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      inputFromRequest: vi.fn(async () => requestBody),
      runRosterImport: vi.fn(async () => importRun)
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toMatchObject({
      importRun,
      success: true
    });
  });

  it("returns ok for idempotent roster import replays", async () => {
    const requestBody = rosterImportInput({ idempotencyKey: "roster-import-replay", mode: "apply" });
    const importRun = rosterImportRun({
      idempotentReplayOf: "roster_import_run_existing",
      mode: "apply",
      status: "applied"
    });
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      inputFromRequest: vi.fn(async () => requestBody),
      runRosterImport: vi.fn(async () => importRun)
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toMatchObject({
      importRun,
      success: true
    });
  });

  it("preserves delegated roster import authorization errors", async () => {
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      readEnterpriseSnapshot,
      runRosterImport: vi.fn(async () => {
        throw new TestRouteError(409, "roster_import_idempotency_key_conflict");
      })
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "roster_import_idempotency_key_conflict",
      success: false
    });
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("redacts unexpected roster import failures from responses", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      readEnterpriseSnapshot,
      runRosterImport: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "roster_import_unavailable",
        requestId: "req_roster_import_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('"error":"roster_import_write_model_failed"')
      );
      expect(consoleError.mock.calls.flat().join(" ")).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
