import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerAiJobSubmissionWriteRoutes,
  type WorkerAiJobSubmissionWriteAuthorizationError,
  type WorkerAiJobSubmissionWriteRoutesConfig,
  type WorkerAiJobSubmissionWriteRoutesContext
} from "./aiJobSubmissionWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestAiJobSubmissionInput = {
  input: {
    prompt: string;
  };
  metadata?: {
    classroomId?: string;
  };
  modality: "text" | "image" | "video" | "audio" | "3d";
  modelId: string;
};

type TestAiJobSubmissionResult = {
  replayed: boolean;
  responseBody: {
    job?: {
      id: string;
      status: "queued";
    };
    success: boolean;
  };
  responseStatus: 200 | 202 | 400 | 409 | 500;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerAiJobSubmissionWriteAuthorizationError["status"];

  constructor(status: WorkerAiJobSubmissionWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/ai/jobs";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-07T09:45:00.000Z");

function aiJobSubmissionConfig(
  overrides: Partial<WorkerAiJobSubmissionWriteRoutesConfig> = {}
): WorkerAiJobSubmissionWriteRoutesConfig {
  return {
    aiJobSubmissionWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function aiJobSubmissionInput(): TestAiJobSubmissionInput {
  return {
    input: {
      prompt: "Create a tenant-scoped lesson plan"
    },
    metadata: {
      classroomId: "classroom_001"
    },
    modality: "text",
    modelId: "gemini-3.5-flash"
  };
}

function queuedAiJobResult(
  overrides: Partial<TestAiJobSubmissionResult> = {}
): TestAiJobSubmissionResult {
  return {
    replayed: false,
    responseBody: {
      job: {
        id: "job_ai_generation_001",
        status: "queued"
      },
      success: true
    },
    responseStatus: 202,
    ...overrides
  };
}

function aiJobSubmissionRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
    body: JSON.stringify(aiJobSubmissionInput()),
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": "idem_ai_job_001",
      "X-Digentra-Tenant-Id": "tenant_northview",
      ...headers
    },
    method: "POST"
  });
}

function createRouteHarness(input: {
  config?: WorkerAiJobSubmissionWriteRoutesConfig;
  env?: WorkerAiJobSubmissionWriteRoutesContext<
    WorkerAiJobSubmissionWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerAiJobSubmissionWriteRoutesContext<
        WorkerAiJobSubmissionWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const responseHeaders = new Headers();
  const config = input.config ?? aiJobSubmissionConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? aiJobSubmissionRequest();

  function getContextValue(key: "config"): WorkerAiJobSubmissionWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerAiJobSubmissionWriteRoutesConfig | string {
    return key === "config" ? config : "req_ai_job_submission_routes";
  }

  const context: WorkerAiJobSubmissionWriteRoutesContext<
    WorkerAiJobSubmissionWriteRoutesConfig
  > = {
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
          c: WorkerAiJobSubmissionWriteRoutesContext<
            WorkerAiJobSubmissionWriteRoutesConfig
          >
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
  overrides: Partial<Parameters<typeof registerWorkerAiJobSubmissionWriteRoutes<
    WorkerAiJobSubmissionWriteRoutesConfig,
    TestDependencies,
    TestAiJobSubmissionInput,
    TestAiJobSubmissionResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerAiJobSubmissionWriteRoutes<
    WorkerAiJobSubmissionWriteRoutesConfig,
    TestDependencies,
    TestAiJobSubmissionInput,
    TestAiJobSubmissionResult
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => aiJobSubmissionInput()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    submitAiGenerationJob: vi.fn(async () => queuedAiJobResult())
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerAiJobSubmissionWriteRoutes<
    WorkerAiJobSubmissionWriteRoutesConfig,
    TestDependencies,
    TestAiJobSubmissionInput,
    TestAiJobSubmissionResult
  >(harness.app, options);

  return options;
}

describe("Worker AI job submission write route", () => {
  it("fails closed when AI job submission writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const submitAiGenerationJob = vi.fn();
    const harness = createRouteHarness({
      config: aiJobSubmissionConfig({
        aiJobSubmissionWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      submitAiGenerationJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_job_submission_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(submitAiGenerationJob).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing job bodies", async () => {
    const inputFromRequest = vi.fn();
    const submitAiGenerationJob = vi.fn();
    const harness = createRouteHarness({
      config: aiJobSubmissionConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      submitAiGenerationJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(submitAiGenerationJob).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing job bodies", async () => {
    const inputFromRequest = vi.fn();
    const submitAiGenerationJob = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      submitAiGenerationJob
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
    expect(submitAiGenerationJob).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing job bodies", async () => {
    const inputFromRequest = vi.fn();
    const submitAiGenerationJob = vi.fn();
    const harness = createRouteHarness({
      request: aiJobSubmissionRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      submitAiGenerationJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(submitAiGenerationJob).not.toHaveBeenCalled();
  });

  it("submits AI generation jobs through the delegated PostgreSQL command", async () => {
    const jobInput = aiJobSubmissionInput();
    const result = queuedAiJobResult();
    const inputFromRequest = vi.fn(async () => jobInput);
    const submitAiGenerationJob = vi.fn(async () => result);
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      submitAiGenerationJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(202);
    expect(body).toEqual(result.responseBody);
    expect(response?.headers.get("X-Digentra-Idempotency-Replayed")).toBeNull();
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(submitAiGenerationJob).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: aiJobSubmissionConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      jobInput,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("marks completed idempotency replays on the response", async () => {
    const replayed = queuedAiJobResult({
      replayed: true,
      responseStatus: 200
    });
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      submitAiGenerationJob: vi.fn(async () => replayed)
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual(replayed.responseBody);
    expect(response?.headers.get("X-Digentra-Idempotency-Replayed")).toBe("true");
  });

  it("maps delegated authorization errors without redacting route codes", async () => {
    const inputFromRequest = vi.fn(async () => aiJobSubmissionInput());
    const submitAiGenerationJob = vi.fn(async () => {
      throw new TestRouteError(409, "idempotency_payload_conflict");
    });
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      inputFromRequest,
      submitAiGenerationJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "idempotency_payload_conflict",
      success: false
    });
  });

  it("redacts unexpected PostgreSQL submission failures", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      submitAiGenerationJob: vi.fn(async () => {
        throw new Error("postgres://secret.internal leaked");
      })
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "ai_job_submission_unavailable",
        requestId: "req_ai_job_submission_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(errorSpy).toHaveBeenCalledWith(
        JSON.stringify({
          error: "ai_job_submission_write_failed",
          errorType: "Error",
          requestId: "req_ai_job_submission_routes",
          service: serviceName
        })
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
