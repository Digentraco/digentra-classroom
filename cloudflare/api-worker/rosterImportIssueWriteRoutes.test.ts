import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerRosterImportIssueWriteRoutes,
  type WorkerRosterImportIssueWriteAuthorizationError,
  type WorkerRosterImportIssueWriteRoutesConfig,
  type WorkerRosterImportIssueWriteRoutesContext
} from "./rosterImportIssueWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestRosterImportIssueStatusInput = {
  resolutionNote?: string;
  status: string;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T21:30:00.000Z");

function rosterImportIssueWriteConfig(
  overrides: Partial<WorkerRosterImportIssueWriteRoutesConfig> = {}
): WorkerRosterImportIssueWriteRoutesConfig {
  return {
    rosterImportIssueStatusWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerRosterImportIssueWriteRoutesConfig;
  env?: WorkerRosterImportIssueWriteRoutesContext<WorkerRosterImportIssueWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerRosterImportIssueWriteRoutesContext<WorkerRosterImportIssueWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? rosterImportIssueWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "issue_001"
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/roster/import-issues/issue_001", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerRosterImportIssueWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerRosterImportIssueWriteRoutesConfig | string {
    return key === "config" ? config : "req_roster_import_issue_routes";
  }

  const context: WorkerRosterImportIssueWriteRoutesContext<WorkerRosterImportIssueWriteRoutesConfig> = {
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
          c: WorkerRosterImportIssueWriteRoutesContext<WorkerRosterImportIssueWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerRosterImportIssueWriteRoutes<
    WorkerRosterImportIssueWriteRoutesConfig,
    TestDependencies,
    TestRosterImportIssueStatusInput
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerRosterImportIssueWriteRoutes<
    WorkerRosterImportIssueWriteRoutesConfig,
    TestDependencies,
    TestRosterImportIssueStatusInput
  >>[1] = {
    dependencies,
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value ?? ""),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    statusInputFromRequest: vi.fn(async () => ({
      resolutionNote: "Cleared duplicate roster row.",
      status: "resolved"
    })),
    updateRosterImportIssueStatus: vi.fn(async () => ({ id: "issue_001" }))
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerRosterImportIssueWriteRoutes<
    WorkerRosterImportIssueWriteRoutesConfig,
    TestDependencies,
    TestRosterImportIssueStatusInput
  >(harness.app, options);

  return options;
}

describe("Worker roster import issue write route", () => {
  it("fails closed when roster import issue status writes are disabled", async () => {
    const statusInputFromRequest = vi.fn();
    const updateRosterImportIssueStatus = vi.fn();
    const harness = createRouteHarness({
      config: rosterImportIssueWriteConfig({
        rosterImportIssueStatusWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      statusInputFromRequest,
      updateRosterImportIssueStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/roster/import-issues/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_roster_import_issue_status_write_model_route_disabled",
      success: false
    });
    expect(statusInputFromRequest).not.toHaveBeenCalled();
    expect(updateRosterImportIssueStatus).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing roster import issue bodies", async () => {
    const statusInputFromRequest = vi.fn();
    const updateRosterImportIssueStatus = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      statusInputFromRequest,
      updateRosterImportIssueStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/roster/import-issues/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(statusInputFromRequest).not.toHaveBeenCalled();
    expect(updateRosterImportIssueStatus).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing roster import issue bodies", async () => {
    const statusInputFromRequest = vi.fn();
    const updateRosterImportIssueStatus = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/roster/import-issues/issue_001"
      )
    });
    registerHarnessRoutes(harness, {
      statusInputFromRequest,
      updateRosterImportIssueStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/roster/import-issues/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(statusInputFromRequest).not.toHaveBeenCalled();
    expect(updateRosterImportIssueStatus).not.toHaveBeenCalled();
  });

  it("updates roster import issue statuses with sanitized ids", async () => {
    const requestBody = {
      resolutionNote: "Cleared duplicate roster row.",
      status: "resolved"
    };
    const statusInputFromRequest = vi.fn(async () => requestBody);
    const updateRosterImportIssueStatus = vi.fn(async () => ({ id: "issue_clean" }));
    const pathParam = vi.fn(() => "issue_clean");
    const harness = createRouteHarness({
      params: {
        id: " issue_clean "
      }
    });
    const options = registerHarnessRoutes(harness, {
      pathParam,
      statusInputFromRequest,
      updateRosterImportIssueStatus
    });

    const response = await harness.routes
      .get("/api/enterprise/roster/import-issues/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        issue: {
          id: "issue_clean"
        }
      },
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith(" issue_clean ");
    expect(statusInputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(updateRosterImportIssueStatus).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: rosterImportIssueWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      issueId: "issue_clean",
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_roster_import_issue_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerRosterImportIssueWriteAuthorizationError = {
      code: "enterprise_permission_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      updateRosterImportIssueStatus: vi.fn(async () => {
        throw new Error("simulated roster import issue failure");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/roster/import-issues/:id")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated roster import issue failure");
  });
});
