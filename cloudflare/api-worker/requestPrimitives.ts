export type WorkerHyperdriveEnv = {
  HYPERDRIVE?: {
    connectionString?: string;
  };
};

export const tenantExternalKeyPattern = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/;
export const workerPathParamPattern = /^[A-Za-z0-9_.:-]{1,160}$/;

export function requestIdFor(request: Request): string {
  return request.headers.get("X-Digentra-Request-Id") ?? crypto.randomUUID();
}

export function hyperdriveConfigured(env: WorkerHyperdriveEnv): boolean {
  return Boolean(env.HYPERDRIVE?.connectionString?.trim());
}

export function uuidFromHex(hex: string): string {
  const normalized = hex.slice(0, 32).padEnd(32, "0").split("");

  normalized[12] = "5";
  normalized[16] = ((parseInt(normalized[16] ?? "0", 16) & 0x3) | 0x8).toString(16);

  const value = normalized.join("");

  return [
    value.slice(0, 8),
    value.slice(8, 12),
    value.slice(12, 16),
    value.slice(16, 20),
    value.slice(20, 32)
  ].join("-");
}

export async function workerLegacyIdToUuid(
  scope: string,
  legacyId: string | undefined
): Promise<string> {
  const input = new TextEncoder().encode(`digentra-classroom:${scope}:${legacyId || "missing"}`);
  const digest = await crypto.subtle.digest("SHA-256", input);
  const hex = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  return uuidFromHex(hex);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function timestampMs(value: unknown): number | undefined {
  const parsed = typeof value === "string" || value instanceof Date ? Date.parse(String(value)) : NaN;

  return Number.isFinite(parsed) ? parsed : undefined;
}

export function boundedNumber(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
}

export function nonNegativeInteger(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.round(value))
    : fallback;
}

export function isoTimestamp(value: unknown): string | undefined {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value.toISOString();
  }

  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }

  const timestamp = Date.parse(value);

  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : undefined;
}

export function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
    : [];
}

export function isValidTenantExternalKey(value: string | undefined): value is string {
  return Boolean(value && tenantExternalKeyPattern.test(value));
}

export function validatedTenantExternalKey(request: Request): string | undefined {
  const tenantExternalKey = request.headers.get("X-Digentra-Tenant-Id")?.trim();

  return isValidTenantExternalKey(tenantExternalKey) ? tenantExternalKey : undefined;
}
