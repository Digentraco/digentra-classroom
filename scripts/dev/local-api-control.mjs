#!/usr/bin/env node

import { spawn, spawnSync } from "node:child_process";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs";
import path from "node:path";

const projectRoot = process.cwd();
const action = process.argv[2] ?? "status";
const port = Number(process.env.PORT ?? 8787);
const stateFile = path.resolve(
  projectRoot,
  process.env.ENTERPRISE_STATE_FILE ?? "work/launch-policy-smoke-state.json"
);
const logFile = path.resolve(projectRoot, process.env.LOCAL_API_LOG_FILE ?? `work/api-${port}.log`);
const pidFile = path.resolve(projectRoot, process.env.LOCAL_API_PID_FILE ?? `work/api-${port}.pid.json`);
const healthUrl = process.env.LOCAL_API_HEALTH_URL ?? `http://127.0.0.1:${port}/health`;

function assertPort() {
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`Invalid PORT value: ${process.env.PORT}`);
  }
}

function listenPids() {
  const result = spawnSync("lsof", [`-tiTCP:${port}`, "-sTCP:LISTEN"], {
    encoding: "utf8"
  });

  return result.stdout
    .split(/\s+/)
    .map((value) => Number(value))
    .filter((value) => Number.isInteger(value) && value > 0);
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function readPidRecord() {
  if (!existsSync(pidFile)) {
    return undefined;
  }

  try {
    const record = JSON.parse(readFileSync(pidFile, "utf8"));
    return Number.isInteger(record.launcherPid) ? record : undefined;
  } catch {
    return undefined;
  }
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function healthCheck(timeoutMs = 1000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(healthUrl, { signal: controller.signal });
    return {
      ok: response.ok,
      status: response.status
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function waitForPortToClear(timeoutMs) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    if (listenPids().length === 0) {
      return true;
    }

    await sleep(150);
  }

  return listenPids().length === 0;
}

async function waitForHealth(timeoutMs) {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const health = await healthCheck();

    if (health.ok) {
      return health;
    }

    await sleep(250);
  }

  return healthCheck();
}

function killPidOrGroup(pid, signal) {
  try {
    process.kill(-pid, signal);
    return true;
  } catch (groupError) {
    try {
      process.kill(pid, signal);
      return true;
    } catch (pidError) {
      if (pidError.code === "ESRCH" || groupError.code === "ESRCH") {
        return false;
      }

      throw pidError;
    }
  }
}

function killPortListeners(signal) {
  const pids = listenPids();

  for (const pid of pids) {
    try {
      process.kill(pid, signal);
    } catch (error) {
      if (error.code !== "ESRCH") {
        throw error;
      }
    }
  }

  return pids;
}

async function status() {
  const record = readPidRecord();
  const listeningPids = listenPids();
  const health = listeningPids.length ? await healthCheck() : { ok: false, error: "port_not_listening" };

  return {
    ok: listeningPids.length > 0 && health.ok,
    port,
    healthUrl,
    health,
    pidFile,
    managedLauncherPid: record?.launcherPid,
    managedLauncherAlive: record?.launcherPid ? isAlive(record.launcherPid) : false,
    listeningPids,
    stateFile,
    logFile
  };
}

async function stop() {
  const record = readPidRecord();
  const killedManagedPids = [];

  if (record?.launcherPid && isAlive(record.launcherPid)) {
    if (killPidOrGroup(record.launcherPid, "SIGTERM")) {
      killedManagedPids.push(record.launcherPid);
    }
  }

  if (killedManagedPids.length > 0) {
    await waitForPortToClear(5000);
  }

  const remainingAfterManagedStop = listenPids();
  let killedPortPids = [];

  if (remainingAfterManagedStop.length > 0) {
    killedPortPids = killPortListeners("SIGTERM");

    if (!(await waitForPortToClear(5000))) {
      killedPortPids = [...new Set([...killedPortPids, ...killPortListeners("SIGKILL")])];
      await waitForPortToClear(2000);
    }
  }

  if (existsSync(pidFile)) {
    rmSync(pidFile, { force: true });
  }

  return {
    ok: listenPids().length === 0,
    port,
    killedManagedPids,
    killedPortPids,
    pidFile
  };
}

async function start() {
  const existingPids = listenPids();

  if (existingPids.length > 0) {
    const currentStatus = await status();

    return {
      ...currentStatus,
      started: false,
      message: "Port already has a listener. Use restart to replace it."
    };
  }

  mkdirSync(path.dirname(stateFile), { recursive: true });
  mkdirSync(path.dirname(logFile), { recursive: true });
  mkdirSync(path.dirname(pidFile), { recursive: true });

  const logFd = openSync(logFile, "a");
  const child = spawn("npm", ["run", "legacy:api:once"], {
    cwd: projectRoot,
    detached: true,
    env: {
      ...process.env,
      ENTERPRISE_STATE_FILE: stateFile,
      PORT: String(port)
    },
    stdio: ["ignore", logFd, logFd]
  });

  child.unref();
  closeSync(logFd);

  const record = {
    launcherPid: child.pid,
    port,
    stateFile,
    logFile,
    healthUrl,
    startedAt: new Date().toISOString()
  };

  writeFileSync(pidFile, `${JSON.stringify(record, null, 2)}\n`);

  const health = await waitForHealth(10000);
  const listeningPids = listenPids();

  return {
    ok: listeningPids.length > 0 && health.ok,
    started: true,
    port,
    health,
    launcherPid: child.pid,
    listeningPids,
    pidFile,
    stateFile,
    logFile
  };
}

async function restart() {
  const stopped = await stop();
  const started = await start();

  return {
    ok: stopped.ok && started.ok,
    stopped,
    started
  };
}

async function main() {
  assertPort();

  const result =
    action === "status"
      ? await status()
      : action === "start"
        ? await start()
        : action === "stop"
          ? await stop()
          : action === "restart"
            ? await restart()
            : undefined;

  if (!result) {
    throw new Error(`Unknown local API action: ${action}`);
  }

  console.log(JSON.stringify(result, null, 2));

  if (!result.ok && action !== "status") {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
