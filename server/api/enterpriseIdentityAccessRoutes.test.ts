import type { Express, Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getEnterpriseSnapshot,
  updateRolePermissions,
  updateUserRoles,
  upsertIdentityProviderDirectorySyncJob
} from "../enterprise/enterpriseRepository";
import { getEnterpriseActorWithPermission } from "../enterprise/authorization";
import { registerEnterpriseIdentityAccessRoutes } from "./enterpriseIdentityAccessRoutes";

const repositoryMocks = vi.hoisted(() => ({
  acceptEnterpriseInvitation: vi.fn(),
  completeAccessReview: vi.fn(),
  createAccessReview: vi.fn(),
  createEnterpriseDemoSession: vi.fn(),
  createEnterpriseInvitation: vi.fn(),
  createEnterpriseSsoSession: vi.fn(),
  deprovisionEnterpriseUser: vi.fn(),
  getEnterpriseIdpDirectoryReadinessSummary: vi.fn(),
  getEnterpriseSnapshot: vi.fn(),
  hardenEnterpriseAccessReviewReadiness: vi.fn(),
  hardenEnterpriseIdpDirectoryReadiness: vi.fn(),
  retryIdentityProviderDirectoryEvent: vi.fn(),
  revokeEnterpriseInvitation: vi.fn(),
  runIdentityProviderDirectorySync: vi.fn(),
  runIdentityProviderDirectorySyncJob: vi.fn(),
  runIdentityProviderDirectoryWebhook: vi.fn(),
  updateRolePermissions: vi.fn(),
  updateUserRoles: vi.fn(),
  upsertIdentityProviderDirectorySyncJob: vi.fn()
}));

const authMocks = vi.hoisted(() => ({
  getEnterpriseActorWithPermission: vi.fn(),
  getEnterpriseRequestContext: vi.fn()
}));

vi.mock("../enterprise/enterpriseRepository", () => repositoryMocks);
vi.mock("../enterprise/authorization", () => authMocks);

type RouteHandler = (request: Request, response: Response) => Promise<void>;

function registeredHandlers() {
  const patchHandlers = new Map<string, RouteHandler>();
  const postHandlers = new Map<string, RouteHandler>();
  const app = {
    get: vi.fn(),
    patch: vi.fn((path: string, routeHandler: RouteHandler) => {
      patchHandlers.set(path, routeHandler);
    }),
    post: vi.fn((path: string, routeHandler: RouteHandler) => {
      postHandlers.set(path, routeHandler);
    })
  } as unknown as Express;

  registerEnterpriseIdentityAccessRoutes(app);

  return {
    patch(routePath: string): RouteHandler {
      const handler = patchHandlers.get(routePath);

      if (!handler) {
        throw new Error(`${routePath} route was not registered.`);
      }

      return handler;
    },
    post(routePath: string): RouteHandler {
      const handler = postHandlers.get(routePath);

      if (!handler) {
        throw new Error(`${routePath} route was not registered.`);
      }

      return handler;
    }
  };
}

function createMockRequest(body: unknown = {}, params: Request["params"] = {}) {
  return {
    body,
    header(name: string) {
      return name.toLowerCase() === "x-digentra-request-id" ? "req_identity" : undefined;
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

describe("enterprise identity access routes", () => {
  const snapshot = {
    idpDirectorySyncJobs: [{ id: "idp_job_unit" }],
    rolePermissions: [{ role: "school_admin" }],
    teachers: [{ id: "teacher_unit" }],
    tenant: { id: "tenant_northview" }
  };
  const actor = {
    id: "user_001",
    name: "Security Admin",
    roles: ["owner"],
    tenantId: "tenant_northview"
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue(snapshot as never);
    vi.mocked(getEnterpriseActorWithPermission).mockReturnValue(actor as never);
  });

  it("passes the authoritative route snapshot into RBAC mutations", async () => {
    vi.mocked(updateRolePermissions).mockResolvedValue(snapshot as never);
    vi.mocked(updateUserRoles).mockResolvedValue(snapshot as never);
    const handlers = registeredHandlers();
    const roleRequest = createMockRequest(
      {
        permissions: ["enterprise.read", "security.manage"]
      },
      { role: "school_admin" }
    );
    const { json, response } = createMockResponse(roleRequest);

    await handlers.patch("/api/enterprise/access-control/roles/:role")(
      roleRequest,
      response
    );

    const userRequest = createMockRequest(
      {
        roles: ["school_admin", "teacher"]
      },
      { userId: "teacher_unit" }
    );
    await handlers.patch("/api/enterprise/access-control/users/:userId/roles")(
      userRequest,
      createMockResponse(userRequest).response
    );

    expect(updateRolePermissions).toHaveBeenCalledWith(
      {
        permissions: ["enterprise.read", "security.manage"],
        role: "school_admin"
      },
      actor,
      snapshot
    );
    expect(updateUserRoles).toHaveBeenCalledWith(
      {
        roles: ["school_admin", "teacher"],
        userId: "teacher_unit"
      },
      actor,
      snapshot
    );
    expect(json).toHaveBeenCalledWith({
      success: true,
      snapshot
    });
  });

  it("passes the authoritative route snapshot into IdP sync job upserts", async () => {
    vi.mocked(upsertIdentityProviderDirectorySyncJob).mockResolvedValue(snapshot as never);
    const handlers = registeredHandlers();
    const request = createMockRequest({
      deprovisionMissingUsers: true,
      enabled: true,
      frequency: "daily",
      mode: "apply",
      providerName: "Google Workspace",
      sampleUsers: [
        {
          email: "teacher@school.example",
          status: "active"
        }
      ],
      webhookEnabled: true,
      webhookSecret: "super-secret-value"
    });
    const { response, status } = createMockResponse(request);

    await handlers.post("/api/enterprise/security/idp-directory-sync/jobs")(
      request,
      response
    );

    expect(status).toHaveBeenCalledWith(201);
    expect(upsertIdentityProviderDirectorySyncJob).toHaveBeenCalledWith(
      {
        deprovisionMissingUsers: true,
        enabled: true,
        frequency: "daily",
        mode: "apply",
        providerName: "Google Workspace",
        sampleUsers: [
          {
            email: "teacher@school.example",
            status: "active"
          }
        ],
        webhookEnabled: true,
        webhookSecret: "super-secret-value"
      },
      actor,
      snapshot
    );
  });
});
