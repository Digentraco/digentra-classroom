import { describe, expect, it, vi } from "vitest";

import { workerUnhandledErrorResponse } from "./unhandledErrorResponse";

const productionConfig = {
  deploymentId: "api-worker-test-deploy",
  frameAncestors: "'none'",
  hstsMaxAge: "63072000",
  isProduction: true,
  releaseChannel: "production",
  securityPolicyId: "digentra-worker-test-policy"
};

describe("Worker unhandled error response", () => {
  it("returns a redacted production response with enterprise headers and trusted telemetry", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = workerUnhandledErrorResponse({
      config: productionConfig,
      error: new Error("sensitive database failure detail"),
      request: new Request("https://api.digentra.example/api/enterprise/failure", {
        method: "POST"
      }),
      requestId: "api_unhandled_module_001",
      routeTemplate: "/api/enterprise/:resourceId",
      safeErrorType: () => "Error",
      serviceName: "digentra-classroom-api",
      startedAt: Date.now() - 5
    });

    await expect(response.json()).resolves.toEqual({
      error: "internal_error",
      requestId: "api_unhandled_module_001",
      success: false
    });
    expect(response.status).toBe(500);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Security-Policy")).toContain("object-src 'none'");
    expect(response.headers.get("Strict-Transport-Security")).toContain("includeSubDomains");
    expect(response.headers.get("X-Digentra-Request-Id")).toBe("api_unhandled_module_001");

    const entry = JSON.parse(String(consoleError.mock.calls[0]?.[0]));
    expect(entry).toMatchObject({
      error: "api_worker_unhandled_error",
      errorType: "Error",
      identityContext: "enterprise_audit_log",
      level: "error",
      method: "POST",
      path: "/api/enterprise/:resourceId",
      requestId: "api_unhandled_module_001",
      service: "digentra-classroom-api",
      status: 500
    });
    expect(entry.durationMs).toBeGreaterThanOrEqual(0);
    expect(entry.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(
      "sensitive database failure detail"
    );
  });

  it("never logs a raw secret-shaped request pathname when no canonical route matched", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    consoleError.mockClear();
    const secretPath = `/traceghp_${"a".repeat(36)}`;

    workerUnhandledErrorResponse({
      config: productionConfig,
      error: new Error("route failure"),
      request: new Request(`https://api.digentra.example${secretPath}`),
      requestId: "api_unhandled_safe_path",
      routeTemplate: `/${"x".repeat(241)}`,
      safeErrorType: () => "Error",
      serviceName: "digentra-classroom-api",
      startedAt: Date.now()
    });

    const entry = JSON.parse(String(consoleError.mock.calls[0]?.[0]));
    expect(entry.path).toBe("/[unmatched]");
    expect(JSON.stringify(entry)).not.toContain("ghp_");
    expect(JSON.stringify(entry)).not.toContain(secretPath);
  });

  it("keeps HTTPS security headers when configuration failed before middleware setup", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = workerUnhandledErrorResponse({
      error: new Error("invalid config"),
      request: new Request("https://api.digentra.example/healthz"),
      requestId: "api_unhandled_module_002",
      safeErrorType: () => "Error",
      serviceName: "digentra-classroom-api",
      startedAt: Date.now()
    });

    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("X-Digentra-Request-Id")).toBe("api_unhandled_module_002");
    expect(response.headers.get("Strict-Transport-Security")).toContain("includeSubDomains");
  });
});
