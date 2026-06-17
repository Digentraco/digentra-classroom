import { afterEach, describe, expect, it, vi } from "vitest";
import { createSignedMediaAssetAccess } from "./mediaAssetStorage";
import type { EnterpriseMediaAsset } from "../../src/features/enterprise/enterpriseAiJobs";

const asset: EnterpriseMediaAsset = {
  id: "asset_001",
  tenantId: "tenant_northview",
  storageProvider: "r2",
  storageKey: "ai/fal/request 1/poster.png",
  contentType: "image/png",
  status: "available",
  metadata: {},
  createdAt: "2026-06-17T12:00:00.000Z"
};

describe("enterprise media asset storage", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("issues short-lived R2 signed access without exposing storage secrets", () => {
    vi.stubEnv("ENTERPRISE_MEDIA_STORAGE_ENDPOINT", "https://example-account.r2.cloudflarestorage.com");
    vi.stubEnv("ENTERPRISE_MEDIA_STORAGE_BUCKET", "digentra-media");
    vi.stubEnv("ENTERPRISE_MEDIA_STORAGE_ACCESS_KEY_ID", "ACCESSKEY");
    vi.stubEnv("ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY", "secret-key");

    const access = createSignedMediaAssetAccess({
      asset,
      expiresInSeconds: 120,
      now: new Date("2026-06-17T12:00:00.000Z")
    });
    const url = new URL(access.url);

    expect(access.method).toBe("GET");
    expect(access.expiresAt).toBe("2026-06-17T12:02:00.000Z");
    expect(url.hostname).toBe("example-account.r2.cloudflarestorage.com");
    expect(url.pathname).toBe("/digentra-media/ai/fal/request%201/poster.png");
    expect(url.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("120");
    expect(url.searchParams.get("X-Amz-Credential")).toBe("ACCESSKEY/20260617/auto/s3/aws4_request");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[a-f0-9]{64}$/);
    expect(access.url).not.toContain("secret-key");
  });

  it("requires remote storage configuration before signing", () => {
    expect(() =>
      createSignedMediaAssetAccess({
        asset,
        now: new Date("2026-06-17T12:00:00.000Z")
      })
    ).toThrow("Enterprise media storage is not configured for signed asset access.");
  });
});
