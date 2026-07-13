import { describe, expect, it, vi } from "vitest";
import {
  registerWorkerFalWebhookWriteRoutes,
  type WorkerFalWebhookWriteAuthorizationError,
  type WorkerFalWebhookWriteRoutesConfig,
  type WorkerFalWebhookWriteRoutesContext
} from "./falWebhookWriteRoutes";

type TestDependencies = {
  createPostgresClient(connectionString: string): unknown;
};

type TestFalWebhookPayload = {
  data: Record<string, unknown>;
  request_id: string;
  status: string;
};

type TestFalWebhookResult = {
  mediaAssets: unknown[];
  outboxEvents: unknown[];
  webhookEvent: {
    eventId: string;
    status: string;
  };
};

class TestRouteError extends Error {
  readonly code: string;
  readonly status: WorkerFalWebhookWriteAuthorizationError["status"];

  constructor(status: WorkerFalWebhookWriteAuthorizationError["status"], code: string) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const serviceName = "digentra-classroom-api";
const timestampPattern = /^\d{10}$/;
const signaturePattern = /^v1=[a-f0-9]{64}$/;

function falWebhookWriteConfig(
  overrides: Partial<WorkerFalWebhookWriteRoutesConfig> = {}
): WorkerFalWebhookWriteRoutesConfig {
  return {
    aiFalWebhookWriteModelEnabled: true,
    tenantDataHyperdriveCacheDisabled: true,
    workerAppRateLimitMax: 100,
    workerAppRateLimitStore: "postgres",
    workerAppRateLimitWindowMs: 60_000,
    ...overrides
  };
}

function createRouteHarness(input: {
  config?: WorkerFalWebhookWriteRoutesConfig;
  env?: WorkerFalWebhookWriteRoutesContext<WorkerFalWebhookWriteRoutesConfig>["env"];
  request?: Request;
} = {}) {
  const routes = new Map<
    string,
    (
      c: WorkerFalWebhookWriteRoutesContext<WorkerFalWebhookWriteRoutesConfig>
    ) => Response | Promise<Response>
  >();
  const config = input.config ?? falWebhookWriteConfig();
  const env = input.env ?? {
    FAL_WEBHOOK_SECRET: "fal_webhook_secret_test",
    HYPERDRIVE: {
      connectionString: "postgres://hyperdrive.internal/digentra_classroom"
    }
  };
  const request =
    input.request ??
    new Request("https://api.digentra.example/api/enterprise/ai/webhooks/fal", {
      body: JSON.stringify(falPayload()),
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "fal-webhook/1.0",
        "X-Digentra-Ai-Signature":
          "v1=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        "X-Digentra-Ai-Timestamp": "1780000000",
        "X-Digentra-Tenant-Id": "tenant_northview",
        "X-Fal-Event-Id": "fal_event_001",
        "X-Fal-Request-Id": "fal_request_001",
        "X-Request-Id": "req_provider_fal_001"
      },
      method: "POST"
    });

  function getContextValue(key: "config"): WorkerFalWebhookWriteRoutesConfig;
  function getContextValue(key: "requestId"): string;
  function getContextValue(
    key: "config" | "requestId"
  ): WorkerFalWebhookWriteRoutesConfig | string {
    return key === "config" ? config : "req_fal_webhook_routes";
  }

  const context: WorkerFalWebhookWriteRoutesContext<WorkerFalWebhookWriteRoutesConfig> = {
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
          c: WorkerFalWebhookWriteRoutesContext<WorkerFalWebhookWriteRoutesConfig>
        ) => Response | Promise<Response>
      ) {
        routes.set(path, handler);
      }
    },
    context,
    routes
  };
}

function falPayload(): TestFalWebhookPayload {
  return {
    data: {
      asset_url: "https://fal.media.example/generated.png",
      job_id: "job_ai_generation_001"
    },
    request_id: "fal_request_001",
    status: "OK"
  };
}

function falResult(): TestFalWebhookResult {
  return {
    mediaAssets: [],
    outboxEvents: [],
    webhookEvent: {
      eventId: "fal_event_001",
      status: "processed"
    }
  };
}

function registerHarnessRoutes(
  harness: ReturnType<typeof createRouteHarness>,
  overrides: Partial<Parameters<typeof registerWorkerFalWebhookWriteRoutes<
    WorkerFalWebhookWriteRoutesConfig,
    TestDependencies,
    TestFalWebhookPayload,
    TestFalWebhookResult
  >>[1]> = {}
) {
  const dependencies = {
    createPostgresClient: vi.fn((connectionString: string) => ({ connectionString }))
  };
  const defaults: Parameters<typeof registerWorkerFalWebhookWriteRoutes<
    WorkerFalWebhookWriteRoutesConfig,
    TestDependencies,
    TestFalWebhookPayload,
    TestFalWebhookResult
  >>[1] = {
    dependencies,
    isAuthorizationError: (error) =>
      error instanceof TestRouteError
        ? {
            code: error.code,
            status: error.status
          }
        : undefined,
    payloadFromRequest: vi.fn(async () => falPayload()),
    processWebhook: vi.fn(async () => falResult()),
    requiredSignedWebhookHeader: vi.fn((input) => {
      const value = input.request.headers.get(input.headerName);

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
    signatureHeaderPattern: signaturePattern,
    timestampHeaderPattern: timestampPattern,
    verifyWebhookSignature: vi.fn(async () => undefined)
  };
  const options = {
    ...defaults,
    ...overrides
  };

  registerWorkerFalWebhookWriteRoutes<
    WorkerFalWebhookWriteRoutesConfig,
    TestDependencies,
    TestFalWebhookPayload,
    TestFalWebhookResult
  >(harness.app, options);

  return options;
}

describe("Worker fal.ai webhook write route", () => {
  it("fails closed when fal webhook writes are disabled", async () => {
    const payloadFromRequest = vi.fn();
    const processWebhook = vi.fn();
    const harness = createRouteHarness({
      config: falWebhookWriteConfig({
        aiFalWebhookWriteModelEnabled: false
      })
    });
    registerHarnessRoutes(harness, {
      payloadFromRequest,
      processWebhook
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/webhooks/fal")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_fal_webhook_write_model_route_disabled",
      success: false
    });
    expect(payloadFromRequest).not.toHaveBeenCalled();
    expect(processWebhook).not.toHaveBeenCalled();
  });

  it("requires disabled Hyperdrive cache before parsing webhook payloads", async () => {
    const payloadFromRequest = vi.fn();
    const processWebhook = vi.fn();
    const harness = createRouteHarness({
      config: falWebhookWriteConfig({
        tenantDataHyperdriveCacheDisabled: false
      })
    });
    registerHarnessRoutes(harness, {
      payloadFromRequest,
      processWebhook
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/webhooks/fal")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(payloadFromRequest).not.toHaveBeenCalled();
    expect(processWebhook).not.toHaveBeenCalled();
  });

  it("requires Hyperdrive before parsing webhook payloads", async () => {
    const payloadFromRequest = vi.fn();
    const processWebhook = vi.fn();
    const harness = createRouteHarness({
      env: {
        FAL_WEBHOOK_SECRET: "fal_webhook_secret_test"
      }
    });
    registerHarnessRoutes(harness, {
      payloadFromRequest,
      processWebhook
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/webhooks/fal")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(503);
    expect(body).toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(payloadFromRequest).not.toHaveBeenCalled();
    expect(processWebhook).not.toHaveBeenCalled();
  });

  it("requires tenant context before reading signed webhook headers", async () => {
    const payloadFromRequest = vi.fn();
    const processWebhook = vi.fn();
    const requiredSignedWebhookHeader = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/ai/webhooks/fal", {
        body: JSON.stringify(falPayload()),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Ai-Signature":
            "v1=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          "X-Digentra-Ai-Timestamp": "1780000000"
        },
        method: "POST"
      })
    });
    registerHarnessRoutes(harness, {
      payloadFromRequest,
      processWebhook,
      requiredSignedWebhookHeader
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/webhooks/fal")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(requiredSignedWebhookHeader).not.toHaveBeenCalled();
    expect(payloadFromRequest).not.toHaveBeenCalled();
    expect(processWebhook).not.toHaveBeenCalled();
  });

  it("validates timestamp and signature headers before parsing payloads", async () => {
    const payloadFromRequest = vi.fn();
    const harness = createRouteHarness({
      request: new Request("https://api.digentra.example/api/enterprise/ai/webhooks/fal", {
        body: JSON.stringify(falPayload()),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Ai-Signature":
            "v1=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      })
    });
    const options = registerHarnessRoutes(harness, {
      payloadFromRequest
    });

    const response = await harness.routes
      .get("/api/enterprise/ai/webhooks/fal")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(400);
    expect(body).toEqual({
      error: "ai_provider_webhook_timestamp_required",
      success: false
    });
    expect(options.requiredSignedWebhookHeader).toHaveBeenCalledWith({
      headerName: "X-Digentra-Ai-Timestamp",
      invalidErrorCode: "invalid_ai_provider_webhook_timestamp_header",
      pattern: timestampPattern,
      request: harness.context.req.raw,
      requiredErrorCode: "ai_provider_webhook_timestamp_required"
    });
    expect(payloadFromRequest).not.toHaveBeenCalled();
  });

  it("verifies the signed payload before processing the webhook", async () => {
    const harness = createRouteHarness();
    const options = registerHarnessRoutes(harness);

    const response = await harness.routes
      .get("/api/enterprise/ai/webhooks/fal")
      ?.(harness.context);
    const body = await response?.json();

    expect(response?.status).toBe(202);
    expect(body).toEqual({
      result: falResult(),
      success: true
    });
    expect(options.requiredSignedWebhookHeader).toHaveBeenCalledWith({
      headerName: "X-Digentra-Ai-Timestamp",
      invalidErrorCode: "invalid_ai_provider_webhook_timestamp_header",
      pattern: timestampPattern,
      request: harness.context.req.raw,
      requiredErrorCode: "ai_provider_webhook_timestamp_required"
    });
    expect(options.requiredSignedWebhookHeader).toHaveBeenCalledWith({
      headerName: "X-Digentra-Ai-Signature",
      invalidErrorCode: "invalid_ai_provider_webhook_signature_header",
      pattern: signaturePattern,
      request: harness.context.req.raw,
      requiredErrorCode: "ai_provider_webhook_signature_required"
    });
    expect(options.payloadFromRequest).toHaveBeenCalledWith(harness.context.req.raw);
    expect(options.verifyWebhookSignature).toHaveBeenCalledWith({
      payload: falPayload(),
      secret: "fal_webhook_secret_test",
      signature: "v1=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      timestamp: "1780000000"
    });
    expect(options.processWebhook).toHaveBeenCalledWith({
      connectionString: "postgres://hyperdrive.internal/digentra_classroom",
      createPostgresClient: options.dependencies.createPostgresClient,
      headers: {
        "content-type": "application/json",
        "user-agent": "fal-webhook/1.0",
        "x-digentra-ai-signature": "present",
        "x-digentra-ai-timestamp": "1780000000",
        "x-fal-event-id": "fal_event_001",
        "x-fal-request-id": "fal_request_001",
        "x-request-id": "req_provider_fal_001"
      },
      payload: falPayload(),
      rateLimitConfig: harness.context.get("config"),
      request: harness.context.req.raw,
      tenantExternalKey: "tenant_northview"
    });
  });

  it("preserves authorization errors from payload verification and processing", async () => {
    const signatureHarness = createRouteHarness();
    registerHarnessRoutes(signatureHarness, {
      verifyWebhookSignature: vi.fn(async () => {
        throw new TestRouteError(401, "invalid_ai_provider_webhook_signature");
      })
    });

    const signatureResponse = await signatureHarness.routes
      .get("/api/enterprise/ai/webhooks/fal")
      ?.(signatureHarness.context);
    const signatureBody = await signatureResponse?.json();

    expect(signatureResponse?.status).toBe(401);
    expect(signatureBody).toEqual({
      error: "invalid_ai_provider_webhook_signature",
      success: false
    });

    const processingHarness = createRouteHarness();
    registerHarnessRoutes(processingHarness, {
      processWebhook: vi.fn(async () => {
        throw new TestRouteError(409, "ai_provider_webhook_replay_conflict");
      })
    });

    const processingResponse = await processingHarness.routes
      .get("/api/enterprise/ai/webhooks/fal")
      ?.(processingHarness.context);
    const processingBody = await processingResponse?.json();

    expect(processingResponse?.status).toBe(409);
    expect(processingBody).toEqual({
      error: "ai_provider_webhook_replay_conflict",
      success: false
    });
  });

  it("redacts unexpected fal webhook processing failures", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const harness = createRouteHarness();
    registerHarnessRoutes(harness, {
      processWebhook: vi.fn(async () => {
        throw new Error("postgres://must-not-leak");
      })
    });

    try {
      const response = await harness.routes
        .get("/api/enterprise/ai/webhooks/fal")
        ?.(harness.context);
      const body = await response?.json();
      const logged = consoleError.mock.calls.map((call) => String(call[0])).join("\n");

      expect(response?.status).toBe(503);
      expect(body).toEqual({
        error: "ai_fal_webhook_unavailable",
        requestId: "req_fal_webhook_routes",
        success: false
      });
      expect(JSON.stringify(body)).not.toContain("postgres://");
      expect(logged).toContain("ai_fal_webhook_write_model_failed");
      expect(logged).toContain("req_fal_webhook_routes");
      expect(logged).not.toContain("postgres://must-not-leak");
    } finally {
      consoleError.mockRestore();
    }
  });
});
