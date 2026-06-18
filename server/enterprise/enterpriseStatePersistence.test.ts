import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import {
  cleanupEnterpriseStateReleases,
  enterpriseSnapshotPartitionCoverage,
  inspectEnterpriseStateStorage,
  readEnterpriseStateFromDisk,
  writeEnterpriseStateToDisk
} from "./enterpriseStatePersistence";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function stateFile(overrides: Partial<EnterpriseStateFile> = {}): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot: clone(enterpriseSnapshot),
    updatedAt: "2026-06-15T00:00:00.000Z",
    ...overrides
  };
}

async function createStateFilePath() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "digentra-state-persistence-"));
  return path.join(dir, "enterprise-state.json");
}

async function releaseWriteIds(stateFilePath: string): Promise<string[]> {
  const releaseDir = `${stateFilePath}.parts/releases`;

  try {
    return (await fs.readdir(releaseDir, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }

    throw error;
  }
}

describe("enterprise state persistence", () => {
  it("keeps every enterprise snapshot field covered exactly once by partitions", () => {
    expect(enterpriseSnapshotPartitionCoverage(enterpriseSnapshot)).toMatchObject({
      duplicateFields: [],
      missingFields: [],
      unexpectedFields: []
    });
  });

  it("rejects snapshot fields that would be silently dropped by partitioned writes", async () => {
    const stateFilePath = await createStateFilePath();
    const state = stateFile({
      snapshot: {
        ...clone(enterpriseSnapshot),
        unpartitionedLedger: []
      } as typeof enterpriseSnapshot
    });

    await expect(writeEnterpriseStateToDisk(stateFilePath, state)).rejects.toThrow(
      "unexpected fields: unpartitionedLedger"
    );
  });

  it("rejects partitioned manifests when a required snapshot field is missing", async () => {
    const stateFilePath = await createStateFilePath();
    await writeEnterpriseStateToDisk(stateFilePath, stateFile());

    const manifest = JSON.parse(await fs.readFile(stateFilePath, "utf8")) as {
      parts: { snapshot: Record<string, string> };
    };
    const corePath = path.resolve(path.dirname(stateFilePath), manifest.parts.snapshot.core);
    const core = JSON.parse(await fs.readFile(corePath, "utf8")) as Record<string, unknown>;
    delete core.tenant;
    await fs.writeFile(corePath, JSON.stringify(core, null, 2));

    await expect(readEnterpriseStateFromDisk(stateFilePath)).rejects.toThrow(
      "missing fields: tenant"
    );
  });

  it("backfills additive snapshot partition fields for older partitioned manifests", async () => {
    const stateFilePath = await createStateFilePath();
    await writeEnterpriseStateToDisk(stateFilePath, stateFile());

    const manifest = JSON.parse(await fs.readFile(stateFilePath, "utf8")) as {
      parts: { snapshot: Record<string, string> };
    };
    const learningPath = path.resolve(
      path.dirname(stateFilePath),
      manifest.parts.snapshot.learning
    );
    const learning = JSON.parse(await fs.readFile(learningPath, "utf8")) as Record<
      string,
      unknown
    >;
    delete learning.sessionPolicyExceptionApprovals;
    await fs.writeFile(learningPath, JSON.stringify(learning, null, 2));

    const diskState = await readEnterpriseStateFromDisk(stateFilePath);

    expect(diskState.state.snapshot.sessionPolicyExceptionApprovals).toEqual([]);
  });

  it("identifies full-state and legacy partitioned state as migration candidates", async () => {
    const fullStateFilePath = await createStateFilePath();
    await fs.writeFile(fullStateFilePath, JSON.stringify(stateFile(), null, 2));

    const fullDiskState = await readEnterpriseStateFromDisk(fullStateFilePath);
    expect(fullDiskState.storage).toEqual({
      current: false,
      format: "full"
    });

    const legacyStateFilePath = await createStateFilePath();
    await writeEnterpriseStateToDisk(legacyStateFilePath, stateFile());
    const currentManifest = JSON.parse(await fs.readFile(legacyStateFilePath, "utf8")) as {
      storageVersion?: number;
      writeId?: string;
    };
    delete currentManifest.storageVersion;
    delete currentManifest.writeId;
    await fs.writeFile(legacyStateFilePath, JSON.stringify(currentManifest, null, 2));

    const legacyDiskState = await readEnterpriseStateFromDisk(legacyStateFilePath);
    expect(legacyDiskState.storage).toMatchObject({
      current: false,
      format: "partitioned_legacy"
    });
    expect(legacyDiskState.storage.writeId).toMatch(/^write_/);
  });

  it("keeps previous partition releases readable when a newer write is staged", async () => {
    const stateFilePath = await createStateFilePath();
    const firstState = stateFile({
      snapshot: {
        ...clone(enterpriseSnapshot),
        tenant: {
          ...enterpriseSnapshot.tenant,
          name: "First Release District"
        }
      }
    });
    const secondState = stateFile({
      snapshot: {
        ...clone(enterpriseSnapshot),
        tenant: {
          ...enterpriseSnapshot.tenant,
          name: "Second Release District"
        }
      }
    });

    await writeEnterpriseStateToDisk(stateFilePath, firstState);
    const firstManifestRaw = await fs.readFile(stateFilePath, "utf8");
    const firstManifest = JSON.parse(firstManifestRaw) as {
      parts: { snapshot: Record<string, string> };
      writeId?: string;
    };

    await writeEnterpriseStateToDisk(stateFilePath, secondState);
    const secondManifest = JSON.parse(await fs.readFile(stateFilePath, "utf8")) as {
      parts: { snapshot: Record<string, string> };
      writeId?: string;
    };
    const secondRead = await readEnterpriseStateFromDisk(stateFilePath);

    expect(firstManifest.writeId).toBeTruthy();
    expect(secondManifest.writeId).toBeTruthy();
    expect(firstManifest.writeId).not.toBe(secondManifest.writeId);
    expect(firstManifest.parts.snapshot.core).not.toBe(secondManifest.parts.snapshot.core);
    expect(secondRead.state.snapshot.tenant.name).toBe("Second Release District");

    await fs.writeFile(stateFilePath, firstManifestRaw, "utf8");
    const restoredFirstRead = await readEnterpriseStateFromDisk(stateFilePath);

    expect(restoredFirstRead.state.snapshot.tenant.name).toBe("First Release District");
  });

  it("cleans stale partition releases while preserving the active manifest release", async () => {
    const stateFilePath = await createStateFilePath();

    for (let index = 0; index < 6; index += 1) {
      await writeEnterpriseStateToDisk(
        stateFilePath,
        stateFile({
          snapshot: {
            ...clone(enterpriseSnapshot),
            tenant: {
              ...enterpriseSnapshot.tenant,
              name: `Release ${index}`
            }
          }
        })
      );
    }

    const manifestBeforeCleanup = JSON.parse(await fs.readFile(stateFilePath, "utf8")) as {
      writeId: string;
    };
    expect(await releaseWriteIds(stateFilePath)).toHaveLength(6);

    const cleanup = await cleanupEnterpriseStateReleases(stateFilePath, { retainLatest: 2 });
    const remainingWriteIds = await releaseWriteIds(stateFilePath);
    const diskState = await readEnterpriseStateFromDisk(stateFilePath);

    expect(cleanup.removedWriteIds).toHaveLength(4);
    expect(remainingWriteIds).toHaveLength(2);
    expect(remainingWriteIds).toContain(manifestBeforeCleanup.writeId);
    expect(diskState.state.snapshot.tenant.name).toBe("Release 5");
  });

  it("reports enterprise state storage inspection evidence", async () => {
    const stateFilePath = await createStateFilePath();
    await writeEnterpriseStateToDisk(stateFilePath, stateFile());
    await fs.copyFile(stateFilePath, `${stateFilePath}.bak`);

    const inspection = await inspectEnterpriseStateStorage(stateFilePath);

    expect(inspection).toMatchObject({
      backupExists: true,
      current: true,
      format: "partitioned_v2",
      releaseCount: 1,
      stateFilePath
    });
    expect(inspection.writeId).toMatch(/^write_/);
    expect(inspection.backupWriteId).toBe(inspection.writeId);
  });
});
