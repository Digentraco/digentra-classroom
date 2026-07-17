import { spawnSync } from "node:child_process";
import process from "node:process";

export function supportsProcessGroupSignals(platform = process.platform) {
  return platform !== "win32";
}

export function childProcessLifecycleState(child) {
  const exitCode = child?.exitCode ?? null;
  const signalCode = child?.signalCode ?? null;

  return {
    exitCode,
    running: Boolean(child) && exitCode === null && signalCode === null,
    signalCode
  };
}

export function assertChildProcessRunning(child, label = "Web server") {
  const state = childProcessLifecycleState(child);

  if (state.running) {
    return state;
  }

  if (state.signalCode) {
    throw new Error(`${label} exited early with signal ${state.signalCode}.`);
  }

  if (state.exitCode !== null) {
    throw new Error(`${label} exited early with code ${state.exitCode}.`);
  }

  throw new Error(`${label} process is not available.`);
}

function defaultSleep(delayMs) {
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

async function fetchWithDeadline(fetchImpl, url, timeoutMs) {
  const controller = new AbortController();
  let timeout;
  const deadline = new Promise((_, reject) => {
    timeout = setTimeout(() => {
      controller.abort();
      reject(new Error(`readiness request timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([
      Promise.resolve().then(() => fetchImpl(url, { signal: controller.signal })),
      deadline
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

export async function waitForChildProcessUrl(
  url,
  child,
  {
    fetchAttemptTimeoutMs = 5_000,
    fetchImpl = globalThis.fetch,
    label = "Web server",
    pollIntervalMs = 500,
    sleep = defaultSleep,
    timeoutMs = 90_000
  } = {}
) {
  const startedAt = Date.now();
  let lastError;

  while (Date.now() - startedAt < timeoutMs) {
    assertChildProcessRunning(child, label);

    try {
      const remainingMs = Math.max(1, timeoutMs - (Date.now() - startedAt));
      const response = await fetchWithDeadline(
        fetchImpl,
        url,
        Math.max(1, Math.min(fetchAttemptTimeoutMs, remainingMs))
      );
      if (response.ok) {
        return;
      }

      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }

    await sleep(pollIntervalMs);
    assertChildProcessRunning(child, label);
  }

  throw new Error(
    `${label} did not become ready at ${url}: ${lastError?.message ?? "timeout"}`
  );
}

function defaultKillWindowsProcessTree(pid, signal) {
  const args = ["/PID", String(pid), "/T"];

  if (signal === "SIGKILL") {
    args.push("/F");
  }

  const result = spawnSync("taskkill", args, {
    stdio: "ignore",
    windowsHide: true
  });

  return result.status === 0 && !result.error;
}

export function signalChildProcessTree(
  child,
  signal,
  {
    killProcessGroup = process.kill.bind(process),
    killWindowsProcessTree = defaultKillWindowsProcessTree,
    platform = process.platform
  } = {}
) {
  if (!childProcessLifecycleState(child).running) {
    return false;
  }

  if (supportsProcessGroupSignals(platform) && child.pid) {
    try {
      killProcessGroup(-child.pid, signal);
      return true;
    } catch (error) {
      if (error?.code !== "ESRCH") {
        throw error;
      }
    }
  }

  if (platform === "win32" && child.pid) {
    try {
      if (killWindowsProcessTree(child.pid, signal)) {
        return true;
      }
    } catch (error) {
      if (error?.code !== "ESRCH") {
        throw error;
      }
    }
  }

  return child.kill(signal);
}

export async function stopChildProcessTree(
  child,
  {
    graceMs = 1_500,
    killProcessGroup = process.kill.bind(process),
    killWindowsProcessTree = defaultKillWindowsProcessTree,
    label = "Web server",
    platform = process.platform,
    postKillExitMs = 1_500
  } = {}
) {
  if (!childProcessLifecycleState(child).running) {
    return;
  }

  await new Promise((resolve, reject) => {
    let settled = false;
    let graceTimer;
    let postKillTimer;
    const finish = () => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(graceTimer);
      clearTimeout(postKillTimer);
      child.off("exit", finish);
      child.off("close", finish);
      resolve();
    };
    const fail = (error) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(graceTimer);
      clearTimeout(postKillTimer);
      child.off("exit", finish);
      child.off("close", finish);
      reject(error);
    };

    child.once("exit", finish);
    child.once("close", finish);
    graceTimer = setTimeout(() => {
      try {
        if (childProcessLifecycleState(child).running) {
          signalChildProcessTree(child, "SIGKILL", {
            killProcessGroup,
            killWindowsProcessTree,
            platform
          });
        }

        if (!childProcessLifecycleState(child).running) {
          finish();
          return;
        }

        postKillTimer = setTimeout(() => {
          fail(new Error(`${label} did not exit after SIGKILL.`));
        }, postKillExitMs);
      } catch (error) {
        fail(error);
      }
    }, graceMs);

    try {
      signalChildProcessTree(child, "SIGINT", {
        killProcessGroup,
        killWindowsProcessTree,
        platform
      });
    } catch (error) {
      fail(error);
    }
  });
}
