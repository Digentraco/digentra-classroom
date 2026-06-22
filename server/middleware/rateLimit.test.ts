import type { NextFunction, Request, Response } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RuntimeConfig } from "../config/runtimeConfig";
import {
  createRateLimitMiddleware,
  resetRateLimitBucketsForTests
} from "./rateLimit";

const baseConfig: RuntimeConfig = {
  allowRoleOverride: false,
  allowedCorsOrigins: [],
  isProduction: true,
  model: "gpt-5.4",
  port: 8787,
  productionSignals: ["NODE_ENV=production"],
  rateLimitMax: 2,
  rateLimitWindowMs: 60_000,
  useDemoGeneration: false
};

function createMockRequest(input: {
  headers?: Record<string, string>;
  method?: string;
  path?: string;
  remoteAddress?: string;
} = {}): Request {
  const headers = Object.fromEntries(
    Object.entries(input.headers ?? {}).map(([key, value]) => [key.toLowerCase(), value])
  );

  return {
    header(name: string) {
      return headers[name.toLowerCase()];
    },
    headers,
    ip: "198.51.100.20",
    method: input.method ?? "POST",
    path: input.path ?? "/api/enterprise/snapshot",
    socket: {
      remoteAddress: input.remoteAddress ?? "203.0.113.10"
    }
  } as unknown as Request;
}

function createMockResponse(): Response & {
  body?: unknown;
  headers: Map<string, string>;
  statusCodeValue?: number;
} {
  const headers = new Map<string, string>();
  const response = {
    headers,
    locals: {},
    setHeader: vi.fn((name: string, value: string) => {
      headers.set(name.toLowerCase(), value);
      return response;
    }),
    status: vi.fn((statusCode: number) => {
      response.statusCodeValue = statusCode;
      return response;
    }),
    json: vi.fn((body: unknown) => {
      response.body = body;
      return response;
    })
  } as unknown as Response & {
    body?: unknown;
    headers: Map<string, string>;
    statusCodeValue?: number;
  };

  return response;
}

function runMiddleware(request: Request) {
  const middleware = createRateLimitMiddleware(baseConfig);
  const response = createMockResponse();
  const next: NextFunction = vi.fn();

  middleware(request, response, next);

  return { next, response };
}

describe("rate limit middleware", () => {
  afterEach(() => {
    resetRateLimitBucketsForTests();
    vi.restoreAllMocks();
  });

  it("does not let spoofed enterprise identity headers create fresh buckets", () => {
    const first = runMiddleware(
      createMockRequest({
        headers: {
          "x-digentra-tenant-id": "tenant_a",
          "x-digentra-user-id": "user_001",
          "x-forwarded-for": "192.0.2.10"
        }
      })
    );
    const second = runMiddleware(
      createMockRequest({
        headers: {
          "x-digentra-session-id": "session_changed",
          "x-digentra-tenant-id": "tenant_b",
          "x-digentra-user-id": "user_999",
          "x-forwarded-for": "192.0.2.11"
        }
      })
    );
    const third = runMiddleware(
      createMockRequest({
        headers: {
          "x-digentra-session-id": "session_changed_again",
          "x-digentra-tenant-id": "tenant_c",
          "x-digentra-user-id": "user_888",
          "x-forwarded-for": "192.0.2.12",
          "x-digentra-request-id": "req_rate_limit_spoof"
        }
      })
    );

    expect(first.next).toHaveBeenCalledOnce();
    expect(second.next).toHaveBeenCalledOnce();
    expect(third.next).not.toHaveBeenCalled();
    expect(third.response.status).toHaveBeenCalledWith(429);
    expect(third.response.headers.get("x-ratelimit-remaining")).toBe("0");
    expect(third.response.headers.get("x-digentra-request-id")).toBe("req_rate_limit_spoof");
  });

  it("does not echo unsafe client request ids in rate-limit responses", () => {
    runMiddleware(createMockRequest());
    runMiddleware(createMockRequest());

    const result = runMiddleware(
      createMockRequest({
        headers: {
          "x-digentra-request-id": "req_bad raw-request-id-secret"
        }
      })
    );
    const payload = result.response.body as {
      errorInfo: { requestId: string };
      requestId: string;
    };
    const serializedPayload = JSON.stringify(payload);

    expect(result.next).not.toHaveBeenCalled();
    expect(result.response.status).toHaveBeenCalledWith(429);
    expect(payload.requestId).toMatch(/^api_/);
    expect(payload.errorInfo.requestId).toBe(payload.requestId);
    expect(result.response.headers.get("x-digentra-request-id")).toBe(payload.requestId);
    expect(serializedPayload).not.toContain("raw-request-id-secret");
    expect(result.response.headers.get("x-digentra-request-id")).not.toContain(
      "raw-request-id-secret"
    );
  });

  it("normalizes IPv4-mapped peer addresses into the same bucket", () => {
    const first = runMiddleware(
      createMockRequest({
        remoteAddress: "::ffff:203.0.113.44"
      })
    );
    const second = runMiddleware(
      createMockRequest({
        remoteAddress: "203.0.113.44"
      })
    );
    const third = runMiddleware(
      createMockRequest({
        remoteAddress: "203.0.113.44"
      })
    );

    expect(first.next).toHaveBeenCalledOnce();
    expect(second.next).toHaveBeenCalledOnce();
    expect(third.next).not.toHaveBeenCalled();
    expect(third.response.statusCodeValue).toBe(429);
  });

  it("does not rate-limit CORS preflight requests", () => {
    const result = runMiddleware(
      createMockRequest({
        method: "OPTIONS"
      })
    );

    expect(result.next).toHaveBeenCalledOnce();
    expect(result.response.status).not.toHaveBeenCalled();
  });
});
