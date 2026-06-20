import { describe, expect, it } from "vitest";
import {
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

describe("enterprise HTTP security headers contract", () => {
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
});
