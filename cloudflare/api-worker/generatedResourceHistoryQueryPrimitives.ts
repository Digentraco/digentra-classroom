import { boundedIntegerQueryParam } from "./queryPrimitives";

export function generatedResourceHistoryLimitFromRequest(request: Request): number {
  const params = new URL(request.url).searchParams;

  return boundedIntegerQueryParam(params, "limit", 1, 100) ?? 50;
}
