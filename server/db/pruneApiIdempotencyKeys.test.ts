import { describe, expect, it } from "vitest";
import {
  parsePruneApiIdempotencyArgs,
  summarizeStatusCounts
} from "../../scripts/db/pruneApiIdempotencyKeys";

describe("API idempotency key pruning", () => {
  it("defaults to dry-run and requires an explicit tenant scope", () => {
    expect(() => parsePruneApiIdempotencyArgs([], {})).toThrow(
      "Provide --tenant-id or --all-tenants"
    );

    expect(
      parsePruneApiIdempotencyArgs([
        "--tenant-id=tenant_prod",
        "--batch-size=25",
        "--retention-days=14"
      ], {})
    ).toMatchObject({
      allTenants: false,
      apply: false,
      batchSize: 25,
      retentionDays: 14,
      tenantExternalKey: "tenant_prod"
    });
  });

  it("requires apply mode and all-tenants mode to be explicit", () => {
    expect(
      parsePruneApiIdempotencyArgs(["--all-tenants", "--apply"], {})
    ).toMatchObject({
      allTenants: true,
      apply: true
    });
    expect(() =>
      parsePruneApiIdempotencyArgs(["--all-tenants", "--tenant-id=tenant_prod"], {})
    ).toThrow("Use either --tenant-id or --all-tenants");
  });

  it("summarizes deleted rows by terminal status", () => {
    expect(
      summarizeStatusCounts([
        { deleted_count: "3", status: "completed" },
        { deleted_count: "2", status: "failed" }
      ])
    ).toEqual({
      completed: 3,
      failed: 2
    });
  });
});
