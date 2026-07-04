import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerIncidentUpdateWriteRoutes,
  type WorkerIncidentUpdateWriteAuthorizationError,
  type WorkerIncidentUpdateWriteRoutesConfig,
  type WorkerIncidentUpdateWriteRoutesContext
} from "./incidentUpdateWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestIncidentUpdateInput = {
  note?: string;
  ownerUserId?: string;
  runbookStepId?: string;
  runbookStepStatus?: "pending" | "in_progress" | "completed" | "blocked";
  status?: "open" | "triaging" | "mitigating" | "resolved" | "postmortem_required";
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T06:10:00.000Z");

function incidentUpdateWriteConfig(
  overrides: Partial<WorkerIncidentUpdateWriteRoutesConfig> = {}
): WorkerIncidentUpdateWriteRoutesConfig {
  return {
    incidentUpdateWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerIncidentUpdateWriteRoutesConfig;
  env?: WorkerIncidentUpdateWriteRoutesContext<WorkerIncidentUpdateWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerIncidentUpdateWriteRoutesContext<WorkerIncidentUpdateWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? incidentUpdateWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    incidentId: "incident_identity_triage"
  };
  const request =
    input.request ??
    new Request(
      "https://api.digentra.example/api/enterprise/incidents/incident_identity_triage",
      {
        body: JSON.stringify({ status: "mitigating" }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }
    );

  function getContextValue(key: "config"): WorkerIncidentUpdateWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerIncidentUpdateWriteRoutesConfig | string {
    return key === "config" ? config : "req_incident_update_routes";
  }

  const context: WorkerIncidentUpdateWriteRoutesContext<WorkerIncidentUpdateWriteRoutesConfig> = {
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
          c: WorkerIncidentUpdateWriteRoutesContext<WorkerIncidentUpdateWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    routes
  };
}

function incidentUpdateInput(): TestIncidentUpdateInput {
  return {
    note: "Resolved after identity session review.",
    runbookStepId: "step_review_session",
    runbookStepStatus: "completed",
    status: "resolved"
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerIncidentUpdateWriteRoutes<
    WorkerIncidentUpdateWriteRoutesConfig,
    TestDependencies,
    TestIncidentUpdateInput
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerIncidentUpdateWriteRoutes<
    WorkerIncidentUpdateWriteRoutesConfig,
    TestDependencies,
    TestIncidentUpdateInput
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => incidentUpdateInput()),
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value?.trim() ?? ""),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    updateEnterpriseIncident: vi.fn(async () => ({
      incident: {
        id: "incident_identity_triage",
        status: "resolved"
      },
      queue: {
        active: 0,
        tenantId: "tenant_northview"
      }
    }))
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerIncidentUpdateWriteRoutes<
    WorkerIncidentUpdateWriteRoutesConfig,
    TestDependencies,
    TestIncidentUpdateInput
  >(harness.app, options);

  return options;
}

describe("Worker incident update write route", () => {
  it("fails closed when incident updates are disabled", async () => {
    const inputFromRequest = vi.fn();
    const updateEnterpriseIncident = vi.fn();
    const harness = createRouteHarness({
      config: incidentUpdateWriteConfig({
        incidentUpdateWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateEnterpriseIncident
    });

    const response = await harness.routes
      .get("/api/enterprise/incidents/:incidentId")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_incident_update_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateEnterpriseIncident).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing incident update bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateEnterpriseIncident = vi.fn();
    const harness = createRouteHarness({
      config: incidentUpdateWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateEnterpriseIncident
    });

    const response = await harness.routes
      .get("/api/enterprise/incidents/:incidentId")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateEnterpriseIncident).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing incident update bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateEnterpriseIncident = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateEnterpriseIncident
    });

    const response = await harness.routes
      .get("/api/enterprise/incidents/:incidentId")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateEnterpriseIncident).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing incident update bodies", async () => {
    const inputFromRequest = vi.fn();
    const updateEnterpriseIncident = vi.fn();
    const harness = createRouteHarness({
      request: new Request(
        "https://api.digentra.example/api/enterprise/incidents/incident_identity_triage",
        {
          body: JSON.stringify({ status: "mitigating" }),
          headers: {
            "Content-Type": "application/json"
          },
          method: "PATCH"
        }
      )
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      updateEnterpriseIncident
    });

    const response = await harness.routes
      .get("/api/enterprise/incidents/:incidentId")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateEnterpriseIncident).not.toHaveBeenCalled();
  });

  it("preserves delegated path parameter authorization errors", async () => {
    const inputFromRequest = vi.fn();
    const updateEnterpriseIncident = vi.fn();
    const authorizationError: WorkerIncidentUpdateWriteAuthorizationError = {
      code: "invalid_path_parameter",
      status: 400
    };
    const pathParam = vi.fn(() => {
      throw new Error("raw invalid incident id");
    });
    const harness = createRouteHarness({
      params: {
        incidentId: "../incident"
      }
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      isAuthorizationError: () => authorizationError,
      pathParam,
      updateEnterpriseIncident
    });

    const response = await harness.routes
      .get("/api/enterprise/incidents/:incidentId")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("raw invalid incident id");
    expect(pathParam).toHaveBeenCalledWith("../incident");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(updateEnterpriseIncident).not.toHaveBeenCalled();
  });

  it("updates incidents through the delegated write model", async () => {
    const requestBody = incidentUpdateInput();
    const inputFromRequest = vi.fn(async () => requestBody);
    const pathParam = vi.fn(() => "incident_identity_triage");
    const updateEnterpriseIncident = vi.fn(async () => ({
      incident: {
        id: "incident_identity_triage",
        status: "resolved"
      },
      queue: {
        active: 0,
        tenantId: "tenant_northview"
      }
    }));
    const harness = createRouteHarness({
      params: {
        incidentId: " incident_identity_triage "
      }
    });
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      pathParam,
      updateEnterpriseIncident
    });

    const response = await harness.routes
      .get("/api/enterprise/incidents/:incidentId")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        incident: {
          id: "incident_identity_triage",
          status: "resolved"
        },
        queue: {
          active: 0,
          tenantId: "tenant_northview"
        }
      },
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith(" incident_identity_triage ");
    expect(inputFromRequest).toHaveBeenCalledWith({
      incidentId: "incident_identity_triage",
      request: harness.context.req.raw
    });
    expect(updateEnterpriseIncident).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: incidentUpdateWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      incidentId: "incident_identity_triage",
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_incident_update_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerIncidentUpdateWriteAuthorizationError = {
      code: "enterprise_permission_denied",
      status: 403
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      updateEnterpriseIncident: vi.fn(async () => {
        throw new Error("simulated incident authorization failure");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/incidents/:incidentId")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated incident authorization failure");
  });

  it("redacts unexpected write failures and emits structured diagnostics", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      updateEnterpriseIncident: vi.fn(async () => {
        throw new TypeError("postgres://tenant-password leaked in stack");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/incidents/:incidentId")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "incident_update_unavailable",
      requestId: "req_incident_update_routes",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("tenant-password");
    expect(consoleError).toHaveBeenCalledWith(
      JSON.stringify({
        error: "incident_update_write_model_failed",
        errorType: "TypeError",
        requestId: "req_incident_update_routes",
        service: serviceName
      })
    );

    consoleError.mockRestore();
  });
});
