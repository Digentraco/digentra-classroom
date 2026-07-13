import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerIdpDirectoryWebhookWriteRoutes,
  type WorkerIdpDirectoryWebhookWriteAuthorizationError,
  type WorkerIdpDirectoryWebhookWriteRoutesConfig,
  type WorkerIdpDirectoryWebhookWriteRoutesContext
} from "./idpDirectoryWebhookWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestWebhookInput = {
  jobId: string;
  signature: string;
  timestamp: string;
  users: {
    email: string;
    status: "active" | "suspended";
  }[];
};

type TestIdpDirectoryEvent = {
  id: string;
  jobId: string;
  status: "completed" | "processing";
};

type TestIdpDirectoryJob = {
  id: string;
  providerName: string;
  webhookEnabled: boolean;
};

type TestIdpDirectorySyncRun = {
  id: string;
  status: "completed" | "running";
};

type TestWebhookResult = {
  event: TestIdpDirectoryEvent;
  job: TestIdpDirectoryJob;
  replayed: boolean;
  syncRun: TestIdpDirectorySyncRun;
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerIdpDirectoryWebhookWriteAuthorizationError["status"];

  constructor(status: WorkerIdpDirectoryWebhookWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/security/idp-directory-sync/webhook/:jobId";
const serviceName = "digentra-classroom-api";
const fixedNow = new Date("2026-07-05T18:45:00.000Z");

function webhookConfig(
  overrides: Partial<WorkerIdpDirectoryWebhookWriteRoutesConfig> = {}
): WorkerIdpDirectoryWebhookWriteRoutesConfig {
  return {
    idpDirectoryWebhookWriteModelEnabled: true,
    tenantDataHyperdriveCacheDisabled: true,
    workerAppRateLimitMax: 100,
    workerAppRateLimitStore: "postgres",
    workerAppRateLimitWindowMs: 60_000,
    ...overrides
  };
}

function webhookInput(): TestWebhookInput {
  return {
    jobId: "idp_sync_job_google_workspace_daily",
    signature: "sha256=abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789",
    timestamp: "2026-07-05T18:45:00.000Z",
    users: [
      {
        email: "teacher@northview.example",
        status: "active"
      }
    ]
  };
}

function idpEvent(status: TestIdpDirectoryEvent["status"] = "completed"): TestIdpDirectoryEvent {
  return {
    id: "idp_event_google_workspace_webhook",
    jobId: "idp_sync_job_google_workspace_daily",
    status
  };
}

function idpJob(): TestIdpDirectoryJob {
  return {
    id: "idp_sync_job_google_workspace_daily",
    providerName: "Google Workspace",
    webhookEnabled: true
  };
}

function syncRun(status: TestIdpDirectorySyncRun["status"] = "completed"): TestIdpDirectorySyncRun {
  return {
    id: "idp_sync_run_google_workspace_webhook",
    status
  };
}

function webhookResult(input: {
  replayed?: boolean;
  syncRunStatus?: TestIdpDirectorySyncRun["status"];
} = {}): TestWebhookResult {
  return {
    event: idpEvent(input.syncRunStatus === "running" ? "processing" : "completed"),
    job: idpJob(),
    replayed: input.replayed ?? false,
    syncRun: syncRun(input.syncRunStatus ?? "completed")
  };
}

function webhookRequest(headers: Record<string, string> = {}) {
  return new Request(
    "https://api.digentra.example/api/enterprise/security/idp-directory-sync/webhook/idp_sync_job_google_workspace_daily",
    {
      body: JSON.stringify({
        users: [
          {
            email: "teacher@northview.example",
            status: "active"
          }
        ]
      }),
      headers: {
        "Content-Type": "application/json",
        "X-Digentra-Idp-Signature":
          "sha256=abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789",
        "X-Digentra-Idp-Timestamp": "2026-07-05T18:45:00.000Z",
        "X-Digentra-Tenant-Id": "tenant_northview",
        ...headers
      },
      method: "POST"
    }
  );
}

function createRouteHarness(input: {
  config?: WorkerIdpDirectoryWebhookWriteRoutesConfig;
  env?: WorkerIdpDirectoryWebhookWriteRoutesContext<
    WorkerIdpDirectoryWebhookWriteRoutesConfig
  >["env"];
  jobIdParam?: string;
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerIdpDirectoryWebhookWriteRoutesContext<
        WorkerIdpDirectoryWebhookWriteRoutesConfig
      >
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? webhookConfig();
  const env = input.env ?? {
    ENTERPRISE_IDP_WEBHOOK_SECRET_ENCRYPTION_KEY: "local-test-idp-webhook-secret-key",
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? webhookRequest();
  const jobIdParam = input.jobIdParam ?? "idp_sync_job_google_workspace_daily";

  function getContextValue(key: "config"): WorkerIdpDirectoryWebhookWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerIdpDirectoryWebhookWriteRoutesConfig | string {
    return key === "config" ? config : "req_idp_directory_webhook_routes";
  }

  const context: WorkerIdpDirectoryWebhookWriteRoutesContext<
    WorkerIdpDirectoryWebhookWriteRoutesConfig
  > = {
    env,
    req: {
      param(key: "jobId") {
        if (key !== "jobId") {
          throw new Error(`Unexpected route param: ${key}`);
        }

        return jobIdParam;
      },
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
          c: WorkerIdpDirectoryWebhookWriteRoutesContext<
            WorkerIdpDirectoryWebhookWriteRoutesConfig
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
  overrides: Partial<Parameters<typeof registerWorkerIdpDirectoryWebhookWriteRoutes<
    WorkerIdpDirectoryWebhookWriteRoutesConfig,
    TestDependencies,
    TestWebhookInput,
    TestWebhookResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerIdpDirectoryWebhookWriteRoutes<
    WorkerIdpDirectoryWebhookWriteRoutesConfig,
    TestDependencies,
    TestWebhookInput,
    TestWebhookResult
  >>[1] = {
    dependencies,
    inputFromRequest: vi.fn(async () => webhookInput()),
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    now: () => fixedNow,
    runIdpDirectoryWebhook: vi.fn(async () => webhookResult()),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerIdpDirectoryWebhookWriteRoutes<
    WorkerIdpDirectoryWebhookWriteRoutesConfig,
    TestDependencies,
    TestWebhookInput,
    TestWebhookResult
  >(harness.app, options);

  return options;
}

describe("Worker IdP directory webhook write route", () => {
  it("fails closed when IdP directory webhooks are disabled", async () => {
    const inputFromRequest = vi.fn();
    const runIdpDirectoryWebhook = vi.fn();
    const harness = createRouteHarness({
      config: webhookConfig({
        idpDirectoryWebhookWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      runIdpDirectoryWebhook
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_idp_directory_webhook_write_model_route_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(runIdpDirectoryWebhook).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing webhook bodies", async () => {
    const inputFromRequest = vi.fn();
    const runIdpDirectoryWebhook = vi.fn();
    const harness = createRouteHarness({
      config: webhookConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      runIdpDirectoryWebhook
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(runIdpDirectoryWebhook).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing webhook bodies", async () => {
    const inputFromRequest = vi.fn();
    const runIdpDirectoryWebhook = vi.fn();
    const harness = createRouteHarness({
      env: {
        ENTERPRISE_IDP_WEBHOOK_SECRET_ENCRYPTION_KEY: "local-test-idp-webhook-secret-key"
      }
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      runIdpDirectoryWebhook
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
    expect(runIdpDirectoryWebhook).not.toHaveBeenCalled();
  });

  it("requires tenant context before parsing signed webhook bodies", async () => {
    const inputFromRequest = vi.fn();
    const runIdpDirectoryWebhook = vi.fn();
    const harness = createRouteHarness({
      request: webhookRequest({
        "X-Digentra-Tenant-Id": ""
      })
    });
    registerHarnessRoutes(harness, {
      inputFromRequest,
      runIdpDirectoryWebhook
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(inputFromRequest).not.toHaveBeenCalled();
    expect(runIdpDirectoryWebhook).not.toHaveBeenCalled();
  });

  it("runs delegated IdP webhook processing and returns accepted evidence for new completed runs", async () => {
    const parsedBody = webhookInput();
    const inputFromRequest = vi.fn(async () => parsedBody);
    const result = webhookResult({
      replayed: false,
      syncRunStatus: "completed"
    });
    const runIdpDirectoryWebhook = vi.fn(async () => result);
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      inputFromRequest,
      runIdpDirectoryWebhook
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(202);
    expect(body).toEqual({
      event: result.event,
      job: result.job,
      replayed: false,
      success: true,
      syncRun: result.syncRun
    });
    expect(inputFromRequest).toHaveBeenCalledWith(
      harness.context.req.raw,
      "idp_sync_job_google_workspace_daily"
    );
    expect(runIdpDirectoryWebhook).toHaveBeenCalledWith({
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      now: fixedNow,
      rateLimitConfig: harness.context.get("config"),
      request: harness.context.req.raw,
      requestBody: parsedBody,
      requestId: "req_idp_directory_webhook_routes",
      tenantExternalKey: "tenant_northview",
      webhookSecretEncryptionKey: "local-test-idp-webhook-secret-key"
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(JSON.stringify(body)).not.toContain("local-test-idp-webhook-secret-key");
  });

  it("returns ok for webhook replay and still-running sync runs", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      runIdpDirectoryWebhook: vi.fn(async () =>
        webhookResult({
          replayed: true,
          syncRunStatus: "running"
        })
      )
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(200);
    expect(body).toMatchObject({
      replayed: true,
      success: true,
      syncRun: syncRun("running")
    });
  });

  it("preserves delegated authorization and webhook signature errors", async () => {
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      runIdpDirectoryWebhook: vi.fn(async () => {
        throw new TestRouteError(409, "idp_directory_webhook_not_configured");
      })
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "idp_directory_webhook_not_configured",
      success: false
    });
  });

  it("redacts unexpected webhook failures from responses", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      runIdpDirectoryWebhook: vi.fn(async () => {
        throw new Error("postgres://fixture-user:fixture-password@db.invalid secret=local-test-idp-webhook-secret-key");
      })
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "idp_directory_webhook_unavailable",
        requestId: "req_idp_directory_webhook_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(JSON.stringify(body)).not.toContain("local-test-idp-webhook-secret-key");
      expect(consoleError).toHaveBeenCalledWith(
        expect.stringContaining('"error":"idp_directory_webhook_write_model_failed"')
      );
      expect(consoleError.mock.calls.flat().join(" ")).not.toContain("postgres://");
      expect(consoleError.mock.calls.flat().join(" ")).not.toContain(
        "local-test-idp-webhook-secret-key"
      );
    } finally {
      consoleError.mockRestore();
    }
  });
});
