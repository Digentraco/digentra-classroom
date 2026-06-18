import { createHash } from "node:crypto";

function uuidFromHex(hex) {
  const normalized = hex.slice(0, 32).padEnd(32, "0").split("");

  normalized[12] = "5";
  normalized[16] = ((parseInt(normalized[16], 16) & 0x3) | 0x8).toString(16);

  const value = normalized.join("");

  return [
    value.slice(0, 8),
    value.slice(8, 12),
    value.slice(12, 16),
    value.slice(16, 20),
    value.slice(20, 32)
  ].join("-");
}

export function legacyTenantId(externalKey) {
  const hash = createHash("sha256")
    .update(`digentra-classroom:enterprise_tenant:${externalKey || "missing"}`)
    .digest("hex");

  return uuidFromHex(hash);
}

export async function readTenantWithRlsContext(client, externalKey) {
  const tenantId = legacyTenantId(externalKey);

  await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);

  const result = await client.query(
    `
      SELECT id, external_key
      FROM enterprise_tenants
      WHERE id = $1
        AND external_key = $2
        AND deleted_at IS NULL
      LIMIT 1
    `,
    [tenantId, externalKey]
  );

  return result.rows[0];
}
