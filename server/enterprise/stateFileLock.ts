import { promises as fs } from "fs";
import path from "path";

interface FileLockOptions {
  heartbeatMs?: number;
  staleMs?: number;
  retryMs?: number;
  timeoutMs?: number;
}

const heldLocks = new Set<string>();

interface AcquiredFileLock {
  acquiredAt: string;
  lockDir: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function lockFreshnessMtimeMs(lockDir: string): Promise<number> {
  const lockStat = await fs.stat(lockDir);

  try {
    const ownerStat = await fs.stat(path.join(lockDir, "owner.json"));
    return Math.max(lockStat.mtimeMs, ownerStat.mtimeMs);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return lockStat.mtimeMs;
    }

    throw error;
  }
}

async function writeLockOwner(
  lockDir: string,
  targetPath: string,
  acquiredAt: string
): Promise<void> {
  await fs.writeFile(
    path.join(lockDir, "owner.json"),
    `${JSON.stringify(
      {
        acquiredAt,
        heartbeatAt: new Date().toISOString(),
        pid: process.pid,
        targetPath
      },
      null,
      2
    )}\n`,
    "utf8"
  );
}

async function removeStaleLock(lockDir: string, staleMs: number): Promise<void> {
  try {
    const ageMs = Date.now() - (await lockFreshnessMtimeMs(lockDir));

    if (ageMs >= staleMs) {
      await fs.rm(lockDir, { force: true, recursive: true });
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
}

async function acquireFileLock(
  targetPath: string,
  options: Required<FileLockOptions>
): Promise<AcquiredFileLock> {
  const lockDir = `${targetPath}.lock`;
  const startedAt = Date.now();

  while (true) {
    try {
      const acquiredAt = new Date().toISOString();

      await fs.mkdir(lockDir, { recursive: false });
      await writeLockOwner(lockDir, targetPath, acquiredAt);
      return {
        acquiredAt,
        lockDir
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        throw error;
      }

      await removeStaleLock(lockDir, options.staleMs);

      if (Date.now() - startedAt > options.timeoutMs) {
        throw new Error(`Timed out waiting for enterprise state lock: ${lockDir}`);
      }

      await sleep(options.retryMs);
    }
  }
}

export async function withFileLock<T>(
  targetPath: string,
  callback: () => Promise<T>,
  options: FileLockOptions = {}
): Promise<T> {
  const resolvedPath = path.resolve(targetPath);

  if (heldLocks.has(resolvedPath)) {
    return callback();
  }

  const lockOptions = {
    heartbeatMs: options.heartbeatMs ?? Math.max(1_000, Math.floor((options.staleMs ?? 15_000) / 3)),
    retryMs: options.retryMs ?? 25,
    staleMs: options.staleMs ?? 15_000,
    timeoutMs: options.timeoutMs ?? 10_000
  };
  const { acquiredAt, lockDir } = await acquireFileLock(resolvedPath, lockOptions);
  const heartbeat = lockOptions.heartbeatMs
    ? setInterval(() => {
        void writeLockOwner(lockDir, resolvedPath, acquiredAt).catch(() => undefined);
      }, lockOptions.heartbeatMs)
    : undefined;
  heldLocks.add(resolvedPath);

  try {
    return await callback();
  } finally {
    if (heartbeat) {
      clearInterval(heartbeat);
    }
    heldLocks.delete(resolvedPath);
    await fs.rm(lockDir, { force: true, recursive: true });
  }
}
