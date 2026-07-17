import { AsyncLocalStorage } from "node:async_hooks";
import { Pool, PoolClient } from "pg";
import {
  DatabaseRuntimeConfig,
  loadDatabaseRuntimeConfig
} from "./config";

let postgresPool: Pool | undefined;
const transactionClientStorage = new AsyncLocalStorage<PoolClient>();

export interface PostgresPoolTelemetry {
  configured: boolean;
  idleCount: number;
  initialized: boolean;
  status: "healthy" | "not_configured" | "not_initialized" | "saturated";
  totalCount: number;
  waitingCount: number;
}

export function createPostgresPool(config: DatabaseRuntimeConfig = loadDatabaseRuntimeConfig()) {
  return new Pool({
    application_name: config.applicationName,
    connectionString: config.databaseUrl,
    connectionTimeoutMillis: config.connectionTimeoutMs,
    idle_in_transaction_session_timeout: config.idleInTransactionSessionTimeoutMs,
    idleTimeoutMillis: config.idleTimeoutMs,
    lock_timeout: config.lockTimeoutMs,
    max: config.maxConnections,
    ssl: config.ssl,
    statement_timeout: config.statementTimeoutMs
  });
}

export function getPostgresPool(): Pool {
  postgresPool ??= createPostgresPool();
  return postgresPool;
}

export async function closePostgresPool(): Promise<void> {
  if (!postgresPool) {
    return;
  }

  await postgresPool.end();
  postgresPool = undefined;
}

export function getPostgresPoolTelemetry(pool = postgresPool): PostgresPoolTelemetry {
  const configured = Boolean(process.env.DATABASE_URL?.trim());

  if (!configured) {
    return {
      configured: false,
      idleCount: 0,
      initialized: false,
      status: "not_configured",
      totalCount: 0,
      waitingCount: 0
    };
  }

  if (!pool) {
    return {
      configured: true,
      idleCount: 0,
      initialized: false,
      status: "not_initialized",
      totalCount: 0,
      waitingCount: 0
    };
  }

  return {
    configured: true,
    idleCount: pool.idleCount,
    initialized: true,
    status: pool.waitingCount > 0 ? "saturated" : "healthy",
    totalCount: pool.totalCount,
    waitingCount: pool.waitingCount
  };
}

export async function withPostgresClient<T>(
  callback: (client: PoolClient) => Promise<T>,
  pool = getPostgresPool()
): Promise<T> {
  const client = await pool.connect();

  try {
    return await callback(client);
  } finally {
    client.release();
  }
}

async function runPostgresTransaction<T>(
  beginStatement:
    | "BEGIN"
    | "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
  callback: (client: PoolClient) => Promise<T>,
  pool?: Pool
): Promise<T> {
  const activeTransactionClient = transactionClientStorage.getStore();

  if (activeTransactionClient) {
    return callback(activeTransactionClient);
  }

  return withPostgresClient(async (client) => {
    await client.query(beginStatement);
    let committed = false;

    try {
      const result = await transactionClientStorage.run(client, () => callback(client));
      await client.query("COMMIT");
      committed = true;
      return result;
    } catch (error) {
      if (!committed) {
        await client.query("ROLLBACK");
      }

      throw error;
    }
  }, pool ?? getPostgresPool());
}

export async function withPostgresTransaction<T>(
  callback: (client: PoolClient) => Promise<T>,
  pool?: Pool
): Promise<T> {
  return runPostgresTransaction("BEGIN", callback, pool);
}

export async function withPostgresReadTransaction<T>(
  callback: (client: PoolClient) => Promise<T>,
  pool?: Pool
): Promise<T> {
  return runPostgresTransaction(
    "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
    callback,
    pool
  );
}
