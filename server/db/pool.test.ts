import type { Pool, PoolClient, QueryResult } from "pg";
import { describe, expect, it } from "vitest";
import {
  withPostgresReadTransaction,
  withPostgresTransaction
} from "./pool";

function createPoolStub() {
  const queries: string[] = [];
  let connectCount = 0;
  let releaseCount = 0;

  const client = {
    query: async (queryText: unknown): Promise<QueryResult> => {
      queries.push(typeof queryText === "string" ? queryText : JSON.stringify(queryText));
      return {
        command: "",
        fields: [],
        oid: 0,
        rowCount: 0,
        rows: []
      };
    },
    release: () => {
      releaseCount += 1;
    }
  } as unknown as PoolClient;

  const pool = {
    connect: async () => {
      connectCount += 1;
      return client;
    }
  } as unknown as Pool;

  return {
    client,
    getConnectCount: () => connectCount,
    getReleaseCount: () => releaseCount,
    pool,
    queries
  };
}

describe("withPostgresTransaction", () => {
  it("reuses the active transaction client for nested unit-of-work calls", async () => {
    const stub = createPoolStub();

    const result = await withPostgresTransaction(async (outerClient) => {
      return withPostgresTransaction(async (innerClient) => {
        expect(innerClient).toBe(outerClient);
        await innerClient.query("SELECT 1");
        return "ok";
      }, stub.pool);
    }, stub.pool);

    expect(result).toBe("ok");
    expect(stub.getConnectCount()).toBe(1);
    expect(stub.getReleaseCount()).toBe(1);
    expect(stub.queries).toEqual(["BEGIN", "SELECT 1", "COMMIT"]);
  });

  it("rolls back the outer transaction once when a nested unit-of-work fails", async () => {
    const stub = createPoolStub();

    await expect(
      withPostgresTransaction(async () => {
        return withPostgresTransaction(async (innerClient) => {
          await innerClient.query("SELECT before_failure");
          throw new Error("nested projection failed");
        }, stub.pool);
      }, stub.pool)
    ).rejects.toThrow("nested projection failed");

    expect(stub.getConnectCount()).toBe(1);
    expect(stub.getReleaseCount()).toBe(1);
    expect(stub.queries).toEqual(["BEGIN", "SELECT before_failure", "ROLLBACK"]);
  });
});

describe("withPostgresReadTransaction", () => {
  it("opens top-level PostgreSQL read models in read-only transactions", async () => {
    const stub = createPoolStub();

    const result = await withPostgresReadTransaction(async (client) => {
      await client.query("SELECT read_model");
      return "read";
    }, stub.pool);

    expect(result).toBe("read");
    expect(stub.getConnectCount()).toBe(1);
    expect(stub.getReleaseCount()).toBe(1);
    expect(stub.queries).toEqual([
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
      "SELECT read_model",
      "COMMIT"
    ]);
  });

  it("reuses an active write transaction when read models run inside a projection unit of work", async () => {
    const stub = createPoolStub();

    await withPostgresTransaction(async (outerClient) => {
      await withPostgresReadTransaction(async (readClient) => {
        expect(readClient).toBe(outerClient);
        await readClient.query("SELECT nested_read");
      }, stub.pool);
    }, stub.pool);

    expect(stub.getConnectCount()).toBe(1);
    expect(stub.getReleaseCount()).toBe(1);
    expect(stub.queries).toEqual(["BEGIN", "SELECT nested_read", "COMMIT"]);
  });

  it("rolls back a read-only transaction once when a read model fails", async () => {
    const stub = createPoolStub();

    await expect(
      withPostgresReadTransaction(async (client) => {
        await client.query("SELECT before_read_failure");
        throw new Error("read model failed");
      }, stub.pool)
    ).rejects.toThrow("read model failed");

    expect(stub.getConnectCount()).toBe(1);
    expect(stub.getReleaseCount()).toBe(1);
    expect(stub.queries).toEqual([
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
      "SELECT before_read_failure",
      "ROLLBACK"
    ]);
  });
});
