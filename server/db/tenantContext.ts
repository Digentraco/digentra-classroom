import { Pool } from "pg";
import { getPostgresPool, withPostgresTransaction } from "./pool";

function assertTenantId(tenantId: string): void {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenantId)) {
    throw new Error("PostgreSQL tenant context requires a UUID tenant id.");
  }
}

export async function withTenantTransaction<T>(
  tenantId: string,
  callback: Parameters<typeof withPostgresTransaction<T>>[0],
  pool: Pool = getPostgresPool()
): Promise<T> {
  assertTenantId(tenantId);

  return withPostgresTransaction(async (client) => {
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    return callback(client);
  }, pool);
}
