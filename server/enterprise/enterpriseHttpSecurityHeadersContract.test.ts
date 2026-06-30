import type { NextFunction, Request, Response } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import edgeRouter from "../../cloudflare/edge-router";
import { createSecurityHeadersMiddleware } from "../middleware/securityHeaders";
import {
  evaluateVitestJsonReport,
  validateApiMiddlewareOrder,
  validateHttpSecurityHeaderSources
} from "../../scripts/verify/enterprise-http-security-headers-contract.mjs";

const apiMiddlewareSource = [
  'response.setHeader("X-Content-Type-Options", "nosniff");',
  'response.setHeader("X-Frame-Options", "DENY");',
  'response.setHeader("X-Permitted-Cross-Domain-Policies", "none");',
  'response.setHeader("Referrer-Policy", "no-referrer");',
  'response.setHeader("Origin-Agent-Cluster", "?1");',
  'response.setHeader("Cross-Origin-Opener-Policy", "same-origin");',
  'response.setHeader("Cross-Origin-Resource-Policy", "same-site");',
  'response.setHeader("Cache-Control", "no-store");',
  'response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");',
  'response.setHeader("Content-Security-Policy", "default-src \'none\'; frame-ancestors \'none\'");',
  "if (config.isProduction) {",
  'response.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");'
].join("\n");

const apiEntrySource = [
  "app.use(createSecurityHeadersMiddleware(runtimeConfig));",
  "app.use(createRequestObservabilityMiddleware());",
  "app.use(cors(createCorsOptions(runtimeConfig)));",
  'app.use(express.json({ limit: "1mb" }));',
  "registerEnterpriseOverviewRoutes(app);"
].join("\n");

const edgeRouterSource = [
  'headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");',
  'headers.set("Referrer-Policy", "strict-origin-when-cross-origin");',
  'headers.set("X-Content-Type-Options", "nosniff");',
  'headers.set("X-Permitted-Cross-Domain-Policies", "none");',
  'headers.set("Origin-Agent-Cluster", "?1");',
  'headers.set("X-Frame-Options", "DENY");',
  'if (!headers.has("Cache-Control")) {',
  'headers.set("Cache-Control", "no-store");',
  'if (!headers.has("Content-Security-Policy")) {',
  "headers.set(\"Content-Security-Policy\", `frame-ancestors ${config.frameAncestors}`);",
  "if (config.isProduction) {",
  "`max-age=${config.hstsMaxAge}; includeSubDomains; preload`",
  'headers.set("X-Digentra-Edge-Security-Policy", config.securityPolicyId);'
].join("\n");

const packageJson = {
  scripts: {
    "verify:enterprise-http-security-headers":
      "node scripts/verify/enterprise-http-security-headers-contract.mjs"
  }
};

const productionReadinessSource = [
  "verify:enterprise-http-security-headers",
  "enterprise-http-security-headers",
  "Enterprise HTTP security headers and cache policy"
].join("\n");

const securityBaselineSource = [
  "Backend HTTP security headers",
  "verify:enterprise-http-security-headers",
  "Content-Security-Policy",
  "Cache-Control: no-store"
].join("\n");

function captureExpressSecurityHeaders(isProduction: boolean) {
  const headers = new Map<string, string>();
  let nextCalled = false;
  const middleware = createSecurityHeadersMiddleware({
    isProduction
  } as Parameters<typeof createSecurityHeadersMiddleware>[0]);
  const response = {
    setHeader(name: string, value: number | readonly string[] | string) {
      headers.set(name.toLowerCase(), Array.isArray(value) ? value.join(", ") : String(value));
      return response;
    }
  } as unknown as Response;
  const next: NextFunction = () => {
    nextCalled = true;
  };

  middleware({} as Request, response, next);

  return { headers, nextCalled };
}

describe("enterprise HTTP security headers contract", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("accepts API and Cloudflare header policy with production readiness wiring", () => {
    const validation = validateHttpSecurityHeaderSources({
      apiEntrySource,
      apiMiddlewareSource,
      edgeRouterSource,
      packageJson,
      productionReadinessSource,
      securityBaselineSource
    });

    expect(validation).toMatchObject({
      apiMissing: [],
      edgeMissing: [],
      valid: true,
      violations: []
    });
    expect(validation.order.valid).toBe(true);
  });

  it("rejects missing no-store cache policy and late middleware registration", () => {
    const lateApiEntry = [
      "app.use(createRequestObservabilityMiddleware());",
      "app.use(cors(createCorsOptions(runtimeConfig)));",
      "app.use(createSecurityHeadersMiddleware(runtimeConfig));",
      'app.use(express.json({ limit: "1mb" }));',
      "registerEnterpriseOverviewRoutes(app);"
    ].join("\n");
    const validation = validateHttpSecurityHeaderSources({
      apiEntrySource: lateApiEntry,
      apiMiddlewareSource: apiMiddlewareSource.replace(
        'response.setHeader("Cache-Control", "no-store");',
        ""
      ),
      edgeRouterSource: edgeRouterSource.replace('headers.set("Cache-Control", "no-store");', ""),
      packageJson,
      productionReadinessSource,
      securityBaselineSource
    });

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "api_security_header_tokens_missing",
        "edge_security_header_tokens_missing",
        "api_security_headers_must_run_before_observability",
        "api_security_headers_must_run_before_cors"
      ])
    );
  });

  it("reports missing middleware order primitives explicitly", () => {
    const validation = validateApiMiddlewareOrder("registerEnterpriseOverviewRoutes(app);");

    expect(validation.valid).toBe(false);
    expect(validation.violations).toEqual(
      expect.arrayContaining([
        "api_security_headers_middleware_missing",
        "api_observability_mount_missing",
        "api_cors_mount_missing",
        "api_json_body_parser_mount_missing"
      ])
    );
  });

  it("proves the Express security middleware emits production headers on a real response", () => {
    const { headers, nextCalled } = captureExpressSecurityHeaders(true);

    expect(nextCalled).toBe(true);
    expect(headers.get("x-content-type-options")).toBe("nosniff");
    expect(headers.get("x-frame-options")).toBe("DENY");
    expect(headers.get("x-permitted-cross-domain-policies")).toBe("none");
    expect(headers.get("referrer-policy")).toBe("no-referrer");
    expect(headers.get("origin-agent-cluster")).toBe("?1");
    expect(headers.get("cross-origin-opener-policy")).toBe("same-origin");
    expect(headers.get("cross-origin-resource-policy")).toBe("same-site");
    expect(headers.get("cache-control")).toBe("no-store");
    expect(headers.get("permissions-policy")).toBe("camera=(), microphone=(), geolocation=()");
    expect(headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(headers.get("strict-transport-security")).toBe(
      "max-age=63072000; includeSubDomains; preload"
    );
  });

  it("proves the Cloudflare edge router emits production headers on a real worker response", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await edgeRouter.fetch(
      new Request("https://app.digentra.example/healthz"),
      {
        ALLOWED_ORIGINS: "https://app.digentra.example,https://admin.digentra.example",
        API_ORIGIN: "https://api-origin.digentra.example",
        APP_ENV: "production",
        EDGE_ALLOWED_HOSTS: "app.digentra.example,admin.digentra.example",
        EDGE_DEPLOYMENT_ID: "git_sha_preview",
        EDGE_FRAME_ANCESTORS: "'none'",
        EDGE_HSTS_MAX_AGE: "63072000",
        EDGE_RELEASE_CHANNEL: "production",
        EDGE_SECURITY_POLICY_ID: "digentra-cloudflare-enterprise-security-2026-06-19",
        REQUIRE_TENANT_HEADER: "true",
        WEB_ORIGIN: "https://web-origin.digentra.example"
      },
      {
        waitUntil: vi.fn()
      }
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
    expect(response.headers.get("X-Permitted-Cross-Domain-Policies")).toBe("none");
    expect(response.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(response.headers.get("Origin-Agent-Cluster")).toBe("?1");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Security-Policy")).toBe("frame-ancestors 'none'");
    expect(response.headers.get("Strict-Transport-Security")).toBe(
      "max-age=63072000; includeSubDomains; preload"
    );
    expect(response.headers.get("X-Digentra-Edge-Security-Policy")).toBe(
      "digentra-cloudflare-enterprise-security-2026-06-19"
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("treats failed runtime behavior reports as a verifier failure", () => {
    expect(
      evaluateVitestJsonReport({
        numFailedTestSuites: 1,
        numFailedTests: 1,
        numTotalTests: 2,
        testResults: [
          {
            assertionResults: [
              {
                fullName: "runtime headers failed",
                status: "failed"
              }
            ],
            status: "failed"
          }
        ]
      })
    ).toMatchObject({
      failedAssertions: ["runtime headers failed"],
      failedSuites: 1,
      failedTests: 1,
      totalTests: 2,
      valid: false
    });
  });
});
