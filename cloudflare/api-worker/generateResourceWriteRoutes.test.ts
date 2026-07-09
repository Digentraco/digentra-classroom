import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerGenerateResourceWriteRoutes,
  type WorkerGenerateResourceWriteAuthorizationError,
  type WorkerGenerateResourceWriteRoutesConfig,
  type WorkerGenerateResourceWriteRoutesContext
} from "./generateResourceWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
  generateResourceText(input: unknown): Promise<unknown>;
};

type TestGenerateResourceInput = {
  colorMode: "color";
  detailLevel: "standard";
  difficulty: "grade_level";
  gradeLevel: string;
  includeAnswerKey: boolean;
  questionCount: number;
  resourceType: "worksheet";
  subject: "math";
  topic: string;
  visualStyle: "clean";
};

type TestGenerateResourceResult = {
  replayed: boolean;
  responseBody: Record<string, unknown>;
  responseStatus: 200 | 400 | 409 | 423 | 500 | 503;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerGenerateResourceWriteAuthorizationError["status"];

  constructor(status: WorkerGenerateResourceWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-06T09:15:00.000Z");

function generateResourceWriteConfig(
  overrides: Partial<WorkerGenerateResourceWriteRoutesConfig> = {}
): WorkerGenerateResourceWriteRoutesConfig {
  return {
    generateResourceTextModel: "gemini-2.5-flash",
    generateResourceTextProvider: "google",
    generateResourceWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function generateResourceInput(): TestGenerateResourceInput {
  return {
    colorMode: "color",
    detailLevel: "standard",
    difficulty: "grade_level",
    gradeLevel: "Grade 7",
    includeAnswerKey: true,
    questionCount: 8,
    resourceType: "worksheet",
    subject: "math",
    topic: "Linear equations in one variable",
    visualStyle: "clean"
  };
}

function generateResourceResult(
  overrides: Partial<TestGenerateResourceResult> = {}
): TestGenerateResourceResult {
  return {
    replayed: false,
    responseBody: {
      resource: {
        id: "res_linear_equations",
        title: "Linear Equations Practice"
      },
      success: true
    },
    responseStatus: 200,
    ...overrides
  };
}

function generateResourceRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/generate-resource", {
    body: JSON.stringify(generateResourceInput()),
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": "idem_generate_resource_routes",
      "X-Digentra-Tenant-Id": "tenant_northview",
      ...headers
    },
    method: "POST"
  });
}

function createRouteHarness(input: {
  config?: WorkerGenerateResourceWriteRoutesConfig;
  env?: WorkerGenerateResourceWriteRoutesContext<WorkerGenerateResourceWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const responseHeaders = new Headers();
  const routes = new Map<
    string,
    (
      c: WorkerGenerateResourceWriteRoutesContext<WorkerGenerateResourceWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? generateResourceWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? generateResourceRequest();

  function getContextValue(key: "config"): WorkerGenerateResourceWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerGenerateResourceWriteRoutesConfig | string {
    return key === "config" ? config : "req_generate_resource_routes";
  }

  const context: WorkerGenerateResourceWriteRoutesContext<WorkerGenerateResourceWriteRoutesConfig> = {
    env,
    req: {
      raw: request
    },
    get: getContextValue,
    header(name, value) {
      responseHeaders.set(name, value);
    },
    json(body, status = 200) {
      return new Response(JSON.stringify(body), {
        headers: responseHeaders,
        status
      });
    }
  };

  return {
    app: {
      post(
        path: string,
        handler: (
          c: WorkerGenerateResourceWriteRoutesContext<WorkerGenerateResourceWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    responseHeaders,
    routes
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerGenerateResourceWriteRoutes<
    WorkerGenerateResourceWriteRoutesConfig,
    TestDependencies,
    TestGenerateResourceInput,
    TestGenerateResourceResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString })),
    generateResourceText: vi.fn(async () => ({
      modelId: "gemini-2.5-flash",
      raw: {
        title: "Linear Equations Practice"
      }
    }))
  };
  const defaults: Parameters<typeof registerWorkerGenerateResourceWriteRoutes<
    WorkerGenerateResourceWriteRoutesConfig,
    TestDependencies,
    TestGenerateResourceInput,
    TestGenerateResourceResult
  >>[1] = {
    dependencies,
    generateResource: vi.fn(async () => generateResourceResult()),
    inputFromRequest: vi.fn(async () => generateResourceInput()),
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

  registerWorkerGenerateResourceWriteRoutes<
    WorkerGenerateResourceWriteRoutesConfig,
    TestDependencies,
    TestGenerateResourceInput,
    TestGenerateResourceResult
  >(harness.app, options);

  return options;
}

describe("Worker generate-resource write route", () => {
  it("fails closed when generate-resource writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const generateResource = vi.fn();
    const harness = createRouteHarness({
      config: generateResourceWriteConfig({
        generateResourceWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      generateResource,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/generate-resource")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_generate_resource_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(generateResource).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing generate-resource bodies", async () => {
    const inputFromRequest = vi.fn();
    const generateResource = vi.fn();
    const harness = createRouteHarness({
      config: generateResourceWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      generateResource,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/generate-resource")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(generateResource).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing generate-resource bodies", async () => {
    const inputFromRequest = vi.fn();
    const generateResource = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      generateResource,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/generate-resource")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(generateResource).not.toHaveBeenCalled();
  });

  it("requires a tenant header before parsing generate-resource bodies", async () => {
    const inputFromRequest = vi.fn();
    const generateResource = vi.fn();
    const harness = createRouteHarness({
      request: generateResourceRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      generateResource,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/generate-resource")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(generateResource).not.toHaveBeenCalled();
  });

  it("delegates parsed generate-resource requests with production session and provider config", async () => {
    const requestBody = generateResourceInput();
    const inputFromRequest = vi.fn(async () => requestBody);
    const generateResource = vi.fn(async () => generateResourceResult());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      generateResource,
      inputFromRequest
    });

    const response = await harness.routes.get("/api/generate-resource")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual(generateResourceResult().responseBody);
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(generateResource).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: generateResourceWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      generateResourceText: options.dependencies.generateResourceText,
      modelId: "gemini-2.5-flash",
      now: fixedNow,
      providerKey: "google",
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_generate_resource_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(harness.responseHeaders.get("X-Digentra-Idempotency-Replayed")).toBeNull();
  });

  it("marks replayed generate-resource responses for idempotent clients", async () => {
    const generateResource = vi.fn(async () =>
      generateResourceResult({
        replayed: true,
        responseBody: {
          error: "ai_generation_policy_preflight_blocked",
          success: false
        },
        responseStatus: 409
      })
    );
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      generateResource
    });

    const response = await harness.routes.get("/api/generate-resource")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "ai_generation_policy_preflight_blocked",
      success: false
    });
    expect(harness.responseHeaders.get("X-Digentra-Idempotency-Replayed")).toBe("true");
  });

  it("preserves generate-resource authorization failures", async () => {
    const generateResource = vi.fn(async () => {
      throw new TestRouteError(403, "permission_denied");
    });
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      generateResource
    });

    const response = await harness.routes.get("/api/generate-resource")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "permission_denied",
      success: false
    });
  });

  it("preserves 423 in-flight idempotency failures", async () => {
    const generateResource = vi.fn(async () => {
      throw new TestRouteError(423, "idempotency_key_processing");
    });
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      generateResource
    });

    const response = await harness.routes.get("/api/generate-resource")?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(423);
    expect(body).toEqual({
      error: "idempotency_key_processing",
      success: false
    });
  });

  it("redacts unexpected generate-resource failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const generateResource = vi.fn(async () => {
      throw new Error("postgres://hyperdrive.internal/digentra_classroom");
    });
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      generateResource
    });

    try {
      const response = await harness.routes.get("/api/generate-resource")?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "generate_resource_unavailable",
        requestId: "req_generate_resource_routes",
        success: false
      });
      expect(consoleError).toHaveBeenCalledTimes(1);
      expect(consoleError.mock.calls[0]?.[0]).toContain("generate_resource_write_model_failed");
      expect(consoleError.mock.calls[0]?.[0]).not.toContain("postgres://");
    } finally {
      consoleError.mockRestore();
    }
  });
});
