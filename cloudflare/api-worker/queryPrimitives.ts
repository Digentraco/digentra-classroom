import {
  workerAiOperationsEvidenceCategorySet,
  workerAiOperationsEvidenceExportProfiles,
  workerAiOperationsEvidenceStatuses,
  type WorkerAiOperationsEvidenceCategory,
  type WorkerAiOperationsEvidenceExportProfile,
  type WorkerAiOperationsEvidenceFilter,
  type WorkerAiOperationsEvidenceStatus
} from "./aiOperationsEvidencePrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export function boundedTextQueryParam(
  params: URLSearchParams,
  key: string,
  maxLength: number
): string | undefined {
  if (params.getAll(key).length > 1) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  const value = params.get(key);

  if (value === null) {
    return undefined;
  }

  const trimmed = value.trim();

  if (!trimmed || trimmed.length > maxLength) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  return trimmed;
}

export function boundedIntegerQueryParam(
  params: URLSearchParams,
  key: string,
  min: number,
  max: number
): number | undefined {
  if (params.getAll(key).length > 1) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  const value = params.get(key);

  if (value === null) {
    return undefined;
  }

  const trimmed = value.trim();

  if (!/^\d+$/.test(trimmed)) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  const parsed = Number(trimmed);

  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  return parsed;
}

function aiOperationsEvidenceCategoryQueryParam(
  params: URLSearchParams
): WorkerAiOperationsEvidenceCategory | undefined {
  const value = params.get("category")?.trim();

  if (!value) {
    return undefined;
  }

  if (
    !workerAiOperationsEvidenceCategorySet.has(
      value as WorkerAiOperationsEvidenceCategory
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  return value as WorkerAiOperationsEvidenceCategory;
}

function aiOperationsEvidenceStatusQueryParam(
  params: URLSearchParams
): WorkerAiOperationsEvidenceStatus | undefined {
  const value = params.get("status")?.trim();

  if (!value) {
    return undefined;
  }

  if (
    !workerAiOperationsEvidenceStatuses.has(
      value as WorkerAiOperationsEvidenceStatus
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  return value as WorkerAiOperationsEvidenceStatus;
}

function aiOperationsEvidenceExportProfileQueryParam(
  params: URLSearchParams
): WorkerAiOperationsEvidenceExportProfile | undefined {
  const value = params.get("exportProfile")?.trim();

  if (!value) {
    return undefined;
  }

  if (
    !workerAiOperationsEvidenceExportProfiles.has(
      value as WorkerAiOperationsEvidenceExportProfile
    )
  ) {
    throw new WorkerAuthorizationError(400, "invalid_query_parameter");
  }

  return value as WorkerAiOperationsEvidenceExportProfile;
}

export function aiOperationsEvidenceFiltersFromRequest(
  request: Request
): WorkerAiOperationsEvidenceFilter {
  const params = new URL(request.url).searchParams;

  return {
    category: aiOperationsEvidenceCategoryQueryParam(params),
    exportProfile: aiOperationsEvidenceExportProfileQueryParam(params),
    limit: boundedIntegerQueryParam(params, "limit", 1, 100),
    releaseGate: boundedTextQueryParam(params, "releaseGate", 160),
    status: aiOperationsEvidenceStatusQueryParam(params)
  };
}

export function aiGenerationJobsLimitFromRequest(request: Request): number {
  const params = new URL(request.url).searchParams;

  return boundedIntegerQueryParam(params, "limit", 1, 100) ?? 25;
}

export function aiMediaAssetsLimitFromRequest(request: Request): number {
  const params = new URL(request.url).searchParams;

  return boundedIntegerQueryParam(params, "limit", 1, 100) ?? 25;
}

export function aiMediaAssetAccessExpiresFromRequest(request: Request): number | undefined {
  const params = new URL(request.url).searchParams;

  return boundedIntegerQueryParam(params, "expiresInSeconds", 60, 3600);
}
