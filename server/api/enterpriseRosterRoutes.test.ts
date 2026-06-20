import type { Express, Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getEnterpriseSnapshot,
  updateAdminNotificationStatus,
  updateRosterImportIssueStatus
} from "../enterprise/enterpriseRepository";
import { getEnterpriseActorWithPermission } from "../enterprise/authorization";
import { registerEnterpriseRosterRoutes } from "./enterpriseRosterRoutes";

const repositoryMocks = vi.hoisted(() => ({
  createClassroomGroup: vi.fn(),
  createStudentAccount: vi.fn(),
  getEnterpriseSnapshot: vi.fn(),
  inviteTeacherSeat: vi.fn(),
  runRosterImport: vi.fn(),
  runRosterSyncJob: vi.fn(),
  updateAdminNotificationStatus: vi.fn(),
  updateRosterImportIssueStatus: vi.fn(),
  upsertRosterSyncJob: vi.fn()
}));

const authMocks = vi.hoisted(() => ({
  getEnterpriseActorWithPermission: vi.fn()
}));

vi.mock("../enterprise/enterpriseRepository", () => repositoryMocks);
vi.mock("../enterprise/authorization", () => authMocks);

type RouteHandler = (request: Request, response: Response) => Promise<void>;

function createRegisteredPatchHandler(routePath: string): RouteHandler {
  const handlers = new Map<string, RouteHandler>();
  const app = {
    get: vi.fn(),
    patch: vi.fn((path: string, routeHandler: RouteHandler) => {
      handlers.set(path, routeHandler);
    }),
    post: vi.fn()
  } as unknown as Express;

  registerEnterpriseRosterRoutes(app);

  const handler = handlers.get(routePath);

  if (!handler) {
    throw new Error(`${routePath} route was not registered.`);
  }

  return handler;
}

function createMockRequest(body: unknown, params: Request["params"]) {
  return {
    body,
    header(name: string) {
      return name.toLowerCase() === "x-digentra-request-id" ? "req_roster" : undefined;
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

describe("enterprise roster routes", () => {
  const snapshot = {
    rosterImportIssueQueue: [{ id: "issue_unit" }],
    tenant: { id: "tenant_northview" }
  };
  const actor = {
    id: "user_001",
    name: "Roster Admin",
    roles: ["school_admin"],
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
          id: "idp_roster_secret",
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
          webhookSecretHash: "sha256:raw-roster-webhook-secret",
          webhookSecretPreview: "raw-...cret",
          webhookSecret: "raw-roster-webhook-secret",
          sampleUsers: [],
          updatedAt: "2026-06-19T08:00:00.000Z"
        }
      ]
    };
  }

  it("passes the authoritative route snapshot into roster import issue updates", async () => {
    vi.mocked(updateRosterImportIssueStatus).mockResolvedValue(snapshot as never);
    const handler = createRegisteredPatchHandler("/api/enterprise/roster/import-issues/:id");
    const request = createMockRequest(
      {
        resolutionNote: "Resolved duplicate row.",
        status: "resolved"
      },
      { id: "issue_unit" }
    );
    const { json, response } = createMockResponse(request);

    await handler(request, response);

    expect(updateRosterImportIssueStatus).toHaveBeenCalledWith(
      {
        id: "issue_unit",
        resolutionNote: "Resolved duplicate row.",
        status: "resolved"
      },
      actor,
      snapshot
    );
    expect(json).toHaveBeenCalledWith({
      success: true,
      snapshot
    });
  });

  it("redacts IdP webhook secret material from roster mutation snapshots", async () => {
    vi.mocked(updateRosterImportIssueStatus).mockResolvedValue(secretBearingSnapshot() as never);
    const handler = createRegisteredPatchHandler("/api/enterprise/roster/import-issues/:id");
    const request = createMockRequest(
      {
        resolutionNote: "Resolved duplicate row.",
        status: "resolved"
      },
      { id: "issue_unit" }
    );
    const { json, response } = createMockResponse(request);

    await handler(request, response);

    const payload = json.mock.calls[0]?.[0] as {
      snapshot: { idpDirectorySyncJobs: Record<string, unknown>[] };
    };

    expect(updateRosterImportIssueStatus).toHaveBeenCalledWith(
      {
        id: "issue_unit",
        resolutionNote: "Resolved duplicate row.",
        status: "resolved"
      },
      actor,
      snapshot
    );
    expect(payload.snapshot.idpDirectorySyncJobs[0]).toMatchObject({
      id: "idp_roster_secret",
      webhookSecretConfigured: true
    });
    expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecret");
    expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretHash");
    expect(payload.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecretPreview");
    expect(JSON.stringify(payload)).not.toContain("raw-roster-webhook-secret");
  });

  it("passes the authoritative route snapshot into admin notification updates", async () => {
    vi.mocked(updateAdminNotificationStatus).mockResolvedValue(snapshot as never);
    const handler = createRegisteredPatchHandler("/api/enterprise/admin-notifications/:id");
    const request = createMockRequest(
      {
        status: "read"
      },
      { id: "notification_unit" }
    );
    const { json, response } = createMockResponse(request);

    await handler(request, response);

    expect(updateAdminNotificationStatus).toHaveBeenCalledWith(
      {
        id: "notification_unit",
        status: "read"
      },
      actor,
      snapshot
    );
    expect(json).toHaveBeenCalledWith({
      success: true,
      snapshot
    });
  });
});
