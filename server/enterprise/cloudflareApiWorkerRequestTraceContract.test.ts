import { spawnSync } from "node:child_process";
import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  normalizeBehaviorTestPath,
  parseWorkerRequestTraceAuthorizationFromStdout
} from "../../scripts/verify/cloudflare-api-worker-contract.mjs";
import {
  signWorkerRequestTraceEnvelope,
  summarizeWorkerTestDiagnostics,
  workerRequestTraceSequencesValid,
  verifyWorkerRequestTraceEnvelope
} from "../../scripts/verify/cloudflare-api-worker/request-trace-contract.mjs";

const authorization = {
  runId: "12345678-1234-4123-8123-123456789abc",
  secretHex: "c".repeat(64)
};

function signedEnvelope() {
  return signWorkerRequestTraceEnvelope({
    ...authorization,
    record: {
      method: "POST",
      requestTargetSha256: "a".repeat(64),
      status: 403,
      testFullNameSha256: "b".repeat(64)
    },
    sequence: 7
  });
}

describe("Cloudflare API Worker request trace contract", () => {
  it("accepts one exact verifier authorization emitted before traced modules load", () => {
    const verifierAuthorization = {
      runId: "12345678-1234-4123-8123-123456789abc",
      secretHex: "a".repeat(64)
    };

    expect(
      parseWorkerRequestTraceAuthorizationFromStdout(
        `setup\nDIGENTRA_WORKER_REQUEST_TRACE_AUTHORIZATION ${JSON.stringify(verifierAuthorization)}\nreport`,
        verifierAuthorization.runId
      )
    ).toEqual(verifierAuthorization);
  });

  it("rejects forged, duplicated, or cross-run verifier authorization", () => {
    const runId = "12345678-1234-4123-8123-123456789abc";
    const line = `DIGENTRA_WORKER_REQUEST_TRACE_AUTHORIZATION ${JSON.stringify({
      runId,
      secretHex: "a".repeat(64)
    })}`;

    expect(
      parseWorkerRequestTraceAuthorizationFromStdout(`${line}\n${line}`, runId)
    ).toBeUndefined();
    expect(
      parseWorkerRequestTraceAuthorizationFromStdout(
        line,
        "22345678-1234-4123-8123-123456789abc"
      )
    ).toBeUndefined();
    expect(
      parseWorkerRequestTraceAuthorizationFromStdout(
        `${line.slice(0, -1)},"extra":true}`,
        runId
      )
    ).toBeUndefined();
  });

  it("imports the Worker verifier helper without executing its CLI", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "digentra-worker-verifier-import-"));
    const moduleUrl = new URL(
      "../../scripts/verify/cloudflare-api-worker-contract.mjs",
      import.meta.url
    ).href;

    try {
      const result = spawnSync(
        process.execPath,
        ["--input-type=module", "--eval", `await import(${JSON.stringify(moduleUrl)})`],
        { cwd: root, encoding: "utf8" }
      );

      expect(result.status).toBe(0);
      expect(result.stderr).toBe("");
      await expect(access(path.join(root, "work"))).rejects.toThrow();
    } finally {
      await rm(root, { force: true, recursive: true });
    }
  });

  it("canonicalizes Windows Vitest paths before evidence comparison", () => {
    const actualPath = normalizeBehaviorTestPath(
      "C:\\repo\\cloudflare\\api-worker.test.ts",
      { pathApi: path.win32, rootDir: "C:\\repo" }
    );
    const expectedPath = normalizeBehaviorTestPath(
      "cloudflare\\api-worker.test.ts",
      { pathApi: path.win32, rootDir: "C:\\repo" }
    );

    expect(actualPath).toBe("cloudflare/api-worker.test.ts");
    expect(expectedPath).toBe(actualPath);
    expect(
      normalizeBehaviorTestPath(
        "c:\\REPO\\CLOUDFLARE\\API-WORKER.TEST.TS",
        { pathApi: path.win32, rootDir: "C:\\repo" }
      )
    ).toBe(expectedPath);
    expect(
      normalizeBehaviorTestPath(
        "D:\\outside\\api-worker.test.ts",
        { pathApi: path.win32, rootDir: "C:\\repo" }
      )
    ).toBeUndefined();
  });

  it("accepts one exact run-bound HMAC-SHA256 envelope", () => {
    const envelope = signedEnvelope();

    expect(verifyWorkerRequestTraceEnvelope(envelope, authorization)).toEqual({
      payload: envelope.payload,
      valid: true
    });
  });

  it.each([
    ["method", "GET"],
    ["requestTargetSha256", "d".repeat(64)],
    ["status", 200],
    ["testFullNameSha256", "e".repeat(64)],
    ["sequence", 8],
    ["runId", "22345678-1234-4123-8123-123456789abc"]
  ])("rejects a signed payload changed after issue: %s", (key, value) => {
    const envelope = signedEnvelope();
    envelope.payload = { ...envelope.payload, [key]: value };

    expect(verifyWorkerRequestTraceEnvelope(envelope, authorization)).toEqual({
      valid: false
    });
  });

  it("rejects malformed schemas, signatures, and the wrong per-run secret", () => {
    const envelope = signedEnvelope();

    expect(
      verifyWorkerRequestTraceEnvelope(
        { ...envelope, extra: true },
        authorization
      )
    ).toEqual({ valid: false });
    expect(
      verifyWorkerRequestTraceEnvelope(
        { ...envelope, signature: "0".repeat(64) },
        authorization
      )
    ).toEqual({ valid: false });
    expect(
      verifyWorkerRequestTraceEnvelope(envelope, {
        ...authorization,
        secretHex: "f".repeat(64)
      })
    ).toEqual({ valid: false });
  });

  it("rejects reordered, duplicate, missing, and empty trace sequences", () => {
    expect(workerRequestTraceSequencesValid([{ sequence: 1 }, { sequence: 2 }])).toBe(
      true
    );
    expect(workerRequestTraceSequencesValid([{ sequence: 2 }, { sequence: 1 }])).toBe(
      false
    );
    expect(workerRequestTraceSequencesValid([{ sequence: 1 }, { sequence: 1 }])).toBe(
      false
    );
    expect(workerRequestTraceSequencesValid([{ sequence: 1 }, { sequence: 3 }])).toBe(
      false
    );
    expect(workerRequestTraceSequencesValid([])).toBe(false);
  });

  it("reduces raw test diagnostics to a privacy-safe digest and bounded counts", () => {
    const diagnostics =
      "tenant_secret_value\nrequest-id-secret\nAuthorization: Bearer must-not-persist";
    const summary = summarizeWorkerTestDiagnostics(diagnostics);

    expect(summary).toEqual({
      byteLength: 76,
      lineCount: 3,
      present: true,
      sha256: "fca45d40a6204abc537ea2fd9d6bc0112487031707325b7a904e99375720b288"
    });
    expect(JSON.stringify(summary)).not.toContain("tenant_secret_value");
    expect(JSON.stringify(summary)).not.toContain("Bearer");
  });
});
