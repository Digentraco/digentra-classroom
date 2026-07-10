import type { AiOutboxEventsFilter } from "./aiJobsMediaReadModel";
import { boundedIntegerQueryParam } from "./queryPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type EnterpriseOutboxEventStatus = "pending" | "processing" | "sent" | "failed";

const enterpriseOutboxEventStatuses = new Set<EnterpriseOutboxEventStatus>([
  "pending",
  "processing",
  "sent",
  "failed"
]);

function aiOutboxEventStatusQueryParam(
  params: URLSearchParams
): EnterpriseOutboxEventStatus | undefined {
  if (params.getAll("status").length > 1) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  const value = params.get("status")?.trim();

  if (!value) {
    return undefined;
  }

  if (!enterpriseOutboxEventStatuses.has(value as EnterpriseOutboxEventStatus)) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  return value as EnterpriseOutboxEventStatus;
}

export function aiOutboxEventsFiltersFromRequest(
  request: Request
): AiOutboxEventsFilter<EnterpriseOutboxEventStatus> {
  const params = new URL(request.url).searchParams;

  return {
    limit: boundedIntegerQueryParam(params, "limit", 1, 100),
    status: aiOutboxEventStatusQueryParam(params)
  };
}
