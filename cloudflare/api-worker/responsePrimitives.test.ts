import { describe, expect, it } from "vitest";
import { applyEnterpriseHeaders, defaultCorsHeaders, safeJson } from "./responsePrimitives";

const baseConfig = {
  deploymentId: "edge-deploy-001",
  frameAncestors: "'none'",
  hstsMaxAge: "63072000",
  isProduction: false,
  releaseChannel: "preview",
  securityPolicyId: "digentra-policy-2026"
};

describe("Worker response primitives", () => {
  it("keeps the CORS allow-header contract explicit and bounded", () => {
    expect(defaultCorsHeaders).toContain("Authorization");
    expect(defaultCorsHeaders).toContain("Content-Type");
    expect(defaultCorsHeaders).toContain("Idempotency-Key");
    expect(defaultCorsHeaders).toContain("X-Digentra-Session-Token");
    expect(defaultCorsHeaders).toContain("X-Digentra-Request-Id");
    expect(defaultCorsHeaders).not.toContain("*");
    expect(new Set(defaultCorsHeaders).size).toBe(defaultCorsHeaders.length);
  });

  it("applies enterprise security and trace headers without enabling HSTS outside production", () => {
    const response = safeJson(
      {
        ok: true
      },
      200
    );

    applyEnterpriseHeaders(response, baseConfig, "api_request_001");

    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(response.headers.get("Content-Security-Policy")).toContain("object-src 'none'");
    expect(response.headers.get("Cross-Origin-Opener-Policy")).toBe("same-origin");
    expect(response.headers.get("Cross-Origin-Resource-Policy")).toBe("cross-origin");
    expect(response.headers.get("Origin-Agent-Cluster")).toBe("?1");
    expect(response.headers.get("Permissions-Policy")).toBe(
      "camera=(), microphone=(), geolocation=()"
    );
    expect(response.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("X-Digentra-Edge")).toBe("cloudflare-workers");
    expect(response.headers.get("X-Digentra-Edge-Deployment")).toBe("edge-deploy-001");
    expect(response.headers.get("X-Digentra-Edge-Release-Channel")).toBe("preview");
    expect(response.headers.get("X-Digentra-Edge-Security-Policy")).toBe(
      "digentra-policy-2026"
    );
    expect(response.headers.get("X-Digentra-Request-Id")).toBe("api_request_001");
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
    expect(response.headers.get("X-Permitted-Cross-Domain-Policies")).toBe("none");
    expect(response.headers.get("X-XSS-Protection")).toBe("0");
    expect(response.headers.has("Strict-Transport-Security")).toBe(false);
  });

  it("adds preload HSTS only for production Worker responses", () => {
    const response = new Response("ok");

    applyEnterpriseHeaders(
      response,
      {
        ...baseConfig,
        isProduction: true
      },
      "api_request_002"
    );

    expect(response.headers.get("Strict-Transport-Security")).toBe(
      "max-age=63072000; includeSubDomains; preload"
    );
  });

  it("serializes safe JSON responses with status and content type", async () => {
    const response = safeJson(
      {
        error: "host_not_allowed",
        success: false
      },
      421
    );

    expect(response.status).toBe(421);
    expect(response.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    await expect(response.json()).resolves.toEqual({
      error: "host_not_allowed",
      success: false
    });
  });
});
