import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const requiredSecretNames = [
  "ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY",
  "ENTERPRISE_METRICS_ACCESS_TOKEN"
];

function requiredSecret(env, name) {
  const value = env[name];

  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${name} is required for the Cloudflare API Worker candidate.`);
  }

  return value;
}

async function assertTargetIsInsideRunnerTemp(targetPath, runnerTemp) {
  if (typeof runnerTemp !== "string" || runnerTemp.trim().length === 0) {
    throw new Error("RUNNER_TEMP is required for candidate secret-file custody.");
  }

  if (!path.isAbsolute(targetPath)) {
    throw new Error("Candidate secret-file path must be absolute.");
  }

  const [realRunnerTemp, realTargetParent] = await Promise.all([
    fs.realpath(runnerTemp),
    fs.realpath(path.dirname(targetPath))
  ]);
  const relativeParent = path.relative(realRunnerTemp, realTargetParent);

  if (
    relativeParent === ".." ||
    relativeParent.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativeParent)
  ) {
    throw new Error("Candidate secret-file path must remain inside RUNNER_TEMP.");
  }
}

export async function writeCloudflareApiWorkerSecretsFile(input) {
  const env = input?.env ?? {};
  const targetPath = input?.targetPath;

  if (typeof targetPath !== "string" || targetPath.trim().length === 0) {
    throw new Error("Candidate secret-file target path is required.");
  }

  await assertTargetIsInsideRunnerTemp(targetPath, env.RUNNER_TEMP);

  const payload = Object.fromEntries(
    requiredSecretNames.map((name) => [name, requiredSecret(env, name)])
  );
  let file;

  try {
    file = await fs.open(targetPath, "wx", 0o600);
  } catch (error) {
    if (error?.code === "EEXIST") {
      throw new Error("Candidate secret-file target already exists.");
    }
    throw error;
  }

  try {
    await file.writeFile(JSON.stringify(payload), { encoding: "utf8" });
    await file.chmod(0o600);
    await file.sync();
  } catch (error) {
    await file.close().catch(() => undefined);
    await fs.rm(targetPath, { force: true });
    throw error;
  }

  await file.close();
}

const invokedPath = process.argv[1]
  ? pathToFileURL(path.resolve(process.argv[1])).href
  : undefined;

if (invokedPath === import.meta.url) {
  writeCloudflareApiWorkerSecretsFile({
    env: process.env,
    targetPath: process.argv[2]
  }).catch((error) => {
    console.error(error instanceof Error ? error.message : "Candidate secret-file write failed.");
    process.exitCode = 1;
  });
}
