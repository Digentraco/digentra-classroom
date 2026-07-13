import { lstat, mkdtemp, readFile, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  materializeWorkerRequestTraceAuthorization,
  workerRequestTraceTestSecretFile
} from "../../scripts/verify/cloudflare-api-worker/request-trace-global-setup.mjs";

const tempRoots: string[] = [];
const runId = "12345678-1234-4123-8123-123456789abc";

async function tempRoot(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), "digentra-worker-trace-setup-"));
  tempRoots.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(tempRoots.splice(0).map((root) => rm(root, { force: true, recursive: true })));
});

describe("Cloudflare API Worker request trace global setup", () => {
  it("does nothing outside the verified trace process", async () => {
    const root = await tempRoot();

    await expect(
      materializeWorkerRequestTraceAuthorization({}, "a".repeat(64))
    ).resolves.toBeUndefined();
    await expect(readFile(path.join(root, workerRequestTraceTestSecretFile))).rejects.toThrow();
  });

  it("keeps the verifier authorization outside the child-readable filesystem", async () => {
    const root = await tempRoot();
    const env: Record<string, string | undefined> = {
      DIGENTRA_WORKER_REQUEST_TRACE_AUTH_DIR: root,
      DIGENTRA_WORKER_REQUEST_TRACE_MODE: "verified",
      DIGENTRA_WORKER_REQUEST_TRACE_RUN_ID: runId
    };
    const secretHex = "b".repeat(64);
    const authorizationMessages: string[] = [];

    await materializeWorkerRequestTraceAuthorization(
      env,
      secretHex,
      (message: string) => authorizationMessages.push(message)
    );

    const testSecretPath = path.join(root, workerRequestTraceTestSecretFile);
    expect(await readFile(testSecretPath, "utf8")).toBe(secretHex);
    expect(await readdir(root)).toEqual([workerRequestTraceTestSecretFile]);
    expect((await lstat(testSecretPath)).mode & 0o777).toBe(0o600);
    expect(authorizationMessages).toEqual([
      `DIGENTRA_WORKER_REQUEST_TRACE_AUTHORIZATION ${JSON.stringify({
        runId,
        secretHex
      })}\n`
    ]);
    expect(Object.keys(env).some((name) => name.includes("SECRET"))).toBe(false);
  });

  it("rejects a symlinked authorization directory", async () => {
    const root = await tempRoot();
    const target = await tempRoot();
    const link = path.join(root, "authorization-link");
    await symlink(target, link);

    await expect(
      materializeWorkerRequestTraceAuthorization(
        {
          DIGENTRA_WORKER_REQUEST_TRACE_AUTH_DIR: link,
          DIGENTRA_WORKER_REQUEST_TRACE_MODE: "verified",
          DIGENTRA_WORKER_REQUEST_TRACE_RUN_ID: runId
        },
        "c".repeat(64)
      )
    ).rejects.toThrow("authorization directory is invalid");
  });
});
