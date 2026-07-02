import { describe, expect, it } from "vitest";
import {
  mediaAssetFromRow,
  mediaAssetOptionalByteSize,
  mediaAssetStatus,
  mediaAssetStorageProvider,
  type WorkerMediaAssetRow
} from "./mediaAssetPrimitives";

function mediaAssetRow(overrides: Partial<WorkerMediaAssetRow> = {}): WorkerMediaAssetRow {
  return {
    byte_size: "2048",
    checksum: "a".repeat(64),
    content_type: "image/png",
    created_at: "2026-06-25T10:00:00.000Z",
    created_by_external_key: "user_teacher_001",
    deleted_at: null,
    generation_job_id: "job_ai_generation_001",
    id: "asset_ai_generation_001",
    metadata: {
      moderation: "cleared",
      workflow: "resource.generate"
    },
    status: "available",
    storage_key: "tenants/tenant_northview/assets/asset_ai_generation_001.png",
    storage_provider: "r2",
    tenant_external_key: "tenant_northview",
    ...overrides
  };
}

describe("Worker media asset primitives", () => {
  it("projects tenant-scoped PostgreSQL media asset rows without leaking secrets", () => {
    const mediaAsset = mediaAssetFromRow(
      mediaAssetRow({
        byte_size: 2048.4,
        checksum: "B".repeat(64),
        storage_provider: "s3"
      }),
      "tenant_northview",
      new Date("2026-06-25T12:00:00.000Z")
    );

    expect(mediaAsset).toEqual({
      byteSize: 2048,
      checksum: "B".repeat(64),
      contentType: "image/png",
      createdAt: "2026-06-25T10:00:00.000Z",
      createdByUserId: "user_teacher_001",
      generationJobId: "job_ai_generation_001",
      id: "asset_ai_generation_001",
      metadata: {
        moderation: "cleared",
        workflow: "resource.generate"
      },
      status: "available",
      storageKey: "tenants/tenant_northview/assets/asset_ai_generation_001.png",
      storageProvider: "s3",
      tenantId: "tenant_northview"
    });
  });

  it("fails closed for tenant, temporal, lifecycle, checksum, secret, and enum corruption", () => {
    const now = new Date("2026-06-25T12:00:00.000Z");

    expect(() =>
      mediaAssetFromRow(
        mediaAssetRow({ tenant_external_key: "tenant_other" }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_media_asset_payload");
    expect(() =>
      mediaAssetFromRow(
        mediaAssetRow({ created_at: "2026-06-25T12:06:00.000Z" }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_media_asset_payload");
    expect(() =>
      mediaAssetFromRow(
        mediaAssetRow({
          deleted_at: "2026-06-25T09:59:00.000Z",
          status: "deleted"
        }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_media_asset_payload");
    expect(() =>
      mediaAssetFromRow(
        mediaAssetRow({
          deleted_at: null,
          status: "deleted"
        }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_media_asset_payload");
    expect(() =>
      mediaAssetFromRow(
        mediaAssetRow({
          deleted_at: "2026-06-25T10:05:00.000Z",
          status: "available"
        }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_media_asset_payload");
    expect(() =>
      mediaAssetFromRow(
        mediaAssetRow({
          checksum: "not-a-checksum"
        }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_media_asset_payload");
    expect(() =>
      mediaAssetFromRow(
        mediaAssetRow({
          metadata: {
            providerApiKey: "sk-nope"
          }
        }),
        "tenant_northview",
        now
      )
    ).toThrow("invalid_ai_media_asset_payload");
    expect(() => mediaAssetStorageProvider("gcs")).toThrow("invalid_ai_media_asset_payload");
    expect(() => mediaAssetStatus("archived")).toThrow("invalid_ai_media_asset_payload");
  });

  it("normalizes byte sizes while rejecting unsafe or negative values", () => {
    expect(mediaAssetOptionalByteSize(null)).toBeUndefined();
    expect(mediaAssetOptionalByteSize("42.4")).toBe(42);
    expect(mediaAssetOptionalByteSize(42.5)).toBe(43);

    expect(() => mediaAssetOptionalByteSize("-1")).toThrow("invalid_ai_media_asset_payload");
    expect(() => mediaAssetOptionalByteSize(Number.MAX_SAFE_INTEGER + 2)).toThrow(
      "invalid_ai_media_asset_payload"
    );
  });
});
