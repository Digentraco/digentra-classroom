import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  traceWorkerFetch,
  type WorkerRequestTraceRecord,
  type WorkerRequestTraceRuntime
} from "../../scripts/verify/cloudflare-api-worker/request-trace-test-setup";
import { materializeWorkerRequestTraceAuthorization } from "../../scripts/verify/cloudflare-api-worker/request-trace-global-setup.mjs";

function traceRuntime(records: WorkerRequestTraceRecord[]): WorkerRequestTraceRuntime {
  return {
    currentTest: () => ({
      fullName: "Cloudflare API Worker > rejects a forged tenant",
      testPath: "/workspace/cloudflare/api-worker.test.ts"
    }),
    write: (record) => records.push(record)
  };
}

describe("Cloudflare API Worker request trace setup", () => {
  it("preserves the Worker object, fetch result, arguments, and safe trace schema", () => {
    const records: WorkerRequestTraceRecord[] = [];
    const response = new Response(null, { status: 403 });
    const fetch = vi.fn((_request: Request, _env: { tenant: string }) => response);
    const worker = { fetch };
    const request = new Request("https://api.classroom.digentra.co/api/enterprise/users?raw=secret", {
      headers: {
        Authorization: "Bearer must-not-be-traced",
        "x-digentra-tenant-id": "tenant_must_not_be_traced"
      },
      method: "POST"
    });
    const env = { tenant: "tenant_must_not_be_traced" };

    expect(traceWorkerFetch(worker, traceRuntime(records))).toBe(worker);
    expect(worker.fetch(request, env)).toBe(response);
    expect(fetch).toHaveBeenCalledWith(request, env);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      method: "POST",
      requestTargetSha256: createHash("sha256")
        .update("POST\n/api/enterprise/users")
        .digest("hex"),
      status: 403,
      testFullNameSha256: createHash("sha256")
        .update("Cloudflare API Worker rejects a forged tenant")
        .digest("hex")
    });
    expect(records[0]).not.toHaveProperty("fullName");
    expect(records[0]).not.toHaveProperty("path");
    expect(JSON.stringify(records)).not.toContain("must-not-be-traced");
  });

  it("does not emit evidence for another test file", async () => {
    const records: WorkerRequestTraceRecord[] = [];
    const worker = {
      fetch: vi.fn(async (_request: Request) => new Response(null, { status: 200 }))
    };
    const runtime = traceRuntime(records);
    runtime.currentTest = () => ({
      fullName: "another test",
      testPath: "/workspace/server/enterprise/another.test.ts"
    });

    await traceWorkerFetch(worker, runtime).fetch(
      new Request("https://api.classroom.digentra.co/health")
    );

    expect(records).toEqual([]);
  });

  it("consumes trace credentials before target tests load and exposes no signer", async () => {
    const authorizationDirectory = await mkdtemp(
      path.join(tmpdir(), "digentra-worker-trace-consume-")
    );
    const previous = {
      authorizationDirectory: process.env.DIGENTRA_WORKER_REQUEST_TRACE_AUTH_DIR,
      mode: process.env.DIGENTRA_WORKER_REQUEST_TRACE_MODE,
      runId: process.env.DIGENTRA_WORKER_REQUEST_TRACE_RUN_ID
    };
    process.env.DIGENTRA_WORKER_REQUEST_TRACE_MODE = "verified";
    process.env.DIGENTRA_WORKER_REQUEST_TRACE_RUN_ID =
      "12345678-1234-4123-8123-123456789abc";
    process.env.DIGENTRA_WORKER_REQUEST_TRACE_AUTH_DIR = authorizationDirectory;
    await materializeWorkerRequestTraceAuthorization(
      process.env,
      "c".repeat(64),
      () => undefined
    );
    vi.resetModules();

    try {
      const isolatedSetup = await import(
        "../../scripts/verify/cloudflare-api-worker/request-trace-test-setup"
      );

      expect(process.env.DIGENTRA_WORKER_REQUEST_TRACE_RUN_ID).toBeUndefined();
      expect(process.env.DIGENTRA_WORKER_REQUEST_TRACE_AUTH_DIR).toBeUndefined();
      expect(isolatedSetup).not.toHaveProperty("signWorkerRequestTraceRecord");
      expect(() =>
        (isolatedSetup.traceWorkerFetch as (worker: {
          fetch(request: Request): Promise<Response>;
        }) => unknown)({
          fetch: async () => new Response(null, { status: 204 })
        })
      ).toThrow("explicit trace runtime is required");
    } finally {
      await rm(authorizationDirectory, { force: true, recursive: true });
      if (previous.mode === undefined) delete process.env.DIGENTRA_WORKER_REQUEST_TRACE_MODE;
      else process.env.DIGENTRA_WORKER_REQUEST_TRACE_MODE = previous.mode;
      if (previous.runId === undefined) delete process.env.DIGENTRA_WORKER_REQUEST_TRACE_RUN_ID;
      else process.env.DIGENTRA_WORKER_REQUEST_TRACE_RUN_ID = previous.runId;
      if (previous.authorizationDirectory === undefined) {
        delete process.env.DIGENTRA_WORKER_REQUEST_TRACE_AUTH_DIR;
      } else {
        process.env.DIGENTRA_WORKER_REQUEST_TRACE_AUTH_DIR =
          previous.authorizationDirectory;
      }
    }
  });

  it("preserves rejection identity without fabricating a response status", async () => {
    const records: WorkerRequestTraceRecord[] = [];
    const failure = new Error("expected test failure");
    const worker = {
      fetch: vi.fn(async (_request: Request) => {
        throw failure;
      })
    };

    await expect(
      traceWorkerFetch(worker, traceRuntime(records)).fetch(
        new Request("https://api.classroom.digentra.co/ready")
      )
    ).rejects.toBe(failure);
    expect(records).toEqual([]);
  });
});
