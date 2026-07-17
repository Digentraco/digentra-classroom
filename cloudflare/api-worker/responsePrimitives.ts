export type WorkerEnterpriseHeaderConfig = {
  deploymentId: string;
  frameAncestors: string;
  hstsMaxAge: string;
  isProduction: boolean;
  releaseChannel: string;
  securityPolicyId: string;
};

export type WorkerSafeJsonStatus = 200 | 400 | 404 | 421 | 500 | 503;

export const defaultWorkerHstsMaxAge = "63072000";

export const defaultCorsHeaders = [
  "Authorization",
  "Content-Type",
  "Idempotency-Key",
  "X-Digentra-Ai-Signature",
  "X-Digentra-Ai-Timestamp",
  "X-Digentra-Actor-Id",
  "X-Digentra-Request-Id",
  "X-Digentra-Role",
  "X-Digentra-Session-Id",
  "X-Digentra-Session-Token",
  "X-Digentra-Tenant-Id",
  "X-Digentra-User-Id"
];

export function applyWorkerSecurityHeaders(
  response: Response,
  frameAncestors = "'none'"
): void {
  response.headers.set("Cache-Control", "no-store");
  response.headers.set(
    "Content-Security-Policy",
    `frame-ancestors ${frameAncestors}; object-src 'none'`
  );
  response.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  response.headers.set("Cross-Origin-Resource-Policy", "cross-origin");
  response.headers.set("Origin-Agent-Cluster", "?1");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Permitted-Cross-Domain-Policies", "none");
  response.headers.set("X-XSS-Protection", "0");
}

export function applyWorkerHstsHeader(
  response: Response,
  maxAge = defaultWorkerHstsMaxAge
): void {
  response.headers.set(
    "Strict-Transport-Security",
    `max-age=${maxAge}; includeSubDomains; preload`
  );
}

export function applyEnterpriseHeaders(
  response: Response,
  config: WorkerEnterpriseHeaderConfig,
  requestId: string
): void {
  applyWorkerSecurityHeaders(response, config.frameAncestors);
  response.headers.set("X-Digentra-Edge", "cloudflare-workers");
  response.headers.set("X-Digentra-Edge-Deployment", config.deploymentId);
  response.headers.set("X-Digentra-Edge-Release-Channel", config.releaseChannel);
  response.headers.set("X-Digentra-Edge-Security-Policy", config.securityPolicyId);
  response.headers.set("X-Digentra-Request-Id", requestId);

  if (config.isProduction) {
    applyWorkerHstsHeader(response, config.hstsMaxAge);
  }
}

export function safeJson(
  body: Record<string, unknown>,
  status: WorkerSafeJsonStatus
): Response {
  return new Response(JSON.stringify(body), {
    headers: {
      "Content-Type": "application/json; charset=utf-8"
    },
    status
  });
}
