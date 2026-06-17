import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { describe, expect, it } from "vitest";
import { withFileLock } from "./stateFileLock";

async function createLockTargetPath() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "digentra-state-lock-"));
  return path.join(dir, "enterprise-state.json");
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function createExternalLock(targetPath: string) {
  const lockDir = `${targetPath}.lock`;

  await fs.mkdir(lockDir, { recursive: true });
  await fs.writeFile(
    path.join(lockDir, "owner.json"),
    `${JSON.stringify(
      {
        acquiredAt: new Date().toISOString(),
        heartbeatAt: new Date().toISOString(),
        pid: 999_999,
        targetPath
      },
      null,
      2
    )}\n`,
    "utf8"
  );

  return lockDir;
}

describe("state file lock", () => {
  it("writes owner metadata, refreshes heartbeat, and removes the lock after release", async () => {
    const targetPath = await createLockTargetPath();
    let firstOwnerMtimeMs = 0;
    let secondOwnerMtimeMs = 0;

    const result = await withFileLock(
      targetPath,
      async () => {
        const ownerPath = path.join(`${targetPath}.lock`, "owner.json");
        const owner = JSON.parse(await fs.readFile(ownerPath, "utf8")) as {
          heartbeatAt?: string;
          pid?: number;
          targetPath?: string;
        };

        firstOwnerMtimeMs = (await fs.stat(ownerPath)).mtimeMs;
        await sleep(35);
        secondOwnerMtimeMs = (await fs.stat(ownerPath)).mtimeMs;

        return owner;
      },
      {
        heartbeatMs: 5,
        staleMs: 30,
        timeoutMs: 250
      }
    );

    expect(result).toMatchObject({
      pid: process.pid,
      targetPath
    });
    expect(result.heartbeatAt).toBeTruthy();
    expect(secondOwnerMtimeMs).toBeGreaterThan(firstOwnerMtimeMs);
    await expect(fs.access(`${targetPath}.lock`)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("allows nested same-process access without deadlocking", async () => {
    const targetPath = await createLockTargetPath();
    const events: string[] = [];

    await withFileLock(targetPath, async () => {
      events.push("outer");

      await withFileLock(targetPath, async () => {
        events.push("inner");
      });
    });

    expect(events).toEqual(["outer", "inner"]);
  });

  it("does not remove an external lock with a fresh owner heartbeat", async () => {
    const targetPath = await createLockTargetPath();
    const lockDir = await createExternalLock(targetPath);
    const staleDirectoryTime = new Date(Date.now() - 5_000);

    await fs.utimes(lockDir, staleDirectoryTime, staleDirectoryTime);

    await expect(
      withFileLock(
        targetPath,
        async () => "should not acquire",
        {
          retryMs: 5,
          staleMs: 50,
          timeoutMs: 30
        }
      )
    ).rejects.toThrow(`Timed out waiting for enterprise state lock: ${lockDir}`);
    await expect(fs.access(lockDir)).resolves.toBeUndefined();
  });

  it("removes a stale external lock before acquiring the file lock", async () => {
    const targetPath = await createLockTargetPath();
    const lockDir = await createExternalLock(targetPath);
    const staleTime = new Date(Date.now() - 5_000);

    await fs.utimes(path.join(lockDir, "owner.json"), staleTime, staleTime);
    await fs.utimes(lockDir, staleTime, staleTime);

    await expect(
      withFileLock(
        targetPath,
        async () => "acquired",
        {
          retryMs: 5,
          staleMs: 50,
          timeoutMs: 250
        }
      )
    ).resolves.toBe("acquired");
    await expect(fs.access(lockDir)).rejects.toMatchObject({ code: "ENOENT" });
  });
});
