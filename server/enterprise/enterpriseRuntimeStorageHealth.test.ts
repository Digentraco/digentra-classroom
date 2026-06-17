import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type { EnterpriseSnapshot } from "../../src/features/enterprise/types";
import { snapshotWithRuntimeStorageServiceHealth } from "./enterpriseRuntimeStorageHealth";

const tempDirs: string[] = [];

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

async function createTempDir(): Promise<string> {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "digentra-runtime-storage-"));
  tempDirs.push(tempDir);
  return tempDir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((tempDir) => fs.rm(tempDir, { force: true, recursive: true })));
});

describe("enterprise runtime storage health", () => {
  it("adds degraded storage health evidence when runtime state is still full JSON", async () => {
    const snapshot: EnterpriseSnapshot = {
      ...clone(enterpriseSnapshot),
      serviceHealthChecks: []
    };
    const tempDir = await createTempDir();
    const stateFilePath = path.join(tempDir, "enterprise-state.json");

    await fs.writeFile(
      stateFilePath,
      JSON.stringify({
        auditLog: [],
        schemaVersion: 1,
        snapshot,
        updatedAt: "2026-06-14T00:00:00.000Z"
      })
    );

    const enrichedSnapshot = await snapshotWithRuntimeStorageServiceHealth(snapshot, stateFilePath);
    const storageCheck = enrichedSnapshot.serviceHealthChecks.find((check) => check.id === "svc_storage");

    expect(storageCheck).toMatchObject({
      action:
        "Migrate enterprise state storage to the current partitioned release format and confirm backups.",
      category: "storage",
      status: "degraded"
    });
    expect(storageCheck?.evidence).toContain("State storage format: full.");
  });

  it("adds inspection-failure evidence when runtime state cannot be read", async () => {
    const snapshot: EnterpriseSnapshot = {
      ...clone(enterpriseSnapshot),
      serviceHealthChecks: []
    };
    const stateFilePath = path.join(os.tmpdir(), `missing-enterprise-state-${Date.now()}.json`);

    const enrichedSnapshot = await snapshotWithRuntimeStorageServiceHealth(snapshot, stateFilePath);
    const storageCheck = enrichedSnapshot.serviceHealthChecks.find((check) => check.id === "svc_storage");

    expect(storageCheck).toMatchObject({
      action: "Inspect enterprise state storage before continuing rollout.",
      category: "storage",
      status: "degraded"
    });
    expect(storageCheck?.evidence[0]).toBe("State storage inspection failed.");
  });
});
