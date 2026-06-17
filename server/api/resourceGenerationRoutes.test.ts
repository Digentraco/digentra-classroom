import type { Express, Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultResourceInput } from "../../src/features/resource-generation/options";
import { callModel } from "../ai/callModel";
import {
  getEnterpriseSnapshot,
  recordAiSafetyEvaluation
} from "../enterprise/enterpriseRepository";
import {
  AuthorizationError,
  getEnterpriseActorWithPermission
} from "../enterprise/authorization";
import { registerResourceGenerationRoutes } from "./resourceGenerationRoutes";

vi.mock("../ai/callModel", () => ({
  callModel: vi.fn(),
  repairJsonWithModel: vi.fn()
}));

vi.mock("../enterprise/enterpriseRepository", () => ({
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

type ResourceGenerationHandler = (request: Request, response: Response) => Promise<void>;

function createRegisteredHandler(options = { useDemoGeneration: true }): ResourceGenerationHandler {
  let handler: ResourceGenerationHandler | undefined;
  const app = {
    post: vi.fn((path: string, routeHandler: ResourceGenerationHandler) => {
      if (path === "/api/generate-resource") {
        handler = routeHandler;
      }
    })
  } as unknown as Express;

  registerResourceGenerationRoutes(app, options);

  if (!handler) {
    throw new Error("Resource generation route was not registered.");
  }

  return handler;
}

function createMockRequest(body = defaultResourceInput) {
  return {
    body,
    header(name: string) {
      return name.toLowerCase() === "x-digentra-request-id" ? "req_generate" : undefined;
    }
  } as unknown as Request;
}

function createMockResponse(request: Request) {
  let response: Response;
  const status = vi.fn((_statusCode: number) => response);
  const json = vi.fn((_payload: unknown) => response);
  const setHeader = vi.fn();

  response = {
    req: request,
    json,
    setHeader,
    status
  } as unknown as Response;

  return { json, response, setHeader, status };
}

describe("resource generation routes", () => {
  beforeEach(() => {
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue({ tenant: { id: "tenant_northview" } } as never);
    vi.mocked(recordAiSafetyEvaluation).mockResolvedValue(undefined as never);
    vi.mocked(callModel).mockResolvedValue("{}");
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
    expect(recordAiSafetyEvaluation).not.toHaveBeenCalled();
  });

  it("records AI safety governance before returning generated resources", async () => {
    const handler = createRegisteredHandler({ useDemoGeneration: true });
    const request = createMockRequest();
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).not.toHaveBeenCalled();
    expect(json.mock.calls[0]?.[0]).toMatchObject({
      success: true,
      resource: {
        input: defaultResourceInput
      }
    });
    expect(recordAiSafetyEvaluation).toHaveBeenCalledWith(
      expect.objectContaining({ input: defaultResourceInput }),
      expect.objectContaining({ id: "user_001", tenantId: "tenant_northview" })
    );
  });
});
