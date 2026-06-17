import type { Express, Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  processFalAiWebhook,
  upsertEnterpriseAiProviderCredential
} from "../ai/aiJobRepository";
import { verifyAiWebhookSignature } from "../ai/aiWebhookSecurity";
import { registerEnterpriseAiRoutes } from "./enterpriseAiRoutes";
import type { EnterpriseRouteErrorPayload } from "./enterpriseRouteUtils";

const aiJobRepositoryMocks = vi.hoisted(() => ({
  deleteAiMediaAsset: vi.fn(),
  getAiBudgetSummary: vi.fn(),
  getAiGenerationJob: vi.fn(),
  getAiMediaAsset: vi.fn(),
  listAiGenerationJobs: vi.fn(),
  listAiMediaAssets: vi.fn(),
  listAiModelConfigs: vi.fn(),
  listAiOutboxEvents: vi.fn(),
  listAiProviderCredentials: vi.fn(),
  processFalAiWebhook: vi.fn(),
  quarantineAiMediaAsset: vi.fn(),
  retryAiOutboxEvent: vi.fn(),
  upsertEnterpriseAiModelConfig: vi.fn(),
  upsertEnterpriseAiProviderCredential: vi.fn()
}));

const aiWebhookSecurityMocks = vi.hoisted(() => ({
  verifyAiWebhookSignature: vi.fn()
}));

vi.mock("../ai/aiJobRepository", () => aiJobRepositoryMocks);
vi.mock("../ai/aiWebhookSecurity", () => aiWebhookSecurityMocks);
vi.mock("../ai/aiJobPipeline", () => ({
  submitEnterpriseAiGenerationJob: vi.fn()
}));
vi.mock("../ai/aiOutboxDispatcher", () => ({
  dispatchEnterpriseAiOutboxBatch: vi.fn()
}));
vi.mock("../ai/aiOutboxHttpDelivery", () => ({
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

type RouteHandler = (request: Request, response: Response) => Promise<void>;

function createRegisteredPostHandler(routePath: string): RouteHandler {
  const handlers = new Map<string, RouteHandler>();
  const app = {
    delete: vi.fn(),
    get: vi.fn(),
    post: vi.fn((path: string, routeHandler: RouteHandler) => {
      handlers.set(path, routeHandler);
    }),
    put: vi.fn()
  } as unknown as Express;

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
    post: vi.fn(),
    put: vi.fn((path: string, routeHandler: RouteHandler) => {
      handlers.set(path, routeHandler);
    })
  } as unknown as Express;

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
}) {
  const headers = new Map(
    Object.entries(input.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value])
  );

  return {
    body: input.body ?? {},
    header(name: string) {
      return headers.get(name.toLowerCase());
    },
    params: {},
    query: {}
  } as unknown as Request;
}

function createMockResponse(request: Request) {
  let response: Response;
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
  } as unknown as Response;

  return { headers, json, response, status };
}

function errorPayloadFrom(json: ReturnType<typeof vi.fn>): EnterpriseRouteErrorPayload {
  return json.mock.calls[0]?.[0] as EnterpriseRouteErrorPayload;
}

describe("enterprise AI routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(processFalAiWebhook).mockResolvedValue({
      event: { status: "completed" }
    } as never);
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

  it("rejects fal webhooks without an explicit tenant header", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/ai/webhooks/fal");
    const request = createMockRequest({
      body: { requestId: "fal_request_1", status: "completed" },
      headers: {
        "x-digentra-ai-signature": "sha256=signature",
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

  it("passes the explicit tenant scope into fal webhook processing", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/ai/webhooks/fal");
    const request = createMockRequest({
      body: { requestId: "fal_request_2", status: "completed" },
      headers: {
        "x-digentra-ai-signature": "sha256=signature",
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
        signature: "sha256=signature",
        timestamp: "2026-06-17T12:00:00.000Z"
      })
    );
    expect(processFalAiWebhook).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantExternalKey: "tenant_prod"
      })
    );
  });
});
