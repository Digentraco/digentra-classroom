import { spawn, type ChildProcess } from "node:child_process";
import { describe, expect, it } from "vitest";
import { stopEnterpriseApi } from "../../scripts/smoke/enterprise-smoke-utils.mjs";

function pidIsRunning(pid: number | undefined) {
  if (!pid) {
    return false;
  }

  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function waitForPidExit(pid: number | undefined, timeoutMs = 1_500) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    if (!pidIsRunning(pid)) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 25));
  }

  throw new Error(`Process ${pid ?? "unknown"} was still running after ${timeoutMs}ms.`);
}

async function readGrandchildPid(child: ChildProcess) {
  let buffer = "";

  return await new Promise<number>((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error("Timed out waiting for child process lifecycle fixture."));
    }, 2_000);

    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      buffer += chunk;
      const newlineIndex = buffer.indexOf("\n");
      if (newlineIndex < 0) {
        return;
      }

      clearTimeout(timeout);
      try {
        resolve(JSON.parse(buffer.slice(0, newlineIndex)).grandchildPid);
      } catch (error) {
        reject(error);
      }
    });
    child.once("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.once("exit", (code) => {
      clearTimeout(timeout);
      reject(new Error(`Lifecycle fixture exited before reporting grandchild pid: ${code}`));
    });
  });
}

async function cleanupProcessGroup(childPid: number | undefined, grandchildPid: number | undefined) {
  for (const target of childPid ? [-childPid, childPid, grandchildPid] : [grandchildPid]) {
    if (!target) {
      continue;
    }

    try {
      process.kill(target, "SIGKILL");
    } catch {
      // Best-effort cleanup for a fixture that may already have exited.
    }
  }
}

const describeProcessGroup =
  process.platform === "win32" ? describe.skip : describe;

describeProcessGroup("enterprise smoke utility process lifecycle", () => {
  it("stops the API launcher process group so server:once grandchildren cannot outlive completion gates", async () => {
    const child = spawn(
      process.execPath,
      [
        "-e",
        `
          const { spawn } = require("node:child_process");
          const grandchild = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
            stdio: "ignore"
          });
          process.stdout.write(JSON.stringify({ grandchildPid: grandchild.pid }) + "\\n");
          setInterval(() => {}, 1000);
        `
      ],
      {
        detached: true,
        stdio: ["ignore", "pipe", "pipe"]
      }
    );
    const grandchildPid = await readGrandchildPid(child);

    try {
      await stopEnterpriseApi(child, { graceMs: 100 });

      await waitForPidExit(child.pid);
      await waitForPidExit(grandchildPid);

      expect(pidIsRunning(child.pid)).toBe(false);
      expect(pidIsRunning(grandchildPid)).toBe(false);
    } finally {
      await cleanupProcessGroup(child.pid, grandchildPid);
    }
  });
});
