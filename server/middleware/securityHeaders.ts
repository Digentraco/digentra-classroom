import type { NextFunction, Request, Response } from "express";
import type { RuntimeConfig } from "../config/runtimeConfig";

export function createSecurityHeadersMiddleware(config: RuntimeConfig) {
  return function securityHeadersMiddleware(
    _request: Request,
    response: Response,
    next: NextFunction
  ) {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("X-Frame-Options", "DENY");
    response.setHeader("X-Permitted-Cross-Domain-Policies", "none");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("Origin-Agent-Cluster", "?1");
    response.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    response.setHeader("Cross-Origin-Resource-Policy", "same-site");
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    response.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
    );

    if (config.isProduction) {
      response.setHeader(
        "Strict-Transport-Security",
        "max-age=63072000; includeSubDomains; preload"
      );
    }

    next();
  };
}
