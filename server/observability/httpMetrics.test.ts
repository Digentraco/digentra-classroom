import { EventEmitter } from "events";
import type { NextFunction, Request, Response } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildHttpRequestLogEntry,
  createRequestObservabilityMiddleware,
  getHttpMetricsSnapshot,
  resetHttpMetricsForTests
} from "./httpMetrics";

function createMockRequest(headers: Record<string, string> = {}) {
  return {
    header(name: string) {
      return headers[name.toLowerCase()];
    },
    headers,
    method: "GET",
    path: "/api/enterprise/snapshot"
  } as unknown as Request;
}

function createMockResponse(statusCode = 200) {
  const response = new EventEmitter() as Response & EventEmitter;

  response.locals = {};
  response.statusCode = statusCode;
  response.setHeader = vi.fn();

  return response;
}

describe("HTTP observability metrics", () => {
  afterEach(() => {
    resetHttpMetricsForTests();
    vi.restoreAllMocks();
  });

  it("propagates request ids and records completed request metrics", () => {
    const middleware = createRequestObservabilityMiddleware();
    const request = createMockRequest({
      "x-digentra-request-id": "req_observability",
      "x-digentra-tenant-id": "tenant_northview",
      "x-digentra-user-id": "user_001"
    });
    const response = createMockResponse(201);
    const next: NextFunction = vi.fn();

    middleware(request, response, next);
    response.emit("finish");

    expect(next).toHaveBeenCalledOnce();
    expect(response.locals.requestId).toBe("req_observability");
    expect(response.setHeader).toHaveBeenCalledWith(
      "x-digentra-request-id",
      "req_observability"
    );
    expect(getHttpMetricsSnapshot()).toMatchObject({
      byRoute: {
        "GET /api/enterprise/snapshot": 1
      },
      byStatusClass: {
        "2xx": 1
      },
      inflightRequests: 0,
      totalRequests: 1
    });
  });

  it("generates safe request ids when the client omits one", () => {
    const middleware = createRequestObservabilityMiddleware();
    const request = createMockRequest();
    const response = createMockResponse();

    middleware(request, response, vi.fn());

    expect(response.locals.requestId).toMatch(/^api_/);
    expect(request.headers["x-digentra-request-id"]).toBe(response.locals.requestId);
  });

  it("does not place spoofable identity headers into structured request logs", () => {
    const entry = buildHttpRequestLogEntry({
      durationMs: 42,
      method: "POST",
      path: "/api/enterprise/workspace",
      requestId: "req_observability_privacy",
      statusCode: 403
    }) as unknown as Record<string, unknown>;

    expect(entry).toMatchObject({
      identityContext: "enterprise_audit_log",
      level: "warn",
      requestId: "req_observability_privacy",
      statusCode: 403
    });
    expect(entry).not.toHaveProperty("tenantId");
    expect(entry).not.toHaveProperty("userId");
    expect(JSON.stringify(entry)).not.toContain("x-digentra-user-id");
    expect(JSON.stringify(entry)).not.toContain("tenant_spoof");
  });
});
