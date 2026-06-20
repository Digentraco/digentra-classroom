const defaultMaxFutureSkewMs = 5 * 60 * 1000;
const isoTimestampPrefixPattern = /^\d{4}-\d{2}-\d{2}T/;

export class EnterpriseTemporalValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnterpriseTemporalValidationError";
  }
}

export interface NormalizeEnterpriseTimestampOptions {
  allowFuture?: boolean;
  fallback?: unknown;
  fieldName: string;
  maxFutureSkewMs?: number;
  min?: string;
  minFieldName?: string;
  now?: Date;
}

function coerceTimestampValue(value: unknown, fallback: unknown, fieldName: string): string {
  const candidate = value === undefined || value === null || value === "" ? fallback : value;

  if (typeof candidate !== "string" || !candidate.trim()) {
    throw new EnterpriseTemporalValidationError(`${fieldName} must be an ISO timestamp.`);
  }

  return candidate.trim();
}

function parseIsoTimestamp(value: string, fieldName: string): number {
  if (!isoTimestampPrefixPattern.test(value)) {
    throw new EnterpriseTemporalValidationError(`${fieldName} must be an ISO timestamp.`);
  }

  const parsed = Date.parse(value);

  if (!Number.isFinite(parsed)) {
    throw new EnterpriseTemporalValidationError(`${fieldName} must be a valid ISO timestamp.`);
  }

  return parsed;
}

export function normalizeEnterpriseTimestamp(
  value: unknown,
  options: NormalizeEnterpriseTimestampOptions
): string {
  const timestamp = coerceTimestampValue(value, options.fallback, options.fieldName);
  const timestampMs = parseIsoTimestamp(timestamp, options.fieldName);
  const nowMs = (options.now ?? new Date()).getTime();
  const maxFutureSkewMs = options.maxFutureSkewMs ?? defaultMaxFutureSkewMs;

  if (!options.allowFuture && timestampMs > nowMs + maxFutureSkewMs) {
    throw new EnterpriseTemporalValidationError(
      `${options.fieldName} cannot be more than ${maxFutureSkewMs}ms in the future.`
    );
  }

  if (options.min) {
    const minMs = parseIsoTimestamp(options.min, options.minFieldName ?? "minimum timestamp");

    if (timestampMs < minMs) {
      throw new EnterpriseTemporalValidationError(
        `${options.fieldName} must be greater than or equal to ${
          options.minFieldName ?? "minimum timestamp"
        }.`
      );
    }
  }

  return new Date(timestampMs).toISOString();
}

export function normalizeEnterpriseCreatedAt(
  value: unknown,
  options: Omit<NormalizeEnterpriseTimestampOptions, "allowFuture">
): string {
  return normalizeEnterpriseTimestamp(value, {
    ...options,
    allowFuture: false
  });
}
