import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerSsoClaimsEvaluationWriteRoutes,
  type WorkerSsoClaimsEvaluationWriteAuthorizationError,
  type WorkerSsoClaimsEvaluationWriteRoutesConfig,
  type WorkerSsoClaimsEvaluationWriteRoutesContext
} from "./ssoClaimsEvaluationWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestSsoClaimsEvaluationInput = {
  claims: Record<string, string | string[] | boolean | number>;
  email: string;
};

type TestSsoClaimsEvaluationResult = {
  matchedMappings: string[];
  organizationUnitId?: string;
  roles: string[];
  status: "allowed" | "blocked";
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerSsoClaimsEvaluationWriteAuthorizationError["status"];

  constructor(status: WorkerSsoClaimsEvaluationWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T22:45:00.000Z");

function ssoClaimsEvaluationWriteConfig(
  overrides: Partial<WorkerSsoClaimsEvaluationWriteRoutesConfig> = {}
): WorkerSsoClaimsEvaluationWriteRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    ssoClaimsEvaluationWriteModelEnabled: true,
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function ssoClaimsEvaluationInput(): TestSsoClaimsEvaluationInput {
  return {
    claims: {
      email_verified: true,
      hd: "northview.edu",
      groups: ["teachers", "staff"]
    },
    email: "teacher@northview.edu"
  };
}

function ssoClaimsEvaluationResult(): TestSsoClaimsEvaluationResult {
  return {
    matchedMappings: ["mapping_staff"],
    organizationUnitId: "ou_high_school",
    roles: ["teacher"],
    status: "allowed"
  };
}

function createRouteHarness(input: {
  config?: WorkerSsoClaimsEvaluationWriteRoutesConfig;
  env?: WorkerSsoClaimsEvaluationWriteRoutesContext<WorkerSsoClaimsEvaluationWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerSsoClaimsEvaluationWriteRoutesContext<WorkerSsoClaimsEvaluationWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? ssoClaimsEvaluationWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/security/sso-claims/evaluate", {
      body: JSON.stringify(ssoClaimsEvaluationInput()),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "POST"
    });

  function getContextValue(key: "config"): WorkerSsoClaimsEvaluationWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerSsoClaimsEvaluationWriteRoutesConfig | string {
    return key === "config" ? config : "req_sso_claims_evaluation_routes";
  }

  const context: WorkerSsoClaimsEvaluationWriteRoutesContext<WorkerSsoClaimsEvaluationWriteRoutesConfig> = {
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
          c: WorkerSsoClaimsEvaluationWriteRoutesContext<WorkerSsoClaimsEvaluationWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerSsoClaimsEvaluationWriteRoutes<
    WorkerSsoClaimsEvaluationWriteRoutesConfig,
    TestDependencies,
    TestSsoClaimsEvaluationInput,
    TestSsoClaimsEvaluationResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerSsoClaimsEvaluationWriteRoutes<
    WorkerSsoClaimsEvaluationWriteRoutesConfig,
    TestDependencies,
    TestSsoClaimsEvaluationInput,
    TestSsoClaimsEvaluationResult
  >>[1] = {
    dependencies,
    evaluateSsoClaims: vi.fn(async () => ssoClaimsEvaluationResult()),
    inputFromRequest: vi.fn(async () => ssoClaimsEvaluationInput()),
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

  registerWorkerSsoClaimsEvaluationWriteRoutes<
    WorkerSsoClaimsEvaluationWriteRoutesConfig,
    TestDependencies,
    TestSsoClaimsEvaluationInput,
    TestSsoClaimsEvaluationResult
  >(harness.app, options);

  return options;
}

describe("Worker SSO claims evaluation write route", () => {
  it("fails closed when SSO claims evaluation writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const evaluateSsoClaims = vi.fn();
    const harness = createRouteHarness({
      config: ssoClaimsEvaluationWriteConfig({
        ssoClaimsEvaluationWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      evaluateSsoClaims,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/security/sso-claims/evaluate")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_sso_claims_evaluation_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(evaluateSsoClaims).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing SSO claims bodies", async () => {
    const inputFromRequest = vi.fn();
    const evaluateSsoClaims = vi.fn();
    const harness = createRouteHarness({
      config: ssoClaimsEvaluationWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      evaluateSsoClaims,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/security/sso-claims/evaluate")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(evaluateSsoClaims).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing SSO claims bodies", async () => {
    const inputFromRequest = vi.fn();
    const evaluateSsoClaims = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      evaluateSsoClaims,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/security/sso-claims/evaluate")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(evaluateSsoClaims).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing SSO claims bodies", async () => {
    const inputFromRequest = vi.fn();
    const evaluateSsoClaims = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/security/sso-claims/evaluate", {
        body: JSON.stringify(ssoClaimsEvaluationInput()),
        headers: {
          "Content-Type": "application/json"
        },
        method: "POST"
      })
    });
    registerHarnessRoutes(harness, {
      evaluateSsoClaims,
      inputFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/security/sso-claims/evaluate")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(evaluateSsoClaims).not.toHaveBeenCalled();
  });

  it("evaluates SSO claims through the delegated write model", async () => {
    const requestBody = ssoClaimsEvaluationInput();
    const evaluation = ssoClaimsEvaluationResult();
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      evaluateSsoClaims: vi.fn(async () => evaluation),
      inputFromRequest: vi.fn(async () => requestBody)
    });

    const response = await harness.routes
      .get("/api/enterprise/security/sso-claims/evaluate")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      evaluation,
      success: true
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.evaluateSsoClaims).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: ssoClaimsEvaluationWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_sso_claims_evaluation_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      evaluateSsoClaims: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_denied");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/security/sso-claims/evaluate")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
  });

  it("redacts unexpected failures from responses", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      evaluateSsoClaims: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/security/sso-claims/evaluate")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "sso_claims_evaluation_unavailable",
        requestId: "req_sso_claims_evaluation_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("password");
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "sso_claims_evaluation_write_model_failed",
          errorType: "Error",
          requestId: "req_sso_claims_evaluation_routes",
          service: serviceName
        })
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
