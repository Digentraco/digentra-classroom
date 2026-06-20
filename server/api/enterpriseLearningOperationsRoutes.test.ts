import type { Express, Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createSessionPolicyExceptionApproval,
  getEnterpriseSnapshot,
  revokeEnterpriseSession
} from "../enterprise/enterpriseRepository";
import { getEnterpriseActorWithPermission } from "../enterprise/authorization";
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
    }),
    put: vi.fn()
  } as unknown as Express;

  registerEnterpriseLearningOperationsRoutes(app);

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
      return name.toLowerCase() === "x-digentra-request-id" ? "req_learning_ops" : undefined;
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
});
