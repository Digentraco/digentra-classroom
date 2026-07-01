import http from "node:http";
import apiWorker, { type ApiWorkerBindings } from "../../cloudflare/api-worker";

const serviceName = "digentra-cloudflare-api-worker-http-bridge";
const port = Number(process.env.PORT?.trim() || process.env.CLOUDFLARE_API_WORKER_PORT?.trim() || "8788");
const host = process.env.CLOUDFLARE_API_WORKER_HOST?.trim() || "127.0.0.1";
const allowedHost = `${host}:${port}`;
const allowedOrigins =
  process.env.CORS_ALLOWED_ORIGINS?.trim() ||
  process.env.ALLOWED_ORIGINS?.trim() ||
  `http://127.0.0.1:${process.env.E2E_WEB_PORT?.trim() || "8081"}`;

type WorkerExecutionContext = {
  passThroughOnException(): void;
  props: Record<string, never>;
  waitUntil(promise: Promise<unknown>): void;
};

function workerBindings(): ApiWorkerBindings {
  return {
    ALLOWED_ORIGINS: allowedOrigins,
    API_WORKER_ALLOWED_HOSTS: `${allowedHost},localhost:${port}`,
    API_WORKER_DEPLOYMENT_ID: "local-http-bridge",
    API_WORKER_FRAME_ANCESTORS: "'none'",
    API_WORKER_HSTS_MAX_AGE: "63072000",
    API_WORKER_RELEASE_CHANNEL: "local",
    API_WORKER_SECURITY_POLICY_ID: "digentra-cloudflare-enterprise-security-2026-06-19",
    APP_ENV: "local",
    DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "true",
    ENTERPRISE_SESSION_TOKEN_AUDIENCE: "digentra-classroom-api",
    REQUIRE_HYPERDRIVE: "false",
    WORKER_APP_RATE_LIMIT_MAX: "120",
    WORKER_APP_RATE_LIMIT_REQUIRED: "false",
    WORKER_APP_RATE_LIMIT_STORE: "disabled",
    WORKER_APP_RATE_LIMIT_WINDOW_MS: "60000",
    WORKER_GENERATE_RESOURCE_TEXT_MODEL: "gemini-3.5-flash",
    WORKER_GENERATE_RESOURCE_TEXT_PROVIDER: "google"
  };
}

function executionContext(): WorkerExecutionContext {
  const pending = new Set<Promise<unknown>>();

  return {
    passThroughOnException() {
      return undefined;
    },
    props: {},
    waitUntil(promise) {
      pending.add(promise);
      promise.finally(() => pending.delete(promise)).catch(() => undefined);
    }
  };
}

function requestBody(request: http.IncomingMessage): Promise<Buffer | undefined> {
  if (request.method === "GET" || request.method === "HEAD") {
    return Promise.resolve(undefined);
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

function requestHeaders(request: http.IncomingMessage): Headers {
  const headers = new Headers();

  for (const [key, value] of Object.entries(request.headers)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        headers.append(key, item);
      }
    } else if (value !== undefined) {
      headers.set(key, value);
    }
  }

  return headers;
}

async function workerRequestFromNode(request: http.IncomingMessage): Promise<Request> {
  const url = `http://${request.headers.host ?? allowedHost}${request.url ?? "/"}`;

  return new Request(url, {
    body: await requestBody(request),
    headers: requestHeaders(request),
    method: request.method
  });
}

function writeWorkerResponse(response: Response, nodeResponse: http.ServerResponse) {
  nodeResponse.statusCode = response.status;
  response.headers.forEach((value, key) => {
    nodeResponse.setHeader(key, value);
  });

  return response.arrayBuffer().then((buffer) => {
    nodeResponse.end(Buffer.from(buffer));
  });
}

const server = http.createServer(async (request, response) => {
  try {
    const workerResponse = await apiWorker.fetch(
      await workerRequestFromNode(request),
      workerBindings(),
      executionContext()
    );
    await writeWorkerResponse(workerResponse, response);
  } catch {
    response.statusCode = 500;
    response.setHeader("content-type", "application/json; charset=utf-8");
    response.end(JSON.stringify({ error: "worker_http_bridge_failed", success: false }));
  }
});

server.listen(port, host, () => {
  console.log(
    JSON.stringify({
      event: "digentra_cloudflare_api_worker_http_bridge_ready",
      host,
      port,
      service: serviceName
    })
  );
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 1_500).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
