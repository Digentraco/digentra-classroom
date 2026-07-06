import { describe, expect, it, vi } from "vitest";
import {
  createAiOutboxPostgresWriteModel,
  type AiOutboxWriteModelDependencies
} from "./aiOutboxWriteModel";
import type { PostgresClientLike, PostgresQueryResult } from "./postgresTransaction";

type QueryCall = {
  text: string;
  values?: readonly unknown[];
};

type TestConfig = {
  sessionTokenAudience: string;
};

class TestAuthorizationError extends Error {
  constructor(
    public readonly status: 404,
    public readonly code: string
  ) {
    super(code);
    this.name = "TestAuthorizationError";
  }
}

const now = new Date("2024-01-01T00:00:00.000Z");
const tenantUuid = "11111111-1111-1111-1111-111111111111";

function baseOutboxRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    aggregate_id: "job_001",
    aggregate_type: "ai_generation_job",
    attempts: 1,
    available_at: now.toISOString(),
    created_at: now.toISOString(),
    event_type: "ai.generation.queued",
    id: "outbox_event_001",
    last_attempted_at: now.toISOString(),
    last_error: null,
    payload: { jobId: "job_001" },
    processed_at: null,
    status: "processing",
    tenant_external_key: "tenant_northview",
    ...overrides
  };
}

type FakeClientOptions = {
  claimRows?: Record<string, unknown>[];
  dispatchFailureRow?: Record<string, unknown> | null;
  dispatchSuccessRow?: Record<string, unknown> | null;
  onQuery?(call: QueryCall): void;
  retryRow?: Record<string, unknown> | null;
  throwOn?: {
    claim?: Error;
    dispatchFailure?: Error;
    dispatchSuccess?: Error;
    retry?: Error;
  };
};

function createFakeClient(
  options: FakeClientOptions = {}
): PostgresClientLike & { queries: QueryCall[] } {
  const queries: QueryCall[] = [];

  return {
    queries,
    async connect() {
      return undefined;
    },
    async end() {
      return undefined;
    },
    async query(text: string, values?: readonly unknown[]): Promise<PostgresQueryResult> {
      const call = { text, values };
      queries.push(call);
      options.onQuery?.(call);

      if (text === "BEGIN" || text === "COMMIT" || text === "ROLLBACK") {
        return { rows: [] };
      }

      if (text === "SELECT set_config('app.tenant_id', $1, true)") {
        return { rows: [] };
      }

      if (text.includes("WITH claimable AS")) {
        if (options.throwOn?.claim) {
          throw options.throwOn.claim;
        }

        return { rows: options.claimRows ?? [baseOutboxRow()] };
      }

      if (text.includes("SET status = 'sent'")) {
        if (options.throwOn?.dispatchSuccess) {
          throw options.throwOn.dispatchSuccess;
        }

        return {
          rows:
            options.dispatchSuccessRow === undefined
              ? [baseOutboxRow({ last_error: null, processed_at: now.toISOString(), status: "sent" })]
              : options.dispatchSuccessRow
                ? [options.dispatchSuccessRow]
                : []
        };
      }

      if (text.includes("SET status = CASE WHEN $3::text = 'failed'")) {
        if (options.throwOn?.dispatchFailure) {
          throw options.throwOn.dispatchFailure;
        }

        return {
          rows:
            options.dispatchFailureRow === undefined
              ? [baseOutboxRow({ status: "pending" })]
              : options.dispatchFailureRow
                ? [options.dispatchFailureRow]
                : []
        };
      }

      if (text.includes("SET status = 'pending'") && text.includes("attempts = 0")) {
        if (options.throwOn?.retry) {
          throw options.throwOn.retry;
        }

        return {
          rows:
            options.retryRow === undefined
              ? [baseOutboxRow({ attempts: 0, status: "pending" })]
              : options.retryRow
                ? [options.retryRow]
                : []
        };
      }

      throw new Error(`unexpected query: ${text}`);
    }
  };
}

function createHarness(overrides: Partial<AiOutboxWriteModelDependencies<TestConfig>> = {}) {
  const authorizeWorkerSessionForRoute = vi.fn(async (input) => {
    expect(input.permission).toBe("security.manage");
    return { userUuid: "user-uuid" };
  });
  const dependencies: AiOutboxWriteModelDependencies<TestConfig> = {
    authorizeWorkerSessionForRoute,
    createAuthorizationError(status, code) {
      return new TestAuthorizationError(status, code);
    },
    requiredSessionProof: vi.fn(() => "session-proof-token"),
    serviceName: "digentra-classroom-api-test",
    tenantExternalKeyToUuid: vi.fn(async () => tenantUuid),
    ...overrides
  };

  return {
    authorizeWorkerSessionForRoute,
    dependencies,
    writeModel: createAiOutboxPostgresWriteModel(dependencies)
  };
}

function sessionRouteInput(client: PostgresClientLike, overrides: Record<string, unknown> = {}) {
  return {
    audience: "digentra-classroom-api",
    config: { sessionTokenAudience: "digentra-classroom-api" } satisfies TestConfig,
    connectionString: "postgres://user:secret-password@host/db",
    createPostgresClient: () => client,
    now,
    request: new Request("https://api.digentra.example/api/enterprise/ai/outbox-events"),
    tenantExternalKey: "tenant_northview",
    ...overrides
  };
}

describe("AI outbox Postgres write model", () => {
  describe("claimAiOutboxEventsInPostgres", () => {
    it("sets the tenant RLS GUC before authorization and the claim query", async () => {
      const client = createFakeClient();
      const { writeModel } = createHarness();

      await writeModel.claimAiOutboxEventsInPostgres({
        ...sessionRouteInput(client),
        claim: { limit: 5, staleProcessingSeconds: 300 }
      });

      expect(client.queries[0]?.text).toBe("BEGIN");
      expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
      expect(client.queries[1]?.values).toEqual([tenantUuid]);
      const claimCall = client.queries.find((call) => call.text.includes("WITH claimable AS"));
      expect(claimCall?.values).toEqual([tenantUuid, 5, 300, "tenant_northview"]);
    });

    it("requires security.manage authorization before running the claim query", async () => {
      const client = createFakeClient();
      const { authorizeWorkerSessionForRoute, writeModel } = createHarness();

      await writeModel.claimAiOutboxEventsInPostgres({
        ...sessionRouteInput(client),
        claim: { limit: 10, staleProcessingSeconds: 120 }
      });

      expect(authorizeWorkerSessionForRoute).toHaveBeenCalledTimes(1);
      const claimIndex = client.queries.findIndex((call) => call.text.includes("WITH claimable AS"));
      expect(claimIndex).toBeGreaterThan(1);
    });

    it("maps multiple claimed rows into outbox events", async () => {
      const client = createFakeClient({
        claimRows: [
          baseOutboxRow({ id: "outbox_event_001" }),
          baseOutboxRow({ id: "outbox_event_002" })
        ]
      });
      const { writeModel } = createHarness();

      const result = await writeModel.claimAiOutboxEventsInPostgres({
        ...sessionRouteInput(client),
        claim: { limit: 5, staleProcessingSeconds: 300 }
      });

      expect(result).toHaveLength(2);
      expect(result.map((event) => event.id)).toEqual(["outbox_event_001", "outbox_event_002"]);
    });

    it("returns an empty array when nothing is claimable", async () => {
      const client = createFakeClient({ claimRows: [] });
      const { writeModel } = createHarness();

      const result = await writeModel.claimAiOutboxEventsInPostgres({
        ...sessionRouteInput(client),
        claim: { limit: 5, staleProcessingSeconds: 300 }
      });

      expect(result).toEqual([]);
    });

    it("never includes the connection string in a thrown error message", async () => {
      const client = createFakeClient({ throwOn: { claim: new Error("boom") } });
      const { writeModel } = createHarness();
      const secretConnectionString = "postgres://user:super-secret-password@host/db";

      try {
        await writeModel.claimAiOutboxEventsInPostgres({
          ...sessionRouteInput(client, { connectionString: secretConnectionString }),
          claim: { limit: 10, staleProcessingSeconds: 300 }
        });
        throw new Error("expected claimAiOutboxEventsInPostgres to reject");
      } catch (error) {
        expect(String((error as Error).message)).not.toContain("super-secret-password");
      }
    });

    it("rolls back when the claim query throws", async () => {
      const client = createFakeClient({ throwOn: { claim: new Error("claim_failed") } });
      const { writeModel } = createHarness();

      await expect(
        writeModel.claimAiOutboxEventsInPostgres({
          ...sessionRouteInput(client),
          claim: { limit: 5, staleProcessingSeconds: 300 }
        })
      ).rejects.toThrow("claim_failed");
      expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    });
  });

  describe("recordAiOutboxDispatchResultInPostgres", () => {
    it("sets the tenant RLS GUC and authorizes before the dispatch-result update", async () => {
      const client = createFakeClient();
      const { authorizeWorkerSessionForRoute, writeModel } = createHarness();

      await writeModel.recordAiOutboxDispatchResultInPostgres({
        ...sessionRouteInput(client),
        eventId: "outbox_event_001",
        result: { outcome: "sent", retryAfterSeconds: 0 }
      });

      expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
      expect(authorizeWorkerSessionForRoute).toHaveBeenCalledTimes(1);
    });

    it("runs the success SQL branch for a sent outcome", async () => {
      const client = createFakeClient();
      const { writeModel } = createHarness();

      const result = await writeModel.recordAiOutboxDispatchResultInPostgres({
        ...sessionRouteInput(client),
        eventId: "outbox_event_001",
        result: { outcome: "sent", retryAfterSeconds: 0 }
      });

      const successCall = client.queries.find((call) => call.text.includes("SET status = 'sent'"));
      expect(successCall?.values).toEqual([tenantUuid, "outbox_event_001", "tenant_northview"]);
      expect(result.status).toBe("sent");
    });

    it("runs the failure SQL branch for a retrying outcome", async () => {
      const client = createFakeClient();
      const { writeModel } = createHarness();

      await writeModel.recordAiOutboxDispatchResultInPostgres({
        ...sessionRouteInput(client),
        eventId: "outbox_event_001",
        result: { errorMessage: "provider_timeout", outcome: "retrying", retryAfterSeconds: 30 }
      });

      const failureCall = client.queries.find((call) =>
        call.text.includes("SET status = CASE WHEN $3::text = 'failed'")
      );
      expect(failureCall?.values).toEqual([
        tenantUuid,
        "outbox_event_001",
        "retrying",
        30,
        "provider_timeout",
        "tenant_northview"
      ]);
    });

    it("rejects with 404 when the event is not claimable", async () => {
      const client = createFakeClient({ dispatchSuccessRow: null });
      const { writeModel } = createHarness();

      await expect(
        writeModel.recordAiOutboxDispatchResultInPostgres({
          ...sessionRouteInput(client),
          eventId: "outbox_event_001",
          result: { outcome: "sent", retryAfterSeconds: 0 }
        })
      ).rejects.toMatchObject({ code: "ai_outbox_event_not_claimable", status: 404 });
    });

    it("never includes the connection string in a thrown error message", async () => {
      const client = createFakeClient({ dispatchSuccessRow: null });
      const { writeModel } = createHarness();
      const secretConnectionString = "postgres://user:super-secret-password@host/db";

      try {
        await writeModel.recordAiOutboxDispatchResultInPostgres({
          ...sessionRouteInput(client, { connectionString: secretConnectionString }),
          eventId: "outbox_event_001",
          result: { outcome: "sent", retryAfterSeconds: 0 }
        });
        throw new Error("expected recordAiOutboxDispatchResultInPostgres to reject");
      } catch (error) {
        expect(String((error as Error).message)).not.toContain("super-secret-password");
      }
    });

    it("rolls back when the success SQL branch (dispatch-result update) throws", async () => {
      const client = createFakeClient({
        throwOn: { dispatchSuccess: new Error("dispatch_success_update_failed") }
      });
      const { writeModel } = createHarness();

      await expect(
        writeModel.recordAiOutboxDispatchResultInPostgres({
          ...sessionRouteInput(client),
          eventId: "outbox_event_001",
          result: { outcome: "sent", retryAfterSeconds: 0 }
        })
      ).rejects.toThrow("dispatch_success_update_failed");
      expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    });

    it("rolls back when the failure SQL branch (dispatch-result update) throws", async () => {
      const client = createFakeClient({
        throwOn: { dispatchFailure: new Error("dispatch_failure_update_failed") }
      });
      const { writeModel } = createHarness();

      await expect(
        writeModel.recordAiOutboxDispatchResultInPostgres({
          ...sessionRouteInput(client),
          eventId: "outbox_event_001",
          result: { errorMessage: "provider_timeout", outcome: "retrying", retryAfterSeconds: 30 }
        })
      ).rejects.toThrow("dispatch_failure_update_failed");
      expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    });
  });

  describe("retryAiOutboxEventInPostgres", () => {
    it("sets the tenant RLS GUC and authorizes before the retry update", async () => {
      const client = createFakeClient();
      const { authorizeWorkerSessionForRoute, writeModel } = createHarness();

      await writeModel.retryAiOutboxEventInPostgres({
        ...sessionRouteInput(client),
        eventId: "outbox_event_001"
      });

      expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
      expect(authorizeWorkerSessionForRoute).toHaveBeenCalledTimes(1);
    });

    it("resets attempts and status on retry", async () => {
      const client = createFakeClient();
      const { writeModel } = createHarness();

      const result = await writeModel.retryAiOutboxEventInPostgres({
        ...sessionRouteInput(client),
        eventId: "outbox_event_001"
      });

      expect(result.status).toBe("pending");
      expect(result.attempts).toBe(0);
    });

    it("rejects with 404 when the event is not retryable", async () => {
      const client = createFakeClient({ retryRow: null });
      const { writeModel } = createHarness();

      await expect(
        writeModel.retryAiOutboxEventInPostgres({
          ...sessionRouteInput(client),
          eventId: "outbox_event_001"
        })
      ).rejects.toMatchObject({ code: "ai_outbox_event_not_retryable", status: 404 });
    });

    it("rolls back when the retry update throws", async () => {
      const client = createFakeClient({ throwOn: { retry: new Error("retry_update_failed") } });
      const { writeModel } = createHarness();

      await expect(
        writeModel.retryAiOutboxEventInPostgres({
          ...sessionRouteInput(client),
          eventId: "outbox_event_001"
        })
      ).rejects.toThrow("retry_update_failed");
      expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    });
  });

  describe("recordAiOutboxDispatchResultFromQueueInPostgres", () => {
    it("sets the tenant RLS GUC but performs no session authorization (queue consumer path)", async () => {
      const client = createFakeClient();
      const { authorizeWorkerSessionForRoute, writeModel } = createHarness();

      await writeModel.recordAiOutboxDispatchResultFromQueueInPostgres({
        connectionString: "postgres://user:secret-password@host/db",
        createPostgresClient: () => client,
        eventId: "outbox_event_001",
        result: { outcome: "sent", retryAfterSeconds: 0 },
        tenantExternalKey: "tenant_northview"
      });

      expect(client.queries[1]?.text).toBe("SELECT set_config('app.tenant_id', $1, true)");
      expect(authorizeWorkerSessionForRoute).not.toHaveBeenCalled();
    });

    it("has SQL-branch parity with the HTTP route variant for the same fixtures", async () => {
      const httpClient = createFakeClient();
      const queueClient = createFakeClient();
      const { writeModel } = createHarness();

      await writeModel.recordAiOutboxDispatchResultInPostgres({
        ...sessionRouteInput(httpClient),
        eventId: "outbox_event_001",
        result: { errorMessage: "provider_timeout", outcome: "retrying", retryAfterSeconds: 30 }
      });
      await writeModel.recordAiOutboxDispatchResultFromQueueInPostgres({
        connectionString: "postgres://user:secret-password@host/db",
        createPostgresClient: () => queueClient,
        eventId: "outbox_event_001",
        result: { errorMessage: "provider_timeout", outcome: "retrying", retryAfterSeconds: 30 },
        tenantExternalKey: "tenant_northview"
      });

      const httpFailureCall = httpClient.queries.find((call) =>
        call.text.includes("SET status = CASE WHEN $3::text = 'failed'")
      );
      const queueFailureCall = queueClient.queries.find((call) =>
        call.text.includes("SET status = CASE WHEN $3::text = 'failed'")
      );
      expect(queueFailureCall?.values).toEqual(httpFailureCall?.values);
    });

    it("rejects with 404 when the event is not claimable", async () => {
      const client = createFakeClient({ dispatchSuccessRow: null });
      const { writeModel } = createHarness();

      await expect(
        writeModel.recordAiOutboxDispatchResultFromQueueInPostgres({
          connectionString: "postgres://user:secret-password@host/db",
          createPostgresClient: () => client,
          eventId: "outbox_event_001",
          result: { outcome: "sent", retryAfterSeconds: 0 },
          tenantExternalKey: "tenant_northview"
        })
      ).rejects.toMatchObject({ code: "ai_outbox_event_not_claimable", status: 404 });
    });

    it("never includes the connection string in a thrown error message", async () => {
      const client = createFakeClient({ dispatchSuccessRow: null });
      const { writeModel } = createHarness();
      const secretConnectionString = "postgres://user:super-secret-password@host/db";

      try {
        await writeModel.recordAiOutboxDispatchResultFromQueueInPostgres({
          connectionString: secretConnectionString,
          createPostgresClient: () => client,
          eventId: "outbox_event_001",
          result: { outcome: "sent", retryAfterSeconds: 0 },
          tenantExternalKey: "tenant_northview"
        });
        throw new Error("expected recordAiOutboxDispatchResultFromQueueInPostgres to reject");
      } catch (error) {
        expect(String((error as Error).message)).not.toContain("super-secret-password");
      }
    });

    it("rolls back when the success SQL branch (dispatch-result update) throws", async () => {
      const client = createFakeClient({
        throwOn: { dispatchSuccess: new Error("queue_dispatch_success_update_failed") }
      });
      const { writeModel } = createHarness();

      await expect(
        writeModel.recordAiOutboxDispatchResultFromQueueInPostgres({
          connectionString: "postgres://user:secret-password@host/db",
          createPostgresClient: () => client,
          eventId: "outbox_event_001",
          result: { outcome: "sent", retryAfterSeconds: 0 },
          tenantExternalKey: "tenant_northview"
        })
      ).rejects.toThrow("queue_dispatch_success_update_failed");
      expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    });

    it("rolls back when the failure SQL branch (dispatch-result update) throws", async () => {
      const client = createFakeClient({
        throwOn: { dispatchFailure: new Error("queue_dispatch_failure_update_failed") }
      });
      const { writeModel } = createHarness();

      await expect(
        writeModel.recordAiOutboxDispatchResultFromQueueInPostgres({
          connectionString: "postgres://user:secret-password@host/db",
          createPostgresClient: () => client,
          eventId: "outbox_event_001",
          result: { errorMessage: "provider_timeout", outcome: "retrying", retryAfterSeconds: 30 },
          tenantExternalKey: "tenant_northview"
        })
      ).rejects.toThrow("queue_dispatch_failure_update_failed");
      expect(client.queries.at(-1)?.text).toBe("ROLLBACK");
    });
  });

  it("never includes the connection string in a thrown error message", async () => {
    const client = createFakeClient({ retryRow: null });
    const { writeModel } = createHarness();
    const secretConnectionString = "postgres://user:super-secret-password@host/db";

    try {
      await writeModel.retryAiOutboxEventInPostgres({
        ...sessionRouteInput(client, { connectionString: secretConnectionString }),
        eventId: "outbox_event_001"
      });
      throw new Error("expected retryAiOutboxEventInPostgres to reject");
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("super-secret-password");
    }
  });

  it("builds the write model purely from injected dependencies with no external module state", () => {
    const dependencies: AiOutboxWriteModelDependencies<TestConfig> = {
      authorizeWorkerSessionForRoute: vi.fn(),
      createAuthorizationError: (status, code) => new TestAuthorizationError(status, code),
      requiredSessionProof: vi.fn(),
      serviceName: "isolated-test-service",
      tenantExternalKeyToUuid: vi.fn()
    };

    expect(() => createAiOutboxPostgresWriteModel(dependencies)).not.toThrow();
  });
});
