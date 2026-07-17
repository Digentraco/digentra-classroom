import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultResourceInput } from "../../src/features/resource-generation/options";
import { runSynchronousEnterpriseAiGenerationJob } from "../ai/aiJobPipeline";
import { callModel } from "../ai/callModel";
import {
  claimEnterpriseIdempotencyKey,
  completeEnterpriseIdempotencyKey,
  enterpriseIdempotencyRequestHash,
  failEnterpriseIdempotencyKey
} from "../enterprise/enterpriseApiIdempotency";
import { EnterpriseRepositoryError } from "../enterprise/enterpriseErrors";
import {
  enforceAiGenerationPolicyPreflight,
  getEnterpriseSnapshot,
  recordAiSafetyEvaluation
} from "../enterprise/enterpriseRepository";
import {
  AuthorizationError,
  getEnterpriseActorWithPermission
} from "../enterprise/authorization";
import { shouldUsePostgresEnterpriseState } from "../enterprise/enterpriseRuntimeBackend";
import { registerResourceGenerationRoutes } from "./resourceGenerationRoutes";
import {
  type EnterpriseRouteHandler,
  type EnterpriseRouteRegistrar,
  type EnterpriseRouteRequest,
  type EnterpriseRouteResponder
} from "./enterpriseRouteUtils";

vi.mock("../ai/aiJobPipeline", () => ({
  runSynchronousEnterpriseAiGenerationJob: vi.fn(async (_job, _actor, execute) => {
    const result = await execute(undefined);

    return {
      value: result.value
    };
  })
}));

vi.mock("../ai/callModel", () => ({
  callModel: vi.fn(),
  repairJsonWithModel: vi.fn()
}));

const enterpriseIdempotencyMocks = vi.hoisted(() => ({
  claimEnterpriseIdempotencyKey: vi.fn(),
  completeEnterpriseIdempotencyKey: vi.fn(),
  failEnterpriseIdempotencyKey: vi.fn()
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

vi.mock("../enterprise/enterpriseRepository", () => ({
  enforceAiGenerationPolicyPreflight: vi.fn(),
  getEnterpriseSnapshot: vi.fn(),
  recordAiSafetyEvaluation: vi.fn()
}));

vi.mock("../enterprise/authorization", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../enterprise/authorization")>();

  return {
    ...actual,
    getEnterpriseActorWithPermission: vi.fn()
  };
});

vi.mock("../enterprise/enterpriseRuntimeBackend", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../enterprise/enterpriseRuntimeBackend")>();

  return {
    ...actual,
    shouldUsePostgresEnterpriseState: vi.fn(() => false)
  };
});

type ResourceGenerationHandler = EnterpriseRouteHandler;

function createRegisteredHandler(options = { useDemoGeneration: true }): ResourceGenerationHandler {
  let handler: ResourceGenerationHandler | undefined;
  const app = {
    delete: vi.fn(),
    get: vi.fn(),
    patch: vi.fn(),
    post: vi.fn((path: string, routeHandler: ResourceGenerationHandler) => {
      if (path === "/api/generate-resource") {
        handler = routeHandler;
      }
    }),
    put: vi.fn()
  } satisfies EnterpriseRouteRegistrar;

  registerResourceGenerationRoutes(app, options);

  if (!handler) {
    throw new Error("Resource generation route was not registered.");
  }

  return handler;
}

function createMockRequest(
  body: unknown = defaultResourceInput,
  headers: Record<string, string | undefined> = {}
) {
  const normalizedHeaders = new Map(
    Object.entries({
      "x-digentra-request-id": "req_generate",
      ...headers
    })
      .filter((entry): entry is [string, string] => typeof entry[1] === "string")
      .map(([key, value]) => [key.toLowerCase(), value])
  );

  return {
    body,
    header(name: string) {
      return normalizedHeaders.get(name.toLowerCase());
    },
    params: {}
  } satisfies EnterpriseRouteRequest;
}

function createMockResponse(request: EnterpriseRouteRequest) {
  let response: EnterpriseRouteResponder;
  const status = vi.fn((_statusCode: number) => response);
  const json = vi.fn((_payload: unknown) => response);
  const setHeader = vi.fn();

  response = {
    req: request,
    json,
    setHeader,
    status
  } satisfies EnterpriseRouteResponder;

  return { json, response, setHeader, status };
}

describe("resource generation routes", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue({ tenant: { id: "tenant_northview" } } as never);
    vi.mocked(enforceAiGenerationPolicyPreflight).mockResolvedValue({} as never);
    vi.mocked(recordAiSafetyEvaluation).mockResolvedValue(undefined as never);
    vi.mocked(callModel).mockResolvedValue("{}");
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(false);
    vi.mocked(claimEnterpriseIdempotencyKey).mockResolvedValue({
      leaseGeneration: "1",
      recordId: "idem_resource_1",
      status: "started"
    } as never);
    vi.mocked(completeEnterpriseIdempotencyKey).mockResolvedValue(undefined as never);
    vi.mocked(failEnterpriseIdempotencyKey).mockResolvedValue(undefined as never);
    vi.mocked(runSynchronousEnterpriseAiGenerationJob).mockImplementation(
      async (_job, _actor, execute) => {
        const result = await execute(undefined);

        return {
          value: result.value
        } as never;
      }
    );
    vi.mocked(getEnterpriseActorWithPermission).mockReturnValue({
      id: "user_001",
      tenantId: "tenant_northview",
      name: "Owner",
      roles: ["owner"]
    });
  });

  it("requires resource.generate before any resource generation work starts", async () => {
    vi.mocked(getEnterpriseActorWithPermission).mockImplementation(() => {
      throw new AuthorizationError(403, "Actor is missing resource.generate permission.");
    });
    const handler = createRegisteredHandler({ useDemoGeneration: false });
    const request = createMockRequest();
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(403);
    expect(json.mock.calls[0]?.[0]).toMatchObject({
      success: false,
      requestId: "req_generate",
      errorInfo: {
        code: "forbidden",
        message: "Actor is missing resource.generate permission.",
        requestId: "req_generate",
        status: 403
      }
    });
    expect(callModel).not.toHaveBeenCalled();
    expect(enforceAiGenerationPolicyPreflight).not.toHaveBeenCalled();
    expect(recordAiSafetyEvaluation).not.toHaveBeenCalled();
  });

  it("fails closed before snapshot or direct generation when production is not PostgreSQL governed", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "file");
    const handler = createRegisteredHandler({ useDemoGeneration: false });
    const request = createMockRequest();
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(503);
    expect(json.mock.calls[0]?.[0]).toMatchObject({
      success: false,
      requestId: "req_generate",
      errorInfo: {
        code: "service_unavailable",
        message: "PostgreSQL-governed AI generation is required in enterprise production.",
        requestId: "req_generate",
        status: 503
      }
    });
    expect(getEnterpriseSnapshot).not.toHaveBeenCalled();
    expect(getEnterpriseActorWithPermission).not.toHaveBeenCalled();
    expect(enforceAiGenerationPolicyPreflight).not.toHaveBeenCalled();
    expect(callModel).not.toHaveBeenCalled();
    expect(recordAiSafetyEvaluation).not.toHaveBeenCalled();
  });

  it("enforces AI generation preflight before returning generated resources", async () => {
    const handler = createRegisteredHandler({ useDemoGeneration: true });
    const request = createMockRequest(defaultResourceInput, {
      "Idempotency-Key": "resource-generate:unit:001"
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(200);
    expect(json.mock.calls[0]?.[0]).toMatchObject({
      success: true,
      resource: {
        input: defaultResourceInput
      }
    });
    expect(recordAiSafetyEvaluation).toHaveBeenCalledWith(
      expect.objectContaining({ input: defaultResourceInput }),
      expect.objectContaining({ id: "user_001", tenantId: "tenant_northview" }),
      expect.objectContaining({ tenant: { id: "tenant_northview" } })
    );
    expect(enforceAiGenerationPolicyPreflight).toHaveBeenCalledWith(
      defaultResourceInput,
      expect.objectContaining({ id: "user_001", tenantId: "tenant_northview" }),
      expect.objectContaining({ tenant: { id: "tenant_northview" } })
    );
    expect(
      vi.mocked(enforceAiGenerationPolicyPreflight).mock.invocationCallOrder[0]
    ).toBeLessThan(
      vi.mocked(recordAiSafetyEvaluation).mock.invocationCallOrder[0]
    );
  });

  it("rejects unsafe resource input before enterprise lookup or preflight work", async () => {
    const handler = createRegisteredHandler({ useDemoGeneration: true });
    const request = createMockRequest({
      ...defaultResourceInput,
      topic: "Unsafe\u0000topic",
      tenantId: "tenant_escape"
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(json.mock.calls[0]?.[0]).toMatchObject({
      success: false
    });
    expect(getEnterpriseSnapshot).not.toHaveBeenCalled();
    expect(getEnterpriseActorWithPermission).not.toHaveBeenCalled();
    expect(enforceAiGenerationPolicyPreflight).not.toHaveBeenCalled();
    expect(callModel).not.toHaveBeenCalled();
    expect(recordAiSafetyEvaluation).not.toHaveBeenCalled();
  });

  it("blocks generation when AI policy preflight rejects the input", async () => {
    vi.mocked(enforceAiGenerationPolicyPreflight).mockRejectedValue(
      new EnterpriseRepositoryError(
        409,
        "AI generation policy preflight blocked this request."
      )
    );
    const handler = createRegisteredHandler({ useDemoGeneration: false });
    const request = createMockRequest(defaultResourceInput, {
      "Idempotency-Key": "resource-generate:unit:002"
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(409);
    expect(json.mock.calls[0]?.[0]).toMatchObject({
      success: false,
      requestId: "req_generate",
      errorInfo: {
        code: "conflict",
        message: "AI generation policy preflight blocked this request.",
        requestId: "req_generate",
        status: 409
      }
    });
    expect(callModel).not.toHaveBeenCalled();
    expect(recordAiSafetyEvaluation).not.toHaveBeenCalled();
  });

  it("requires an idempotency key before AI policy, model, or evaluation work", async () => {
    const handler = createRegisteredHandler({ useDemoGeneration: true });
    const request = createMockRequest(defaultResourceInput, {
      "x-digentra-request-id": "req_generate_missing_idempotency"
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(json.mock.calls[0]?.[0]).toMatchObject({
      success: false,
      error: "Idempotency-Key header is required for this mutation.",
      errorInfo: {
        code: "bad_request",
        requestId: "req_generate_missing_idempotency",
        status: 400
      }
    });
    expect(claimEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(enforceAiGenerationPolicyPreflight).not.toHaveBeenCalled();
    expect(runSynchronousEnterpriseAiGenerationJob).not.toHaveBeenCalled();
    expect(callModel).not.toHaveBeenCalled();
    expect(recordAiSafetyEvaluation).not.toHaveBeenCalled();
  });

  it("replays completed PostgreSQL idempotent resource generation without model or evaluation work", async () => {
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    vi.mocked(claimEnterpriseIdempotencyKey).mockResolvedValue({
      responseBody: {
        success: true,
        resource: {
          id: "resource_replayed",
          title: "Replayed Resource"
        }
      },
      responseStatus: 200,
      status: "replayed"
    } as never);
    const handler = createRegisteredHandler({ useDemoGeneration: true });
    const request = createMockRequest(defaultResourceInput, {
      "Idempotency-Key": "resource-generate:unit:replay"
    });
    const { json, response, setHeader, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(200);
    expect(setHeader).toHaveBeenCalledWith("x-digentra-idempotency-replayed", "true");
    expect(json.mock.calls[0]?.[0]).toMatchObject({
      success: true,
      resource: {
        id: "resource_replayed"
      }
    });
    expect(enforceAiGenerationPolicyPreflight).not.toHaveBeenCalled();
    expect(runSynchronousEnterpriseAiGenerationJob).not.toHaveBeenCalled();
    expect(recordAiSafetyEvaluation).not.toHaveBeenCalled();
    expect(completeEnterpriseIdempotencyKey).not.toHaveBeenCalled();
  });

  it("claims and completes PostgreSQL idempotency around governed resource generation", async () => {
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    const handler = createRegisteredHandler({ useDemoGeneration: true });
    const request = createMockRequest(defaultResourceInput, {
      "Idempotency-Key": "resource-generate:unit:complete"
    });
    const { response, status } = createMockResponse(request);

    await handler(request, response);

    expect(claimEnterpriseIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        actorExternalKey: "user_001",
        idempotencyKey: "resource-generate:unit:complete",
        operationKey: "resource.generate.sync",
        requestHash: enterpriseIdempotencyRequestHash({
          body: defaultResourceInput,
          operationKey: "resource.generate.sync",
          requestMethod: "POST",
          requestPath: "/api/generate-resource"
        }),
        requestMethod: "POST",
        requestPath: "/api/generate-resource",
        tenantExternalKey: "tenant_northview"
      })
    );
    expect(runSynchronousEnterpriseAiGenerationJob).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({
          workflow: "resource.generate"
        })
      }),
      expect.objectContaining({
        id: "user_001",
        tenantId: "tenant_northview"
      }),
      expect.any(Function),
      {}
    );
    expect(completeEnterpriseIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        recordId: "idem_resource_1",
        responseBody: expect.objectContaining({
          success: true,
          resource: expect.objectContaining({
            input: defaultResourceInput
          })
        }),
        responseStatus: 200,
        tenantExternalKey: "tenant_northview"
      })
    );
    expect(failEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(200);
  });

  it("marks the PostgreSQL idempotency record failed when post-generation evaluation fails", async () => {
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    vi.mocked(recordAiSafetyEvaluation).mockRejectedValue(
      new EnterpriseRepositoryError(503, "AI safety evaluation ledger is unavailable.")
    );
    const handler = createRegisteredHandler({ useDemoGeneration: true });
    const request = createMockRequest(defaultResourceInput, {
      "Idempotency-Key": "resource-generate:unit:failure"
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(503);
    expect(json.mock.calls[0]?.[0]).toMatchObject({
      success: false,
      errorInfo: {
        code: "service_unavailable",
        status: 503
      }
    });
    expect(failEnterpriseIdempotencyKey).toHaveBeenCalledWith({
      error: expect.any(EnterpriseRepositoryError),
      leaseGeneration: "1",
      recordId: "idem_resource_1",
      tenantExternalKey: "tenant_northview"
    });
    expect(completeEnterpriseIdempotencyKey).not.toHaveBeenCalled();
  });
});
