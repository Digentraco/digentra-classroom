import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerIncidentCreateWriteRoutes,
  type WorkerIncidentCreateWriteAuthorizationError,
  type WorkerIncidentCreateWriteRoutesConfig,
  type WorkerIncidentCreateWriteRoutesContext
} from "./incidentCreateWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestIncidentCreateInput = {
  severity: "high" | "medium";
  summary: string;
  type: "security" | "availability";
};

type TestIncidentCreateResult = {
  incident: {
    id: string;
    status: "open";
  };
  reviewTask: {
    id: string;
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerIncidentCreateWriteAuthorizationError["status"];

  constructor(status: WorkerIncidentCreateWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/incidents";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T16:30:00.000Z");

function incidentCreateWriteConfig(
  overrides: Partial<WorkerIncidentCreateWriteRoutesConfig> = {}
): WorkerIncidentCreateWriteRoutesConfig {
  return {
    incidentCreateWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function incidentCreateInput(): TestIncidentCreateInput {
  return {
    severity: "high",
    summary: "SSO login failures exceeded the tenant threshold.",
    type: "security"
  };
}

function incidentCreateResult(): TestIncidentCreateResult {
  return {
    incident: {
      id: "incident_security_001",
      status: "open"
    },
    reviewTask: {
      id: "review_task_incident_001"
    }
  };
}

function incidentCreateRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/incidents", {
    body: JSON.stringify(incidentCreateInput()),
    headers: {
      "Content-Type": "application/json",
      "X-Digentra-Tenant-Id": "tenant_northview",
      ...headers
    },
    method: "POST"
  });
}

function createRouteHarness(input: {
  config?: WorkerIncidentCreateWriteRoutesConfig;
  env?: WorkerIncidentCreateWriteRoutesContext<WorkerIncidentCreateWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerIncidentCreateWriteRoutesContext<WorkerIncidentCreateWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? incidentCreateWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? incidentCreateRequest();

  function getContextValue(key: "config"): WorkerIncidentCreateWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerIncidentCreateWriteRoutesConfig | string {
    return key === "config" ? config : "req_incident_create_routes";
  }

  const context: WorkerIncidentCreateWriteRoutesContext<WorkerIncidentCreateWriteRoutesConfig> = {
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
          c: WorkerIncidentCreateWriteRoutesContext<WorkerIncidentCreateWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerIncidentCreateWriteRoutes<
    WorkerIncidentCreateWriteRoutesConfig,
    TestDependencies,
    TestIncidentCreateInput,
    TestIncidentCreateResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerIncidentCreateWriteRoutes<
    WorkerIncidentCreateWriteRoutesConfig,
    TestDependencies,
    TestIncidentCreateInput,
    TestIncidentCreateResult
  >>[1] = {
    createEnterpriseIncident: vi.fn(async () => incidentCreateResult()),
    dependencies,
    inputFromRequest: vi.fn(async () => incidentCreateInput()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerIncidentCreateWriteRoutes<
    WorkerIncidentCreateWriteRoutesConfig,
    TestDependencies,
    TestIncidentCreateInput,
    TestIncidentCreateResult
  >(harness.app, options);

  return options;
}

describe("Worker incident create write route", () => {
  it("fails closed when incident creation writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const createEnterpriseIncident = vi.fn();
    const harness = createRouteHarness({
      config: incidentCreateWriteConfig({
        incidentCreateWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createEnterpriseIncident,
      inputFromRequest
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_incident_create_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createEnterpriseIncident).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing incident bodies", async () => {
    const inputFromRequest = vi.fn();
    const createEnterpriseIncident = vi.fn();
    const harness = createRouteHarness({
      config: incidentCreateWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      createEnterpriseIncident,
      inputFromRequest
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createEnterpriseIncident).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing incident bodies", async () => {
    const inputFromRequest = vi.fn();
    const createEnterpriseIncident = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      createEnterpriseIncident,
      inputFromRequest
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
    expect(createEnterpriseIncident).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing incident bodies", async () => {
    const inputFromRequest = vi.fn();
    const createEnterpriseIncident = vi.fn();
    const harness = createRouteHarness({
      request: incidentCreateRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      createEnterpriseIncident,
      inputFromRequest
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(createEnterpriseIncident).not.toHaveBeenCalled();
  });

  it("creates incidents through the delegated PostgreSQL write model", async () => {
    const requestBody = incidentCreateInput();
    const inputFromRequest = vi.fn(async () => requestBody);
    const createEnterpriseIncident = vi.fn(async () => incidentCreateResult());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      createEnterpriseIncident,
      inputFromRequest
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      result: incidentCreateResult(),
      success: true
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(createEnterpriseIncident).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: incidentCreateWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_incident_create_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError = new TestRouteError(409, "incident_policy_gate_blocked");
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createEnterpriseIncident: vi.fn(async () => {
        throw authorizationError;
      })
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "incident_policy_gate_blocked",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("TestRouteError");
  });

  it("redacts unexpected write failures and emits structured diagnostics", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      createEnterpriseIncident: vi.fn(async () => {
        throw new TypeError("postgres://tenant-password leaked in stack");
      })
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "incident_create_unavailable",
      requestId: "req_incident_create_routes",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("tenant-password");
    expect(consoleError).toHaveBeenCalledWith(
      JSON.stringify({
        error: "incident_create_write_model_failed",
        errorType: "TypeError",
        requestId: "req_incident_create_routes",
        service: serviceName
      })
    );

    consoleError.mockRestore();
  });
});
