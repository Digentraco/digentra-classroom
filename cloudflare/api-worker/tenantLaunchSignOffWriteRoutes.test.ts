import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerTenantLaunchSignOffWriteRoutes,
  type WorkerTenantLaunchSignOffWriteAuthorizationError,
  type WorkerTenantLaunchSignOffWriteRoutesConfig,
  type WorkerTenantLaunchSignOffWriteRoutesContext
} from "./tenantLaunchSignOffWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestTenantLaunchSignOffRequestBody = {
  acknowledgeCriticalRisks?: boolean;
  acknowledgeWarnings: boolean;
  note?: string;
};

type TestLaunchEvidencePacket = {
  ownerSignOff: {
    status: "pending" | "signed_off";
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerTenantLaunchSignOffWriteAuthorizationError["status"];

  constructor(status: WorkerTenantLaunchSignOffWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T13:30:00.000Z");

function tenantLaunchSignOffWriteConfig(
  overrides: Partial<WorkerTenantLaunchSignOffWriteRoutesConfig> = {}
): WorkerTenantLaunchSignOffWriteRoutesConfig {
  return {
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    tenantLaunchSignOffWriteModelEnabled: true,
    ...overrides
  };
}

function requestBody(): TestTenantLaunchSignOffRequestBody {
  return {
    acknowledgeCriticalRisks: true,
    acknowledgeWarnings: true,
    note: "Owner signs off after launch evidence review."
  };
}

function launchEvidencePacket(): TestLaunchEvidencePacket {
  return {
    ownerSignOff: {
      status: "signed_off"
    }
  };
}

function createRouteHarness(input: {
  config?: WorkerTenantLaunchSignOffWriteRoutesConfig;
  env?: WorkerTenantLaunchSignOffWriteRoutesContext<
    WorkerTenantLaunchSignOffWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerTenantLaunchSignOffWriteRoutesContext<
        WorkerTenantLaunchSignOffWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? tenantLaunchSignOffWriteConfig();
  const env = input.env ?? {
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/implementation/sign-off", {
      body: JSON.stringify(requestBody()),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Tenant-Id": "tenant_northview"
      },
      method: "POST"
    });

  function getContextValue(key: "config"): WorkerTenantLaunchSignOffWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerTenantLaunchSignOffWriteRoutesConfig | string {
    return key === "config" ? config : "req_tenant_launch_sign_off_routes";
  }

  const context: WorkerTenantLaunchSignOffWriteRoutesContext<
    WorkerTenantLaunchSignOffWriteRoutesConfig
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
          c: WorkerTenantLaunchSignOffWriteRoutesContext<
            WorkerTenantLaunchSignOffWriteRoutesConfig
          >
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
  overrides: Partial<Parameters<typeof registerWorkerTenantLaunchSignOffWriteRoutes<
    WorkerTenantLaunchSignOffWriteRoutesConfig,
    TestDependencies,
    TestTenantLaunchSignOffRequestBody,
    TestLaunchEvidencePacket
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerTenantLaunchSignOffWriteRoutes<
    WorkerTenantLaunchSignOffWriteRoutesConfig,
    TestDependencies,
    TestTenantLaunchSignOffRequestBody,
    TestLaunchEvidencePacket
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => requestBody()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    readLaunchEvidence: vi.fn(async () => launchEvidencePacket()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    signOffTenantLaunch: vi.fn(async () => undefined)
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerTenantLaunchSignOffWriteRoutes<
    WorkerTenantLaunchSignOffWriteRoutesConfig,
    TestDependencies,
    TestTenantLaunchSignOffRequestBody,
    TestLaunchEvidencePacket
  >(harness.app, options);

  return options;
}

describe("Worker tenant launch sign-off write route", () => {
  it("fails closed when tenant launch sign-off writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const readLaunchEvidence = vi.fn();
    const signOffTenantLaunch = vi.fn();
    const harness = createRouteHarness({
      config: tenantLaunchSignOffWriteConfig({
        tenantLaunchSignOffWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readLaunchEvidence,
      signOffTenantLaunch
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/sign-off")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_tenant_launch_sign_off_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(signOffTenantLaunch).not.toHaveBeenCalled();
    expect(readLaunchEvidence).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing sign-off bodies", async () => {
    const inputFromRequest = vi.fn();
    const readLaunchEvidence = vi.fn();
    const signOffTenantLaunch = vi.fn();
    const harness = createRouteHarness({
      config: tenantLaunchSignOffWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readLaunchEvidence,
      signOffTenantLaunch
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/sign-off")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(signOffTenantLaunch).not.toHaveBeenCalled();
    expect(readLaunchEvidence).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing sign-off bodies", async () => {
    const inputFromRequest = vi.fn();
    const readLaunchEvidence = vi.fn();
    const signOffTenantLaunch = vi.fn();
    const harness = createRouteHarness({
      env: {}
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readLaunchEvidence,
      signOffTenantLaunch
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/sign-off")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(signOffTenantLaunch).not.toHaveBeenCalled();
    expect(readLaunchEvidence).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing sign-off bodies", async () => {
    const inputFromRequest = vi.fn();
    const readLaunchEvidence = vi.fn();
    const signOffTenantLaunch = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/implementation/sign-off", {
        body: JSON.stringify(requestBody()),
        headers: {
          "Content-Type": "application/json"
        },
        method: "POST"
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readLaunchEvidence,
      signOffTenantLaunch
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/sign-off")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(signOffTenantLaunch).not.toHaveBeenCalled();
    expect(readLaunchEvidence).not.toHaveBeenCalled();
  });

  it("signs off tenant launch and returns the launch evidence packet", async () => {
    const parsedBody = requestBody();
    const packet = launchEvidencePacket();
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest: vi.fn(async () => parsedBody),
      readLaunchEvidence: vi.fn(async () => packet),
      signOffTenantLaunch: vi.fn(async () => undefined)
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/sign-off")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toEqual({
      packet,
      success: true
    });
    expect(options.inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.signOffTenantLaunch).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: tenantLaunchSignOffWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_tenant_launch_sign_off_routes",
      tenantExternalKey: "tenant_northview"
    });
    expect(options.readLaunchEvidence).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: tenantLaunchSignOffWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      generatedAt: fixedNow,
      now: fixedNow,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated authorization errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      signOffTenantLaunch: vi.fn(async () => {
        throw new TestRouteError(409, "tenant_launch_sign_off_gate_blocked");
      })
    });

    const response = await harness.routes
      .get("/api/enterprise/implementation/sign-off")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "tenant_launch_sign_off_gate_blocked",
      success: false
    });
  });

  it("redacts unexpected failures from responses", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      signOffTenantLaunch: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/implementation/sign-off")
        ?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "tenant_launch_sign_off_unavailable",
        requestId: "req_tenant_launch_sign_off_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("password");
      expect(consoleError).toHaveBeenCalledWith(
        JSON.stringify({
          error: "tenant_launch_sign_off_write_model_failed",
          errorType: "Error",
          requestId: "req_tenant_launch_sign_off_routes",
          service: serviceName
        })
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
