import { describe, expect, it } from "vitest";
import {
  amzTimestamp,
  canonicalQueryString,
  createWorkerSignedMediaAssetAccess,
  encodedPathSegments,
  mediaAssetAccessExpiresAt,
  type WorkerMediaAssetForAccess,
  type WorkerMediaStorageErrorFactory
} from "./mediaAssetAccess";

const createMediaStorageError: WorkerMediaStorageErrorFactory = (status, code) =>
  new Error(`${status}:${code}`);

const remoteAsset: WorkerMediaAssetForAccess = {
  storageKey: "tenant northview/ai/job_001/image final.png",
  storageProvider: "r2"
};

describe("Worker media asset access primitives", () => {
  it("builds deterministic expiry timestamps and canonical path/query encodings", () => {
    const now = new Date("2026-06-25T09:10:00.000Z");

    expect(mediaAssetAccessExpiresAt(now, 120)).toBe("2026-06-25T09:12:00.000Z");
    expect(amzTimestamp(now)).toEqual({
      dateScope: "20260625",
      timestamp: "20260625T091000Z"
    });
    expect(encodedPathSegments("digentra media", "/tenant/asset's.png")).toBe(
      "/digentra%20media/tenant/asset%27s.png"
    );
    expect(
      canonicalQueryString([
        ["z", "space value"],
        ["a", "two"],
        ["a", "one"]
      ])
    ).toBe("a=one&a=two&z=space%20value");
  });

  it("creates R2-compatible SigV4 signed media access without leaking secrets", async () => {
    const access = await createWorkerSignedMediaAssetAccess({
      asset: remoteAsset,
      createError: createMediaStorageError,
      env: {
        CLOUDFLARE_ACCOUNT_ID: "account123",
        ENTERPRISE_MEDIA_STORAGE_ACCESS_KEY_ID: "R2_ACCESS_KEY",
        ENTERPRISE_MEDIA_STORAGE_BUCKET: "digentra-media",
        ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY: "super-secret-r2-key"
      },
      expiresInSeconds: 120,
      now: new Date("2026-06-25T09:10:00.000Z")
    });
    const url = new URL(access.url);

    expect(access).toMatchObject({
      expiresAt: "2026-06-25T09:12:00.000Z",
      method: "GET",
      storageKey: remoteAsset.storageKey,
      storageProvider: "r2"
    });
    expect(url.origin).toBe("https://account123.r2.cloudflarestorage.com");
    expect(url.pathname).toBe("/digentra-media/tenant%20northview/ai/job_001/image%20final.png");
    expect(url.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256");
    expect(url.searchParams.get("X-Amz-Content-Sha256")).toBe("UNSIGNED-PAYLOAD");
    expect(url.searchParams.get("X-Amz-Credential")).toBe(
      "R2_ACCESS_KEY/20260625/auto/s3/aws4_request"
    );
    expect(url.searchParams.get("X-Amz-Expires")).toBe("120");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(access)).not.toContain("super-secret-r2-key");
  });

  it("creates local media access while enforcing HTTPS in production", async () => {
    await expect(
      createWorkerSignedMediaAssetAccess({
        asset: {
          storageKey: "tenant/asset.png",
          storageProvider: "local"
        },
        createError: createMediaStorageError,
        env: {
          APP_ENV: "development",
          ENTERPRISE_MEDIA_LOCAL_BASE_URL: "http://localhost:8787/media"
        },
        now: new Date("2026-06-25T09:10:00.000Z")
      })
    ).resolves.toMatchObject({
      expiresAt: "2026-06-25T09:15:00.000Z",
      storageKey: "tenant/asset.png",
      storageProvider: "local",
      url: "http://localhost:8787/media/tenant/asset.png"
    });

    await expect(
      createWorkerSignedMediaAssetAccess({
        asset: {
          storageKey: "tenant/asset.png",
          storageProvider: "local"
        },
        createError: createMediaStorageError,
        env: {
          APP_ENV: "production",
          ENTERPRISE_MEDIA_LOCAL_BASE_URL: "http://localhost:8787/media"
        },
        now: new Date("2026-06-25T09:10:00.000Z")
      })
    ).rejects.toThrow("409:ai_media_asset_local_base_url_invalid");
  });

  it("fails closed when remote media storage is incomplete or non-HTTPS", async () => {
    await expect(
      createWorkerSignedMediaAssetAccess({
        asset: remoteAsset,
        createError: createMediaStorageError,
        env: {
          ENTERPRISE_MEDIA_STORAGE_ACCESS_KEY_ID: "R2_ACCESS_KEY"
        },
        now: new Date("2026-06-25T09:10:00.000Z")
      })
    ).rejects.toThrow("409:ai_media_asset_storage_not_configured");

    await expect(
      createWorkerSignedMediaAssetAccess({
        asset: remoteAsset,
        createError: createMediaStorageError,
        env: {
          ENTERPRISE_MEDIA_STORAGE_ACCESS_KEY_ID: "R2_ACCESS_KEY",
          ENTERPRISE_MEDIA_STORAGE_BUCKET: "digentra-media",
          ENTERPRISE_MEDIA_STORAGE_ENDPOINT: "http://media-storage.example",
          ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY: "super-secret-r2-key"
        },
        now: new Date("2026-06-25T09:10:00.000Z")
      })
    ).rejects.toThrow("409:ai_media_asset_storage_endpoint_invalid");
  });
});
