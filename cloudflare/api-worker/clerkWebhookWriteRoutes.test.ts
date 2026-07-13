import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerClerkWebhookWriteRoutes,
  type WorkerClerkWebhookWriteAuthorizationError,
  type WorkerClerkWebhookWriteRoutesConfig,
  type WorkerClerkWebhookWriteRoutesContext
} from "./clerkWebhookWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestClerkWebhookEvent = {
  data: Record<string, unknown>;
  object: "event";
  type: "user.created" | "organizationMembership.created";
};

type TestClerkWebhookPayload = {
  event: TestClerkWebhookEvent;
  rawBody: string;
};

type TestClerkWebhookResult = {
  outboxEvents: unknown[];
  webhookEvent: {
    id: string;
    providerKey: "clerk";
    status: "processed";
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerClerkWebhookWriteAuthorizationError["status"];

  constructor(status: WorkerClerkWebhookWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const routePath = "/api/enterprise/clerk/webhook";
const serviceName = "digentra-classroom-api";
const svixIdPattern = /^[A-Za-z0-9_.:-]{1,200}$/;
const svixTimestampPattern = /^\d{9,11}$/;
const svixSignaturePattern = /^v\d+,[A-Za-z0-9+/=]{16,512}$/;

function clerkWebhookConfig(
  overrides: Partial<WorkerClerkWebhookWriteRoutesConfig> = {}
): WorkerClerkWebhookWriteRoutesConfig {
  return {
    tenantDataHyperdriveCacheDisabled: true,
    workerAppRateLimitMax: 100,
    workerAppRateLimitStore: "postgres",
    workerAppRateLimitWindowMs: 60_000,
    ...overrides
  };
}

function clerkEvent(
  overrides: Partial<TestClerkWebhookEvent> = {}
): TestClerkWebhookEvent {
  return {
    data: {
      id: "user_clerk_001",
      object: "user",
      private_metadata: {
        digentraTenantId: "tenant_northview"
      }
    },
    object: "event",
    type: "user.created",
    ...overrides
  };
}

function clerkPayload(
  overrides: Partial<TestClerkWebhookPayload> = {}
): TestClerkWebhookPayload {
  const event = overrides.event ?? clerkEvent();

  return {
    event,
    rawBody: JSON.stringify(event),
    ...overrides
  };
}

function clerkResult(): TestClerkWebhookResult {
  return {
    outboxEvents: [],
    webhookEvent: {
      id: "webhook_event_clerk_001",
      providerKey: "clerk",
      status: "processed"
    }
  };
}

function clerkWebhookRequest(headers: Record<string, string> = {}) {
  return new Request("https://api.digentra.example/api/enterprise/clerk/webhook", {
    body: JSON.stringify(clerkEvent()),
    headers: {
      "Content-Type": "application/json",
      "svix-id": "msg_clerk_webhook_001",
      "svix-signature": "v1,aaaaaaaaaaaaaaaaaaaaaaaa",
      "svix-timestamp": "1780000000",
      ...headers
    },
    method: "POST"
  });
}

function createRouteHarness(input: {
  config?: WorkerClerkWebhookWriteRoutesConfig;
  env?: WorkerClerkWebhookWriteRoutesContext<WorkerClerkWebhookWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerClerkWebhookWriteRoutesContext<WorkerClerkWebhookWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? clerkWebhookConfig();
  const env = input.env ?? {
    CLERK_WEBHOOK_SECRET: "whsec_test",
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request = input.request ?? clerkWebhookRequest();

  function getContextValue(key: "config"): WorkerClerkWebhookWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerClerkWebhookWriteRoutesConfig | string {
    return key === "config" ? config : "req_clerk_webhook_routes";
  }

  const context: WorkerClerkWebhookWriteRoutesContext<
    WorkerClerkWebhookWriteRoutesConfig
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
          c: WorkerClerkWebhookWriteRoutesContext<WorkerClerkWebhookWriteRoutesConfig>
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
  overrides: Partial<Parameters<typeof registerWorkerClerkWebhookWriteRoutes<
    WorkerClerkWebhookWriteRoutesConfig,
    TestDependencies,
    TestClerkWebhookPayload,
    TestClerkWebhookResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerClerkWebhookWriteRoutes<
    WorkerClerkWebhookWriteRoutesConfig,
    TestDependencies,
    TestClerkWebhookPayload,
    TestClerkWebhookResult
  >>[1] = {
    dependencies,
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    payloadFromRequest: vi.fn(async () => clerkPayload()),
    processWebhook: vi.fn(async () => clerkResult()),
    requiredSignedWebhookHeader: vi.fn((input) => {
      const value = input.request.headers.get(input.headerName)?.trim();

      if (!value) {
        throw new TestRouteError(400, input.requiredErrorCode);
      }

      if (!input.pattern.test(value)) {
        throw new TestRouteError(400, input.invalidErrorCode);
      }

      return value;
    }),
    safeErrorType: (error) => (error instanceof Error ? error.name : typeof error),
    serviceName,
    svixIdPattern,
    svixSignaturePattern,
    svixTimestampPattern,
    tenantExternalKeyFromEvent: vi.fn(() => "tenant_northview"),
    verifyWebhookSignature: vi.fn(async () => undefined)
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerClerkWebhookWriteRoutes<
    WorkerClerkWebhookWriteRoutesConfig,
    TestDependencies,
    TestClerkWebhookPayload,
    TestClerkWebhookResult
  >(harness.app, options);

  return options;
}

describe("Worker Clerk webhook write route", () => {
  it("requires disabled Hyperdrive cache before reading signed webhook headers", async () => {
    const payloadFromRequest = vi.fn();
    const processWebhook = vi.fn();
    const requiredSignedWebhookHeader = vi.fn();
    const harness = createRouteHarness({
      config: clerkWebhookConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      payloadFromRequest,
      processWebhook,
      requiredSignedWebhookHeader
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(requiredSignedWebhookHeader).not.toHaveBeenCalled();
    expect(payloadFromRequest).not.toHaveBeenCalled();
    expect(processWebhook).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before reading signed webhook headers", async () => {
    const payloadFromRequest = vi.fn();
    const processWebhook = vi.fn();
    const requiredSignedWebhookHeader = vi.fn();
    const harness = createRouteHarness({
      env: {
        CLERK_WEBHOOK_SECRET: "whsec_test"
      }
    });
    registerHarnessRoutes(harness, {
      payloadFromRequest,
      processWebhook,
      requiredSignedWebhookHeader
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(requiredSignedWebhookHeader).not.toHaveBeenCalled();
    expect(payloadFromRequest).not.toHaveBeenCalled();
    expect(processWebhook).not.toHaveBeenCalled();
  });

  it("validates Svix headers before parsing Clerk webhook payloads", async () => {
    const payloadFromRequest = vi.fn();
    const processWebhook = vi.fn();
    const harness = createRouteHarness({
      request: clerkWebhookRequest({
        "svix-timestamp": ""
      })
    });
    const options = registerHarnessRoutes(harness, {
      payloadFromRequest,
      processWebhook
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "clerk_webhook_timestamp_required",
      success: false
    });
    expect(options.requiredSignedWebhookHeader).toHaveBeenCalledWith({
      headerName: "svix-id",
      invalidErrorCode: "clerk_webhook_svix_id_invalid",
      pattern: svixIdPattern,
      request: harness.context.req.raw,
      requiredErrorCode: "clerk_webhook_svix_id_required"
    });
    expect(options.requiredSignedWebhookHeader).toHaveBeenCalledWith({
      headerName: "svix-timestamp",
      invalidErrorCode: "clerk_webhook_timestamp_invalid",
      pattern: svixTimestampPattern,
      request: harness.context.req.raw,
      requiredErrorCode: "clerk_webhook_timestamp_required"
    });
    expect(payloadFromRequest).not.toHaveBeenCalled();
    expect(processWebhook).not.toHaveBeenCalled();
  });

  it("verifies Svix signatures before deriving tenant metadata", async () => {
    const tenantExternalKeyFromEvent = vi.fn();
    const processWebhook = vi.fn();
    const verifyWebhookSignature = vi.fn(async () => {
      throw new TestRouteError(409, "clerk_webhook_secret_not_configured");
    });
    const harness = createRouteHarness({
      env: {
        HYPERDRIVE: {
          connectionString: "postgres://hyperdrive.internal/digentra_classroom"
        }
      }
    });
    registerHarnessRoutes(harness, {
      processWebhook,
      tenantExternalKeyFromEvent,
      verifyWebhookSignature
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "clerk_webhook_secret_not_configured",
      success: false
    });
    expect(verifyWebhookSignature).toHaveBeenCalledWith({
      rawBody: clerkPayload().rawBody,
      secret: undefined,
      svixId: "msg_clerk_webhook_001",
      svixSignature: "v1,aaaaaaaaaaaaaaaaaaaaaaaa",
      svixTimestamp: "1780000000"
    });
    expect(tenantExternalKeyFromEvent).not.toHaveBeenCalled();
    expect(processWebhook).not.toHaveBeenCalled();
  });

  it("accepts and ignores signed Clerk webhooks without tenant metadata", async () => {
    const processWebhook = vi.fn();
    const tenantExternalKeyFromEvent = vi.fn(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      processWebhook,
      tenantExternalKeyFromEvent
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(202);
    expect(body).toEqual({
      result: {
        ignored: true,
        reason: "clerk_webhook_tenant_metadata_missing"
      },
      success: true
    });
    expect(tenantExternalKeyFromEvent).toHaveBeenCalledWith(clerkPayload().event);
    expect(processWebhook).not.toHaveBeenCalled();
  });

  it("processes signed Clerk webhooks through the delegated PostgreSQL command", async () => {
    const payload = clerkPayload();
    const processWebhook = vi.fn(async () => clerkResult());
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness, {
      payloadFromRequest: vi.fn(async () => payload),
      processWebhook
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(202);
    expect(body).toEqual({
      result: clerkResult(),
      success: true
    });
    expect(processWebhook).toHaveBeenCalledWith({
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      event: payload.event,
      headers: harness.context.req.raw.headers,
      rawBody: payload.rawBody,
      rateLimitConfig: harness.context.get("config"),
      request: harness.context.req.raw,
      svixId: "msg_clerk_webhook_001",
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves delegated Clerk webhook authorization errors", async () => {
    const processWebhook = vi.fn(async () => {
      throw new TestRouteError(409, "clerk_webhook_event_replay_conflict");
    });
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      processWebhook
    });

    const response = await harness.routes.get(routePath)?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(409);
    expect(body).toEqual({
      error: "clerk_webhook_event_replay_conflict",
      success: false
    });
  });

  it("redacts unexpected Clerk webhook persistence failures", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      processWebhook: vi.fn(async () => {
        throw new Error("postgres://secret.internal leaked");
      })
    });

    try {
      const response = await harness.routes.get(routePath)?.(harness.context);
      const body = await response?.json();

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "clerk_webhook_unavailable",
        requestId: "req_clerk_webhook_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(errorSpy).toHaveBeenCalledWith(
        JSON.stringify({
          error: "clerk_webhook_write_model_failed",
          errorType: "Error",
          requestId: "req_clerk_webhook_routes",
          service: serviceName
        })
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});
