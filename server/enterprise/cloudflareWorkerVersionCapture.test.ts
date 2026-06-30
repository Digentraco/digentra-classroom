import { describe, expect, it } from "vitest";
import { resolveUploadedWorkerVersionId } from "../../scripts/deploy/resolve-cloudflare-worker-version-id.mjs";

describe("Cloudflare Worker version capture", () => {
  it("resolves the single new Worker version id from before and after Wrangler lists", () => {
    const before = {
      versions: [
        {
          created_on: "2026-06-20T10:00:00.000Z",
          id: "00000000-0000-4000-8000-000000000001"
        }
      ]
    };
    const after = {
      versions: [
        {
          created_on: "2026-06-20T10:01:00.000Z",
          id: "00000000-0000-4000-8000-000000000002"
        },
        {
          created_on: "2026-06-20T10:00:00.000Z",
          id: "00000000-0000-4000-8000-000000000001"
        }
      ]
    };

    expect(resolveUploadedWorkerVersionId(before, after)).toBe(
      "00000000-0000-4000-8000-000000000002"
    );
  });

  it("fails closed when Wrangler output does not prove exactly one uploaded version", () => {
    const before = { versions: [] };

    expect(() => resolveUploadedWorkerVersionId(before, { versions: [] })).toThrow(
      "Expected exactly one new Cloudflare Worker version after upload, found 0."
    );
    expect(() =>
      resolveUploadedWorkerVersionId(before, {
        versions: [
          { id: "00000000-0000-4000-8000-000000000002" },
          { id: "00000000-0000-4000-8000-000000000003" }
        ]
      })
    ).toThrow("Expected exactly one new Cloudflare Worker version after upload, found 2.");
  });
});
