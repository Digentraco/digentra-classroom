import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAssignmentRubricWriteRoutes,
  type WorkerAssignmentRubricWriteAuthorizationError,
  type WorkerAssignmentRubricWriteRoutesConfig,
  type WorkerAssignmentRubricWriteRoutesContext
} from "./assignmentRubricWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-04T20:30:00.000Z");

function assignmentRubricWriteConfig(
  overrides: Partial<WorkerAssignmentRubricWriteRoutesConfig> = {}
): WorkerAssignmentRubricWriteRoutesConfig {
  return {
    assignmentRubricWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerAssignmentRubricWriteRoutesConfig;
  env?: WorkerAssignmentRubricWriteRoutesContext<WorkerAssignmentRubricWriteRoutesConfig>["env"];
  params?: Record<string, string | undefined>;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAssignmentRubricWriteRoutesContext<WorkerAssignmentRubricWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? assignmentRubricWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const params = input.params ?? {
    id: "assignment_eco_001"
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/assignments/assignment_eco_001/rubric", {
      headers: {
        "X-Digentra-Tenant-Id": "tenant_northview"
      }
    });

  function getContextValue(key: "config"): WorkerAssignmentRubricWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAssignmentRubricWriteRoutesConfig | string {
    return key === "config" ? config : "req_assignment_rubric_routes";
  }

  const context: WorkerAssignmentRubricWriteRoutesContext<WorkerAssignmentRubricWriteRoutesConfig> = {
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
      put(
        path: string,
        handler: (
          c: WorkerAssignmentRubricWriteRoutesContext<WorkerAssignmentRubricWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerAssignmentRubricWriteRoutes<
    WorkerAssignmentRubricWriteRoutesConfig,
    TestDependencies
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAssignmentRubricWriteRoutes<
    WorkerAssignmentRubricWriteRoutesConfig,
    TestDependencies
  >>[1] = {
    dependencies,
    isAuthorizationError: () => undefined,
    now: () => fixedNow,
    pathParam: vi.fn((value) => value ?? ""),
    rubricInputFromRequest: vi.fn(async () => ({ criteria: [] })),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    upsertAssignmentRubric: vi.fn(async () => ({ rubric: { id: "rubric_001" } }))
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAssignmentRubricWriteRoutes<
    WorkerAssignmentRubricWriteRoutesConfig,
    TestDependencies
  >(harness.app, options);

  return options;
}

describe("Worker assignment rubric write route", () => {
  it("fails closed when assignment rubric writes are disabled", async () => {
    const rubricInputFromRequest = vi.fn();
    const upsertAssignmentRubric = vi.fn();
    const harness = createRouteHarness({
      config: assignmentRubricWriteConfig({
        assignmentRubricWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      rubricInputFromRequest,
      upsertAssignmentRubric
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/rubric")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_assignment_rubric_write_model_route_disabled",
      success: false
    });
    expect(rubricInputFromRequest).not.toHaveBeenCalled();
    expect(upsertAssignmentRubric).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing assignment rubric bodies", async () => {
    const rubricInputFromRequest = vi.fn();
    const upsertAssignmentRubric = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      rubricInputFromRequest,
      upsertAssignmentRubric
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/rubric")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(rubricInputFromRequest).not.toHaveBeenCalled();
    expect(upsertAssignmentRubric).not.toHaveBeenCalled();
  });

  it("passes sanitized assignment ids and parsed rubric bodies to the delegated writer", async () => {
    const requestBody = {
      criteria: [{ id: "criterion_001", points: 4 }]
    };
    const pathParam = vi.fn(() => "assignment_eco_clean");
    const rubricInputFromRequest = vi.fn(async () => requestBody);
    const upsertAssignmentRubric = vi.fn(async () => ({ rubric: { id: "rubric_assignment_001" } }));
    const harness = createRouteHarness({
      params: {
        id: " assignment_eco_clean "
      }
    });
    const options = registerHarnessRoutes(harness, {
      pathParam,
      rubricInputFromRequest,
      upsertAssignmentRubric
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/rubric")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        rubric: {
          id: "rubric_assignment_001"
        }
      },
      success: true
    });
    expect(pathParam).toHaveBeenCalledWith(" assignment_eco_clean ");
    expect(rubricInputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(upsertAssignmentRubric).toHaveBeenCalledWith({
      assignmentId: "assignment_eco_clean",
      audience: "digentra-classroom-api",
      config: assignmentRubricWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_assignment_rubric_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors without leaking internals", async () => {
    const authorizationError: WorkerAssignmentRubricWriteAuthorizationError = {
      code: "enterprise_session_required",
      status: 401
    };
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      isAuthorizationError: () => authorizationError,
      upsertAssignmentRubric: vi.fn(async () => {
        throw new Error("simulated rubric failure");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/assignments/:id/rubric")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("simulated rubric failure");
  });
});
