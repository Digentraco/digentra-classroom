import {
  applyEnterpriseHeaders,
  applyWorkerHstsHeader,
  applyWorkerSecurityHeaders,
  safeJson,
  type WorkerEnterpriseHeaderConfig
} from "./responsePrimitives";
import { workerObservationRouteId } from "./requestObservation";

export type WorkerUnhandledErrorResponseInput = {
  config?: WorkerEnterpriseHeaderConfig;
  error: unknown;
  request: Request;
  requestId: string;
  routeTemplate?: string;
  safeErrorType(error: unknown): string;
  serviceName: string;
  startedAt: number;
};

export function workerUnhandledErrorResponse(
  input: WorkerUnhandledErrorResponseInput
): Response {
  console.error(
    JSON.stringify({
      durationMs: Math.max(0, Date.now() - input.startedAt),
      error: "api_worker_unhandled_error",
      errorType: input.safeErrorType(input.error),
      identityContext: "enterprise_audit_log",
      level: "error",
      method: input.request.method.trim().toUpperCase(),
      path: workerObservationRouteId(input.routeTemplate),
      requestId: input.requestId,
      service: input.serviceName,
      status: 500,
      timestamp: new Date().toISOString()
    })
  );

  const response = safeJson(
    {
      error: "internal_error",
      requestId: input.requestId,
      success: false
    },
    500
  );

  applyWorkerSecurityHeaders(response, input.config?.frameAncestors ?? "'none'");
  response.headers.set("X-Digentra-Request-Id", input.requestId);

  if (
    new URL(input.request.url).protocol === "https:" &&
    (!input.config || input.config.isProduction)
  ) {
    applyWorkerHstsHeader(response, input.config?.hstsMaxAge);
  }

  if (input.config) {
    applyEnterpriseHeaders(response, input.config, input.requestId);
  }

  return response;
}
