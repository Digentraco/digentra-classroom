import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import {
  assertNoEnterprisePostgresMirrorFailures,
  clearEnterprisePostgresMirrorFailure,
  clearEnterprisePostgresMirrorFailures,
  enterprisePostgresMirrorFailurePath,
  recordEnterprisePostgresMirrorFailure
} from "./enterprisePostgresMirrorDivergence";

const originalEnterpriseStateBackend = process.env.ENTERPRISE_STATE_BACKEND;

function restoreEnvValue(key: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[key];
    return;
  }

  process.env[key] = value;
}

async function createStatePath(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "digentra-mirror-divergence-"));
  return path.join(dir, "enterprise-state.json");
}

describe("enterprise Postgres mirror divergence marker", () => {
  afterEach(() => {
    restoreEnvValue("ENTERPRISE_STATE_BACKEND", originalEnterpriseStateBackend);
  });

  it("fails closed for Postgres read models while a mirror failure marker is pending", async () => {
    process.env.ENTERPRISE_STATE_BACKEND = "postgres";
    const stateFilePath = await createStatePath();

    await recordEnterprisePostgresMirrorFailure({
      error: new Error("mirror transaction failed"),
      scope: "learning",
      stateFilePath
    });

    await expect(
      assertNoEnterprisePostgresMirrorFailures({ stateFilePath })
    ).rejects.toMatchObject({
      status: 503
    });
    await expect(fs.stat(enterprisePostgresMirrorFailurePath(stateFilePath))).resolves.toBeTruthy();
  });

  it("clears only the repaired mirror scope", async () => {
    process.env.ENTERPRISE_STATE_BACKEND = "postgres";
    const stateFilePath = await createStatePath();

    await recordEnterprisePostgresMirrorFailure({
      error: new Error("identity failed"),
      scope: "identity",
      stateFilePath
    });
    await recordEnterprisePostgresMirrorFailure({
      error: new Error("learning failed"),
      scope: "learning",
      stateFilePath
    });
    await clearEnterprisePostgresMirrorFailure("identity", { stateFilePath });

    await expect(
      assertNoEnterprisePostgresMirrorFailures({ stateFilePath })
    ).rejects.toThrow("learning");

    await clearEnterprisePostgresMirrorFailure("learning", { stateFilePath });
    await expect(
      assertNoEnterprisePostgresMirrorFailures({ stateFilePath })
    ).resolves.toBeUndefined();
    await expect(fs.stat(enterprisePostgresMirrorFailurePath(stateFilePath))).rejects.toMatchObject({
      code: "ENOENT"
    });
  });

  it("serializes concurrent marker clears so repaired scopes are not restored by stale writes", async () => {
    process.env.ENTERPRISE_STATE_BACKEND = "postgres";
    const stateFilePath = await createStatePath();

    await recordEnterprisePostgresMirrorFailure({
      error: new Error("identity failed"),
      scope: "identity",
      stateFilePath
    });
    await recordEnterprisePostgresMirrorFailure({
      error: new Error("operational failed"),
      scope: "operational",
      stateFilePath
    });

    await Promise.all([
      clearEnterprisePostgresMirrorFailure("identity", { stateFilePath }),
      clearEnterprisePostgresMirrorFailure("operational", { stateFilePath })
    ]);

    await expect(
      assertNoEnterprisePostgresMirrorFailures({ stateFilePath })
    ).resolves.toBeUndefined();
    await expect(fs.stat(enterprisePostgresMirrorFailurePath(stateFilePath))).rejects.toMatchObject({
      code: "ENOENT"
    });
  });

  it("clears a reconciled marker scope set without clearing unrelated pending failures", async () => {
    process.env.ENTERPRISE_STATE_BACKEND = "postgres";
    const stateFilePath = await createStatePath();

    await recordEnterprisePostgresMirrorFailure({
      error: new Error("identity failed"),
      scope: "identity",
      stateFilePath
    });
    await recordEnterprisePostgresMirrorFailure({
      error: new Error("operational failed"),
      scope: "operational",
      stateFilePath
    });
    await recordEnterprisePostgresMirrorFailure({
      error: new Error("learning failed"),
      scope: "learning",
      stateFilePath
    });

    await clearEnterprisePostgresMirrorFailures(["identity", "operational"], { stateFilePath });

    await expect(
      assertNoEnterprisePostgresMirrorFailures({ stateFilePath })
    ).rejects.toThrow("learning");
  });
});
