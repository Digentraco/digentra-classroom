import type { Express, Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createDataExportRequest,
  createDataSubjectRequest,
  getEnterpriseSnapshot,
  hardenEnterpriseDataGovernanceReadiness,
  runDataRetention,
  updateDataSubjectRequestStatus
} from "../enterprise/enterpriseRepository";
import { getEnterpriseActorWithPermission } from "../enterprise/authorization";
import { registerEnterpriseDataGovernanceRoutes } from "./enterpriseDataGovernanceRoutes";

const repositoryMocks = vi.hoisted(() => ({
  createDataExportRequest: vi.fn(),
  createDataSubjectRequest: vi.fn(),
  getEnterpriseSnapshot: vi.fn(),
  hardenEnterpriseDataGovernanceReadiness: vi.fn(),
  runDataRetention: vi.fn(),
  updateDataSubjectRequestStatus: vi.fn()
}));

const authMocks = vi.hoisted(() => ({
  getEnterpriseActorWithPermission: vi.fn()
}));

vi.mock("../enterprise/enterpriseRepository", () => repositoryMocks);
vi.mock("../enterprise/authorization", () => authMocks);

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

  registerEnterpriseDataGovernanceRoutes(app);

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

  registerEnterpriseDataGovernanceRoutes(app);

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
      return name.toLowerCase() === "x-digentra-request-id" ? "req_data_governance" : undefined;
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

describe("enterprise data governance routes", () => {
  const snapshot = {
    dataSubjectRequests: [{ id: "dsr_unit" }],
    students: [{ id: "student_unit" }],
    tenant: { id: "tenant_northview" }
  };
  const actor = {
    id: "user_001",
    name: "Privacy Admin",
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
          id: "idp_data_governance_secret",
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
          webhookSecretHash: "sha256:raw-data-governance-webhook-secret",
          webhookSecretPreview: "raw-...cret",
          webhookSecret: "raw-data-governance-webhook-secret",
          sampleUsers: [],
          updatedAt: "2026-06-19T08:00:00.000Z"
        }
      ]
    };
  }

  it("passes the authoritative route snapshot into export and retention workflows", async () => {
    vi.mocked(createDataExportRequest).mockResolvedValue(snapshot as never);
    vi.mocked(runDataRetention).mockResolvedValue(snapshot as never);
    const exportHandler = createRegisteredPostHandler(
      "/api/enterprise/data-governance/exports"
    );
    const exportRequest = createMockRequest({
      format: "json",
      scope: "students",
      studentId: "student_unit"
    });
    const { response: exportResponse, status } = createMockResponse(exportRequest);

    await exportHandler(exportRequest, exportResponse);

    const retentionHandler = createRegisteredPostHandler(
      "/api/enterprise/data-governance/retention-runs"
    );
    const retentionRequest = createMockRequest({
      mode: "apply"
    });
    await retentionHandler(retentionRequest, createMockResponse(retentionRequest).response);

    expect(status).toHaveBeenCalledWith(201);
    expect(createDataExportRequest).toHaveBeenCalledWith(
      {
        format: "json",
        scope: "students",
        studentId: "student_unit"
      },
      actor,
      snapshot
    );
    expect(runDataRetention).toHaveBeenCalledWith(
      {
        mode: "apply"
      },
      actor,
      snapshot
    );
  });

  it("passes the authoritative route snapshot into subject request workflows", async () => {
    vi.mocked(createDataSubjectRequest).mockResolvedValue(snapshot as never);
    vi.mocked(updateDataSubjectRequestStatus).mockResolvedValue(snapshot as never);
    const createHandler = createRegisteredPostHandler(
      "/api/enterprise/data-governance/subject-requests"
    );
    const createRequest = createMockRequest({
      reason: "Parent export request",
      requesterName: "Parent Reviewer",
      requestType: "export",
      studentId: "student_unit"
    });
    const { response: createResponse, status } = createMockResponse(createRequest);

    await createHandler(createRequest, createResponse);

    const updateHandler = createRegisteredPatchHandler(
      "/api/enterprise/data-governance/subject-requests/:id"
    );
    const updateRequest = createMockRequest(
      {
        status: "fulfilled"
      },
      { id: "dsr_unit" }
    );
    await updateHandler(updateRequest, createMockResponse(updateRequest).response);

    expect(status).toHaveBeenCalledWith(201);
    expect(createDataSubjectRequest).toHaveBeenCalledWith(
      {
        reason: "Parent export request",
        requesterName: "Parent Reviewer",
        requestType: "export",
        studentId: "student_unit"
      },
      actor,
      snapshot
    );
    expect(updateDataSubjectRequestStatus).toHaveBeenCalledWith(
      {
        id: "dsr_unit",
        status: "fulfilled"
      },
      actor,
      snapshot
    );
  });

  it("redacts IdP webhook secret material from data-governance hardening results", async () => {
    vi.mocked(hardenEnterpriseDataGovernanceReadiness).mockResolvedValue({
      snapshot: secretBearingSnapshot(),
      readiness: { status: "ready" }
    } as never);
    const handler = createRegisteredPostHandler(
      "/api/enterprise/security/data-governance-hardening"
    );
    const request = createMockRequest({
      subjectRequestStatus: "fulfilled"
    });
    const { json, response } = createMockResponse(request);

    await handler(request, response);

    const payload = json.mock.calls[0]?.[0] as {
      result: { snapshot: { idpDirectorySyncJobs: Record<string, unknown>[] } };
    };

    expect(hardenEnterpriseDataGovernanceReadiness).toHaveBeenCalledWith(
      {
        subjectRequestStatus: "fulfilled"
      },
      actor,
      snapshot
    );
    expect(payload.result.snapshot.idpDirectorySyncJobs[0]).toMatchObject({
      id: "idp_data_governance_secret",
      webhookSecretConfigured: true
    });
    expect(payload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecret");
    expect(payload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretHash");
    expect(payload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretPreview");
    expect(JSON.stringify(payload)).not.toContain("raw-data-governance-webhook-secret");
  });
});
