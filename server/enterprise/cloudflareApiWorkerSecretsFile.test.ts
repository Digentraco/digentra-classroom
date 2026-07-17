import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  writeCloudflareApiWorkerSecretsFile
} from "../../scripts/deploy/write-cloudflare-api-worker-secrets-file.mjs";

describe("Cloudflare API Worker candidate secrets file", () => {
  const temporaryDirectories: string[] = [];

  afterEach(async () => {
    await Promise.all(
      temporaryDirectories.splice(0).map((directory) =>
        rm(directory, { force: true, recursive: true })
      )
    );
  });

  it("writes only the required candidate secrets with owner-only permissions", async () => {
    const runnerTemp = await mkdtemp(path.join(tmpdir(), "digentra-runner-temp-"));
    temporaryDirectories.push(runnerTemp);
    const secretsDirectory = await mkdtemp(
      path.join(runnerTemp, "digentra-api-worker-secrets-")
    );
    const targetPath = path.join(secretsDirectory, "secrets.json");

    await writeCloudflareApiWorkerSecretsFile({
      env: {
        ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY: "i".repeat(48),
        ENTERPRISE_METRICS_ACCESS_TOKEN: "m".repeat(48),
        RUNNER_TEMP: runnerTemp
      },
      targetPath
    });

    expect(JSON.parse(await readFile(targetPath, "utf8"))).toEqual({
      ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY: "i".repeat(48),
      ENTERPRISE_METRICS_ACCESS_TOKEN: "m".repeat(48)
    });
    expect((await stat(targetPath)).mode & 0o777).toBe(0o600);
  });

  it("rejects missing secrets, paths outside runner temp, and pre-existing targets", async () => {
    const runnerTemp = await mkdtemp(path.join(tmpdir(), "digentra-runner-temp-"));
    temporaryDirectories.push(runnerTemp);
    const secretsDirectory = await mkdtemp(
      path.join(runnerTemp, "digentra-api-worker-secrets-")
    );
    const targetPath = path.join(secretsDirectory, "secrets.json");
    const validEnv = {
      ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY: "i".repeat(48),
      ENTERPRISE_METRICS_ACCESS_TOKEN: "m".repeat(48),
      RUNNER_TEMP: runnerTemp
    };

    await expect(writeCloudflareApiWorkerSecretsFile({
      env: { ...validEnv, ENTERPRISE_METRICS_ACCESS_TOKEN: "" },
      targetPath
    })).rejects.toThrow("ENTERPRISE_METRICS_ACCESS_TOKEN");
    await expect(writeCloudflareApiWorkerSecretsFile({
      env: validEnv,
      targetPath: path.join(tmpdir(), "outside-runner-secrets.json")
    })).rejects.toThrow("RUNNER_TEMP");
    await writeCloudflareApiWorkerSecretsFile({ env: validEnv, targetPath });
    await expect(writeCloudflareApiWorkerSecretsFile({
      env: validEnv,
      targetPath
    })).rejects.toThrow("already exists");
  });
});
