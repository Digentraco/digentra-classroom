import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry
} from "../../src/features/enterprise/types";
import { sealAuditLog } from "./auditIntegrity";
import type { EnterpriseRepositoryError } from "./enterpriseErrors";
import { readEnterpriseStateFromDisk } from "./enterpriseStatePersistence";
import {
  createEnterpriseStateStore,
  type EnterpriseStateFile
} from "./enterpriseStateStore";
import type { EnterpriseRuntimeEnvironment } from "./enterpriseRuntimeBackend";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function createInitialState(): EnterpriseStateFile {
  return {
    schemaVersion: 1,
    updatedAt: "2026-06-14T00:00:00.000Z",
    snapshot: clone(enterpriseSnapshot),
    auditLog: []
  };
}

function normalizeState(state: EnterpriseStateFile): EnterpriseStateFile {
  return {
    ...state,
    auditLog: sealAuditLog(state.auditLog)
  };
}

function createTestStore(
  stateFilePath: string,
  environment?: EnterpriseRuntimeEnvironment
) {
  return createEnterpriseStateStore({
    createInitialState,
    environment,
    normalizeLoadedState: normalizeState,
    normalizeUpdatedState: normalizeState,
    stateFilePath
  });
}

function createAuditEntry(index: number, action: AuditAction): AuditLogEntry {
  return {
    id: `audit_unit_${index}`,
    tenantId: enterpriseSnapshot.tenant.id,
    requestId: `unit_concurrent_${index}`,
    actorId: "user_001",
    actorName: "Unit Test Admin",
    actorRoles: ["owner"],
    action,
    entityType: "report_export",
    entityId: `report_unit_${index}`,
    createdAt: `2026-06-14T00:00:${String(index).padStart(2, "0")}.000Z`,
    metadata: {
      reportType: "usage_summary"
    }
  };
}

async function createStateFilePath() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "digentra-state-store-"));
  return path.join(dir, "enterprise-state.json");
}

describe("enterprise state store", () => {
  it("fails closed before using file-backed state as production authority", async () => {
    const stateFilePath = await createStateFilePath();
    const store = createTestStore(stateFilePath, {
      APP_ENV: "production",
      ENTERPRISE_STATE_BACKEND: "file"
    });

    await expect(store.loadState()).rejects.toThrow(
      "ENTERPRISE_STATE_BACKEND must be \"postgres\""
    );
    await expect(store.updateState((state) => state)).rejects.toThrow(
      "ENTERPRISE_STATE_BACKEND must be \"postgres\""
    );
  });

  it("allows only local state reads as a seed/import bridge under PostgreSQL production authority", async () => {
    const stateFilePath = await createStateFilePath();
    await fs.writeFile(stateFilePath, JSON.stringify(createInitialState(), null, 2));
    const store = createTestStore(stateFilePath, {
      APP_ENV: "production",
      ENTERPRISE_STATE_BACKEND: "postgres"
    });

    const loadedState = await store.loadState();

    expect(loadedState.snapshot.tenant.id).toBe(enterpriseSnapshot.tenant.id);
    await expect(
      store.updateState((state) => ({
        ...state,
        auditLog: [createAuditEntry(30, "report.export.requested"), ...state.auditLog]
      }))
    ).rejects.toThrow("File-backed enterprise mutations are disabled");
  });

  it("fails closed instead of bootstrapping missing file state in enterprise production", async () => {
    const stateFilePath = await createStateFilePath();
    const store = createTestStore(stateFilePath, {
      APP_ENV: "production",
      ENTERPRISE_STATE_BACKEND: "postgres"
    });

    await expect(store.loadState()).rejects.toThrow(
      "Automatic file-backed enterprise state bootstrap/recovery is disabled"
    );
  });

  it("recovers from a backup when the primary state JSON is corrupt", async () => {
    const stateFilePath = await createStateFilePath();
    const store = createTestStore(stateFilePath);

    await store.loadState();
    await store.updateState((state) => ({
      ...state,
      auditLog: [
        createAuditEntry(1, "report.export.requested"),
        ...state.auditLog
      ]
    }));
    await fs.writeFile(stateFilePath, "{ broken enterprise state", "utf8");

    const recoveredState = await createTestStore(stateFilePath).loadState();

    expect(recoveredState.schemaVersion).toBe(1);
    expect(recoveredState.snapshot.tenant.id).toBe(enterpriseSnapshot.tenant.id);
    expect(Array.isArray(recoveredState.auditLog)).toBe(true);
    expect(recoveredState.auditLog).toHaveLength(1);
    expect(recoveredState.auditLog[0]?.action).toBe("report.export.requested");
  });

  it("fails closed instead of restoring backup state automatically in enterprise production", async () => {
    const stateFilePath = await createStateFilePath();
    const localStore = createTestStore(stateFilePath);

    await localStore.loadState();
    await localStore.updateState((state) => ({
      ...state,
      auditLog: [
        createAuditEntry(31, "report.export.requested"),
        ...state.auditLog
      ]
    }));
    await fs.writeFile(stateFilePath, "{ broken enterprise state", "utf8");

    const productionStore = createTestStore(stateFilePath, {
      APP_ENV: "production",
      ENTERPRISE_STATE_BACKEND: "postgres"
    });

    await expect(productionStore.loadState()).rejects.toThrow(
      "Automatic file-backed enterprise state bootstrap/recovery is disabled"
    );
  });

  it("persists state as a manifest with snapshot and audit log partitions", async () => {
    const stateFilePath = await createStateFilePath();
    const store = createTestStore(stateFilePath);

    await store.updateState((state) => ({
      ...state,
      auditLog: [
        createAuditEntry(3, "report.export.completed"),
        ...state.auditLog
      ]
    }));

    const manifest = JSON.parse(await fs.readFile(stateFilePath, "utf8")) as {
      storage?: string;
      storageVersion?: number;
      parts?: {
        auditLog?: string;
        snapshot?: Record<string, string>;
      };
    };
    const diskState = await readEnterpriseStateFromDisk(stateFilePath);

    expect(manifest.storage).toBe("partitioned");
    expect(manifest.storageVersion).toBe(2);
    expect(manifest.parts?.snapshot?.core).toMatch(
      new RegExp(`${path.basename(stateFilePath)}\\.parts/releases/write_.+/snapshot/core\\.json`)
    );
    expect(manifest.parts?.snapshot?.governance).toMatch(
      new RegExp(
        `${path.basename(stateFilePath)}\\.parts/releases/write_.+/snapshot/governance\\.json`
      )
    );
    expect(manifest.parts?.auditLog).toMatch(
      new RegExp(`${path.basename(stateFilePath)}\\.parts/releases/write_.+/audit-log\\.json`)
    );
    await expect(
      fs.access(path.resolve(path.dirname(stateFilePath), manifest.parts?.snapshot?.core ?? ""))
    ).resolves.toBeUndefined();
    await expect(
      fs.access(path.resolve(path.dirname(stateFilePath), manifest.parts?.snapshot?.governance ?? ""))
    ).resolves.toBeUndefined();
    await expect(
      fs.access(path.resolve(path.dirname(stateFilePath), manifest.parts?.auditLog ?? ""))
    ).resolves.toBeUndefined();
    expect(diskState.state.auditLog).toHaveLength(1);
    expect(diskState.state.snapshot.tenant.id).toBe(enterpriseSnapshot.tenant.id);
    expect(diskState.state.snapshot.policyViolations).toEqual(enterpriseSnapshot.policyViolations);
  });

  it("migrates legacy full-state JSON to the current partitioned release manifest on load", async () => {
    const stateFilePath = await createStateFilePath();
    await fs.writeFile(stateFilePath, JSON.stringify(createInitialState(), null, 2));

    const loadedState = await createTestStore(stateFilePath).loadState();
    const manifest = JSON.parse(await fs.readFile(stateFilePath, "utf8")) as {
      storage?: string;
      storageVersion?: number;
      writeId?: string;
    };

    expect(loadedState.snapshot.tenant.id).toBe(enterpriseSnapshot.tenant.id);
    expect(manifest).toMatchObject({
      storage: "partitioned",
      storageVersion: 2
    });
    expect(manifest.writeId).toMatch(/^write_/);
  });

  it("migrates legacy partitioned manifests to the current release manifest on load", async () => {
    const stateFilePath = await createStateFilePath();
    const store = createTestStore(stateFilePath);

    await store.updateState((state) => ({
      ...state,
      auditLog: [createAuditEntry(4, "report.export.completed"), ...state.auditLog]
    }));

    const legacyManifest = JSON.parse(await fs.readFile(stateFilePath, "utf8")) as {
      storageVersion?: number;
      writeId?: string;
    };
    delete legacyManifest.storageVersion;
    delete legacyManifest.writeId;
    await fs.writeFile(stateFilePath, JSON.stringify(legacyManifest, null, 2));

    const loadedState = await createTestStore(stateFilePath).loadState();
    const migratedManifest = JSON.parse(await fs.readFile(stateFilePath, "utf8")) as {
      storageVersion?: number;
      writeId?: string;
    };

    expect(loadedState.auditLog).toHaveLength(1);
    expect(migratedManifest.storageVersion).toBe(2);
    expect(migratedManifest.writeId).toMatch(/^write_/);
  });

  it("does not mask a tampered sealed audit log with backup recovery", async () => {
    const stateFilePath = await createStateFilePath();
    const store = createTestStore(stateFilePath);

    await store.updateState((state) => ({
      ...state,
      auditLog: [
        createAuditEntry(2, "report.export.completed"),
        ...state.auditLog
      ]
    }));

    const manifest = JSON.parse(await fs.readFile(stateFilePath, "utf8")) as {
      parts: { auditLog: string };
    };
    const auditLogPath = path.resolve(path.dirname(stateFilePath), manifest.parts.auditLog);
    const tamperedAuditLog = JSON.parse(
      await fs.readFile(auditLogPath, "utf8")
    ) as AuditLogEntry[];
    tamperedAuditLog[0] = {
      ...tamperedAuditLog[0],
      actorName: "Tampered Actor"
    };
    await fs.writeFile(auditLogPath, JSON.stringify(tamperedAuditLog, null, 2));

    await expect(createTestStore(stateFilePath).loadState()).rejects.toMatchObject({
      status: 500
    } satisfies Partial<EnterpriseRepositoryError>);
  });

  it("preserves concurrent writes from separate store instances", async () => {
    const stateFilePath = await createStateFilePath();
    const firstStore = createTestStore(stateFilePath);
    const secondStore = createTestStore(stateFilePath);

    await firstStore.loadState();
    await Promise.all(
      Array.from({ length: 6 }, (_, index) => {
        const store = index % 2 === 0 ? firstStore : secondStore;

        return store.updateState((state) => ({
          ...state,
          auditLog: [
            createAuditEntry(index + 10, "report.export.completed"),
            ...state.auditLog
          ]
        }));
      })
    );

    const finalState = await createTestStore(stateFilePath).loadState();
    const completedEntries = finalState.auditLog.filter(
      (entry) =>
        entry.action === "report.export.completed" &&
        entry.requestId?.startsWith("unit_concurrent_")
    );

    expect(completedEntries).toHaveLength(6);
  });
});
