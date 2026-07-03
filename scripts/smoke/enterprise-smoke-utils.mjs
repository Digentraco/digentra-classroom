import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import net from "node:net";
import path from "node:path";

export const rootDir = process.cwd();

const npmCommand = process.platform === "win32" ? "npm.cmd" : "npm";
const forbiddenWorkerEnvKeys = [
  "DATABASE_URL",
  "DATABASE_MIGRATION_URL",
  "DATABASE_BACKUP_URL",
  "DATABASE_RESTORE_URL",
  "DATABASE_ROLE_DRILL_URL",
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "FAL_KEY",
  "ENTERPRISE_SESSION_TOKEN_SECRET",
  "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET"
];

export function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

export async function readJson(filePath) {
  const parsed = JSON.parse(await fs.readFile(filePath, "utf8"));

  if (
    parsed?.schemaVersion === 1 &&
    parsed.storage === "partitioned" &&
    parsed.parts?.snapshot &&
    parsed.parts?.auditLog
  ) {
    const snapshot =
      typeof parsed.parts.snapshot === "string"
        ? await readJson(path.resolve(path.dirname(filePath), parsed.parts.snapshot))
        : Object.assign(
            {},
            ...(await Promise.all(
              Object.values(parsed.parts.snapshot).map((partPath) =>
                readJson(path.resolve(path.dirname(filePath), partPath))
              )
            ))
          );

    return {
      schemaVersion: 1,
      updatedAt: parsed.updatedAt,
      snapshot,
      auditLog: await readJson(path.resolve(path.dirname(filePath), parsed.parts.auditLog))
    };
  }

  return parsed;
}

export async function readSeedSnapshot() {
  return (await readJson(path.join(rootDir, "server/data/enterprise-state.json"))).snapshot;
}

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : undefined;
      server.close(() => {
        if (!port) {
          reject(new Error("Could not allocate a local smoke-test port."));
          return;
        }

        resolve(port);
      });
    });
  });
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 20_000) {
  const abortController = new AbortController();
  const timeout = setTimeout(() => abortController.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...options,
      signal: abortController.signal
    });
  } catch (error) {
    if (abortController.signal.aborted) {
      throw new Error(`Request timed out after ${timeoutMs}ms: ${options.method ?? "GET"} ${url}`);
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function waitForHealth(port, serverProcess) {
  const startedAt = Date.now();
  let lastError;

  while (Date.now() - startedAt < 15_000) {
    if (serverProcess.exitCode !== null) {
      throw new Error(`Enterprise API exited early with code ${serverProcess.exitCode}.`);
    }

    try {
      const response = await fetchWithTimeout(`http://127.0.0.1:${port}/health`, {}, 1_000);
      if (response.ok) {
        return;
      }
    } catch (error) {
      lastError = error;
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error(`Enterprise API did not become healthy: ${lastError?.message ?? "timeout"}`);
}

function enterpriseApiRuntime(env) {
  const runtime = (
    env?.ENTERPRISE_E2E_API_RUNTIME ??
    process.env.ENTERPRISE_E2E_API_RUNTIME ??
    "legacy"
  ).trim().toLowerCase();

  if (["worker", "cloudflare", "cloudflare-worker", "api-worker"].includes(runtime)) {
    return "worker";
  }

  return "legacy";
}

function workerSafeProcessEnv() {
  const sanitized = { ...process.env };

  for (const key of forbiddenWorkerEnvKeys) {
    delete sanitized[key];
  }

  return sanitized;
}

function workerSafeSpawnEnv(env) {
  const sanitized = { ...env };

  for (const key of forbiddenWorkerEnvKeys) {
    delete sanitized[key];
  }

  return sanitized;
}

export async function startEnterpriseApi({
  env,
  label = "enterprise-smoke",
  stateFile
} = {}) {
  await fs.mkdir(path.join(rootDir, "work"), { recursive: true });

  const port = await getFreePort();
  const requestedBackend = (
    env?.ENTERPRISE_STATE_BACKEND ??
    process.env.ENTERPRISE_STATE_BACKEND ??
    "file"
  ).trim().toLowerCase();
  const shouldInjectStateFile = requestedBackend !== "postgres";
  const resolvedStateFile =
    stateFile ?? path.join(rootDir, "work", `${label}-${Date.now()}-${port}.json`);
  const runtime = enterpriseApiRuntime(env);
  const command = runtime === "worker"
    ? ["run", "local:api-worker:once"]
    : ["run", "legacy:api:once"];
  const baseEnv = runtime === "worker" ? workerSafeProcessEnv() : process.env;
  const spawnEnv = {
    ...baseEnv,
    AI_DEFAULT_VIDEO_PROVIDER: "fal",
    DIGENTRA_LOAD_DOTENV: "false",
    ...(runtime === "legacy"
      ? {
          FAL_KEY: "",
          GEMINI_API_KEY: "",
          GOOGLE_GENERATIVE_AI_API_KEY: "",
          OPENAI_API_KEY: ""
        }
      : {}),
    PORT: String(port),
    ...(shouldInjectStateFile ? { ENTERPRISE_STATE_FILE: resolvedStateFile } : {}),
    ...(env ?? {})
  };
  const serverProcess = spawn(npmCommand, command, {
    cwd: rootDir,
    detached: process.platform !== "win32",
    env: runtime === "worker" ? workerSafeSpawnEnv(spawnEnv) : spawnEnv,
    stdio: ["ignore", "pipe", "pipe"]
  });

  let output = "";
  serverProcess.stdout.on("data", (chunk) => {
    output += chunk.toString();
  });
  serverProcess.stderr.on("data", (chunk) => {
    output += chunk.toString();
  });

  try {
    await waitForHealth(port, serverProcess);
  } catch (error) {
    stopEnterpriseApi(serverProcess);
    throw new Error(`${error.message}\n${output.slice(-1200)}`);
  }

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    output: () => output,
    port,
    runtime,
    serverProcess,
    stateFile: resolvedStateFile
  };
}

function signalEnterpriseApiProcess(serverProcess, signal) {
  if (process.platform !== "win32" && Number.isInteger(serverProcess.pid)) {
    try {
      process.kill(-serverProcess.pid, signal);
      return true;
    } catch (error) {
      if (error?.code !== "ESRCH") {
        return serverProcess.kill(signal);
      }
    }
  }

  return serverProcess.kill(signal);
}

function closeEnterpriseApiPipes(serverProcess) {
  serverProcess.stdout?.destroy?.();
  serverProcess.stderr?.destroy?.();
}

export function stopEnterpriseApi(serverProcess, { graceMs = 1500 } = {}) {
  if (!serverProcess || serverProcess.exitCode !== null) {
    return;
  }

  signalEnterpriseApiProcess(serverProcess, "SIGINT");
  closeEnterpriseApiPipes(serverProcess);
  setTimeout(() => {
    if (serverProcess.exitCode === null) {
      signalEnterpriseApiProcess(serverProcess, "SIGKILL");
      closeEnterpriseApiPipes(serverProcess);
    }
  }, graceMs).unref();
}

export async function request(baseUrl, pathName, options = {}) {
  const timeoutMs = Number(options.timeoutMs ?? process.env.ENTERPRISE_SMOKE_REQUEST_TIMEOUT_MS ?? 20_000);
  const method = options.method ?? "GET";
  const idempotentPostPaths = new Set([
    "/api/generate-resource",
    "/api/enterprise/data-governance/exports",
    "/api/enterprise/data-governance/retention-runs",
    "/api/enterprise/ai/outbox-events/dispatch",
    "/api/enterprise/invitations",
    "/api/enterprise/reports/exports",
    "/api/enterprise/security/idp-directory-sync",
    "/api/enterprise/security/idp-directory-sync/jobs",
    "/api/enterprise/roster/sync-jobs"
  ]);
  const idempotentPostPathPatterns = [
    /^\/api\/enterprise\/assignments\/[^/]+\/delivery$/,
    /^\/api\/enterprise\/assignments\/[^/]+\/lms-sync$/,
    /^\/api\/enterprise\/ai\/media-assets\/[^/]+\/quarantine$/,
    /^\/api\/enterprise\/ai\/outbox-events\/[^/]+\/retry$/,
    /^\/api\/enterprise\/lms-sync-runs\/[^/]+\/retry$/,
    /^\/api\/enterprise\/security\/idp-directory-sync\/events\/[^/]+\/retry$/,
    /^\/api\/enterprise\/security\/idp-directory-sync\/jobs\/[^/]+\/run$/,
    /^\/api\/enterprise\/roster\/sync-jobs\/[^/]+\/run$/
  ];
  const idempotentDeletePathPatterns = [
    /^\/api\/enterprise\/ai\/media-assets\/[^/]+$/
  ];
  const headers = {
    "content-type": "application/json",
    "x-digentra-user-id": "user_001",
    "x-digentra-tenant-id": "tenant_northview",
    "x-digentra-request-id": `${options.requestPrefix ?? "enterprise_smoke"}_${Date.now()}`,
    ...(options.headers ?? {})
  };
  const headerNames = new Set(Object.keys(headers).map((key) => key.toLowerCase()));

  if (
    ((method.toUpperCase() === "POST" &&
      (idempotentPostPaths.has(pathName) ||
        idempotentPostPathPatterns.some((pattern) => pattern.test(pathName)))) ||
      (method.toUpperCase() === "DELETE" &&
        idempotentDeletePathPatterns.some((pattern) => pattern.test(pathName)))) &&
    !headerNames.has("idempotency-key")
  ) {
    headers["Idempotency-Key"] = `${options.requestPrefix ?? "enterprise-smoke"}:mutation:${Date.now()}`;
  }

  try {
    const response = await fetchWithTimeout(`${baseUrl}${pathName}`, {
      method,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    }, timeoutMs);
    const payload = await response.json().catch(() => ({}));
    return { status: response.status, payload };
  } catch (error) {
    if (error.message?.includes("Request timed out")) {
      throw new Error(
        `Enterprise smoke request timed out after ${timeoutMs}ms: ${options.method ?? "GET"} ${pathName}`
      );
    }

    throw error;
  }
}

export function printSmokeResult(checks) {
  console.log(JSON.stringify({ ok: true, checks }, null, 2));
}
