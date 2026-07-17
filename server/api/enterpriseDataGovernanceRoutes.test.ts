import type { Express, Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  claimEnterpriseIdempotencyKey,
  completeEnterpriseIdempotencyKey,
  enterpriseIdempotencyRequestHash,
  failEnterpriseIdempotencyKey
} from "../enterprise/enterpriseApiIdempotency";
import {
  createDataExportRequest,
  createDataSubjectRequest,
  getEnterpriseSnapshot,
  hardenEnterpriseDataGovernanceReadiness,
  runDataRetention,
  updateDataSubjectRequestStatus
} from "../enterprise/enterpriseRepository";
import { getEnterpriseActorWithPermission } from "../enterprise/authorization";
import { EnterpriseRepositoryError } from "../enterprise/enterpriseErrors";
import { shouldUsePostgresEnterpriseState } from "../enterprise/enterpriseRuntimeBackend";
import { registerEnterpriseDataGovernanceRoutes } from "./enterpriseDataGovernanceRoutes";

const repositoryMocks = vi.hoisted(() => ({
  createDataExportRequest: vi.fn(),
  createDataSubjectRequest: vi.fn(),
  getEnterpriseSnapshot: vi.fn(),
  hardenEnterpriseDataGovernanceReadiness: vi.fn(),
  runDataRetention: vi.fn(),
  updateDataSubjectRequestStatus: vi.fn()
}));

const authMocks = vi.hoisted(() => {
  class MockAuthorizationError extends Error {
    constructor(
      public readonly status: number,
      message: string
    ) {
      super(message);
      this.name = "AuthorizationError";
    }
  }

  return {
    AuthorizationError: MockAuthorizationError,
    getEnterpriseActorWithPermission: vi.fn()
  };
});

const enterpriseIdempotencyMocks = vi.hoisted(() => ({
  claimEnterpriseIdempotencyKey: vi.fn(),
  completeEnterpriseIdempotencyKey: vi.fn(),
  failEnterpriseIdempotencyKey: vi.fn()
}));

vi.mock("../enterprise/enterpriseRepository", () => repositoryMocks);
vi.mock("../enterprise/authorization", () => authMocks);
vi.mock("../enterprise/enterpriseApiIdempotency", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../enterprise/enterpriseApiIdempotency")>();

  return {
    ...actual,
    claimEnterpriseIdempotencyKey: enterpriseIdempotencyMocks.claimEnterpriseIdempotencyKey,
    completeEnterpriseIdempotencyKey: enterpriseIdempotencyMocks.completeEnterpriseIdempotencyKey,
    failEnterpriseIdempotencyKey: enterpriseIdempotencyMocks.failEnterpriseIdempotencyKey
  };
});
vi.mock("../enterprise/enterpriseRuntimeBackend", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../enterprise/enterpriseRuntimeBackend")>();

  return {
    ...actual,
    shouldUsePostgresEnterpriseState: vi.fn(() => false)
  };
});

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

function createMockRequest(
  body: unknown = {},
  params: Request["params"] = {},
  headers: Record<string, string | undefined> = {}
) {
  const normalizedHeaders = new Map(
    Object.entries({
      "x-digentra-request-id": "req_data_governance",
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
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(false);
    vi.mocked(claimEnterpriseIdempotencyKey).mockResolvedValue({
      leaseGeneration: "1",
      recordId: "idem_data_governance_1",
      status: "started"
    } as never);
    vi.mocked(completeEnterpriseIdempotencyKey).mockResolvedValue(undefined as never);
    vi.mocked(failEnterpriseIdempotencyKey).mockResolvedValue(undefined as never);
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
    }, {}, {
      "Idempotency-Key": "data-export:unit:001"
    });
    const { response: exportResponse, status } = createMockResponse(exportRequest);

    await exportHandler(exportRequest, exportResponse);

    const retentionHandler = createRegisteredPostHandler(
      "/api/enterprise/data-governance/retention-runs"
    );
    const retentionRequest = createMockRequest({
      mode: "apply"
    }, {}, {
      "Idempotency-Key": "data-retention:unit:001"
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

  it("requires an idempotency key before data export side effects", async () => {
    const handler = createRegisteredPostHandler(
      "/api/enterprise/data-governance/exports"
    );
    const request = createMockRequest({
      format: "json",
      scope: "students",
      studentId: "student_unit"
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(json.mock.calls[0]?.[0]).toMatchObject({
      success: false,
      error: "Idempotency-Key header is required for this mutation."
    });
    expect(claimEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(createDataExportRequest).not.toHaveBeenCalled();
  });

  it("replays completed PostgreSQL data retention runs without running retention again", async () => {
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    vi.mocked(claimEnterpriseIdempotencyKey).mockResolvedValue({
      responseBody: {
        success: true,
        snapshot: {
          retentionRuns: [{ id: "retention_replayed" }]
        }
      },
      responseStatus: 201,
      status: "replayed"
    } as never);
    const handler = createRegisteredPostHandler(
      "/api/enterprise/data-governance/retention-runs"
    );
    const request = createMockRequest({
      mode: "dry_run"
    }, {}, {
      "Idempotency-Key": "data-retention:unit:replay"
    });
    const { json, response, setHeader, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(201);
    expect(setHeader).toHaveBeenCalledWith("x-digentra-idempotency-replayed", "true");
    expect(json.mock.calls[0]?.[0]).toMatchObject({
      success: true,
      snapshot: {
        retentionRuns: [{ id: "retention_replayed" }]
      }
    });
    expect(runDataRetention).not.toHaveBeenCalled();
    expect(completeEnterpriseIdempotencyKey).not.toHaveBeenCalled();
  });

  it("claims and completes PostgreSQL idempotency for data exports", async () => {
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    vi.mocked(createDataExportRequest).mockResolvedValue(snapshot as never);
    const handler = createRegisteredPostHandler(
      "/api/enterprise/data-governance/exports"
    );
    const requestBody = {
      format: "json",
      scope: "students",
      studentId: "student_unit"
    };
    const request = createMockRequest(requestBody, {}, {
      "Idempotency-Key": "data-export:unit:complete"
    });
    const { response, status } = createMockResponse(request);

    await handler(request, response);

    expect(claimEnterpriseIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        actorExternalKey: "user_001",
        idempotencyKey: "data-export:unit:complete",
        operationKey: "enterprise.data-governance.exports.create",
        requestHash: enterpriseIdempotencyRequestHash({
          body: requestBody,
          operationKey: "enterprise.data-governance.exports.create",
          requestMethod: "POST",
          requestPath: "/api/enterprise/data-governance/exports"
        }),
        requestMethod: "POST",
        requestPath: "/api/enterprise/data-governance/exports",
        tenantExternalKey: "tenant_northview"
      })
    );
    expect(completeEnterpriseIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        recordId: "idem_data_governance_1",
        responseStatus: 201,
        tenantExternalKey: "tenant_northview"
      })
    );
    expect(failEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(201);
  });

  it("marks PostgreSQL idempotency failed when retention persistence fails", async () => {
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    vi.mocked(runDataRetention).mockRejectedValue(
      new EnterpriseRepositoryError(503, "Retention ledger is unavailable.")
    );
    const handler = createRegisteredPostHandler(
      "/api/enterprise/data-governance/retention-runs"
    );
    const request = createMockRequest({
      mode: "apply"
    }, {}, {
      "Idempotency-Key": "data-retention:unit:failure"
    });
    const { response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(503);
    expect(failEnterpriseIdempotencyKey).toHaveBeenCalledWith({
      error: expect.any(EnterpriseRepositoryError),
      leaseGeneration: "1",
      recordId: "idem_data_governance_1",
      tenantExternalKey: "tenant_northview"
    });
    expect(completeEnterpriseIdempotencyKey).not.toHaveBeenCalled();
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
