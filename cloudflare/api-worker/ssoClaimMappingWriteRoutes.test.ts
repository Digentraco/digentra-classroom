import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerSsoClaimMappingWriteRoutes,
  type WorkerSsoClaimMappingWriteAuthorizationError,
  type WorkerSsoClaimMappingWriteRoutesConfig,
  type WorkerSsoClaimMappingWriteRoutesContext
} from "./ssoClaimMappingWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestSsoClaimMappingInput = {
  allowStudentAccess: boolean;
  assignedRoles: string[];
  claimKey: string;
  matchType: "claim" | "email_domain" | "group";
  matchValue: string;
  organizationUnitId?: string;
  status: "enabled" | "disabled";
};

type TestSsoClaimMappingResult = TestSsoClaimMappingInput & {
  createdAt: string;
  id: string;
  tenantId: string;
  updatedAt: string;
  updatedByName: string;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerSsoClaimMappingWriteAuthorizationError["status"];

  constructor(status: WorkerSsoClaimMappingWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T23:10:00.000Z");

function ssoClaimMappingWriteConfig(
  overrides: Partial<WorkerSsoClaimMappingWriteRoutesConfig> = {}
): WorkerSsoClaimMappingWriteRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    ssoClaimMappingWriteModelEnabled: true,
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function ssoClaimMappingInput(): TestSsoClaimMappingInput {
  return {
    allowStudentAccess: false,
    assignedRoles: ["teacher"],
    claimKey: "groups",
    matchType: "group",
    matchValue: "staff",
    organizationUnitId: "ou_high_school",
    status: "enabled"
  };
}

function ssoClaimMappingResult(): TestSsoClaimMappingResult {
  return {
    ...ssoClaimMappingInput(),
    createdAt: "2026-07-05T23:10:00.000Z",
    id: "sso_map_staff",
    tenantId: "tenant_northview",
    updatedAt: "2026-07-05T23:10:00.000Z",
    updatedByName: "Security Admin"
  };
}

function createRouteHarness(input: {
  config?: WorkerSsoClaimMappingWriteRoutesConfig;
  env?: WorkerSsoClaimMappingWriteRoutesContext<WorkerSsoClaimMappingWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerSsoClaimMappingWriteRoutesContext<WorkerSsoClaimMappingWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? ssoClaimMappingWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/security/sso-claim-mappings", {
      body: JSON.stringify(ssoClaimMappingInput()),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "POST"
    });

  function getContextValue(key: "config"): WorkerSsoClaimMappingWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerSsoClaimMappingWriteRoutesConfig | string {
    return key === "config" ? config : "req_sso_claim_mapping_routes";
  }

  const context: WorkerSsoClaimMappingWriteRoutesContext<WorkerSsoClaimMappingWriteRoutesConfig> = {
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
          c: WorkerSsoClaimMappingWriteRoutesContext<WorkerSsoClaimMappingWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerSsoClaimMappingWriteRoutes<
    WorkerSsoClaimMappingWriteRoutesConfig,
    TestDependencies,
    TestSsoClaimMappingInput,
    TestSsoClaimMappingResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerSsoClaimMappingWriteRoutes<
    WorkerSsoClaimMappingWriteRoutesConfig,
    TestDependencies,
    TestSsoClaimMappingInput,
    TestSsoClaimMappingResult
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => ssoClaimMappingInput()),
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
    upsertSsoClaimMapping: vi.fn(async () => ssoClaimMappingResult())
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerSsoClaimMappingWriteRoutes<
    WorkerSsoClaimMappingWriteRoutesConfig,
    TestDependencies,
    TestSsoClaimMappingInput,
    TestSsoClaimMappingResult
  >(harness.app, options);

  return options;
}

describe("Worker SSO claim mapping write route", () => {
  it("fails closed when SSO claim mapping writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const upsertSsoClaimMapping = vi.fn();
    const harness = createRouteHarness({
      config: ssoClaimMappingWriteConfig({
        ssoClaimMappingWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      upsertSsoClaimMapping
    });

    const response = await harness.routes
      .get("/api/enterprise/security/sso-claim-mappings")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_sso_claim_mapping_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(upsertSsoClaimMapping).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing SSO claim mapping bodies", async () => {
    const inputFromRequest = vi.fn();
    const upsertSsoClaimMapping = vi.fn();
    const harness = createRouteHarness({
      config: ssoClaimMappingWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      upsertSsoClaimMapping
    });

    const response = await harness.routes
      .get("/api/enterprise/security/sso-claim-mappings")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(upsertSsoClaimMapping).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing SSO claim mapping bodies", async () => {
    const inputFromRequest = vi.fn();
    const upsertSsoClaimMapping = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      upsertSsoClaimMapping
    });

    const response = await harness.routes
      .get("/api/enterprise/security/sso-claim-mappings")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(upsertSsoClaimMapping).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing SSO claim mapping bodies", async () => {
    const inputFromRequest = vi.fn();
    const upsertSsoClaimMapping = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/security/sso-claim-mappings", {
        body: JSON.stringify(ssoClaimMappingInput()),
        headers: {
          "Content-Type": "application/json"
        },
        method: "POST"
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      upsertSsoClaimMapping
    });

    const response = await harness.routes
      .get("/api/enterprise/security/sso-claim-mappings")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(upsertSsoClaimMapping).not.toHaveBeenCalled();
  });

  it("upserts SSO claim mappings through the delegated write model", async () => {
    const requestBody = ssoClaimMappingInput();
    const mapping = ssoClaimMappingResult();
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest: vi.fn(async () => requestBody),
      upsertSsoClaimMapping: vi.fn(async () => mapping)
    });

    const response = await harness.routes
      .get("/api/enterprise/security/sso-claim-mappings")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      result: {
        mapping
      },
      success: true
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.upsertSsoClaimMapping).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: ssoClaimMappingWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody,
      requestId: "req_sso_claim_mapping_routes",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      upsertSsoClaimMapping: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_denied");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/security/sso-claim-mappings")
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
      upsertSsoClaimMapping: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/security/sso-claim-mappings")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "sso_claim_mapping_unavailable",
        requestId: "req_sso_claim_mapping_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("password");
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "sso_claim_mapping_write_model_failed",
          errorType: "Error",
          requestId: "req_sso_claim_mapping_routes",
          service: serviceName
        })
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
