import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  claimEnterpriseIdempotencyKey,
  completeEnterpriseIdempotencyKey,
  enterpriseIdempotencyRequestHash,
  failEnterpriseIdempotencyKey
} from "../enterprise/enterpriseApiIdempotency";
import {
  getEnterpriseSnapshot,
  runRosterSyncJob,
  updateAdminNotificationStatus,
  updateRosterImportIssueStatus,
  upsertRosterSyncJob
} from "../enterprise/enterpriseRepository";
import { getEnterpriseActorWithPermission } from "../enterprise/authorization";
import { EnterpriseRepositoryError } from "../enterprise/enterpriseErrors";
import { shouldUsePostgresEnterpriseState } from "../enterprise/enterpriseRuntimeBackend";
import { upsertRosterSyncJobSchema } from "./enterpriseApiSchemas";
import { registerEnterpriseRosterRoutes } from "./enterpriseRosterRoutes";
import {
  type EnterpriseRouteHandler,
  type EnterpriseRouteRegistrar,
  type EnterpriseRouteRequest,
  type EnterpriseRouteResponder
} from "./enterpriseRouteUtils";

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
  } satisfies EnterpriseRouteRegistrar;

  registerEnterpriseRosterRoutes(app);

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
  } satisfies EnterpriseRouteRegistrar;

  registerEnterpriseRosterRoutes(app);

  const handler = handlers.get(routePath);

  if (!handler) {
    throw new Error(`${routePath} route was not registered.`);
  }

  return handler;
}

function createMockRequest(
  body: unknown,
  params: EnterpriseRouteRequest["params"],
  headers: Record<string, string | undefined> = {}
) {
  const normalizedHeaders = new Map(
    Object.entries({
      "x-digentra-request-id": "req_roster",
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
  } satisfies EnterpriseRouteRequest;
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
  } satisfies EnterpriseRouteResponder;

  return { json, response, setHeader, status };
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
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(false);
    vi.mocked(claimEnterpriseIdempotencyKey).mockResolvedValue({
      leaseGeneration: "1",
      recordId: "idem_roster_sync_1",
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

  it("requires an idempotency key before roster sync job side effects", async () => {
    const handler = createRegisteredPostHandler("/api/enterprise/roster/sync-jobs");
    const requestBody = {
      enabled: true,
      frequency: "daily",
      mode: "dry_run",
      providerName: "SIS",
      samplePayload: {},
      source: "sis"
    };
    const request = createMockRequest(requestBody, {});
    const { json, response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(400);
    expect(json.mock.calls[0]?.[0]).toMatchObject({
      success: false,
      error: "Idempotency-Key header is required for this mutation."
    });
    expect(claimEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(upsertRosterSyncJob).not.toHaveBeenCalled();
  });

  it("replays completed PostgreSQL roster sync job runs without running the job again", async () => {
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    vi.mocked(claimEnterpriseIdempotencyKey).mockResolvedValue({
      responseBody: {
        success: true,
        syncRun: { id: "sync_run_replayed" }
      },
      responseStatus: 200,
      status: "replayed"
    } as never);
    const handler = createRegisteredPostHandler("/api/enterprise/roster/sync-jobs/:id/run");
    const request = createMockRequest({}, { id: "roster_sync_job_unit" }, {
      "Idempotency-Key": "roster-sync-job-run:unit:replay"
    });
    const { json, response, setHeader, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(200);
    expect(setHeader).toHaveBeenCalledWith("x-digentra-idempotency-replayed", "true");
    expect(json.mock.calls[0]?.[0]).toMatchObject({
      success: true,
      syncRun: { id: "sync_run_replayed" }
    });
    expect(runRosterSyncJob).not.toHaveBeenCalled();
    expect(completeEnterpriseIdempotencyKey).not.toHaveBeenCalled();
  });

  it("claims and completes PostgreSQL idempotency for roster sync job upserts", async () => {
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    vi.mocked(upsertRosterSyncJob).mockResolvedValue(snapshot as never);
    const handler = createRegisteredPostHandler("/api/enterprise/roster/sync-jobs");
    const requestBody = {
      enabled: true,
      frequency: "daily",
      mode: "dry_run",
      providerName: "SIS",
      samplePayload: {},
      source: "sis"
    };
    const request = createMockRequest(requestBody, {}, {
      "Idempotency-Key": "roster-sync-job:unit:complete"
    });
    const { response, status } = createMockResponse(request);

    await handler(request, response);

    expect(claimEnterpriseIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        actorExternalKey: "user_001",
        idempotencyKey: "roster-sync-job:unit:complete",
        operationKey: "enterprise.roster.sync-jobs.upsert",
        requestHash: enterpriseIdempotencyRequestHash({
          body: upsertRosterSyncJobSchema.parse(requestBody),
          operationKey: "enterprise.roster.sync-jobs.upsert",
          requestMethod: "POST",
          requestPath: "/api/enterprise/roster/sync-jobs"
        }),
        requestMethod: "POST",
        requestPath: "/api/enterprise/roster/sync-jobs",
        tenantExternalKey: "tenant_northview"
      })
    );
    expect(completeEnterpriseIdempotencyKey).toHaveBeenCalledWith(
      expect.objectContaining({
        recordId: "idem_roster_sync_1",
        responseStatus: 201,
        tenantExternalKey: "tenant_northview"
      })
    );
    expect(failEnterpriseIdempotencyKey).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(201);
  });

  it("marks PostgreSQL idempotency failed when roster sync job run persistence fails", async () => {
    vi.mocked(shouldUsePostgresEnterpriseState).mockReturnValue(true);
    vi.mocked(runRosterSyncJob).mockRejectedValue(
      new EnterpriseRepositoryError(503, "Roster sync ledger is unavailable.")
    );
    const handler = createRegisteredPostHandler("/api/enterprise/roster/sync-jobs/:id/run");
    const request = createMockRequest({}, { id: "roster_sync_job_unit" }, {
      "Idempotency-Key": "roster-sync-job-run:unit:failure"
    });
    const { response, status } = createMockResponse(request);

    await handler(request, response);

    expect(status).toHaveBeenCalledWith(503);
    expect(failEnterpriseIdempotencyKey).toHaveBeenCalledWith({
      error: expect.any(EnterpriseRepositoryError),
      leaseGeneration: "1",
      recordId: "idem_roster_sync_1",
      tenantExternalKey: "tenant_northview"
    });
    expect(completeEnterpriseIdempotencyKey).not.toHaveBeenCalled();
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
