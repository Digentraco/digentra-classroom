import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolvePromotionEvidencePath } from "../../scripts/verify/enterprise-database-promotion-evidence-contract.mjs";

const rootDir = process.cwd();

describe("database promotion evidence path guard", () => {
  it("accepts JSON evidence artifacts under the workspace work directory", () => {
    const relative = resolvePromotionEvidencePath(
      "work/enterprise-database-readiness-report.json"
    );
    const absolute = resolvePromotionEvidencePath(
      path.join(rootDir, "work", "database-backups", "backup.manifest.json")
    );

    expect(relative).toEqual({
      path: path.join(rootDir, "work", "enterprise-database-readiness-report.json"),
      relativePath: "work/enterprise-database-readiness-report.json"
    });
    expect(absolute).toEqual({
      path: path.join(rootDir, "work", "database-backups", "backup.manifest.json"),
      relativePath: "work/database-backups/backup.manifest.json"
    });
  });

  it("rejects promotion evidence paths outside work", () => {
    const outside = resolvePromotionEvidencePath("/Users/operator/private/prod.manifest.json");
    const traversal = resolvePromotionEvidencePath("../work/evil.manifest.json");
    const sourceTree = resolvePromotionEvidencePath("docs/enterprise-postgres-foundation.md");

    expect(outside.error).toBe("Promotion evidence path must stay under work/.");
    expect(traversal.error).toBe("Promotion evidence path must stay under work/.");
    expect(sourceTree.error).toBe("Promotion evidence path must stay under work/.");
  });

  it("rejects non-local or non-JSON promotion evidence paths", () => {
    const remote = resolvePromotionEvidencePath("https://example.com/evidence.json");
    const nonJson = resolvePromotionEvidencePath("work/database-backups/latest.dump");

    expect(remote).toEqual({
      error: "Promotion evidence path must be a local JSON artifact."
    });
    expect(nonJson).toEqual({
      error: "Promotion evidence path must be a JSON artifact.",
      path: path.join(rootDir, "work", "database-backups", "latest.dump")
    });
  });
});
