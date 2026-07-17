import { redactEnterpriseKnownCredentialText } from "../../src/features/enterprise/enterpriseSecretTextRedaction";

export const workerPreRoutingObservationRouteId = "/[pre-routing]";
export const workerUnmatchedObservationRouteId = "/[unmatched]";

const workerObservationRouteTemplatePattern = /^\/[A-Za-z0-9._~/:*-]{0,239}$/;
const workerObservationSensitiveRoutePattern =
  /(?:sk-(?:proj-)?[A-Za-z0-9_-]{16,}|dst1\.[A-Za-z0-9_-]{16,768}\.[A-Za-z0-9_-]{32,128}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|AIza[0-9A-Za-z_-]{20,}|ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9]{16,}_[A-Za-z0-9_]{20,}|(?:AKIA|ASIA)[0-9A-Z]{16})/i;
const workerObservationRedactionSentinel = "[digentra-observation-route-redacted]";

export type WorkerRequestObservationConfig = {
  releaseChannel: string;
};

export type WorkerRequestObservationContext = {
  waitUntil(promise: Promise<unknown>): void;
};

export function workerObservationRouteId(routeTemplate: string | undefined): string {
  const candidate = routeTemplate?.trim() ?? "";

  if (
    candidate === workerPreRoutingObservationRouteId ||
    candidate === workerUnmatchedObservationRouteId
  ) {
    return candidate;
  }

  return candidate &&
    workerObservationRouteTemplatePattern.test(candidate) &&
    !workerObservationSensitiveRoutePattern.test(candidate) &&
    redactEnterpriseKnownCredentialText(
      candidate,
      workerObservationRedactionSentinel
    ) === candidate
    ? candidate
    : workerUnmatchedObservationRouteId;
}

export function scheduleRequestObservation(input: {
  config: WorkerRequestObservationConfig;
  context: WorkerRequestObservationContext;
  method: string;
  requestId: string;
  routeTemplate?: string;
  serviceName: string;
  startedAt: number;
  status: number;
}): void {
  input.context.waitUntil(
    Promise.resolve().then(() => {
      console.info(
        JSON.stringify({
          durationMs: Math.max(0, Date.now() - input.startedAt),
          identityContext: "enterprise_audit_log",
          level: "info",
          method: input.method.trim().toUpperCase(),
          path: workerObservationRouteId(input.routeTemplate),
          releaseChannel: input.config.releaseChannel,
          requestId: input.requestId,
          service: input.serviceName,
          status: input.status,
          timestamp: new Date().toISOString()
        })
      );
    })
  );
}
