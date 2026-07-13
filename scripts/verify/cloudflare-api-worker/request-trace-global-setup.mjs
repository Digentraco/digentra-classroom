import { randomBytes } from "node:crypto";
import { writeSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";

export const workerRequestTraceTestSecretFile = "test-secret";
export const workerRequestTraceVerifierAuthorizationPrefix =
  "DIGENTRA_WORKER_REQUEST_TRACE_AUTHORIZATION ";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const secretPattern = /^[a-f0-9]{64}$/u;

export async function materializeWorkerRequestTraceAuthorization(
  env = process.env,
  secretHex = randomBytes(32).toString("hex"),
  writeAuthorization = (message) => writeSync(process.stdout.fd, message)
) {
  if (env.DIGENTRA_WORKER_REQUEST_TRACE_MODE !== "verified") return undefined;

  const runId = env.DIGENTRA_WORKER_REQUEST_TRACE_RUN_ID;
  const authorizationDirectory = env.DIGENTRA_WORKER_REQUEST_TRACE_AUTH_DIR;
  if (
    !uuidPattern.test(runId ?? "") ||
    !authorizationDirectory ||
    !path.isAbsolute(authorizationDirectory) ||
    !secretPattern.test(secretHex) ||
    typeof writeAuthorization !== "function"
  ) {
    throw new Error("Worker request trace authorization setup is invalid");
  }

  const directoryStats = await fs.lstat(authorizationDirectory);
  if (!directoryStats.isDirectory() || directoryStats.isSymbolicLink()) {
    throw new Error("Worker request trace authorization directory is invalid");
  }

  await fs.writeFile(
    path.join(authorizationDirectory, workerRequestTraceTestSecretFile),
    secretHex,
    {
      encoding: "utf8",
      flag: "wx",
      mode: 0o600
    }
  );
  writeAuthorization(
    `${workerRequestTraceVerifierAuthorizationPrefix}${JSON.stringify({
      runId,
      secretHex
    })}\n`
  );
  return Object.freeze({ authorizationDirectory, runId });
}

export default async function workerRequestTraceGlobalSetup() {
  await materializeWorkerRequestTraceAuthorization();
}
