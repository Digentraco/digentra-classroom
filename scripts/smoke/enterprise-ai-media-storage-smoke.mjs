import { createHash } from "crypto";
import { Client } from "pg";
import {
  assert,
  printSmokeResult,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";
import { postgresClientConfig } from "./postgres-client-config.mjs";
import { readTenantWithRlsContext } from "./postgres-tenant-context.mjs";

const quarantineReason = "Smoke quarantine before moderation review.";
const deleteReason = "Smoke delete after retention policy evaluation.";

function sha256(value) {
  return createHash("sha256").update(String(value)).digest("hex");
}

function hasPostgresMediaStorageConfig() {
  return process.env.ENTERPRISE_STATE_BACKEND === "postgres" && Boolean(process.env.DATABASE_URL);
}

async function withClient(work) {
  const client = new Client(postgresClientConfig());
  await client.connect();

  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

async function seedMediaAsset() {
  return withClient(async (client) => {
    await client.query("BEGIN");

    try {
      const tenant = await readTenantWithRlsContext(client, "tenant_northview");
      const tenantId = tenant?.id;
      assert(tenantId, "Tenant tenant_northview was not found in PostgreSQL.");

      const user = await client.query(
        "SELECT id FROM enterprise_users WHERE tenant_id = $1 AND external_key = $2 LIMIT 1",
        [tenantId, "user_001"]
      );
      const userId = user.rows[0]?.id;
      assert(userId, "User user_001 was not found in PostgreSQL.");

      const marker = `ai_media_storage_${Date.now()}`;
      const inserted = await client.query(
        `
          INSERT INTO enterprise_media_assets (
            tenant_id, created_by_user_id, storage_provider, storage_key,
            content_type, byte_size, checksum, status, metadata
          )
          VALUES ($1, $2, 'r2', $3, 'image/png', 4096, $4, 'available', $5)
          RETURNING id, storage_key
        `,
        [
          tenantId,
          userId,
          `ai/storage-smoke/${marker}.png`,
          sha256(marker),
          {
            marker,
            smoke: "enterprise-ai-media-storage"
          }
        ]
      );
      await client.query("COMMIT");

      return {
        id: inserted.rows[0].id,
        marker,
        storageKey: inserted.rows[0].storage_key,
        tenantId
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    }
  });
}

async function readLifecycleOutbox({ assetId, tenantId }) {
  return withClient(async (client) => {
    await client.query("BEGIN");

    try {
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
      const result = await client.query(
        `
          SELECT event_type
          FROM enterprise_outbox_events
          WHERE tenant_id = $1
            AND aggregate_type = 'media_asset'
            AND aggregate_id = $2
          ORDER BY created_at ASC
        `,
        [tenantId, assetId]
      );
      await client.query("COMMIT");

      return result.rows.map((row) => row.event_type);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    }
  });
}

async function main() {
  if (!hasPostgresMediaStorageConfig()) {
    printSmokeResult({
      aiMediaStorage: "skipped_without_postgres_env"
    });
    return;
  }

  const api = await startEnterpriseApi({
    env: {
      DATABASE_SSL: process.env.DATABASE_SSL ?? "false",
      DATABASE_URL: process.env.DATABASE_URL,
      ENTERPRISE_MEDIA_STORAGE_ACCESS_KEY_ID: "SMOKEACCESSKEY",
      ENTERPRISE_MEDIA_STORAGE_BUCKET: "digentra-smoke",
      ENTERPRISE_MEDIA_STORAGE_ENDPOINT: "https://example-account.r2.cloudflarestorage.com",
      ENTERPRISE_MEDIA_STORAGE_REGION: "auto",
      ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY: "smoke-secret-key-that-never-leaves-server",
      ENTERPRISE_STATE_BACKEND: "postgres"
    },
    label: "enterprise-ai-media-storage-smoke"
  });

  try {
    const seeded = await seedMediaAsset();

    const access = await request(
      api.baseUrl,
      `/api/enterprise/ai/media-assets/${encodeURIComponent(seeded.id)}/access?expiresInSeconds=120`,
      {
        requestPrefix: "ai_media_storage_smoke"
      }
    );
    assert(access.status === 200, `Signed media access expected 200, got ${access.status}.`);
    const signedUrl = new URL(access.payload.access?.url);
    assert(
      signedUrl.hostname === "example-account.r2.cloudflarestorage.com",
      "Signed media URL did not use the configured R2 endpoint."
    );
    assert(
      signedUrl.pathname === `/digentra-smoke/${seeded.storageKey}`,
      "Signed media URL did not preserve the configured bucket and storage key."
    );
    assert(
      signedUrl.searchParams.get("X-Amz-Algorithm") === "AWS4-HMAC-SHA256",
      "Signed media URL did not use SigV4."
    );
    assert(
      signedUrl.searchParams.get("X-Amz-Expires") === "120",
      "Signed media URL did not preserve the requested short expiry."
    );
    assert(
      signedUrl.searchParams.get("X-Amz-Signature")?.match(/^[a-f0-9]{64}$/),
      "Signed media URL did not include a valid signature shape."
    );
    assert(
      !access.payload.access.url.includes("smoke-secret-key"),
      "Signed media URL leaked the storage secret."
    );

    const quarantine = await request(
      api.baseUrl,
      `/api/enterprise/ai/media-assets/${encodeURIComponent(seeded.id)}/quarantine`,
      {
        method: "POST",
        body: {
          reason: quarantineReason
        },
        requestPrefix: "ai_media_storage_smoke"
      }
    );
    assert(quarantine.status === 200, `Media quarantine expected 200, got ${quarantine.status}.`);
    assert(quarantine.payload.mediaAsset?.status === "quarantined", "Media asset was not quarantined.");
    assert(
      quarantine.payload.mediaAsset?.metadata?.lifecycle?.reason === quarantineReason,
      "Media quarantine reason was not written to metadata."
    );

    const blockedAccess = await request(
      api.baseUrl,
      `/api/enterprise/ai/media-assets/${encodeURIComponent(seeded.id)}/access?expiresInSeconds=120`,
      {
        requestPrefix: "ai_media_storage_smoke"
      }
    );
    assert(blockedAccess.status === 409, `Quarantined media access expected 409, got ${blockedAccess.status}.`);

    const deleted = await request(
      api.baseUrl,
      `/api/enterprise/ai/media-assets/${encodeURIComponent(seeded.id)}`,
      {
        method: "DELETE",
        body: {
          reason: deleteReason
        },
        requestPrefix: "ai_media_storage_smoke"
      }
    );
    assert(deleted.status === 200, `Media delete expected 200, got ${deleted.status}.`);
    assert(deleted.payload.mediaAsset?.status === "deleted", "Media asset was not marked deleted.");
    assert(deleted.payload.mediaAsset?.deletedAt, "Media asset delete timestamp was not returned.");

    const events = await readLifecycleOutbox({
      assetId: seeded.id,
      tenantId: seeded.tenantId
    });
    assert(events.includes("ai.media_asset.quarantined"), "Media quarantine outbox event was not enqueued.");
    assert(events.includes("ai.media_asset.deleted"), "Media delete outbox event was not enqueued.");

    printSmokeResult({
      aiMediaStorage: "verified",
      mediaAssetId: seeded.id,
      outboxEvents: events,
      storageKey: seeded.storageKey
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
