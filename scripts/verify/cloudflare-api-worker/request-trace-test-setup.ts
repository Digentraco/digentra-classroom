import { createHash } from "node:crypto";
import { lstatSync, readFileSync, unlinkSync } from "node:fs";
import path from "node:path";
import { expect, vi } from "vitest";
import { signWorkerRequestTraceEnvelope } from "./request-trace-contract.mjs";
import { workerRequestTraceTestSecretFile } from "./request-trace-global-setup.mjs";

const workerRequestTracePrefix = "DIGENTRA_WORKER_REQUEST_TRACE ";
const workerRequestTraceTestPath = "/cloudflare/api-worker.test.ts";
const tracedWorker = Symbol("digentra.worker-request-trace");

type FetchFunction = (request: Request, ...args: never[]) => unknown;
type WorkerWithFetch = {
  fetch: FetchFunction;
  [tracedWorker]?: true;
};

export interface WorkerRequestTraceRecord {
  method: string;
  requestTargetSha256: string;
  status: number;
  testFullNameSha256: string;
}

export interface WorkerRequestTracePayload extends WorkerRequestTraceRecord {
  runId: string;
  sequence: number;
}

export interface WorkerRequestTraceEnvelope {
  payload: WorkerRequestTracePayload;
  signature: string;
}

export interface WorkerRequestTraceRuntime {
  currentTest: () => { fullName?: string; testPath?: string };
  write: (record: WorkerRequestTraceRecord) => void;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function consumeVerifiedTraceAuthorization():
  | { runId: string; secretHex: string }
  | undefined {
  if (process.env.DIGENTRA_WORKER_REQUEST_TRACE_MODE !== "verified") {
    return undefined;
  }
  const runId = process.env.DIGENTRA_WORKER_REQUEST_TRACE_RUN_ID;
  const authorizationDirectory = process.env.DIGENTRA_WORKER_REQUEST_TRACE_AUTH_DIR;
  delete process.env.DIGENTRA_WORKER_REQUEST_TRACE_RUN_ID;
  delete process.env.DIGENTRA_WORKER_REQUEST_TRACE_AUTH_DIR;
  const secretPath = authorizationDirectory
    ? path.join(authorizationDirectory, workerRequestTraceTestSecretFile)
    : "";
  const secretStats = secretPath ? lstatSync(secretPath) : undefined;
  const secretHex = secretPath ? readFileSync(secretPath, "utf8") : undefined;
  if (secretPath) unlinkSync(secretPath);
  if (
    !runId ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(runId) ||
    !authorizationDirectory ||
    !path.isAbsolute(authorizationDirectory) ||
    !secretStats?.isFile() ||
    secretStats.isSymbolicLink() ||
    !secretHex ||
    !/^[a-f0-9]{64}$/u.test(secretHex)
  ) {
    throw new Error("Worker request trace authorization is invalid");
  }
  return Object.freeze({ runId, secretHex });
}

const verifiedTraceAuthorization = consumeVerifiedTraceAuthorization();
let traceSequence = 0;
const defaultTraceRuntime: WorkerRequestTraceRuntime = {
  currentTest: () => {
    const state = expect.getState();
    return {
      fullName: state.currentTestName,
      testPath: state.testPath
    };
  },
  write: (record) => {
    if (!verifiedTraceAuthorization) {
      throw new Error("Worker request trace authorization is invalid");
    }
    traceSequence += 1;
    const envelope = signWorkerRequestTraceEnvelope({
      record,
      ...verifiedTraceAuthorization,
      sequence: traceSequence
    });
    console.log(`${workerRequestTracePrefix}${JSON.stringify(envelope)}`);
  }
};

export function traceWorkerFetch<Worker extends WorkerWithFetch>(
  worker: Worker,
  runtime?: WorkerRequestTraceRuntime
): Worker {
  if (!runtime) {
    throw new Error("Worker request trace explicit trace runtime is required");
  }
  if (worker[tracedWorker]) return worker;

  const originalFetch: FetchFunction = worker.fetch.bind(worker);
  const descriptor = Object.getOwnPropertyDescriptor(worker, "fetch");
  const tracedFetch = ((...args: Parameters<Worker["fetch"]>) => {
    const request = args[0];
    const state = runtime.currentTest();
    const testPath = state.testPath?.replaceAll("\\", "/");
    const shouldTrace = Boolean(
      request instanceof Request &&
        state.fullName &&
        testPath?.endsWith(workerRequestTraceTestPath)
    );
    const recordResponse = (response: unknown): unknown => {
      if (shouldTrace && response instanceof Response) {
        const url = new URL(request.url);
        const method = request.method.toUpperCase();
        const normalizedFullName = state.fullName?.replaceAll(" > ", " ");
        if (!normalizedFullName) {
          throw new Error("Worker request trace test identity is unavailable");
        }
        runtime.write({
          method,
          requestTargetSha256: sha256(`${method}\n${url.pathname}`),
          status: response.status,
          testFullNameSha256: sha256(normalizedFullName)
        });
      }
      return response;
    };
    const result = originalFetch(args[0], ...(args.slice(1) as never[]));

    return result instanceof Promise ? result.then(recordResponse) : recordResponse(result);
  }) as Worker["fetch"];

  Object.defineProperty(worker, "fetch", {
    configurable: descriptor?.configurable ?? true,
    enumerable: descriptor?.enumerable ?? true,
    value: tracedFetch,
    writable: descriptor?.writable ?? true
  });
  Object.defineProperty(worker, tracedWorker, { value: true });
  return worker;
}

function traceVerifiedWorkerFetch<Worker extends WorkerWithFetch>(
  worker: Worker
): Worker {
  return traceWorkerFetch(worker, defaultTraceRuntime);
}

if (process.env.DIGENTRA_WORKER_REQUEST_TRACE_MODE === "verified") {
  vi.doMock("../../../cloudflare/api-worker", async () => {
    const original = await vi.importActual<
      typeof import("../../../cloudflare/api-worker")
    >("../../../cloudflare/api-worker");

    return {
      ...original,
      createApiWorkerApp: (
        ...args: Parameters<typeof original.createApiWorkerApp>
      ) => traceVerifiedWorkerFetch(original.createApiWorkerApp(...args)),
      createApiWorkerEntrypoint: (
        ...args: Parameters<typeof original.createApiWorkerEntrypoint>
      ) => traceVerifiedWorkerFetch(original.createApiWorkerEntrypoint(...args)),
      default: traceVerifiedWorkerFetch(original.default)
    };
  });
}
