import { promises as fs } from "fs";
import { AuditIntegrityError } from "./auditIntegrity";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import {
  cleanupEnterpriseStateReleases,
  readEnterpriseStateFromDisk,
  readEnterpriseStateFromRaw,
  writeEnterpriseStateToDisk
} from "./enterpriseStatePersistence";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  createStateFileBackup,
  readStateFileBackup
} from "./stateFileBackup";
import { withFileLock } from "./stateFileLock";
import {
  isEnterpriseProductionRuntime,
  resolveEnterpriseStateBackend,
  type EnterpriseRuntimeEnvironment
} from "./enterpriseRuntimeBackend";

export type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface EnterpriseStateStore {
  loadState(options?: { bypassCache?: boolean }): Promise<EnterpriseStateFile>;
  updateState(
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ): Promise<EnterpriseStateFile>;
}

interface EnterpriseStateStoreOptions {
  createInitialState: () => EnterpriseStateFile;
  environment?: EnterpriseRuntimeEnvironment;
  normalizeLoadedState: (state: EnterpriseStateFile) => EnterpriseStateFile;
  normalizeUpdatedState?: (state: EnterpriseStateFile) => EnterpriseStateFile;
  sanitizeState?: (state: EnterpriseStateFile) => EnterpriseStateFile;
  stateFilePath: string;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function asReadError(error: unknown): EnterpriseRepositoryError {
  if (error instanceof EnterpriseRepositoryError) {
    return error;
  }

  if (error instanceof AuditIntegrityError) {
    return new EnterpriseRepositoryError(500, error.message);
  }

  return new EnterpriseRepositoryError(
    500,
    error instanceof Error ? error.message : "Could not read enterprise state."
  );
}

export function createEnterpriseStateStore({
  createInitialState,
  environment = process.env,
  normalizeLoadedState,
  normalizeUpdatedState = normalizeLoadedState,
  sanitizeState,
  stateFilePath
}: EnterpriseStateStoreOptions): EnterpriseStateStore {
  let stateCache: EnterpriseStateFile | null = null;
  let stateCacheMtimeMs: number | null = null;
  let stateMutationQueue: Promise<unknown> = Promise.resolve();

  function assertFileStateBackendAllowed(): void {
    resolveEnterpriseStateBackend(undefined, environment);
  }

  function assertFileStateMutationAllowed(): void {
    const backend = resolveEnterpriseStateBackend(undefined, environment);

    if (backend === "postgres" && isEnterpriseProductionRuntime(environment)) {
      throw new EnterpriseRepositoryError(
        503,
        "File-backed enterprise mutations are disabled when PostgreSQL is the production authority. Use PostgreSQL-authoritative write paths or an explicit import pipeline."
      );
    }
  }

  function isAutomaticFileStateRecoveryAllowed(): boolean {
    return !isEnterpriseProductionRuntime(environment);
  }

  function fileStateRecoveryDisabledError(error: unknown): EnterpriseRepositoryError {
    return new EnterpriseRepositoryError(
      503,
      `Automatic file-backed enterprise state bootstrap/recovery is disabled in enterprise production. Use PostgreSQL authority, an explicit import pipeline, or a reviewed restore workflow. Read failure: ${
        error instanceof Error ? error.message : "unknown read failure"
      }`
    );
  }

  async function persistStateUnlocked(
    state: EnterpriseStateFile,
    options: { createBackup?: boolean } = {}
  ): Promise<void> {
    if (options.createBackup !== false) {
      await createStateFileBackup(stateFilePath);
      await cleanupEnterpriseStateReleases(stateFilePath);
    }

    const nextState = {
      ...normalizeLoadedState(state),
      updatedAt: new Date().toISOString()
    };
    stateCacheMtimeMs = await writeEnterpriseStateToDisk(stateFilePath, nextState);
    if (options.createBackup !== false) {
      await createStateFileBackup(stateFilePath);
    }
    stateCache = clone(nextState);
  }

  async function persistState(state: EnterpriseStateFile): Promise<void> {
    await withFileLock(stateFilePath, () => persistStateUnlocked(state));
  }

  async function recoverStateFromBackup(
    originalError: unknown
  ): Promise<EnterpriseStateFile | undefined> {
    const backupRaw = await readStateFileBackup(stateFilePath);

    if (!backupRaw) {
      return undefined;
    }

    try {
      const recoveredState = normalizeLoadedState(
        await readEnterpriseStateFromRaw(backupRaw, stateFilePath)
      );
      await persistStateUnlocked(recoveredState, { createBackup: false });
      return clone(stateCache ?? recoveredState);
    } catch (backupError) {
      throw new EnterpriseRepositoryError(
        500,
        `Could not recover enterprise state from backup after read failure: ${
          originalError instanceof Error ? originalError.message : "unknown read failure"
        }. Backup failure: ${
          backupError instanceof Error ? backupError.message : "unknown backup failure"
        }`
      );
    }
  }

  async function loadState(
    options: { bypassCache?: boolean } = {}
  ): Promise<EnterpriseStateFile> {
    assertFileStateBackendAllowed();

    if (stateCache && !options.bypassCache) {
      try {
        const stat = await fs.stat(stateFilePath);

        if (stateCacheMtimeMs === stat.mtimeMs) {
          return clone(stateCache);
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
      }
    }

    try {
      const {
        mtimeMs,
        state: parsed,
        storage
      } = await readEnterpriseStateFromDisk(stateFilePath);
      const normalizedState = normalizeLoadedState(parsed);

      if (
        !storage.current ||
        JSON.stringify(normalizedState.auditLog) !== JSON.stringify(parsed.auditLog)
      ) {
        await persistState(normalizedState);
        return clone(stateCache ?? normalizedState);
      }

      stateCache = normalizedState;
      stateCacheMtimeMs = mtimeMs;
      return clone(normalizedState);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        if (!isAutomaticFileStateRecoveryAllowed()) {
          throw fileStateRecoveryDisabledError(error);
        }

        const initialState = createInitialState();
        await persistState(initialState);
        return clone(initialState);
      }

      if (error instanceof EnterpriseRepositoryError || error instanceof AuditIntegrityError) {
        throw asReadError(error);
      }

      if (!isAutomaticFileStateRecoveryAllowed()) {
        throw fileStateRecoveryDisabledError(error);
      }

      const recoveredState = await recoverStateFromBackup(error);

      if (recoveredState) {
        return recoveredState;
      }

      throw asReadError(error);
    }
  }

  async function updateState(
    mutator: (state: EnterpriseStateFile) => EnterpriseStateFile
  ): Promise<EnterpriseStateFile> {
    assertFileStateBackendAllowed();
    assertFileStateMutationAllowed();

    const operation = stateMutationQueue.then(async () => {
      return withFileLock(stateFilePath, async () => {
        stateCache = null;
        stateCacheMtimeMs = null;
        const currentState = await loadState({ bypassCache: true });
        const normalizedState = normalizeUpdatedState(mutator(currentState));

        await persistStateUnlocked(normalizedState);
        return clone(sanitizeState ? sanitizeState(normalizedState) : normalizedState);
      });
    });

    stateMutationQueue = operation.catch(() => undefined);
    return operation;
  }

  return {
    loadState,
    updateState
  };
}
