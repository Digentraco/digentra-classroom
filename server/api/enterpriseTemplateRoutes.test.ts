import type { Express, Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createTemplateVersion,
  getEnterpriseSnapshot
} from "../enterprise/enterpriseRepository";
import { getEnterpriseActorWithPermission } from "../enterprise/authorization";
import { registerEnterpriseTemplateRoutes } from "./enterpriseTemplateRoutes";

const repositoryMocks = vi.hoisted(() => ({
  createAssignmentFromTemplate: vi.fn(),
  createTemplateVersion: vi.fn(),
  EnterpriseRepositoryError: class EnterpriseRepositoryError extends Error {
    statusCode: number;

    constructor(statusCode: number, message: string) {
      super(message);
      this.statusCode = statusCode;
    }
  },
  getEnterpriseSnapshot: vi.fn(),
  getTemplateLineageReport: vi.fn(),
  publishTemplateFromApproval: vi.fn(),
  rollbackTemplateVersion: vi.fn(),
  setApprovalStatus: vi.fn(),
  updateTemplateGovernance: vi.fn(),
  useTemplateFromLibrary: vi.fn()
}));

const authMocks = vi.hoisted(() => ({
  getEnterpriseActorWithPermission: vi.fn()
}));

vi.mock("../enterprise/enterpriseRepository", () => repositoryMocks);
vi.mock("../enterprise/authorization", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../enterprise/authorization")>()),
  ...authMocks
}));

type RouteHandler = (request: Request, response: Response) => Promise<void>;

function createRegisteredPostHandler(routePath: string): RouteHandler {
  const handlers = new Map<string, RouteHandler>();
  const app = {
    get: vi.fn(),
    patch: vi.fn(),
    post: vi.fn((path: string, routeHandler: RouteHandler) => {
      handlers.set(path, routeHandler);
    })
  } as unknown as Express;

  registerEnterpriseTemplateRoutes(app);

  const handler = handlers.get(routePath);

  if (!handler) {
    throw new Error(`${routePath} route was not registered.`);
  }

  return handler;
}

function createMockRequest(body: unknown = {}, params: Request["params"] = {}) {
  return {
    body,
    header(name: string) {
      return name.toLowerCase() === "x-digentra-request-id" ? "req_template" : undefined;
    },
    params
  } as unknown as Request;
}

function createMockResponse(request: Request) {
  let response: Response;
  const json = vi.fn((_payload: unknown) => response);
  const status = vi.fn((_statusCode: number) => response);

  response = {
    json,
    req: request,
    status
  } as unknown as Response;

  return { json, response, status };
}

describe("enterprise template routes", () => {
  const snapshot = {
    classrooms: [{ id: "class_unit", teacherId: "user_001" }],
    tenant: { id: "tenant_northview" }
  };
  const actor = {
    id: "user_001",
    name: "Template Admin",
    roles: ["curriculum_lead"],
    tenantId: "tenant_northview"
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue(snapshot as never);
    vi.mocked(getEnterpriseActorWithPermission).mockReturnValue(actor as never);
  });

  function secretBearingSnapshot() {
    return {
      ...snapshot,
      idpDirectorySyncJobs: [
        {
          id: "idp_template_secret",
          tenantId: "tenant_northview",
          providerName: "Okta",
          adapter: "okta_scim",
          enabled: true,
          frequency: "daily",
          mode: "apply",
          status: "scheduled",
          deprovisionMissingUsers: false,
          webhookEnabled: true,
          webhookSecretConfigured: true,
          webhookSecretHash: "sha256:raw-template-webhook-secret",
          webhookSecretPreview: "raw-...cret",
          webhookSecret: "raw-template-webhook-secret",
          sampleUsers: [],
          updatedAt: "2026-06-19T08:00:00.000Z"
        }
      ]
    };
  }

  it("passes the authoritative route snapshot into template version creation", async () => {
    vi.mocked(createTemplateVersion).mockResolvedValue({
      snapshot,
      version: { id: "template_version_unit" }
    } as never);
    const handler = createRegisteredPostHandler("/api/enterprise/templates/:id/versions");
    const request = createMockRequest(
      {
        changeSummary: "Refresh launch lesson content."
      },
      { id: "template_unit" }
    );
    const { response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(201);
    expect(createTemplateVersion).toHaveBeenCalledWith(
      {
        id: "template_unit",
        changeSummary: "Refresh launch lesson content."
      },
      actor,
      snapshot
    );
  });

  it("redacts IdP webhook secret material from template result snapshots", async () => {
    vi.mocked(createTemplateVersion).mockResolvedValue({
      snapshot: secretBearingSnapshot(),
      version: { id: "template_version_unit" }
    } as never);
    const handler = createRegisteredPostHandler("/api/enterprise/templates/:id/versions");
    const request = createMockRequest(
      {
        changeSummary: "Refresh launch lesson content."
      },
      { id: "template_unit" }
    );
    const { json, response } = createMockResponse(request);

    await handler(request, response);

    const payload = json.mock.calls[0]?.[0] as {
      result: { snapshot: { idpDirectorySyncJobs: Record<string, unknown>[] } };
    };

    expect(createTemplateVersion).toHaveBeenCalledWith(
      {
        id: "template_unit",
        changeSummary: "Refresh launch lesson content."
      },
      actor,
      snapshot
    );
    expect(payload.result.snapshot.idpDirectorySyncJobs[0]).toMatchObject({
      id: "idp_template_secret",
      webhookSecretConfigured: true
    });
    expect(payload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecret");
    expect(payload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretHash");
    expect(payload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretPreview");
    expect(JSON.stringify(payload)).not.toContain("raw-template-webhook-secret");
  });
});
