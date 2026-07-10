import { isoTimestamp } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type UsageReportPeriod = {
  periodEnd: string;
  periodStart: string;
};

function usageReportDateQueryParam(
  params: URLSearchParams,
  key: "periodEnd" | "periodStart"
): string | undefined {
  if (params.getAll(key).length > 1) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  const value = params.get(key);

  if (value === null) {
    return undefined;
  }

  const timestamp = isoTimestamp(value);

  if (!timestamp) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  return timestamp;
}

export function usageReportPeriodFromRequest(request: Request): UsageReportPeriod {
  const params = new URL(request.url).searchParams;
  const periodEnd = usageReportDateQueryParam(params, "periodEnd") ?? new Date().toISOString();
  const periodStart =
    usageReportDateQueryParam(params, "periodStart") ??
    new Date(Date.parse(periodEnd) - 30 * 24 * 60 * 60 * 1000).toISOString();

  if (Date.parse(periodStart) > Date.parse(periodEnd)) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  return {
    periodEnd,
    periodStart
  };
}
