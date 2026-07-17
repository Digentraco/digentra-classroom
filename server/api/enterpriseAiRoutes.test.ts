import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  deleteAiMediaAsset,
  getAiMediaAsset,
  getAiProviderObservabilityReport,
  listAiGenerationJobs,
  listAiMediaAssets,
  listAiModelConfigs,
  listAiOutboxEvents,
  listAiProviderCredentials,
  processFalAiWebhook,
  quarantineAiMediaAsset,
  retryAiOutboxEvent,
  rollbackEnterpriseAiModelConfigPolicy,
  upsertEnterpriseAiModelConfig,
  upsertEnterpriseAiProviderCredential
} from "../ai/aiJobRepository";
import { submitEnterpriseAiGenerationJob } from "../ai/aiJobPipeline";
import { dispatchEnterpriseAiOutboxBatch } from "../ai/aiOutboxDispatcher";
import {
  assertConfiguredAiOutboxWebhookDelivery,
  hasConfiguredAiOutboxWebhookDestination
} from "../ai/aiOutboxHttpDelivery";
import { verifyAiWebhookSignature } from "../ai/aiWebhookSecurity";
import { createSignedMediaAssetAccess } from "../ai/mediaAssetStorage";
import {
  claimEnterpriseIdempotencyKey,
  completeEnterpriseIdempotencyKey,
  enterpriseIdempotencyRequestHash,
  failEnterpriseIdempotencyKey
} from "../enterprise/enterpriseApiIdempotency";
import { EnterpriseRepositoryError } from "../enterprise/enterpriseErrors";
import { listEnterpriseAiOperationsEvidenceFromPostgres } from "../enterprise/enterprisePostgresOperationalRecords";
import { getEnterpriseSnapshot } from "../enterprise/enterpriseRepository";
import { registerEnterpriseAiRoutes } from "./enterpriseAiRoutes";
import type {
  EnterpriseRouteErrorPayload,
  EnterpriseRouteHandler,
  EnterpriseRouteRegistrar,
  EnterpriseRouteRequest,
  EnterpriseRouteResponder
} from "./enterpriseRouteUtils";

const validAiWebhookSignature = `sha256=${"a".repeat(64)}`;

const aiJobRepositoryMocks = vi.hoisted(() => ({
  deleteAiMediaAsset: vi.fn(),
  getAiBudgetSummary: vi.fn(),
  getAiGenerationJob: vi.fn(),
  getAiMediaAsset: vi.fn(),
  getAiProviderObservabilityReport: vi.fn(),
  listAiGenerationJobs: vi.fn(),
  listAiMediaAssets: vi.fn(),
  listAiModelConfigs: vi.fn(),
  listAiOutboxEvents: vi.fn(),
  listAiProviderCredentials: vi.fn(),
  processFalAiWebhook: vi.fn(),
  quarantineAiMediaAsset: vi.fn(),
  retryAiOutboxEvent: vi.fn(),
  rollbackEnterpriseAiModelConfigPolicy: vi.fn(),
  sanitizeAiProviderCredentialForResponse: vi.fn((credential: Record<string, unknown>) => {
    const {
      secretHash: _secretHash,
      ...safeCredential
    } = credential;

    return {
      ...safeCredential,
      metadata: {},
      secretRef: "external_vault:configured:route-safe-preview"
    };
  }),
  upsertEnterpriseAiModelConfig: vi.fn(),
  upsertEnterpriseAiProviderCredential: vi.fn()
}));

const aiWebhookSecurityMocks = vi.hoisted(() => ({
  verifyAiWebhookSignature: vi.fn()
}));

const enterpriseIdempotencyMocks = vi.hoisted(() => ({
  claimEnterpriseIdempotencyKey: vi.fn(),
  completeEnterpriseIdempotencyKey: vi.fn(),
  failEnterpriseIdempotencyKey: vi.fn()
}));

vi.mock("../ai/aiJobRepository", () => aiJobRepositoryMocks);
vi.mock("../ai/aiWebhookSecurity", () => aiWebhookSecurityMocks);
vi.mock("../ai/aiJobPipeline", () => ({
  submitEnterpriseAiGenerationJob: vi.fn()
}));
vi.mock("../enterprise/enterpriseApiIdempotency", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../enterprise/enterpriseApiIdempotency")>();

  return {
    ...actual,
    claimEnterpriseIdempotencyKey: enterpriseIdempotencyMocks.claimEnterpriseIdempotencyKey,
    completeEnterpriseIdempotencyKey: enterpriseIdempotencyMocks.completeEnterpriseIdempotencyKey,
    failEnterpriseIdempotencyKey: enterpriseIdempotencyMocks.failEnterpriseIdempotencyKey
  };
});
vi.mock("../ai/aiOutboxDispatcher", () => ({
  dispatchEnterpriseAiOutboxBatch: vi.fn()
}));
vi.mock("../ai/aiOutboxHttpDelivery", () => ({
  assertConfiguredAiOutboxWebhookDelivery: vi.fn(),
  dispatchAiOutboxEventToWebhook: vi.fn(),
  hasConfiguredAiOutboxWebhookDestination: vi.fn()
}));
vi.mock("../ai/mediaAssetStorage", () => ({
  createSignedMediaAssetAccess: vi.fn()
}));
const authMocks = vi.hoisted(() => {
  class AuthorizationError extends Error {
    constructor(
      public readonly status: number,
      message: string
    ) {
      super(message);
      this.name = "AuthorizationError";
    }
  }

  return {
    AuthorizationError,
    getEnterpriseActorWithPermission: vi.fn()
  };
});

vi.mock("../enterprise/authorization", () => authMocks);
vi.mock("../enterprise/enterpriseRepository", () => ({
  getEnterpriseSnapshot: vi.fn()
}));
vi.mock("../enterprise/enterprisePostgresOperationalRecords", () => ({
  listEnterpriseAiOperationsEvidenceFromPostgres: vi.fn()
}));

type RouteHandler = EnterpriseRouteHandler;

function createRegisteredPostHandler(routePath: string): RouteHandler {
  const handlers = new Map<string, RouteHandler>();
  const app = {
    delete: vi.fn(),
    get: vi.fn(),
    patch: vi.fn(),
    post: vi.fn((path: string, routeHandler: RouteHandler) => {
      handlers.set(path, routeHandler);
    }),
    put: vi.fn()
  } as unknown as EnterpriseRouteRegistrar;

  registerEnterpriseAiRoutes(app);

  const handler = handlers.get(routePath);

  if (!handler) {
    throw new Error(`${routePath} route was not registered.`);
  }

  return handler;
}

function createRegisteredGetHandler(routePath: string): RouteHandler {
  const handlers = new Map<string, RouteHandler>();
  const app = {
    delete: vi.fn(),
    get: vi.fn((path: string, routeHandler: RouteHandler) => {
      handlers.set(path, routeHandler);
    }),
    patch: vi.fn(),
    post: vi.fn(),
    put: vi.fn()
  } as unknown as EnterpriseRouteRegistrar;

  registerEnterpriseAiRoutes(app);

  const handler = handlers.get(routePath);

  if (!handler) {
    throw new Error(`${routePath} route was not registered.`);
  }

  return handler;
}

function createRegisteredPutHandler(routePath: string): RouteHandler {
  const handlers = new Map<string, RouteHandler>();
  const app = {
    delete: vi.fn(),
    get: vi.fn(),
    patch: vi.fn(),
    post: vi.fn(),
    put: vi.fn((path: string, routeHandler: RouteHandler) => {
      handlers.set(path, routeHandler);
    })
  } as unknown as EnterpriseRouteRegistrar;

  registerEnterpriseAiRoutes(app);

  const handler = handlers.get(routePath);

  if (!handler) {
    throw new Error(`${routePath} route was not registered.`);
  }

  return handler;
}

function createMockRequest(input: {
  body?: unknown;
  headers?: Record<string, string | undefined>;
  params?: EnterpriseRouteRequest["params"];
  query?: Record<string, unknown>;
}): EnterpriseRouteRequest {
  const headers = new Map(
    Object.entries(input.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value])
  );

  return {
    body: input.body ?? {},
    header(name: string) {
      return headers.get(name.toLowerCase());
    },
    params: input.params ?? {},
    query: input.query ?? {}
  } as unknown as EnterpriseRouteRequest;
}

function createMockResponse(request: EnterpriseRouteRequest) {
  let response: EnterpriseRouteResponder;
  const headers = new Map<string, string>();
  const json = vi.fn((_payload: unknown) => response);
  const setHeader = vi.fn((name: string, value: number | string | readonly string[]) => {
    headers.set(name.toLowerCase(), Array.isArray(value) ? value.join(",") : String(value));
    return response;
  });
  const status = vi.fn((_statusCode: number) => response);

  response = {
    json,
    req: request,
    setHeader,
    status
  } as unknown as EnterpriseRouteResponder;

  return { headers, json, response, status };
}

function errorPayloadFrom(json: ReturnType<typeof vi.fn>): EnterpriseRouteErrorPayload {
  return json.mock.calls[0]?.[0] as EnterpriseRouteErrorPayload;
}

describe("enterprise AI routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue({
      aiSafetyEvaluations: [],
      tenant: { id: "tenant_prod" }
    } as never);
    vi.mocked(processFalAiWebhook).mockResolvedValue({
      event: { status: "completed" }
    } as never);
    vi.mocked(getAiProviderObservabilityReport).mockResolvedValue({
      costAnomalies: [],
      generatedAt: "2026-06-18T12:00:00.000Z",
      periodEnd: "2026-06-18T12:00:00.000Z",
      periodStart: "2026-06-17T12:00:00.000Z",
      recommendations: [],
      slaMetrics: [],
      windowHours: 24
    } as never);
    vi.mocked(getAiMediaAsset).mockResolvedValue({
      contentType: "image/png",
      createdAt: "2026-06-18T12:00:00.000Z",
      id: "asset_1",
      metadata: {},
      status: "available",
      storageKey: "ai/fal/asset_1.png",
      storageProvider: "r2",
      tenantId: "tenant_prod"
    } as never);
    vi.mocked(createSignedMediaAssetAccess).mockReturnValue({
      expiresAt: "2026-06-18T12:02:00.000Z",
      method: "GET",
      url: "https://media.example/asset_1.png"
    } as never);
    vi.mocked(listEnterpriseAiOperationsEvidenceFromPostgres).mockResolvedValue([
      {
        category: "ai_provider_failover",
        checks: {
          failed: [],
          passed: 4,
          total: 4
        },
        completedAt: "2026-06-18T10:00:00.000Z",
        evidence: ["AI provider failover evidence archived."],
        generatedAt: "2026-06-18T10:00:00.000Z",
        id: "ai_provider_failover_001",
        incidentUse: "Incident responders can verify bounded failover.",
        recommendations: ["Attach this PostgreSQL operational record."],
        releaseGate: "verify:enterprise-ai-eval-failover",
        severity: "info",
        sourceAction: "ai_operations_evidence_archive",
        sourceEntityId: "verify:enterprise-ai-eval-failover",
        sourceEntityType: "enterprise_readiness_report",
        sourceReport: {
          path: "work/enterprise-ai-eval-failover-report.json",
          sha256: "sha256:abc"
        },
        status: "passed",
        tenantId: "tenant_prod",
        title: "AI provider failover evidence"
      }
    ] as never);
    vi.mocked(rollbackEnterpriseAiModelConfigPolicy).mockResolvedValue({
      modelConfig: {
        capabilities: {},
        costPolicy: {},
        createdAt: "2026-06-18T00:00:00.000Z",
        displayName: "GPT 5.4",
        id: "model_config_1",
        modality: "text",
        modelId: "gpt-5.4",
        providerKey: "openai",
        safetyPolicy: {},
        status: "sandbox",
        tenantId: "tenant_prod",
        updatedAt: "2026-06-18T12:00:00.000Z"
      },
      rollback: {
        modelConfigId: "model_config_1",
        previousStatus: "approved",
        rollbackAt: "2026-06-18T12:00:00.000Z",
        rollbackReason: "Cost anomaly rollback.",
        rollbackTicket: "AI-123",
        rolledBackByExternalKey: "security_admin",
        targetStatus: "sandbox"
      }
    } as never);
    vi.mocked(claimEnterpriseIdempotencyKey).mockResolvedValue({
      leaseGeneration: "1",
      recordId: "idem_1",
      status: "started"
    } as never);
    vi.mocked(submitEnterpriseAiGenerationJob).mockResolvedValue({
      job: {
        id: "job_1",
        status: "queued"
      },
      submitted: true
    } as never);
    vi.mocked(hasConfiguredAiOutboxWebhookDestination).mockReturnValue(true);
    vi.mocked(assertConfiguredAiOutboxWebhookDelivery).mockImplementation(() => undefined);
    vi.mocked(dispatchEnterpriseAiOutboxBatch).mockResolvedValue({
      attempts: [],
      claimed: 1,
      failed: 0,
      retrying: 0,
      sent: 1
    });
    vi.mocked(retryAiOutboxEvent).mockResolvedValue({
      aggregateId: "job_1",
      aggregateType: "ai_generation_job",
      attempts: 0,
      availableAt: "2026-06-18T12:00:00.000Z",
      createdAt: "2026-06-18T12:00:00.000Z",
      eventType: "ai.generation.queued",
      id: "outbox_1",
      payload: {},
      status: "pending",
      tenantId: "tenant_prod"
    } as never);
    vi.mocked(quarantineAiMediaAsset).mockResolvedValue({
      contentType: "image/png",
      createdAt: "2026-06-18T12:00:00.000Z",
      id: "asset_1",
      metadata: {},
      status: "quarantined",
      storageKey: "ai/fal/asset_1.png",
      storageProvider: "r2",
      tenantId: "tenant_prod"
    } as never);
    vi.mocked(deleteAiMediaAsset).mockResolvedValue({
      contentType: "image/png",
      createdAt: "2026-06-18T12:00:00.000Z",
      id: "asset_1",
      metadata: {},
      status: "deleted",
      storageKey: "ai/fal/asset_1.png",
      storageProvider: "r2",
      tenantId: "tenant_prod"
    } as never);
  });

  it("rejects unknown provider credential secret fields before repository mutation", async () => {
    const handler = createRegisteredPutHandler("/api/enterprise/ai/provider-credentials");
    const request = createMockRequest({
      body: {
        apiKey: "sk-prod-raw-secret",
        displayName: "OpenAI Vault Credential",
        providerKey: "openai",
        secretRef: "vault://openai/current"
      }
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(upsertEnterpriseAiProviderCredential).not.toHaveBeenCalled();
    expect(authMocks.getEnterpriseActorWithPermission).not.toHaveBeenCalled();
    expect(errorPayloadFrom(json)).toMatchObject({
      success: false,
      errorInfo: {
        code: "validation_error",
        status: 400
      }
    });
  });

  it("rejects outbox dispatch before claiming events when the signing secret is missing", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/ai/outbox-events/dispatch");
    vi.mocked(authMocks.getEnterpriseActorWithPermission).mockReturnValue({
      id: "security_admin",
      tenantId: "tenant_prod"
    } as never);
    vi.mocked(assertConfiguredAiOutboxWebhookDelivery).mockImplementation(() => {
      throw new EnterpriseRepositoryError(
        409,
        "Enterprise AI outbox webhook signing secret is not configured."
      );
    });
    const request = createMockRequest({
      body: {
        limit: 10
      },
      headers: {
        "x-digentra-request-id": "req_outbox_missing_signing_secret"
      }
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(409);
    expect(dispatchEnterpriseAiOutboxBatch).not.toHaveBeenCalled();
    expect(errorPayloadFrom(json)).toMatchObject({
      success: false,
      errorInfo: {
        code: "conflict",
        requestId: "req_outbox_missing_signing_secret",
        status: 409
      }
    });
  });

  it("requires an idempotency key before retrying AI outbox events", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/ai/outbox-events/:id/retry");
    vi.mocked(authMocks.getEnterpriseActorWithPermission).mockReturnValue({
      id: "security_admin",
      tenantId: "tenant_prod"
    } as never);
    const request = createMockRequest({
      body: {},
      headers: {
        "x-digentra-request-id": "req_outbox_retry_missing_idempotency"
      },
      params: {
        id: "outbox_1"
      }
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(claimEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(retryAiOutboxEvent).not.toHaveBeenCalled();
    expect(errorPayloadFrom(json)).toMatchObject({
      success: false,
      error: "Idempotency-Key header is required for this mutation.",
      errorInfo: {
        code: "bad_request",
        requestId: "req_outbox_retry_missing_idempotency",
        status: 400
      }
    });
  });

  it("replays completed idempotent AI outbox retries without repository mutation", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/ai/outbox-events/:id/retry");
    const replayedBody = {
      outboxEvent: {
        id: "outbox_replayed",
        status: "pending"
      },
      success: true
    };
    vi.mocked(authMocks.getEnterpriseActorWithPermission).mockReturnValue({
      id: "security_admin",
      tenantId: "tenant_prod"
    } as never);
    vi.mocked(claimEnterpriseIdempotencyKey).mockResolvedValue({
      responseBody: replayedBody,
      responseStatus: 200,
      status: "replayed"
    } as never);
    const request = createMockRequest({
      body: {},
      headers: {
        "Idempotency-Key": "ai-outbox-retry:unit:001"
      },
      params: {
        id: "outbox_1"
      }
    });
    const { headers, json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(200);
    expect(headers.get("x-digentra-idempotency-replayed")).toBe("true");
    expect(json).toHaveBeenCalledWith(replayedBody);
    expect(retryAiOutboxEvent).not.toHaveBeenCalled();
    expect(completeEnterpriseIdempotencyKey).not.toHaveBeenCalled();
  });

  it("completes the idempotency record after retrying AI outbox events", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/ai/outbox-events/:id/retry");
    vi.mocked(authMocks.getEnterpriseActorWithPermission).mockReturnValue({
      id: "security_admin",
      tenantId: "tenant_prod"
    } as never);
    const request = createMockRequest({
      body: {},
      headers: {
        "Idempotency-Key": "ai-outbox-retry:unit:002"
      },
      params: {
        id: "outbox_1"
      }
    });
    const { response, status } = createMockResponse(request);

    await handler(request, response);

    expect(claimEnterpriseIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        actorExternalKey: "security_admin",
        idempotencyKey: "ai-outbox-retry:unit:002",
        operationKey: "enterprise.ai.outbox-events.retry",
        requestMethod: "POST",
        requestPath: "/api/enterprise/ai/outbox-events/:id/retry",
        tenantExternalKey: "tenant_prod"
      })
    );
    expect(retryAiOutboxEvent).toHaveBeenCalledWith({
      outboxEventId: "outbox_1",
      tenantExternalKey: "tenant_prod"
    });
    expect(completeEnterpriseIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        recordId: "idem_1",
        responseStatus: 200,
        tenantExternalKey: "tenant_prod"
      })
    );
    expect(failEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(200);
  });

  it("binds media asset quarantine idempotency hashes to the route object id", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/ai/media-assets/:id/quarantine");
    const requestBody = {
      reason: "Unsafe generated image content."
    };
    vi.mocked(authMocks.getEnterpriseActorWithPermission).mockReturnValue({
      id: "security_admin",
      tenantId: "tenant_prod"
    } as never);
    const request = createMockRequest({
      body: requestBody,
      headers: {
        "Idempotency-Key": "ai-media-quarantine:unit:001"
      },
      params: {
        id: "asset_123"
      }
    });
    const { response, status } = createMockResponse(request);

    await handler(request, response);

    expect(claimEnterpriseIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: "ai-media-quarantine:unit:001",
        operationKey: "enterprise.ai.media-assets.quarantine",
        requestHash: enterpriseIdempotencyRequestHash({
          body: {
            ...requestBody,
            mediaAssetId: "asset_123"
          },
          operationKey: "enterprise.ai.media-assets.quarantine",
          requestMethod: "POST",
          requestPath: "/api/enterprise/ai/media-assets/:id/quarantine"
        }),
        tenantExternalKey: "tenant_prod"
      })
    );
    expect(quarantineAiMediaAsset).toHaveBeenCalledWith({
      actorExternalKey: "security_admin",
      mediaAssetId: "asset_123",
      reason: "Unsafe generated image content.",
      tenantExternalKey: "tenant_prod"
    });
    expect(completeEnterpriseIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        responseStatus: 200,
        tenantExternalKey: "tenant_prod"
      })
    );
    expect(status).toHaveBeenCalledWith(200);
  });

  it("rejects provider credential metadata secrets before auth and repository mutation", async () => {
    const handler = createRegisteredPutHandler("/api/enterprise/ai/provider-credentials");
    const request = createMockRequest({
      body: {
        credentialType: "external_vault",
        displayName: "OpenAI Vault Credential",
        metadata: {
          credentialRotation: {
            rotatedAt: "2026-06-18T00:00:00.000Z",
            rotatedFromCredentialId: "credential_forged"
          },
          nested: {
            apiKey: "sk-prod-raw-secret"
          },
          screenshot: {
            base64Content: "raw-inline-credential-screenshot"
          }
        },
        providerKey: "openai",
        secretRef: "vault://openai/current"
      }
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(upsertEnterpriseAiProviderCredential).not.toHaveBeenCalled();
    expect(authMocks.getEnterpriseActorWithPermission).not.toHaveBeenCalled();
    expect(errorPayloadFrom(json)).toMatchObject({
      success: false,
      errorInfo: {
        code: "validation_error",
        status: 400
      }
    });
  });

  it("rejects unknown AI job submission fields before idempotency claims", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/ai/jobs");
    const request = createMockRequest({
      body: {
        input: {
          prompt: "Create a formative assessment."
        },
        modality: "text",
        modelId: "gpt-5.4",
        tenantId: "tenant_other"
      },
      headers: {
        "Idempotency-Key": "ai-job:unit:strict-boundary"
      }
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(claimEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(submitEnterpriseAiGenerationJob).not.toHaveBeenCalled();
    expect(errorPayloadFrom(json)).toMatchObject({
      success: false,
      errorInfo: {
        code: "validation_error",
        status: 400
      }
    });
  });

  it("rejects secret and inline binary AI job payload fields before idempotency claims", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/ai/jobs");
    const request = createMockRequest({
      body: {
        input: {
          assets: [
            {
              b64_json: "data:image/png;base64,raw-inline-image",
              prompt: "Create a classroom poster."
            }
          ],
          prompt: "Create a classroom poster."
        },
        metadata: {
          nested: {
            apiKey: "sk-prod-raw-secret"
          }
        },
        modality: "image",
        modelId: "gpt-image-2",
        providerKey: "openai"
      },
      headers: {
        "Idempotency-Key": "ai-job:unit:secret-payload"
      }
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(claimEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(submitEnterpriseAiGenerationJob).not.toHaveBeenCalled();
    expect(errorPayloadFrom(json)).toMatchObject({
      success: false,
      errorInfo: {
        code: "validation_error",
        status: 400
      }
    });
  });

  it("passes provider credential rotation metadata into the repository", async () => {
    const rotateFromCredentialId = "00000000-0000-4000-8000-000000000001";
    const rotationDueAt = "2026-09-01T00:00:00.000Z";
    const handler = createRegisteredPutHandler("/api/enterprise/ai/provider-credentials");
    vi.mocked(authMocks.getEnterpriseActorWithPermission).mockReturnValue({
      tenantId: "tenant_prod"
    } as never);
    vi.mocked(upsertEnterpriseAiProviderCredential).mockResolvedValue({
      allowedModalities: ["text"],
      createdAt: "2026-06-18T00:00:00.000Z",
      credentialType: "external_vault",
      displayName: "OpenAI Rotated Vault Credential",
      externalKey: "openai-2026-q3",
      id: "credential_new",
      metadata: {},
      providerKey: "openai",
      rotatedFromCredentialId: rotateFromCredentialId,
      rotationDueAt,
      rotationReason: "scheduled_rotation",
      secretRef: "vault://openai/2026-q3",
      status: "active",
      tenantId: "tenant_prod",
      updatedAt: "2026-06-18T00:00:00.000Z"
    } as never);
    const request = createMockRequest({
      body: {
        providerKey: "openai",
        externalKey: "openai-2026-q3",
        displayName: "OpenAI Rotated Vault Credential",
        status: "active",
        credentialType: "external_vault",
        secretRef: "vault://openai/2026-q3",
        secretHash: "sha256:rotated",
        allowedModalities: ["text"],
        metadata: {
          ticket: "SEC-1234"
        },
        rotateFromCredentialId,
        rotationReason: "scheduled_rotation",
        rotationDueAt
      }
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).not.toHaveBeenCalled();
    expect(upsertEnterpriseAiProviderCredential).toHaveBeenCalledWith(
      expect.objectContaining({
        allowedModalities: ["text"],
        externalKey: "openai-2026-q3",
        providerKey: "openai",
        rotateFromCredentialId,
        rotationDueAt,
        rotationReason: "scheduled_rotation",
        tenantExternalKey: "tenant_prod"
      })
    );
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        providerCredential: expect.objectContaining({
          rotatedFromCredentialId: rotateFromCredentialId
        })
      })
    );
  });

  it("redacts provider credential secret material from list responses at the route boundary", async () => {
    const handler = createRegisteredGetHandler("/api/enterprise/ai/provider-credentials");
    vi.mocked(authMocks.getEnterpriseActorWithPermission).mockReturnValue({
      tenantId: "tenant_prod"
    } as never);
    vi.mocked(listAiProviderCredentials).mockResolvedValue([
      {
        allowedModalities: ["text"],
        createdAt: "2026-06-18T00:00:00.000Z",
        credentialType: "external_vault",
        displayName: "OpenAI Vault Credential",
        externalKey: "openai-current",
        id: "credential_secret",
        metadata: {
          operatorSecretNote: "raw-list-secret-note"
        },
        providerKey: "openai",
        secretHash: "sha256:raw-list-secret-hash",
        secretRef: "vault://openai/raw-list-secret-ref",
        status: "active",
        tenantId: "tenant_prod",
        updatedAt: "2026-06-18T00:00:00.000Z"
      }
    ] as never);
    const request = createMockRequest({});
    const { json, response } = createMockResponse(request);

    await handler(request, response);

    const payload = json.mock.calls[0]?.[0] as {
      providerCredentials: Record<string, unknown>[];
    };

    expect(listAiProviderCredentials).toHaveBeenCalledWith({
      tenantExternalKey: "tenant_prod"
    });
    expect(payload.providerCredentials[0]).toMatchObject({
      id: "credential_secret",
      secretRef: "external_vault:configured:route-safe-preview"
    });
    expect(payload.providerCredentials[0]).not.toHaveProperty("secretHash");
    expect(JSON.stringify(payload)).not.toContain("raw-list-secret-ref");
    expect(JSON.stringify(payload)).not.toContain("raw-list-secret-hash");
    expect(JSON.stringify(payload)).not.toContain("raw-list-secret-note");
  });

  it("redacts provider credential secret material from upsert responses at the route boundary", async () => {
    const handler = createRegisteredPutHandler("/api/enterprise/ai/provider-credentials");
    vi.mocked(authMocks.getEnterpriseActorWithPermission).mockReturnValue({
      tenantId: "tenant_prod"
    } as never);
    vi.mocked(upsertEnterpriseAiProviderCredential).mockResolvedValue({
      allowedModalities: ["text"],
      createdAt: "2026-06-18T00:00:00.000Z",
      credentialType: "external_vault",
      displayName: "OpenAI Vault Credential",
      externalKey: "openai-current",
      id: "credential_secret",
      metadata: {
        operatorSecretNote: "raw-upsert-secret-note"
      },
      providerKey: "openai",
      secretHash: "sha256:raw-upsert-secret-hash",
      secretRef: "vault://openai/raw-upsert-secret-ref",
      status: "active",
      tenantId: "tenant_prod",
      updatedAt: "2026-06-18T00:00:00.000Z"
    } as never);
    const request = createMockRequest({
      body: {
        credentialType: "external_vault",
        displayName: "OpenAI Vault Credential",
        providerKey: "openai",
        secretHash: "sha256:raw-request-secret-hash",
        secretRef: "vault://openai/raw-request-secret-ref",
        status: "active"
      }
    });
    const { json, response } = createMockResponse(request);

    await handler(request, response);

    const payload = json.mock.calls[0]?.[0] as {
      providerCredential: Record<string, unknown>;
    };

    expect(upsertEnterpriseAiProviderCredential).toHaveBeenCalledWith(
      expect.objectContaining({
        secretHash: "sha256:raw-request-secret-hash",
        secretRef: "vault://openai/raw-request-secret-ref",
        tenantExternalKey: "tenant_prod"
      })
    );
    expect(payload.providerCredential).toMatchObject({
      id: "credential_secret",
      secretRef: "external_vault:configured:route-safe-preview"
    });
    expect(payload.providerCredential).not.toHaveProperty("secretHash");
    expect(JSON.stringify(payload)).not.toContain("raw-upsert-secret-ref");
    expect(JSON.stringify(payload)).not.toContain("raw-upsert-secret-hash");
    expect(JSON.stringify(payload)).not.toContain("raw-upsert-secret-note");
  });

  it("returns provider SLA observability with security scope", async () => {
    const handler = createRegisteredGetHandler("/api/enterprise/ai/provider-observability");
    vi.mocked(authMocks.getEnterpriseActorWithPermission).mockReturnValue({
      id: "security_admin",
      tenantId: "tenant_prod"
    } as never);
    const request = createMockRequest({
      query: {
        windowHours: "48"
      }
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).not.toHaveBeenCalled();
    expect(authMocks.getEnterpriseActorWithPermission).toHaveBeenCalledWith(
      expect.anything(),
      request,
      "security.manage"
    );
    expect(getAiProviderObservabilityReport).toHaveBeenCalledWith({
      tenantExternalKey: "tenant_prod",
      windowHours: 48
    });
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        observability: expect.objectContaining({
          windowHours: 24
        })
      })
    );
  });

  it("returns AI evaluation regression report with security scope", async () => {
    const handler = createRegisteredGetHandler("/api/enterprise/ai/evaluation-regressions");
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue({
      aiSafetyEvaluations: [
        {
          checkedAt: "2026-06-18T00:00:00.000Z",
          flags: [],
          gradeLevel: "Grade 6",
          id: "eval_demo",
          inputFingerprint: "fingerprint_demo",
          modelProvider: "demo",
          promptPolicyVersion: "digentra-resource-policy-2026-06",
          resourceId: "resource_demo",
          resourceTitle: "Demo Resource",
          resourceType: "lesson",
          riskLevel: "low",
          sourceTopic: "Fractions",
          status: "cleared",
          subject: "Math",
          teacherReviewRequired: false,
          tenantId: "tenant_prod"
        }
      ],
      tenant: { id: "tenant_prod" }
    } as never);
    vi.mocked(authMocks.getEnterpriseActorWithPermission).mockReturnValue({
      id: "security_admin",
      tenantId: "tenant_prod"
    } as never);
    const request = createMockRequest({});
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).not.toHaveBeenCalled();
    expect(authMocks.getEnterpriseActorWithPermission).toHaveBeenCalledWith(
      expect.anything(),
      request,
      "security.manage"
    );
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        report: expect.objectContaining({
          status: "failed",
          tenantId: "tenant_prod"
        }),
        success: true
      })
    );
  });

  it("returns archived AI operations evidence with security scope and procurement export filters", async () => {
    const handler = createRegisteredGetHandler("/api/enterprise/ai/operations-evidence");
    vi.mocked(authMocks.getEnterpriseActorWithPermission).mockReturnValue({
      id: "security_admin",
      tenantId: "tenant_prod"
    } as never);
    const request = createMockRequest({
      query: {
        category: "ai_provider_failover",
        exportProfile: "procurement",
        limit: "10",
        releaseGate: "verify:enterprise-ai-eval-failover",
        status: "passed"
      }
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).not.toHaveBeenCalled();
    expect(authMocks.getEnterpriseActorWithPermission).toHaveBeenCalledWith(
      expect.anything(),
      request,
      "security.manage"
    );
    expect(listEnterpriseAiOperationsEvidenceFromPostgres).toHaveBeenCalledWith({
      category: "ai_provider_failover",
      limit: 10,
      releaseGate: "verify:enterprise-ai-eval-failover",
      status: "passed",
      tenantExternalKey: "tenant_prod"
    });
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        result: expect.objectContaining({
          evidence: [
            expect.objectContaining({
              id: "ai_provider_failover_001",
              status: "passed"
            })
          ],
          exportBundle: expect.objectContaining({
            filters: expect.objectContaining({
              exportProfile: "procurement",
              status: "passed"
            }),
            includedRecordIds: ["ai_provider_failover_001"],
            profile: "procurement",
            summary: expect.objectContaining({
              passed: 1,
              total: 1
            })
          })
        }),
        success: true
      })
    );
  });

  it("passes validated media asset access query into signed access", async () => {
    const handler = createRegisteredGetHandler("/api/enterprise/ai/media-assets/:id/access");
    vi.mocked(authMocks.getEnterpriseActorWithPermission).mockReturnValue({
      id: "teacher_1",
      tenantId: "tenant_prod"
    } as never);
    const request = createMockRequest({
      params: {
        id: "asset_1"
      },
      query: {
        expiresInSeconds: "120"
      }
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).not.toHaveBeenCalled();
    expect(getAiMediaAsset).toHaveBeenCalledWith({
      mediaAssetId: "asset_1",
      tenantExternalKey: "tenant_prod"
    });
    expect(createSignedMediaAssetAccess).toHaveBeenCalledWith({
      asset: expect.objectContaining({
        id: "asset_1",
        status: "available"
      }),
      expiresInSeconds: 120
    });
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        access: expect.objectContaining({
          method: "GET",
          url: "https://media.example/asset_1.png"
        }),
        success: true
      })
    );
  });

  it("rejects polluted AI numeric query params before snapshot access", async () => {
    const cases = [
      {
        path: "/api/enterprise/ai/provider-observability",
        query: { windowHours: ["48"] }
      },
      {
        path: "/api/enterprise/ai/operations-evidence",
        query: { limit: ["10"] }
      },
      {
        params: { id: "asset_1" },
        path: "/api/enterprise/ai/media-assets/:id/access",
        query: { expiresInSeconds: ["120"] }
      }
    ];

    for (const testCase of cases) {
      const handler = createRegisteredGetHandler(testCase.path);
      const request = createMockRequest({
        params: testCase.params,
        query: testCase.query
      });
      const { json, response, status } = createMockResponse(request);

      await handler(request, response);

      expect(status).toHaveBeenCalledWith(400);
      expect(errorPayloadFrom(json)).toMatchObject({
        success: false,
        errorInfo: {
          code: "validation_error",
          status: 400
        }
      });
    }

    expect(getEnterpriseSnapshot).not.toHaveBeenCalled();
    expect(getAiProviderObservabilityReport).not.toHaveBeenCalled();
    expect(listEnterpriseAiOperationsEvidenceFromPostgres).not.toHaveBeenCalled();
    expect(getAiMediaAsset).not.toHaveBeenCalled();
    expect(createSignedMediaAssetAccess).not.toHaveBeenCalled();
  });

  it("rejects invalid AI list and enum query filters before snapshot access", async () => {
    const cases = [
      {
        path: "/api/enterprise/ai/policy-decisions",
        query: { limit: "free" }
      },
      {
        path: "/api/enterprise/ai/jobs",
        query: { limit: "NaN" }
      },
      {
        path: "/api/enterprise/ai/media-assets",
        query: { limit: "101" }
      },
      {
        path: "/api/enterprise/ai/model-configs",
        query: { providerKey: "anthropic" }
      },
      {
        path: "/api/enterprise/ai/model-configs",
        query: { modality: "text " }
      },
      {
        path: "/api/enterprise/ai/outbox-events",
        query: { status: "all" }
      }
    ];

    for (const testCase of cases) {
      const handler = createRegisteredGetHandler(testCase.path);
      const request = createMockRequest({
        query: testCase.query
      });
      const { json, response, status } = createMockResponse(request);

      await handler(request, response);

      expect(status).toHaveBeenCalledWith(400);
      expect(errorPayloadFrom(json)).toMatchObject({
        success: false,
        errorInfo: {
          code: "validation_error",
          status: 400
        }
      });
    }

    expect(getEnterpriseSnapshot).not.toHaveBeenCalled();
    expect(listAiGenerationJobs).not.toHaveBeenCalled();
    expect(listAiMediaAssets).not.toHaveBeenCalled();
    expect(listAiModelConfigs).not.toHaveBeenCalled();
    expect(listAiOutboxEvents).not.toHaveBeenCalled();
  });

  it("passes model policy rollback requests with actor and tenant scope", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/ai/model-configs/:id/rollback");
    vi.mocked(authMocks.getEnterpriseActorWithPermission).mockReturnValue({
      id: "security_admin",
      tenantId: "tenant_prod"
    } as never);
    const request = createMockRequest({
      body: {
        rollbackReason: "Cost anomaly rollback.",
        rollbackTicket: "AI-123",
        status: "sandbox",
        costPolicy: {
          estimatedCostCents: 100
        }
      },
      params: {
        id: "model_config_1"
      }
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).not.toHaveBeenCalled();
    expect(rollbackEnterpriseAiModelConfigPolicy).toHaveBeenCalledWith(
      expect.objectContaining({
        actorExternalKey: "security_admin",
        costPolicy: {
          estimatedCostCents: 100
        },
        modelConfigId: "model_config_1",
        rollbackReason: "Cost anomaly rollback.",
        rollbackTicket: "AI-123",
        status: "sandbox",
        tenantExternalKey: "tenant_prod"
      })
    );
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        result: expect.objectContaining({
          rollback: expect.objectContaining({
            modelConfigId: "model_config_1"
          })
        })
      })
    );
  });

  it("rejects model config cost policies that cannot fit budget storage", async () => {
    const handler = createRegisteredPutHandler("/api/enterprise/ai/model-configs");
    const request = createMockRequest({
      body: {
        providerKey: "openai",
        modelId: "gpt-5.4",
        displayName: "GPT 5.4",
        modality: "text",
        status: "approved",
        safetyPolicy: {
          aiSafetyEvaluationRequired: true,
          tenantApprovalRequired: true
        },
        costPolicy: {
          costCentsPerRun: "1e5",
          monthlyBudgetCents: 100_000_000
        }
      },
      headers: {
        "x-digentra-request-id": "req_model_cost_policy_storage"
      }
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(errorPayloadFrom(json)).toMatchObject({
      success: false,
      errorInfo: {
        code: "validation_error",
        requestId: "req_model_cost_policy_storage",
        status: 400
      }
    });
    expect(upsertEnterpriseAiModelConfig).not.toHaveBeenCalled();
  });

  it("rejects model config secret and inline binary policy fields before repository mutation", async () => {
    const handler = createRegisteredPutHandler("/api/enterprise/ai/model-configs");
    const request = createMockRequest({
      body: {
        providerKey: "openai",
        modelId: "gpt-5.4",
        displayName: "GPT 5.4",
        modality: "text",
        status: "approved",
        capabilities: {
          nested: {
            apiKey: "sk-prod-raw-secret"
          }
        },
        safetyPolicy: {
          evidence: {
            base64Content: "raw-policy-screenshot"
          }
        },
        costPolicy: {
          estimatedCostCents: 12
        }
      }
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(upsertEnterpriseAiModelConfig).not.toHaveBeenCalled();
    expect(authMocks.getEnterpriseActorWithPermission).not.toHaveBeenCalled();
    expect(errorPayloadFrom(json)).toMatchObject({
      success: false,
      errorInfo: {
        code: "validation_error",
        status: 400
      }
    });
  });

  it("rejects model policy rollback secret and inline binary fields before repository mutation", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/ai/model-configs/:id/rollback");
    const request = createMockRequest({
      body: {
        capabilities: {
          nested: {
            apiKey: "sk-prod-raw-secret"
          }
        },
        rollbackReason: "Cost anomaly rollback.",
        safetyPolicy: {
          evidence: {
            base64Content: "raw-policy-screenshot"
          }
        },
        status: "sandbox"
      },
      params: {
        id: "model_config_1"
      }
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(rollbackEnterpriseAiModelConfigPolicy).not.toHaveBeenCalled();
    expect(authMocks.getEnterpriseActorWithPermission).not.toHaveBeenCalled();
    expect(errorPayloadFrom(json)).toMatchObject({
      success: false,
      errorInfo: {
        code: "validation_error",
        status: 400
      }
    });
  });

  it("rejects fal webhooks without an explicit tenant header", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/ai/webhooks/fal");
    const request = createMockRequest({
      body: { requestId: "fal_request_1", status: "completed" },
      headers: {
        "x-digentra-ai-signature": validAiWebhookSignature,
        "x-digentra-ai-timestamp": "2026-06-17T12:00:00.000Z",
        "x-digentra-request-id": "req_fal_missing_tenant"
      }
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(errorPayloadFrom(json)).toMatchObject({
      success: false,
      error: "Tenant header is required for enterprise AI webhooks.",
      errorInfo: {
        code: "bad_request",
        requestId: "req_fal_missing_tenant",
        status: 400
      }
    });
    expect(verifyAiWebhookSignature).not.toHaveBeenCalled();
    expect(processFalAiWebhook).not.toHaveBeenCalled();
  });

  it("rejects malformed fal signed webhook headers before signature verification", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/ai/webhooks/fal");

    for (const [headers, error] of [
      [
        {
          "x-digentra-ai-signature": "sha256=signature",
          "x-digentra-ai-timestamp": "2026-06-17T12:00:00.000Z"
        },
        "Invalid enterprise signed webhook header."
      ],
      [
        {
          "x-digentra-ai-signature": validAiWebhookSignature,
          "x-digentra-ai-timestamp": "2026-06-17T12:00:00.000Z\nx-digentra-session-token:raw"
        },
        "Invalid enterprise header value."
      ],
      [
        {
          "x-digentra-ai-signature": validAiWebhookSignature,
          "x-digentra-ai-timestamp": "not-a-date"
        },
        "Invalid enterprise webhook timestamp header."
      ]
    ] as const) {
      vi.mocked(verifyAiWebhookSignature).mockClear();
      vi.mocked(processFalAiWebhook).mockClear();

      const request = createMockRequest({
        body: { requestId: "fal_request_malformed", status: "completed" },
        headers: {
          ...headers,
          "x-digentra-request-id": "req_fal_bad_signed_header",
          "x-digentra-tenant-id": "tenant_prod"
        }
      });
      const { json, response, status } = createMockResponse(request);

      await handler(request, response);

      expect(status).toHaveBeenCalledWith(400);
      expect(errorPayloadFrom(json)).toMatchObject({
        success: false,
        error,
        errorInfo: {
          code: "bad_request",
          status: 400
        }
      });
      expect(verifyAiWebhookSignature).not.toHaveBeenCalled();
      expect(processFalAiWebhook).not.toHaveBeenCalled();
    }
  });

  it("passes the explicit tenant scope into fal webhook processing", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/ai/webhooks/fal");
    const request = createMockRequest({
      body: { requestId: "fal_request_2", status: "completed" },
      headers: {
        "x-digentra-ai-signature": validAiWebhookSignature,
        "x-digentra-ai-timestamp": "2026-06-17T12:00:00.000Z",
        "x-digentra-request-id": "req_fal_tenant",
        "x-digentra-tenant-id": "tenant_prod"
      }
    });
    const { response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(202);
    expect(verifyAiWebhookSignature).toHaveBeenCalledWith(
      expect.objectContaining({
        signature: validAiWebhookSignature,
        timestamp: "2026-06-17T12:00:00.000Z"
      })
    );
    expect(processFalAiWebhook).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantExternalKey: "tenant_prod"
      })
    );
  });

  it("requires an idempotency key before submitting AI jobs", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/ai/jobs");
    vi.mocked(authMocks.getEnterpriseActorWithPermission).mockReturnValue({
      id: "teacher_1",
      tenantId: "tenant_prod"
    } as never);
    const request = createMockRequest({
      body: {
        input: {
          prompt: "Create a formative assessment."
        },
        modality: "text",
        modelId: "gpt-5.4"
      },
      headers: {
        "x-digentra-request-id": "req_missing_idempotency"
      }
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(errorPayloadFrom(json)).toMatchObject({
      success: false,
      error: "Idempotency-Key header is required for this mutation.",
      errorInfo: {
        code: "bad_request",
        requestId: "req_missing_idempotency",
        status: 400
      }
    });
    expect(claimEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(submitEnterpriseAiGenerationJob).not.toHaveBeenCalled();
  });

  it("replays completed idempotent AI job submissions without submitting again", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/ai/jobs");
    const replayedBody = {
      success: true,
      result: {
        job: {
          id: "job_replayed",
          status: "queued"
        },
        submitted: true
      }
    };
    vi.mocked(authMocks.getEnterpriseActorWithPermission).mockReturnValue({
      id: "teacher_1",
      tenantId: "tenant_prod"
    } as never);
    vi.mocked(claimEnterpriseIdempotencyKey).mockResolvedValue({
      responseBody: replayedBody,
      responseStatus: 202,
      status: "replayed"
    } as never);
    const request = createMockRequest({
      body: {
        input: {
          prompt: "Create a formative assessment."
        },
        modality: "text",
        modelId: "gpt-5.4"
      },
      headers: {
        "Idempotency-Key": "ai-job:unit:001"
      }
    });
    const { headers, json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(202);
    expect(headers.get("x-digentra-idempotency-replayed")).toBe("true");
    expect(json).toHaveBeenCalledWith(replayedBody);
    expect(submitEnterpriseAiGenerationJob).not.toHaveBeenCalled();
    expect(completeEnterpriseIdempotencyKey).not.toHaveBeenCalled();
  });

  it("completes the idempotency record after submitting AI jobs", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/ai/jobs");
    vi.mocked(authMocks.getEnterpriseActorWithPermission).mockReturnValue({
      id: "teacher_1",
      tenantId: "tenant_prod"
    } as never);
    const request = createMockRequest({
      body: {
        input: {
          prompt: "Create a formative assessment."
        },
        modality: "text",
        modelId: "gpt-5.4"
      },
      headers: {
        "Idempotency-Key": "ai-job:unit:002"
      }
    });
    const { response, status } = createMockResponse(request);

    await handler(request, response);

    expect(claimEnterpriseIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        actorExternalKey: "teacher_1",
        idempotencyKey: "ai-job:unit:002",
        operationKey: "enterprise.ai.jobs.submit",
        requestHash: expect.any(String),
        tenantExternalKey: "tenant_prod"
      })
    );
    expect(submitEnterpriseAiGenerationJob).toHaveBeenCalledWith(
      expect.objectContaining({
        modelId: "gpt-5.4",
        modality: "text"
      }),
      expect.objectContaining({
        id: "teacher_1",
        tenantId: "tenant_prod"
      })
    );
    expect(completeEnterpriseIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        recordId: "idem_1",
        responseStatus: 202,
        tenantExternalKey: "tenant_prod",
        responseBody: expect.objectContaining({
          success: true
        })
      })
    );
    expect(failEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(202);
  });

  it("accepts Google Gemini as an enterprise text provider at the API boundary", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/ai/jobs");
    vi.mocked(authMocks.getEnterpriseActorWithPermission).mockReturnValue({
      id: "teacher_1",
      tenantId: "tenant_prod"
    } as never);
    const request = createMockRequest({
      body: {
        input: {
          prompt: "Create a formative assessment."
        },
        modality: "text",
        modelId: "gemini-3.5-flash",
        providerKey: "google"
      },
      headers: {
        "Idempotency-Key": "ai-job:unit:gemini"
      }
    });
    const { response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(202);
    expect(submitEnterpriseAiGenerationJob).toHaveBeenCalledWith(
      expect.objectContaining({
        modelId: "gemini-3.5-flash",
        modality: "text",
        providerKey: "google"
      }),
      expect.objectContaining({
        id: "teacher_1",
        tenantId: "tenant_prod"
      })
    );
  });

  it("accepts fal.ai 3D model generation at the API boundary", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/ai/jobs");
    vi.mocked(authMocks.getEnterpriseActorWithPermission).mockReturnValue({
      id: "teacher_1",
      tenantId: "tenant_prod"
    } as never);
    const request = createMockRequest({
      body: {
        input: {
          prompt: "Create a low-poly classroom manipulatives 3D asset."
        },
        modality: "model3d",
        modelId: "fal-ai/example-3d-model",
        providerKey: "fal"
      },
      headers: {
        "Idempotency-Key": "ai-job:unit:model3d"
      }
    });
    const { response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(202);
    expect(submitEnterpriseAiGenerationJob).toHaveBeenCalledWith(
      expect.objectContaining({
        modelId: "fal-ai/example-3d-model",
        modality: "model3d",
        providerKey: "fal"
      }),
      expect.objectContaining({
        id: "teacher_1",
        tenantId: "tenant_prod"
      })
    );
  });

  it("returns a safe enterprise error when an AI webhook destination is denied", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/ai/jobs");
    vi.mocked(authMocks.getEnterpriseActorWithPermission).mockReturnValue({
      id: "teacher_1",
      tenantId: "tenant_prod"
    } as never);
    vi.mocked(submitEnterpriseAiGenerationJob).mockRejectedValue(
      new EnterpriseRepositoryError(403, "Outbound integration destination is not allowlisted.")
    );
    const request = createMockRequest({
      body: {
        input: {
          prompt: "Create a formative assessment."
        },
        modality: "image",
        modelId: "fal-ai/fast-sdxl",
        providerKey: "fal",
        webhookUrl: "https://169.254.169.254/latest/meta-data"
      },
      headers: {
        "Idempotency-Key": "ai-job:unit:ssrf-denied",
        "x-digentra-request-id": "req_ssrf_denied"
      }
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(403);
    expect(errorPayloadFrom(json)).toMatchObject({
      success: false,
      error: "Outbound integration destination is not allowlisted.",
      errorInfo: {
        code: "forbidden",
        message: "Outbound integration destination is not allowlisted.",
        requestId: "req_ssrf_denied",
        status: 403
      }
    });
    expect(failEnterpriseIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        recordId: "idem_1",
        tenantExternalKey: "tenant_prod"
      })
    );
  });
});
