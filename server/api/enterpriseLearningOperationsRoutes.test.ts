import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  claimEnterpriseIdempotencyKey,
  completeEnterpriseIdempotencyKey,
  enterpriseIdempotencyRequestHash,
  failEnterpriseIdempotencyKey
} from "../enterprise/enterpriseApiIdempotency";
import {
  createSessionPolicyExceptionApproval,
  getEnterpriseSnapshot,
  retryLmsSyncRun,
  revokeEnterpriseSession,
  syncAssignmentToLms,
  updateAssignmentDelivery
} from "../enterprise/enterpriseRepository";
import { getEnterpriseActorWithPermission } from "../enterprise/authorization";
import { EnterpriseRepositoryError } from "../enterprise/enterpriseErrors";
import { shouldUsePostgresEnterpriseState } from "../enterprise/enterpriseRuntimeBackend";
import type {
  EnterpriseRouteHandler,
  EnterpriseRouteRegistrar,
  EnterpriseRouteRequest,
  EnterpriseRouteResponder
} from "./enterpriseRouteUtils";
import { registerEnterpriseLearningOperationsRoutes } from "./enterpriseLearningOperationsRoutes";

const repositoryMocks = vi.hoisted(() => ({
  activateTenantLaunch: vi.fn(),
  createAssignment: vi.fn(),
  createSessionPolicyExceptionApproval: vi.fn(),
  createStudentSubmission: vi.fn(),
  EnterpriseRepositoryError: class EnterpriseRepositoryError extends Error {
    statusCode: number;

    constructor(statusCode: number, message: string) {
      super(message);
      this.statusCode = statusCode;
    }
  },
  getAiSafetyEvaluationSummary: vi.fn(),
  getEnterpriseAccessibilitySummary: vi.fn(),
  getEnterpriseContinuitySummary: vi.fn(),
  getEnterpriseLegalPrivacySummary: vi.fn(),
  getEnterpriseProcurementReadinessPacket: vi.fn(),
  getEnterpriseServiceHealthSummary: vi.fn(),
  getEnterpriseSnapshot: vi.fn(),
  getEnterpriseSupportSlaSummary: vi.fn(),
  getLmsSyncQueueSummary: vi.fn(),
  getReviewTaskQueueSummary: vi.fn(),
  hardenEnterpriseAiSafetyReadiness: vi.fn(),
  hardenEnterpriseLmsReadiness: vi.fn(),
  retryLmsSyncRun: vi.fn(),
  reviewStudentSubmission: vi.fn(),
  revokeEnterpriseSession: vi.fn(),
  submitApprovalRequest: vi.fn(),
  syncAssignmentToLms: vi.fn(),
  updateAssignmentDelivery: vi.fn(),
  updateImplementationChecklistItem: vi.fn(),
  updateSessionPolicyExceptionApproval: vi.fn(),
  upsertAssignmentRubric: vi.fn()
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

  registerEnterpriseLearningOperationsRoutes(app);

  const handler = handlers.get(routePath);

  if (!handler) {
    throw new Error(`${routePath} route was not registered.`);
  }

  return handler;
}

function createMockRequest(
  body: unknown = {},
  params: EnterpriseRouteRequest["params"] = {},
  headers: Record<string, string | undefined> = {}
) {
  const normalizedHeaders = new Map(
    Object.entries({
      "x-digentra-request-id": "req_learning_ops",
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

describe("enterprise learning operations routes", () => {
  const snapshot = {
    assignments: [{ id: "assignment_unit", classroomId: "class_unit" }],
    classrooms: [{ id: "class_unit", teacherId: "user_001" }],
    studentSubmissions: [{ id: "submission_unit", assignmentId: "assignment_unit" }],
    tenant: { id: "tenant_northview" }
  };
  const actor = {
    id: "user_001",
    name: "Learning Admin",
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
      recordId: "idem_learning_ops_1",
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
          id: "idp_learning_secret",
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
          webhookSecretHash: "sha256:raw-learning-webhook-secret",
          webhookSecretPreview: "raw-...cret",
          webhookSecret: "raw-learning-webhook-secret",
          sampleUsers: [],
          updatedAt: "2026-06-19T08:00:00.000Z"
        }
      ]
    };
  }

  it("passes the authoritative route snapshot into session revocation", async () => {
    vi.mocked(revokeEnterpriseSession).mockResolvedValue(snapshot as never);
    const handler = createRegisteredPostHandler("/api/enterprise/sessions/:id/revoke");
    const request = createMockRequest({}, { id: "session_unit" });
    const { json, response } = createMockResponse(request);

    await handler(request, response);

    expect(revokeEnterpriseSession).toHaveBeenCalledWith("session_unit", actor, snapshot);
    expect(json).toHaveBeenCalledWith({
      success: true,
      snapshot
    });
  });

  it("redacts IdP webhook secret material from learning direct snapshots", async () => {
    vi.mocked(revokeEnterpriseSession).mockResolvedValue(secretBearingSnapshot() as never);
    const handler = createRegisteredPostHandler("/api/enterprise/sessions/:id/revoke");
    const request = createMockRequest({}, { id: "session_unit" });
    const { json, response } = createMockResponse(request);

    await handler(request, response);

    const payload = json.mock.calls[0]?.[0] as {
      snapshot: { idpDirectorySyncJobs: Record<string, unknown>[] };
    };

    expect(revokeEnterpriseSession).toHaveBeenCalledWith("session_unit", actor, snapshot);
    expect(payload.snapshot.idpDirectorySyncJobs[0]).toMatchObject({
      id: "idp_learning_secret",
      webhookSecretConfigured: true
    });
    expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecret");
    expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretHash");
    expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretPreview");
    expect(JSON.stringify(payload)).not.toContain("raw-learning-webhook-secret");
  });

  it("redacts IdP webhook secret material from learning result snapshots", async () => {
    vi.mocked(createSessionPolicyExceptionApproval).mockResolvedValue({
      approval: { id: "approval_unit" },
      snapshot: secretBearingSnapshot()
    } as never);
    const handler = createRegisteredPostHandler(
      "/api/enterprise/sessions/:id/policy-exception-approvals"
    );
    const request = createMockRequest(
      {
        reviewerNote: "Temporary exception for break-glass review."
      },
      { id: "session_unit" }
    );
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    const payload = json.mock.calls[0]?.[0] as {
      result: { snapshot: { idpDirectorySyncJobs: Record<string, unknown>[] } };
    };

    expect(status).toHaveBeenCalledWith(201);
    expect(createSessionPolicyExceptionApproval).toHaveBeenCalledWith(
      {
        sessionId: "session_unit",
        reviewerNote: "Temporary exception for break-glass review."
      },
      actor,
      snapshot
    );
    expect(payload.result.snapshot.idpDirectorySyncJobs[0]).toMatchObject({
      id: "idp_learning_secret",
      webhookSecretConfigured: true
    });
    expect(payload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecret");
    expect(payload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretHash");
    expect(payload.result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretPreview");
    expect(JSON.stringify(payload)).not.toContain("raw-learning-webhook-secret");
  });

  it("requires an idempotency key before assignment LMS sync side effects", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/assignments/:id/lms-sync");
    const request = createMockRequest(
      {
        integrationId: "google_classroom"
      },
      { id: "assignment_unit" }
    );
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(json.mock.calls[0]?.[0]).toMatchObject({
      success: false,
      error: "Idempotency-Key header is required for this mutation."
    });
    expect(claimEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(syncAssignmentToLms).not.toHaveBeenCalled();
  });

  it("replays completed PostgreSQL assignment delivery updates without updating delivery again", async () => {
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    vi.mocked(claimEnterpriseIdempotencyKey).mockResolvedValue({
      responseBody: {
        success: true,
        snapshot: {
          assignments: [{ id: "assignment_replayed" }]
        }
      },
      responseStatus: 200,
      status: "replayed"
    } as never);
    const handler = createRegisteredPostHandler("/api/enterprise/assignments/:id/delivery");
    const request = createMockRequest(
      {
        action: "publish"
      },
      { id: "assignment_unit" },
      {
        "Idempotency-Key": "assignment-delivery:unit:replay"
      }
    );
    const { json, response, setHeader, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(200);
    expect(setHeader).toHaveBeenCalledWith("x-digentra-idempotency-replayed", "true");
    expect(json.mock.calls[0]?.[0]).toMatchObject({
      success: true,
      snapshot: {
        assignments: [{ id: "assignment_replayed" }]
      }
    });
    expect(updateAssignmentDelivery).not.toHaveBeenCalled();
    expect(completeEnterpriseIdempotencyKey).not.toHaveBeenCalled();
  });

  it("claims and completes PostgreSQL idempotency for assignment LMS sync", async () => {
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    vi.mocked(syncAssignmentToLms).mockResolvedValue(snapshot as never);
    const handler = createRegisteredPostHandler("/api/enterprise/assignments/:id/lms-sync");
    const requestBody = {
      integrationId: "google_classroom"
    };
    const request = createMockRequest(requestBody, { id: "assignment_unit" }, {
      "Idempotency-Key": "assignment-lms-sync:unit:complete"
    });
    const { response, status } = createMockResponse(request);

    await handler(request, response);

    expect(claimEnterpriseIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        actorExternalKey: "user_001",
        idempotencyKey: "assignment-lms-sync:unit:complete",
        operationKey: "enterprise.assignments.lms-sync",
        requestHash: enterpriseIdempotencyRequestHash({
          body: {
            assignmentId: "assignment_unit",
            integrationId: "google_classroom"
          },
          operationKey: "enterprise.assignments.lms-sync",
          requestMethod: "POST",
          requestPath: "/api/enterprise/assignments/:id/lms-sync"
        }),
        requestMethod: "POST",
        requestPath: "/api/enterprise/assignments/:id/lms-sync",
        tenantExternalKey: "tenant_northview"
      })
    );
    expect(completeEnterpriseIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        recordId: "idem_learning_ops_1",
        responseStatus: 200,
        tenantExternalKey: "tenant_northview"
      })
    );
    expect(failEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(200);
  });

  it("marks PostgreSQL idempotency failed when LMS retry persistence fails", async () => {
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    vi.mocked(retryLmsSyncRun).mockRejectedValue(
      new EnterpriseRepositoryError(503, "LMS sync ledger is unavailable.")
    );
    const handler = createRegisteredPostHandler("/api/enterprise/lms-sync-runs/:id/retry");
    const request = createMockRequest(
      {
        integrationId: "google_classroom"
      },
      { id: "lms_sync_run_unit" },
      {
        "Idempotency-Key": "lms-sync-retry:unit:failure"
      }
    );
    const { response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(503);
    expect(failEnterpriseIdempotencyKey).toHaveBeenCalledWith({
      error: expect.any(EnterpriseRepositoryError),
      leaseGeneration: "1",
      recordId: "idem_learning_ops_1",
      tenantExternalKey: "tenant_northview"
    });
    expect(completeEnterpriseIdempotencyKey).not.toHaveBeenCalled();
  });
});
