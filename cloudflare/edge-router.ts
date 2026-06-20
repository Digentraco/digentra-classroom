type EdgeEnv = {
  ALLOWED_ORIGINS?: string;
  API_ORIGIN?: string;
  APP_ENV?: string;
  EDGE_ALLOWED_HOSTS?: string;
  EDGE_DEPLOYMENT_ID?: string;
  EDGE_FRAME_ANCESTORS?: string;
  EDGE_HSTS_MAX_AGE?: string;
  EDGE_RELEASE_CHANNEL?: string;
  EDGE_SECURITY_POLICY_ID?: string;
  REQUIRE_TENANT_HEADER?: string;
  WEB_ORIGIN?: string;
};

type WorkerExecutionContext = {
  waitUntil(promise: Promise<unknown>): void;
};

type EdgeConfig = {
  allowedHosts: Set<string>;
  allowedOrigins: Set<string>;
  apiOrigin: URL;
  deploymentId: string;
  frameAncestors: string;
  hstsMaxAge: string;
  isProduction: boolean;
  releaseChannel: string;
  requireTenantHeader: boolean;
  securityPolicyId: string;
  webOrigin: URL;
};

const defaultAllowedHeaders = [
  "Authorization",
  "Content-Type",
  "X-Digentra-Actor-Id",
  "X-Digentra-Session-Id",
  "X-Digentra-Tenant-Id"
].join(",");

const hopByHopHeaders = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade"
]);

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (!value?.trim()) {
    return fallback;
  }

  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}

function parseList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function requireHttpsUrl(key: keyof EdgeEnv, value: string | undefined): URL {
  if (!value?.trim()) {
    throw new Error(`${key} is required for the Cloudflare edge router.`);
  }

  const url = new URL(value);

  if (url.protocol !== "https:") {
    throw new Error(`${key} must use https.`);
  }

  return url;
}

function loadConfig(env: EdgeEnv): EdgeConfig {
  const apiOrigin = requireHttpsUrl("API_ORIGIN", env.API_ORIGIN);
  const webOrigin = requireHttpsUrl("WEB_ORIGIN", env.WEB_ORIGIN);
  const allowedHosts = new Set(parseList(env.EDGE_ALLOWED_HOSTS));
  const allowedOrigins = new Set(parseList(env.ALLOWED_ORIGINS));
  const isProduction = env.APP_ENV?.trim() === "production";
  const securityPolicyId = env.EDGE_SECURITY_POLICY_ID?.trim();

  allowedHosts.add(webOrigin.host);
  allowedOrigins.add(webOrigin.origin);

  if (isProduction && !securityPolicyId) {
    throw new Error("EDGE_SECURITY_POLICY_ID is required for production edge routing.");
  }

  return {
    allowedHosts,
    allowedOrigins,
    apiOrigin,
    deploymentId: env.EDGE_DEPLOYMENT_ID?.trim() || "local-preview",
    frameAncestors: env.EDGE_FRAME_ANCESTORS?.trim() || "'none'",
    hstsMaxAge: env.EDGE_HSTS_MAX_AGE?.trim() || "63072000",
    isProduction,
    releaseChannel: env.EDGE_RELEASE_CHANNEL?.trim() || "local",
    requireTenantHeader: parseBoolean(env.REQUIRE_TENANT_HEADER, true),
    securityPolicyId: securityPolicyId || "local-preview-policy",
    webOrigin
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  config: EdgeConfig,
  request: Request,
  requestId = getRequestId(request)
): Response {
  return withEdgeHeaders(
    new Response(JSON.stringify(body), {
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "application/json; charset=utf-8"
      },
      status
    }),
    config,
    request,
    requestId
  );
}

function isApiRequest(url: URL): boolean {
  return url.pathname === "/api" || url.pathname.startsWith("/api/");
}

function isEnterpriseApiRequest(url: URL): boolean {
  return url.pathname === "/api/enterprise" || url.pathname.startsWith("/api/enterprise/");
}

function originAllowed(request: Request, config: EdgeConfig): boolean {
  const origin = request.headers.get("Origin");
  return !origin || config.allowedOrigins.has(origin);
}

function corsHeaders(request: Request, config: EdgeConfig): HeadersInit {
  const origin = request.headers.get("Origin");

  if (!origin || !config.allowedOrigins.has(origin)) {
    return {};
  }

  return {
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Expose-Headers": "X-Digentra-Request-Id",
    Vary: "Origin"
  };
}

function preflightResponse(request: Request, config: EdgeConfig): Response {
  if (!originAllowed(request, config)) {
    return jsonResponse(
      {
        error: "origin_not_allowed",
        success: false
      },
      403,
      config,
      request
    );
  }

  return withEdgeHeaders(
    new Response(null, {
      headers: {
        ...corsHeaders(request, config),
        "Access-Control-Allow-Headers":
          request.headers.get("Access-Control-Request-Headers") ?? defaultAllowedHeaders,
        "Access-Control-Allow-Methods": "GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS",
        "Access-Control-Max-Age": "600",
        "Cache-Control": "no-store"
      },
      status: 204
    }),
    config,
    request
  );
}

function getRequestId(request: Request): string {
  return request.headers.get("X-Digentra-Request-Id") ?? crypto.randomUUID();
}

function createUpstreamRequest(
  request: Request,
  targetOrigin: URL,
  requestId: string,
  config: EdgeConfig
): Request {
  const sourceUrl = new URL(request.url);
  const upstreamUrl = new URL(sourceUrl.pathname + sourceUrl.search, targetOrigin);
  const headers = new Headers(request.headers);

  for (const header of hopByHopHeaders) {
    headers.delete(header);
  }

  headers.set("X-Digentra-Edge", "cloudflare");
  headers.set("X-Digentra-Edge-Deployment", config.deploymentId);
  headers.set("X-Digentra-Edge-Release-Channel", config.releaseChannel);
  headers.set("X-Digentra-Edge-Security-Policy", config.securityPolicyId);
  headers.set("X-Digentra-Request-Id", requestId);
  headers.set("X-Forwarded-Host", sourceUrl.host);
  headers.set("X-Forwarded-Proto", "https");

  const init: RequestInit = {
    headers,
    method: request.method,
    redirect: "manual"
  };

  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = request.body;
  }

  return new Request(upstreamUrl, init);
}

function withEdgeHeaders(
  response: Response,
  config: EdgeConfig,
  request: Request,
  requestId = getRequestId(request)
): Response {
  const headers = new Headers(response.headers);

  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Permitted-Cross-Domain-Policies", "none");
  headers.set("Origin-Agent-Cluster", "?1");
  headers.set("X-Digentra-Edge", "cloudflare");
  headers.set("X-Digentra-Edge-Deployment", config.deploymentId);
  headers.set("X-Digentra-Edge-Release-Channel", config.releaseChannel);
  headers.set("X-Digentra-Edge-Security-Policy", config.securityPolicyId);
  headers.set("X-Digentra-Request-Id", requestId);
  headers.set("X-Frame-Options", "DENY");

  if (!headers.has("Cache-Control")) {
    headers.set("Cache-Control", "no-store");
  }

  if (!headers.has("Content-Security-Policy")) {
    headers.set("Content-Security-Policy", `frame-ancestors ${config.frameAncestors}`);
  }

  if (config.isProduction) {
    headers.set(
      "Strict-Transport-Security",
      `max-age=${config.hstsMaxAge}; includeSubDomains; preload`
    );
  }

  for (const [key, value] of Object.entries(corsHeaders(request, config))) {
    headers.set(key, value);
  }

  return new Response(response.body, {
    headers,
    status: response.status,
    statusText: response.statusText
  });
}

async function handleRequest(request: Request, env: EdgeEnv): Promise<Response> {
  const config = loadConfig(env);
  const url = new URL(request.url);

  if (!config.allowedHosts.has(url.host)) {
    return jsonResponse(
      {
        error: "host_not_allowed",
        success: false
      },
      421,
      config,
      request
    );
  }

  if (request.method === "OPTIONS") {
    return preflightResponse(request, config);
  }

  if (!originAllowed(request, config)) {
    return jsonResponse(
      {
        error: "origin_not_allowed",
        success: false
      },
      403,
      config,
      request
    );
  }

  if (url.pathname === "/healthz") {
    return jsonResponse(
      {
        edge: "cloudflare",
        ok: true,
        service: "digentra-classroom"
      },
      200,
      config,
      request
    );
  }

  if (
    config.requireTenantHeader &&
    isEnterpriseApiRequest(url) &&
    !request.headers.get("X-Digentra-Tenant-Id")
  ) {
    return jsonResponse(
      {
        error: "tenant_header_required",
        success: false
      },
      400,
      config,
      request
    );
  }

  const requestId = getRequestId(request);
  const upstreamRequest = createUpstreamRequest(
    request,
    isApiRequest(url) ? config.apiOrigin : config.webOrigin,
    requestId,
    config
  );
  const upstreamResponse = await fetch(upstreamRequest);

  return withEdgeHeaders(upstreamResponse, config, request, requestId);
}

export default {
  fetch(request: Request, env: EdgeEnv, _context: WorkerExecutionContext): Promise<Response> {
    return handleRequest(request, env);
  }
};
