import { sanitizeEnterpriseSnapshotReferences } from "./enterpriseSnapshotScope";

type PostgresJson = Record<string, unknown> | unknown[];

export function sanitizeEnterpriseJsonForPersistence<T>(value: T): T {
  return sanitizeEnterpriseSnapshotReferences(value);
}

export function enterpriseJsonForPostgres(value: unknown): PostgresJson {
  return JSON.parse(
    JSON.stringify(sanitizeEnterpriseJsonForPersistence(value ?? {}))
  ) as PostgresJson;
}

export function enterpriseJsonStringForPostgres(value: unknown): string {
  return JSON.stringify(sanitizeEnterpriseJsonForPersistence(value ?? {}));
}
