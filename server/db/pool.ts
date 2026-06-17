import { Pool, PoolClient } from "pg";
import {
  DatabaseRuntimeConfig,
  loadDatabaseRuntimeConfig
} from "./config";

let postgresPool: Pool | undefined;

export function createPostgresPool(config: DatabaseRuntimeConfig = loadDatabaseRuntimeConfig()) {
  return new Pool({
    application_name: config.applicationName,
    connectionString: config.databaseUrl,
    connectionTimeoutMillis: config.connectionTimeoutMs,
    idleTimeoutMillis: config.idleTimeoutMs,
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

export async function withPostgresTransaction<T>(
  callback: (client: PoolClient) => Promise<T>,
  pool = getPostgresPool()
): Promise<T> {
  return withPostgresClient(async (client) => {
    await client.query("BEGIN");

    try {
      const result = await callback(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  }, pool);
}
