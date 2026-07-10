import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerIdpDirectorySyncJobWriteRoutes,
  type WorkerIdpDirectorySyncJobWriteAuthorizationError,
  type WorkerIdpDirectorySyncJobWriteRoutesConfig,
  type WorkerIdpDirectorySyncJobWriteRoutesContext
} from "./idpDirectorySyncJobWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestIdpDirectoryUser = {
  email: string;
  externalId: string;
  groups: string[];
  name: string;
  status: "active" | "inactive";
};

type TestIdpDirectorySyncJobInput = {
  adapter?: "google_workspace" | "microsoft_entra";
  enabled: boolean;
  frequency: "daily" | "manual";
  mode: "apply" | "dry_run";
  providerName: string;
  sampleUsers: TestIdpDirectoryUser[];
  webhookEnabled?: boolean;
  webhookSecret?: string;
};

type TestEnterpriseSnapshot = {
  idpDirectorySyncJobs: {
    id: string;
    providerName: string;
    status: "scheduled" | "paused";
  }[];
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerIdpDirectorySyncJobWriteAuthorizationError["status"];

  constructor(status: WorkerIdpDirectorySyncJobWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/security/idp-directory-sync/jobs";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T15:10:00.000Z");

function idpDirectorySyncJobWriteConfig(
  overrides: Partial<WorkerIdpDirectorySyncJobWriteRoutesConfig> = {}
): WorkerIdpDirectorySyncJobWriteRoutesConfig {
  return {
    idpDirectorySyncJobWriteModelEnabled: true,
    sessionTokenAudience: "digentra-classroom-api",
    tenantDataHyperdriveCacheDisabled: true,
    ...overrides
  };
}

function sampleUser(): TestIdpDirectoryUser {
  return {
    email: "teacher@northview.edu",
    externalId: "google_user_001",
    groups: ["Teachers"],
    name: "Northview Teacher",
    status: "active"
  };
}

function requestBody(): TestIdpDirectorySyncJobInput {
  return {
    adapter: "google_workspace",
    enabled: true,
    frequency: "daily",
    mode: "apply",
    providerName: "Google Workspace",
    sampleUsers: [sampleUser()],
    webhookEnabled: true,
    webhookSecret: "idp-webhook-secret-value"
  };
}

function enterpriseSnapshot(): TestEnterpriseSnapshot {
  return {
    idpDirectorySyncJobs: [
      {
        id: "idp_sync_job_google_workspace_daily",
        providerName: "Google Workspace",
        status: "scheduled"
      }
    ]
  };
}

function idpDirectorySyncJobRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/security/idp-directory-sync/jobs", {
    body: JSON.stringify(requestBody()),
    headers: {
      "Content-Type": "application/json",
      "X-Digentra-Tenant-Id": "tenant_northview",
      ...headers
    },
    method: "POST"
  });
}

function createRouteHarness(input: {
  config?: WorkerIdpDirectorySyncJobWriteRoutesConfig;
  env?: WorkerIdpDirectorySyncJobWriteRoutesContext<
    WorkerIdpDirectorySyncJobWriteRoutesConfig
  >["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerIdpDirectorySyncJobWriteRoutesContext<
        WorkerIdpDirectorySyncJobWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? idpDirectorySyncJobWriteConfig();
  const env = input.env ?? {
    ENTERPRISE_IDP_WEBHOOK_SECRET_ENCRYPTION_KEY: "kms-wrapped-idp-secret-key",
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? idpDirectorySyncJobRequest();

  function getContextValue(key: "config"): WorkerIdpDirectorySyncJobWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerIdpDirectorySyncJobWriteRoutesConfig | string {
    return key === "config" ? config : "req_idp_directory_sync_job_routes";
  }

  const context: WorkerIdpDirectorySyncJobWriteRoutesContext<
    WorkerIdpDirectorySyncJobWriteRoutesConfig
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
          c: WorkerIdpDirectorySyncJobWriteRoutesContext<
            WorkerIdpDirectorySyncJobWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerIdpDirectorySyncJobWriteRoutes<
    WorkerIdpDirectorySyncJobWriteRoutesConfig,
    TestDependencies,
    TestIdpDirectorySyncJobInput,
    TestEnterpriseSnapshot
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerIdpDirectorySyncJobWriteRoutes<
    WorkerIdpDirectorySyncJobWriteRoutesConfig,
    TestDependencies,
    TestIdpDirectorySyncJobInput,
    TestEnterpriseSnapshot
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
    readEnterpriseSnapshot: vi.fn(async () => enterpriseSnapshot()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    upsertIdpDirectorySyncJob: vi.fn(async () => undefined)
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerIdpDirectorySyncJobWriteRoutes<
    WorkerIdpDirectorySyncJobWriteRoutesConfig,
    TestDependencies,
    TestIdpDirectorySyncJobInput,
    TestEnterpriseSnapshot
  >(harness.app, options);

  return options;
}

describe("Worker IdP directory sync job write route", () => {
  it("fails closed when IdP directory sync job writes are disabled", async () => {
    const inputFromRequest = vi.fn();
    const upsertIdpDirectorySyncJob = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: idpDirectorySyncJobWriteConfig({
        idpDirectorySyncJobWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      upsertIdpDirectorySyncJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_idp_directory_sync_job_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(upsertIdpDirectorySyncJob).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing job bodies", async () => {
    const inputFromRequest = vi.fn();
    const upsertIdpDirectorySyncJob = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      config: idpDirectorySyncJobWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      upsertIdpDirectorySyncJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(upsertIdpDirectorySyncJob).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing job bodies", async () => {
    const inputFromRequest = vi.fn();
    const upsertIdpDirectorySyncJob = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      env: {
        ENTERPRISE_IDP_WEBHOOK_SECRET_ENCRYPTION_KEY: "kms-wrapped-idp-secret-key"
      }
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      upsertIdpDirectorySyncJob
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
    expect(upsertIdpDirectorySyncJob).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing job bodies", async () => {
    const inputFromRequest = vi.fn();
    const upsertIdpDirectorySyncJob = vi.fn();
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness({
      request: idpDirectorySyncJobRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      upsertIdpDirectorySyncJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(upsertIdpDirectorySyncJob).not.toHaveBeenCalled();
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("upserts the delegated IdP directory sync job and returns the readback snapshot", async () => {
    const parsedBody = requestBody();
    const inputFromRequest = vi.fn(async () => parsedBody);
    const upsertIdpDirectorySyncJob = vi.fn(async () => undefined);
    const readEnterpriseSnapshot = vi.fn(async () => enterpriseSnapshot());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      readEnterpriseSnapshot,
      upsertIdpDirectorySyncJob
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(201);
    expect(body).toEqual({
      snapshot: enterpriseSnapshot(),
      success: true
    });
    expect(inputFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(upsertIdpDirectorySyncJob).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: idpDirectorySyncJobWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_idp_directory_sync_job_routes",
      tenantExternalKey: "tenant_northview",
      webhookSecretEncryptionKey: "kms-wrapped-idp-secret-key"
    });
    expect(readEnterpriseSnapshot).toHaveBeenCalledWith({
      audience: "digentra-classroom-api",
      config: idpDirectorySyncJobWriteConfig(),
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      dependencies: options.dependencies,
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
    expect(JSON.stringify(body)).not.toContain("kms-wrapped-idp-secret-key");
    expect(JSON.stringify(body)).not.toContain("idp-webhook-secret-value");
  });

  it("preserves delegated authorization errors", async () => {
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      readEnterpriseSnapshot,
      upsertIdpDirectorySyncJob: vi.fn(async () => {
        throw new TestRouteError(403, "enterprise_permission_required");
      })
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(403);
    expect(body).toEqual({
      error: "enterprise_permission_required",
      success: false
    });
    expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
  });

  it("redacts unexpected sync job failures from responses", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const readEnterpriseSnapshot = vi.fn();
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      readEnterpriseSnapshot,
      upsertIdpDirectorySyncJob: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid");
      })
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "idp_directory_sync_job_unavailable",
        requestId: "req_idp_directory_sync_job_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(JSON.stringify(body)).not.toContain("kms-wrapped-idp-secret-key");
      expect(readEnterpriseSnapshot).not.toHaveBeenCalled();
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('"error":"idp_directory_sync_job_write_model_failed"')
      );
      expect(consoleError.mock.calls.flat().join(" ")).not.toContain("postgres://");
      expect(consoleError.mock.calls.flat().join(" ")).not.toContain(
        "kms-wrapped-idp-secret-key"
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
