export type WorkerEnterpriseHeaderConfig = {
  deploymentId: string;
  frameAncestors: string;
  hstsMaxAge: string;
  isProduction: boolean;
  releaseChannel: string;
  securityPolicyId: string;
};

export type WorkerSafeJsonStatus = 200 | 400 | 404 | 421 | 500 | 503;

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

export function applyEnterpriseHeaders(
  response: Response,
  config: WorkerEnterpriseHeaderConfig,
  requestId: string
): void {
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Content-Security-Policy", `frame-ancestors ${config.frameAncestors}`);
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Digentra-Edge", "cloudflare-workers");
  response.headers.set("X-Digentra-Edge-Deployment", config.deploymentId);
  response.headers.set("X-Digentra-Edge-Release-Channel", config.releaseChannel);
  response.headers.set("X-Digentra-Edge-Security-Policy", config.securityPolicyId);
  response.headers.set("X-Digentra-Request-Id", requestId);
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Permitted-Cross-Domain-Policies", "none");

  if (config.isProduction) {
    response.headers.set(
      "Strict-Transport-Security",
      `max-age=${config.hstsMaxAge}; includeSubDomains; preload`
    );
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
