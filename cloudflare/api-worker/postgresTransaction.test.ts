import { describe, expect, it } from "vitest";
import {
  WorkerPostgresCommittedTransactionError,
  withWorkerConnectedPostgresTransaction,
  withWorkerPostgresTransaction,
  type PostgresClientLike
} from "./postgresTransaction";

function createTransactionClient(input?: {
  failOnQuery?: string;
}): PostgresClientLike & { events: string[] } {
  const events: string[] = [];

  return {
    events,
    async connect() {
      events.push("connect");
    },
    async end() {
      events.push("end");
    },
    async query(text: string) {
      events.push(text);

      if (input?.failOnQuery === text) {
        throw new Error(`failed:${text}`);
      }

      return {
        rows: []
      };
    }
  };
}

describe("Postgres transaction helper", () => {
  it("commits and closes standalone Worker PostgreSQL transactions", async () => {
    const client = createTransactionClient();

    await expect(
      withWorkerPostgresTransaction({
        clientEndError: "client_end_failed",
        connectionString: "postgres://fixture",
        createPostgresClient: () => client,
        rollbackError: "rollback_failed",
        run: async (transactionClient) => {
          await transactionClient.query("SELECT fixture");
          return "ok";
        },
        serviceName: "digentra-classroom-api"
      })
    ).resolves.toBe("ok");

    expect(client.events).toEqual(["connect", "BEGIN", "SELECT fixture", "COMMIT", "end"]);
  });

  it("rolls back and closes standalone Worker PostgreSQL transactions", async () => {
    const client = createTransactionClient();

    await expect(
      withWorkerPostgresTransaction({
        clientEndError: "client_end_failed",
        connectionString: "postgres://fixture",
        createPostgresClient: () => client,
        rollbackError: "rollback_failed",
        run: async (transactionClient) => {
          await transactionClient.query("UPDATE fixture");
          throw new Error("domain_failed");
        },
        serviceName: "digentra-classroom-api"
      })
    ).rejects.toThrow("domain_failed");

    expect(client.events).toEqual(["connect", "BEGIN", "UPDATE fixture", "ROLLBACK", "end"]);
  });

  it("commits before rethrowing committed transaction causes", async () => {
    const client = createTransactionClient();

    await expect(
      withWorkerPostgresTransaction({
        clientEndError: "client_end_failed",
        connectionString: "postgres://fixture",
        createPostgresClient: () => client,
        rollbackError: "rollback_failed",
        run: async () => {
          throw new WorkerPostgresCommittedTransactionError(new Error("already_committed"));
        },
        serviceName: "digentra-classroom-api"
      })
    ).rejects.toThrow("already_committed");

    expect(client.events).toEqual(["connect", "BEGIN", "COMMIT", "end"]);
  });

  it("runs connected-client transactions without opening or closing the client", async () => {
    const client = createTransactionClient();

    await expect(
      withWorkerConnectedPostgresTransaction({
        beginStatement: "BEGIN ISOLATION LEVEL SERIALIZABLE",
        client,
        rollbackError: "rollback_failed",
        run: async (transactionClient) => {
          await transactionClient.query("INSERT fixture");
          return "connected";
        },
        serviceName: "digentra-classroom-api"
      })
    ).resolves.toBe("connected");

    expect(client.events).toEqual([
      "BEGIN ISOLATION LEVEL SERIALIZABLE",
      "INSERT fixture",
      "COMMIT"
    ]);
  });
});
