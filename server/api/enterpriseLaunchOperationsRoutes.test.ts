import type { Express, Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createEnterpriseIncident,
  getEnterpriseSnapshot,
  reviewLaunchWorkOrderSla,
  reviewTenantHealth,
  runLaunchSlaMonitor,
  updateEnterpriseIncident,
  updateCustomerSuccessMilestone,
  updateLaunchWorkOrder
} from "../enterprise/enterpriseRepository";
import { EnterpriseRepositoryError } from "../enterprise/enterpriseErrors";
import { getEnterpriseActorWithPermission } from "../enterprise/authorization";
import { registerEnterpriseLaunchOperationsRoutes } from "./enterpriseLaunchOperationsRoutes";

const repositoryMocks = vi.hoisted(() => ({
  createEnterpriseIncident: vi.fn(),
  getEnterpriseIncidentQueueSummary: vi.fn(),
  getEnterpriseSnapshot: vi.fn(),
  getLaunchWorkOrderQueueSummary: vi.fn(),
  reviewLaunchWorkOrderSla: vi.fn(),
  reviewTenantHealth: vi.fn(),
  runLaunchSlaMonitor: vi.fn(),
  updateCustomerSuccessMilestone: vi.fn(),
  updateEnterpriseIncident: vi.fn(),
  updateLaunchWorkOrder: vi.fn()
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

  registerEnterpriseLaunchOperationsRoutes(app);

  const handler = handlers.get(routePath);

  if (!handler) {
    throw new Error(`${routePath} route was not registered.`);
  }

  return handler;
}

function createRegisteredPatchHandler(routePath: string): RouteHandler {
  const handlers = new Map<string, RouteHandler>();
  const app = {
    get: vi.fn(),
    patch: vi.fn((path: string, routeHandler: RouteHandler) => {
      handlers.set(path, routeHandler);
    }),
    post: vi.fn()
  } as unknown as Express;

  registerEnterpriseLaunchOperationsRoutes(app);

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
      return name.toLowerCase() === "x-digentra-request-id" ? "req_launch_ops" : undefined;
    },
    params
  } as unknown as Request;
}

function createMockResponse(request: Request) {
  let response: Response;
  const json = vi.fn((_payload: unknown) => response);
  const setHeader = vi.fn();
  const status = vi.fn((_statusCode: number) => response);

  response = {
    json,
    req: request,
    setHeader,
    status
  } as unknown as Response;

  return { json, response, setHeader, status };
}

describe("enterprise launch operations routes", () => {
  const snapshot = {
    tenant: { id: "tenant_northview" },
    tenantHealth: { status: "at_risk" }
  };
  const actor = {
    id: "user_001",
    name: "Owner",
    roles: ["owner"],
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
          id: "idp_launch_ops_secret",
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
          webhookSecretHash: "sha256:raw-launch-ops-webhook-secret",
          webhookSecretPreview: "raw-...cret",
          webhookSecret: "raw-launch-ops-webhook-secret",
          sampleUsers: [],
          updatedAt: "2026-06-19T08:00:00.000Z"
        }
      ]
    };
  }

  it("passes the authoritative route snapshot into tenant health review", async () => {
    vi.mocked(reviewTenantHealth).mockResolvedValue(snapshot as never);
    const handler = createRegisteredPostHandler("/api/enterprise/customer-success/health-review");
    const request = createMockRequest();
    const { json, response } = createMockResponse(request);

    await handler(request, response);

    expect(reviewTenantHealth).toHaveBeenCalledWith(actor, snapshot);
    expect(json).toHaveBeenCalledWith({
      success: true,
      snapshot
    });
  });

  it("passes the authoritative route snapshot into customer success milestone updates", async () => {
    vi.mocked(updateCustomerSuccessMilestone).mockResolvedValue(snapshot as never);
    const handler = createRegisteredPatchHandler(
      "/api/enterprise/customer-success/milestones/:id"
    );
    const request = createMockRequest(
      {
        note: "Completed during launch office hours.",
        status: "completed"
      },
      { id: "success_renewal_packet" }
    );
    const { json, response } = createMockResponse(request);

    await handler(request, response);

    expect(updateCustomerSuccessMilestone).toHaveBeenCalledWith(
      {
        id: "success_renewal_packet",
        note: "Completed during launch office hours.",
        status: "completed"
      },
      actor,
      snapshot
    );
    expect(json).toHaveBeenCalledWith({
      success: true,
      snapshot
    });
  });

  it("passes the authoritative route snapshot into launch SLA workflows", async () => {
    vi.mocked(reviewLaunchWorkOrderSla).mockResolvedValue({ snapshot } as never);
    vi.mocked(runLaunchSlaMonitor).mockResolvedValue({ snapshot } as never);
    const reviewHandler = createRegisteredPostHandler(
      "/api/enterprise/launch-work-orders/sla-review"
    );
    const reviewRequest = createMockRequest({
      dueSoonHours: 24,
      escalateOverdueHours: 96,
      note: "Review launch SLA."
    });
    await reviewHandler(reviewRequest, createMockResponse(reviewRequest).response);

    const monitorHandler = createRegisteredPostHandler(
      "/api/enterprise/launch-work-orders/sla-monitor"
    );
    const monitorRequest = createMockRequest({
      note: "Run launch monitor.",
      trigger: "manual"
    });
    await monitorHandler(monitorRequest, createMockResponse(monitorRequest).response);

    expect(reviewLaunchWorkOrderSla).toHaveBeenCalledWith(
      {
        dueSoonHours: 24,
        escalateOverdueHours: 96,
        note: "Review launch SLA."
      },
      actor,
      snapshot
    );
    expect(runLaunchSlaMonitor).toHaveBeenCalledWith(
      {
        note: "Run launch monitor.",
        trigger: "manual"
      },
      actor,
      snapshot
    );
  });

  it("rejects no-op launch work-order route updates before repository access", async () => {
    const handler = createRegisteredPatchHandler("/api/enterprise/launch-work-orders/:id");
    const request = createMockRequest(
      {
        note: "Reviewed without changing the work order."
      },
      { id: "launch_work_order_review_triage_001" }
    );
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    const payload = json.mock.calls[0]?.[0] as {
      errorInfo?: { code?: string; details?: { message?: string }[] };
      success?: boolean;
    };
    expect(status).toHaveBeenCalledWith(400);
    expect(payload).toMatchObject({
      errorInfo: {
        code: "validation_error",
        details: expect.arrayContaining([
          expect.objectContaining({
            message: "Launch work-order updates require status, priority, owner, or due date change."
          })
        ])
      },
      success: false
    });
    expect(getEnterpriseSnapshot).not.toHaveBeenCalled();
    expect(getEnterpriseActorWithPermission).not.toHaveBeenCalled();
    expect(updateLaunchWorkOrder).not.toHaveBeenCalled();
  });

  it("redacts IdP webhook secret material from launch operations result snapshots", async () => {
    vi.mocked(reviewLaunchWorkOrderSla).mockResolvedValue({
      snapshot: secretBearingSnapshot(),
      workOrders: []
    } as never);
    const handler = createRegisteredPostHandler(
      "/api/enterprise/launch-work-orders/sla-review"
    );
    const request = createMockRequest({
      dueSoonHours: 24,
      escalateOverdueHours: 96,
      note: "Review launch SLA."
    });
    const { json, response } = createMockResponse(request);

    await handler(request, response);

    const payload = json.mock.calls[0]?.[0] as {
      result: { snapshot: { idpDirectorySyncJobs: Record<string, unknown>[] } };
    };

    expect(reviewLaunchWorkOrderSla).toHaveBeenCalledWith(
      {
        dueSoonHours: 24,
        escalateOverdueHours: 96,
        note: "Review launch SLA."
      },
      actor,
      snapshot
    );
    expect(payload.result.snapshot.idpDirectorySyncJobs[0]).toMatchObject({
      id: "idp_launch_ops_secret",
      webhookSecretConfigured: true
    });
    expect(payload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecret");
    expect(payload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretHash");
    expect(payload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretPreview");
    expect(JSON.stringify(payload)).not.toContain("raw-launch-ops-webhook-secret");
  });

  it("returns service unavailable when the launch SLA monitor times out server-side", async () => {
    vi.mocked(runLaunchSlaMonitor).mockRejectedValue(
      new EnterpriseRepositoryError(
        503,
        "Launch SLA monitor exceeded server-side timeout after 100ms. Review the failed digest before retrying."
      )
    );
    const monitorHandler = createRegisteredPostHandler(
      "/api/enterprise/launch-work-orders/sla-monitor"
    );
    const request = createMockRequest({
      note: "Run launch monitor.",
      trigger: "manual"
    });
    const { json, response, setHeader, status } = createMockResponse(request);

    await monitorHandler(request, response);

    expect(runLaunchSlaMonitor).toHaveBeenCalledWith(
      {
        note: "Run launch monitor.",
        trigger: "manual"
      },
      actor,
      snapshot
    );
    expect(setHeader).toHaveBeenCalledWith("x-digentra-request-id", "req_launch_ops");
    expect(status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith({
      success: false,
      error: "Launch SLA monitor exceeded server-side timeout after 100ms. Review the failed digest before retrying.",
      requestId: "req_launch_ops",
      errorInfo: {
        code: "service_unavailable",
        message: "Launch SLA monitor exceeded server-side timeout after 100ms. Review the failed digest before retrying.",
        requestId: "req_launch_ops",
        status: 503
      }
    });
  });

  it("passes the authoritative route snapshot into incident mutations", async () => {
    vi.mocked(createEnterpriseIncident).mockResolvedValue({ snapshot } as never);
    vi.mocked(updateEnterpriseIncident).mockResolvedValue({ snapshot } as never);
    const createHandler = createRegisteredPostHandler("/api/enterprise/incidents");
    const createRequest = createMockRequest({
      category: "availability",
      createWorkOrder: true,
      description: "Roster sync delay is blocking launch readiness.",
      severity: "sev3",
      title: "Roster sync delay"
    });
    const { response, status } = createMockResponse(createRequest);
    await createHandler(createRequest, response);

    const updateHandler = createRegisteredPatchHandler("/api/enterprise/incidents/:incidentId");
    const updateRequest = createMockRequest(
      {
        note: "Resolved during launch standup.",
        status: "resolved"
      },
      { incidentId: "incident_unit" }
    );
    await updateHandler(updateRequest, createMockResponse(updateRequest).response);

    expect(status).toHaveBeenCalledWith(201);
    expect(createEnterpriseIncident).toHaveBeenCalledWith(
      {
        category: "availability",
        createWorkOrder: true,
        description: "Roster sync delay is blocking launch readiness.",
        severity: "sev3",
        title: "Roster sync delay"
      },
      actor,
      snapshot
    );
    expect(updateEnterpriseIncident).toHaveBeenCalledWith(
      {
        id: "incident_unit",
        note: "Resolved during launch standup.",
        status: "resolved"
      },
      actor,
      snapshot
    );
  });

  it("rejects malformed incident update bodies before snapshot access", async () => {
    const handler = createRegisteredPatchHandler("/api/enterprise/incidents/:incidentId");
    const request = createMockRequest("unsafe-body", { incidentId: "incident_unit" });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        error: "Invalid enterprise request body.",
        errorInfo: expect.objectContaining({
          code: "bad_request",
          message: "Invalid enterprise request body.",
          status: 400
        })
      })
    );
    expect(getEnterpriseSnapshot).not.toHaveBeenCalled();
    expect(updateEnterpriseIncident).not.toHaveBeenCalled();
  });
});
