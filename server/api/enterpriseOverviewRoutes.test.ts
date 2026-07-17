import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultResourceInput } from "../../src/features/resource-generation/options";
import type { GeneratedResource } from "../../src/features/resource-generation/types";
import {
  claimEnterpriseIdempotencyKey,
  completeEnterpriseIdempotencyKey,
  enterpriseIdempotencyRequestHash,
  failEnterpriseIdempotencyKey
} from "../enterprise/enterpriseApiIdempotency";
import {
  getEnterpriseSnapshot,
  getGeneratedResourceHistory
} from "../enterprise/enterpriseRepository";
import {
  AuthorizationError,
  getEnterpriseActorWithPermission
} from "../enterprise/authorization";
import { EnterpriseRepositoryError } from "../enterprise/enterpriseErrors";
import { shouldUsePostgresEnterpriseState } from "../enterprise/enterpriseRuntimeBackend";
import type {
  EnterpriseRouteHandler,
  EnterpriseRouteRegistrar,
  EnterpriseRouteRequest,
  EnterpriseRouteResponder
} from "./enterpriseRouteUtils";
import { registerEnterpriseOverviewRoutes } from "./enterpriseOverviewRoutes";

const repositoryMocks = vi.hoisted(() => ({
  applyDistrictLaunchUnitAction: vi.fn(),
  createCurriculumStandard: vi.fn(),
  createEnterpriseReportExport: vi.fn(),
  createLaunchApprovalWorkOrders: vi.fn(),
  createRiskRemediationPlan: vi.fn(),
  getCurriculumCoverageReport: vi.fn(),
  getDistrictLaunchConsole: vi.fn(),
  getEnterpriseAuditIntegrityReport: vi.fn(),
  getEnterpriseAuditLog: vi.fn(),
  getEnterpriseLaunchEvidencePacket: vi.fn(),
  getEnterpriseProgressAnalytics: vi.fn(),
  getEnterpriseRenewalEvidencePacket: vi.fn(),
  getEnterpriseRiskRegister: vi.fn(),
  getEnterpriseSnapshot: vi.fn(),
  getEnterpriseTrustEvidencePacket: vi.fn(),
  getEnterpriseUsageReport: vi.fn(),
  getGeneratedResourceHistory: vi.fn(),
  getStudentAssignments: vi.fn(),
  hardenEnterpriseAdoptionReadiness: vi.fn(),
  hardenEnterpriseLaunchApproval: vi.fn(),
  hardenEnterpriseLaunchReadiness: vi.fn(),
  hardenEnterpriseRenewalReadiness: vi.fn(),
  scopeEnterpriseSnapshotForActor: vi.fn((snapshot) => snapshot),
  signOffTenantLaunch: vi.fn(),
  updateCurriculumStandard: vi.fn()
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
    getEnterpriseActorWithAnyPermission: vi.fn(),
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

type RouteHandler = EnterpriseRouteHandler;

const generatedResource: GeneratedResource = {
  id: "resource_history_001",
  title: "Water Cycle Review",
  gradeLevel: "Grade 5",
  subject: "Science",
  resourceType: "Worksheet",
  sections: [],
  createdAt: "2026-06-17T08:00:00.000Z",
  input: defaultResourceInput
};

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

  registerEnterpriseOverviewRoutes(app);

  const handler = handlers.get(routePath);

  if (!handler) {
    throw new Error(`${routePath} route was not registered.`);
  }

  return handler;
}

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

  registerEnterpriseOverviewRoutes(app);

  const handler = handlers.get(routePath);

  if (!handler) {
    throw new Error(`${routePath} route was not registered.`);
  }

  return handler;
}

function createRegisteredPatchHandler(routePath: string): RouteHandler {
  const handlers = new Map<string, RouteHandler>();
  const app = {
    delete: vi.fn(),
    get: vi.fn(),
    patch: vi.fn((path: string, routeHandler: RouteHandler) => {
      handlers.set(path, routeHandler);
    }),
    post: vi.fn(),
    put: vi.fn()
  } as unknown as EnterpriseRouteRegistrar;

  registerEnterpriseOverviewRoutes(app);

  const handler = handlers.get(routePath);

  if (!handler) {
    throw new Error(`${routePath} route was not registered.`);
  }

  return handler;
}

function createMockRequest(query: EnterpriseRouteRequest["query"] = {}) {
  return {
    body: undefined,
    header(name: string) {
      return name.toLowerCase() === "x-digentra-request-id" ? "req_resources" : undefined;
    },
    params: {},
    query
  } as EnterpriseRouteRequest;
}

function createMockPostRequest(body: unknown, headers: Record<string, string | undefined> = {}) {
  const normalizedHeaders = new Map(
    Object.entries({
      "x-digentra-request-id": "req_resources",
      ...headers
    })
      .filter((entry): entry is [string, string] => typeof entry[1] === "string")
      .map(([key, value]) => [key.toLowerCase(), value])
  );

  return {
    ...createMockRequest(),
    body,
    header(name: string) {
      return normalizedHeaders.get(name.toLowerCase());
    }
  } as EnterpriseRouteRequest;
}

function createMockPatchRequest(body: unknown, params: EnterpriseRouteRequest["params"] = {}) {
  return {
    ...createMockRequest(),
    body,
    params
  } as EnterpriseRouteRequest;
}

function createMockResponse(request: EnterpriseRouteRequest) {
  let response: EnterpriseRouteResponder;
  const json = vi.fn((_payload: unknown) => response);
  const setHeader = vi.fn((_name: string, _value: string) => response);
  const status = vi.fn((_statusCode: number) => response);

  response = {
    json,
    req: request,
    setHeader,
    status
  } as EnterpriseRouteResponder;

  return { json, response, setHeader, status };
}

describe("enterprise overview resource routes", () => {
  function secretBearingSnapshot(overrides: Record<string, unknown> = {}) {
    return {
      tenant: { id: "tenant_northview" },
      ...overrides,
      idpDirectorySyncJobs: [
        {
          id: "idp_overview_secret",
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
          webhookSecretHash: "sha256:raw-overview-webhook-secret",
          webhookSecretPreview: "raw-...cret",
          webhookSecret: "raw-overview-webhook-secret",
          sampleUsers: [],
          updatedAt: "2026-06-19T08:00:00.000Z"
        }
      ]
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue({
      tenant: { id: "tenant_northview" }
    } as never);
    vi.mocked(getEnterpriseActorWithPermission).mockReturnValue({
      id: "user_001",
      name: "Owner",
      roles: ["owner"],
      tenantId: "tenant_northview"
    });
    vi.mocked(getGeneratedResourceHistory).mockResolvedValue([generatedResource] as never);
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(false);
    vi.mocked(claimEnterpriseIdempotencyKey).mockResolvedValue({
      leaseGeneration: "1",
      recordId: "idem_report_export_1",
      status: "started"
    } as never);
    vi.mocked(completeEnterpriseIdempotencyKey).mockResolvedValue(undefined as never);
    vi.mocked(failEnterpriseIdempotencyKey).mockResolvedValue(undefined as never);
  });

  it("requires resource.generate before returning generated resource history", async () => {
    const handler = createRegisteredGetHandler("/api/enterprise/resources/generated");
    const request = createMockRequest({ limit: "25" });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).not.toHaveBeenCalled();
    expect(getEnterpriseActorWithPermission).toHaveBeenCalledWith(
      expect.objectContaining({ tenant: { id: "tenant_northview" } }),
      request,
      "resource.generate"
    );
    expect(getGeneratedResourceHistory).toHaveBeenCalledWith({ limit: 25 });
    expect(json).toHaveBeenCalledWith({
      success: true,
      resources: [generatedResource]
    });
  });

  it("does not read generated resource history when authorization fails", async () => {
    vi.mocked(getEnterpriseActorWithPermission).mockImplementation(() => {
      throw new AuthorizationError(403, "Actor is missing resource.generate permission.");
    });
    const handler = createRegisteredGetHandler("/api/enterprise/resources/generated");
    const request = createMockRequest();
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(403);
    expect(getGeneratedResourceHistory).not.toHaveBeenCalled();
    expect(json.mock.calls[0]?.[0]).toMatchObject({
      success: false,
      errorInfo: {
        code: "forbidden",
        message: "Actor is missing resource.generate permission.",
        requestId: "req_resources",
        status: 403
      }
    });
  });

  it("passes the authoritative route snapshot into report export creation", async () => {
    const snapshot = {
      reportExports: [{ id: "report_existing" }],
      tenant: { id: "tenant_northview" }
    };
    const exportedSnapshot = {
      ...snapshot,
      reportExports: [{ id: "report_new" }, ...snapshot.reportExports]
    };
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue(snapshot as never);
    vi.mocked(repositoryMocks.createEnterpriseReportExport).mockResolvedValue(
      exportedSnapshot as never
    );
    const handler = createRegisteredPostHandler("/api/enterprise/reports/exports");
    const request = createMockPostRequest({
      format: "json",
      reportType: "usage_summary"
    }, {
      "Idempotency-Key": "report-export:unit:001"
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(201);
    expect(repositoryMocks.createEnterpriseReportExport).toHaveBeenCalledWith(
      {
        format: "json",
        reportType: "usage_summary"
      },
      expect.objectContaining({
        id: "user_001",
        tenantId: "tenant_northview"
      }),
      snapshot
    );
    expect(json).toHaveBeenCalledWith({
      success: true,
      snapshot: exportedSnapshot
    });
  });

  it("redacts IdP webhook secret material from overview direct snapshots", async () => {
    const snapshot = {
      reportExports: [{ id: "report_existing" }],
      tenant: { id: "tenant_northview" }
    };
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue(snapshot as never);
    vi.mocked(repositoryMocks.createEnterpriseReportExport).mockResolvedValue(
      secretBearingSnapshot({ reportExports: [{ id: "report_new" }] }) as never
    );
    const handler = createRegisteredPostHandler("/api/enterprise/reports/exports");
    const request = createMockPostRequest({
      format: "json",
      reportType: "usage_summary"
    }, {
      "Idempotency-Key": "report-export:unit:002"
    });
    const { json, response } = createMockResponse(request);

    await handler(request, response);

    const payload = json.mock.calls[0]?.[0] as {
      snapshot: { idpDirectorySyncJobs: Record<string, unknown>[] };
    };

    expect(payload.snapshot.idpDirectorySyncJobs[0]).toMatchObject({
      id: "idp_overview_secret",
      webhookSecretConfigured: true
    });
    expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecret");
    expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretHash");
    expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretPreview");
    expect(JSON.stringify(payload)).not.toContain("raw-overview-webhook-secret");
  });

  it("requires an idempotency key before creating report exports", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/reports/exports");
    const request = createMockPostRequest({
      format: "json",
      reportType: "usage_summary"
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(json.mock.calls[0]?.[0]).toMatchObject({
      success: false,
      error: "Idempotency-Key header is required for this mutation."
    });
    expect(claimEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(repositoryMocks.createEnterpriseReportExport).not.toHaveBeenCalled();
  });

  it("replays completed PostgreSQL report exports without creating another export", async () => {
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    vi.mocked(claimEnterpriseIdempotencyKey).mockResolvedValue({
      responseBody: {
        success: true,
        snapshot: {
          reportExports: [{ id: "report_replayed" }]
        }
      },
      responseStatus: 201,
      status: "replayed"
    } as never);
    const handler = createRegisteredPostHandler("/api/enterprise/reports/exports");
    const request = createMockPostRequest({
      format: "json",
      reportType: "usage_summary"
    }, {
      "Idempotency-Key": "report-export:unit:replay"
    });
    const { json, response, setHeader, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(201);
    expect(setHeader).toHaveBeenCalledWith("x-digentra-idempotency-replayed", "true");
    expect(json.mock.calls[0]?.[0]).toMatchObject({
      success: true,
      snapshot: {
        reportExports: [{ id: "report_replayed" }]
      }
    });
    expect(repositoryMocks.createEnterpriseReportExport).not.toHaveBeenCalled();
    expect(completeEnterpriseIdempotencyKey).not.toHaveBeenCalled();
  });

  it("claims and completes PostgreSQL idempotency for report exports", async () => {
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    const snapshot = {
      reportExports: [{ id: "report_existing" }],
      tenant: { id: "tenant_northview" }
    };
    const exportedSnapshot = {
      ...snapshot,
      reportExports: [{ id: "report_new" }, ...snapshot.reportExports]
    };
    const requestBody = {
      format: "json",
      reportType: "usage_summary"
    };
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue(snapshot as never);
    vi.mocked(repositoryMocks.createEnterpriseReportExport).mockResolvedValue(
      exportedSnapshot as never
    );
    const handler = createRegisteredPostHandler("/api/enterprise/reports/exports");
    const request = createMockPostRequest(requestBody, {
      "Idempotency-Key": "report-export:unit:complete"
    });
    const { response, status } = createMockResponse(request);

    await handler(request, response);

    expect(claimEnterpriseIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        actorExternalKey: "user_001",
        idempotencyKey: "report-export:unit:complete",
        operationKey: "enterprise.reports.exports.create",
        requestHash: enterpriseIdempotencyRequestHash({
          body: requestBody,
          operationKey: "enterprise.reports.exports.create",
          requestMethod: "POST",
          requestPath: "/api/enterprise/reports/exports"
        }),
        requestMethod: "POST",
        requestPath: "/api/enterprise/reports/exports",
        tenantExternalKey: "tenant_northview"
      })
    );
    expect(completeEnterpriseIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        recordId: "idem_report_export_1",
        responseStatus: 201,
        tenantExternalKey: "tenant_northview"
      })
    );
    expect(failEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(201);
  });

  it("marks PostgreSQL idempotency failed when report export creation fails", async () => {
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    vi.mocked(repositoryMocks.createEnterpriseReportExport).mockRejectedValue(
      new EnterpriseRepositoryError(503, "Report export ledger is unavailable.")
    );
    const handler = createRegisteredPostHandler("/api/enterprise/reports/exports");
    const request = createMockPostRequest({
      format: "json",
      reportType: "usage_summary"
    }, {
      "Idempotency-Key": "report-export:unit:failure"
    });
    const { response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(503);
    expect(failEnterpriseIdempotencyKey).toHaveBeenCalledWith({
      error: expect.any(EnterpriseRepositoryError),
      leaseGeneration: "1",
      recordId: "idem_report_export_1",
      tenantExternalKey: "tenant_northview"
    });
    expect(completeEnterpriseIdempotencyKey).not.toHaveBeenCalled();
  });

  it("passes the authoritative route snapshot into curriculum standard creation", async () => {
    const snapshot = {
      curriculumStandards: [{ id: "std_existing" }],
      tenant: { id: "tenant_northview" }
    };
    const exportedSnapshot = {
      ...snapshot,
      curriculumStandards: [{ id: "std_new" }, ...snapshot.curriculumStandards]
    };
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue(snapshot as never);
    vi.mocked(repositoryMocks.createCurriculumStandard).mockResolvedValue(exportedSnapshot as never);
    const handler = createRegisteredPostHandler("/api/enterprise/curriculum/standards");
    const request = createMockPostRequest({
      code: "SCI-4-1",
      description: "Students explain the water cycle.",
      gradeBand: "Grade 4",
      subject: "science"
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(201);
    expect(repositoryMocks.createCurriculumStandard).toHaveBeenCalledWith(
      {
        code: "SCI-4-1",
        description: "Students explain the water cycle.",
        gradeBand: "Grade 4",
        subject: "science"
      },
      expect.objectContaining({
        id: "user_001",
        tenantId: "tenant_northview"
      }),
      snapshot
    );
    expect(json).toHaveBeenCalledWith({
      success: true,
      snapshot: exportedSnapshot
    });
  });

  it("passes the authoritative route snapshot into curriculum standard updates", async () => {
    const snapshot = {
      curriculumStandards: [{ id: "std_existing" }],
      tenant: { id: "tenant_northview" }
    };
    const exportedSnapshot = {
      ...snapshot,
      curriculumStandards: [{ id: "std_existing", code: "SCI-4-UPDATED" }]
    };
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue(snapshot as never);
    vi.mocked(repositoryMocks.updateCurriculumStandard).mockResolvedValue(exportedSnapshot as never);
    const handler = createRegisteredPatchHandler("/api/enterprise/curriculum/standards/:id");
    const request = createMockPatchRequest(
      {
        code: "SCI-4-UPDATED",
        description: "Students explain weather systems.",
        gradeBand: "Grade 4",
        subject: "science"
      },
      { id: "std_existing" }
    );
    const { json, response } = createMockResponse(request);

    await handler(request, response);

    expect(repositoryMocks.updateCurriculumStandard).toHaveBeenCalledWith(
      {
        code: "SCI-4-UPDATED",
        description: "Students explain weather systems.",
        gradeBand: "Grade 4",
        id: "std_existing",
        subject: "science"
      },
      expect.objectContaining({
        id: "user_001",
        tenantId: "tenant_northview"
      }),
      snapshot
    );
    expect(json).toHaveBeenCalledWith({
      success: true,
      snapshot: exportedSnapshot
    });
  });

  it("passes the authoritative route snapshot into district launch unit actions", async () => {
    const snapshot = {
      organizationUnits: [{ id: "school_a" }],
      tenant: { id: "tenant_northview" }
    };
    const result = {
      snapshot,
      workOrder: { id: "work_order_unit" }
    };
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue(snapshot as never);
    vi.mocked(repositoryMocks.applyDistrictLaunchUnitAction).mockResolvedValue(result as never);
    const handler = createRegisteredPostHandler("/api/enterprise/district-launch-console/actions");
    const request = createMockPostRequest({
      action: "pause_unit",
      note: "Pause rollout.",
      organizationUnitId: "school_a"
    });
    const { json, response } = createMockResponse(request);

    await handler(request, response);

    expect(repositoryMocks.applyDistrictLaunchUnitAction).toHaveBeenCalledWith(
      {
        action: "pause_unit",
        note: "Pause rollout.",
        organizationUnitId: "school_a"
      },
      expect.objectContaining({
        id: "user_001",
        tenantId: "tenant_northview"
      }),
      snapshot
    );
    expect(json).toHaveBeenCalledWith({
      success: true,
      result
    });
  });

  it("passes the authoritative route snapshot into risk remediation plan creation", async () => {
    const snapshot = {
      adminNotifications: [{ id: "notification_existing" }],
      tenant: { id: "tenant_northview" }
    };
    const result = {
      plan: { id: "risk_plan" },
      snapshot
    };
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue(snapshot as never);
    vi.mocked(repositoryMocks.createRiskRemediationPlan).mockResolvedValue(result as never);
    const handler = createRegisteredPostHandler("/api/enterprise/risk-register/remediation-plan");
    const request = createMockPostRequest({
      includeWatchItems: true,
      note: "Prepare remediation packet.",
      notifyOwners: true
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(201);
    expect(repositoryMocks.createRiskRemediationPlan).toHaveBeenCalledWith(
      {
        includeWatchItems: true,
        note: "Prepare remediation packet.",
        notifyOwners: true
      },
      expect.objectContaining({
        id: "user_001",
        tenantId: "tenant_northview"
      }),
      snapshot
    );
    expect(json).toHaveBeenCalledWith({
      success: true,
      result
    });
  });

  it("redacts nested snapshot references from overview readiness results", async () => {
    const snapshot = {
      tenant: { id: "tenant_northview" }
    };
    const result = {
      snapshot: secretBearingSnapshot(),
      launchApproval: {
        snapshot: secretBearingSnapshot()
      },
      lmsReadiness: {
        snapshot: secretBearingSnapshot()
      }
    };
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue(snapshot as never);
    vi.mocked(repositoryMocks.hardenEnterpriseAdoptionReadiness).mockResolvedValue(
      result as never
    );
    const handler = createRegisteredPostHandler("/api/enterprise/adoption/readiness-hardening");
    const request = createMockPostRequest({
      completeTeacherEnablement: true,
      syncAssignmentsToLms: true
    });
    const { json, response } = createMockResponse(request);

    await handler(request, response);

    const payload = json.mock.calls[0]?.[0] as {
      result: {
        snapshot: { idpDirectorySyncJobs: Record<string, unknown>[] };
        launchApproval: { snapshot: { idpDirectorySyncJobs: Record<string, unknown>[] } };
        lmsReadiness: { snapshot: { idpDirectorySyncJobs: Record<string, unknown>[] } };
      };
    };

    expect(repositoryMocks.hardenEnterpriseAdoptionReadiness).toHaveBeenCalledWith(
      {
        completeTeacherEnablement: true,
        syncAssignmentsToLms: true
      },
      expect.objectContaining({
        id: "user_001",
        tenantId: "tenant_northview"
      }),
      snapshot
    );
    expect(payload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecret");
    expect(payload.result.launchApproval.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(
      "webhookSecretHash"
    );
    expect(payload.result.lmsReadiness.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(
      "webhookSecretPreview"
    );
    expect(JSON.stringify(payload)).not.toContain("raw-overview-webhook-secret");
  });

  it("passes the authoritative route snapshot into launch approval work-order creation", async () => {
    const snapshot = {
      launchWorkOrders: [{ id: "work_order_existing" }],
      tenant: { id: "tenant_northview" }
    };
    const result = {
      snapshot,
      workOrders: [{ id: "work_order_new" }]
    };
    vi.mocked(getEnterpriseSnapshot).mockResolvedValue(snapshot as never);
    vi.mocked(repositoryMocks.createLaunchApprovalWorkOrders).mockResolvedValue(result as never);
    const handler = createRegisteredPostHandler(
      "/api/enterprise/implementation/launch-approval/work-orders"
    );
    const request = createMockPostRequest({
      note: "Create approval work orders."
    });
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(201);
    expect(repositoryMocks.createLaunchApprovalWorkOrders).toHaveBeenCalledWith(
      {
        note: "Create approval work orders."
      },
      expect.objectContaining({
        id: "user_001",
        tenantId: "tenant_northview"
      }),
      snapshot
    );
    expect(json).toHaveBeenCalledWith({
      success: true,
      result
    });
  });
});
