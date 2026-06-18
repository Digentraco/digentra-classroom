export interface EnterpriseEvidenceTenantEnvironment {
  APP_ENV?: string;
  ENTERPRISE_EVIDENCE_TENANT_ID?: string;
  ENTERPRISE_RUNTIME_TENANT_ID?: string;
  EXPO_PUBLIC_ENTERPRISE_TENANT_ID?: string;
  NODE_ENV?: string;
  [key: string]: string | undefined;
}

export interface ResolveEnterpriseEvidenceTenantOptions {
  allowDefaultTenant?: boolean;
  defaultTenantExternalKey?: string;
  env?: EnterpriseEvidenceTenantEnvironment;
  explicitTenantExternalKey?: string;
  missingMessage?: string;
}

export const defaultEnterpriseEvidenceTenantExternalKey = "tenant_northview";

const tenantExternalKeyPattern = /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{1,127}$/;
const productionEnvironmentValues = new Set(["production", "prod"]);

function trimmed(value: string | undefined): string | undefined {
  const nextValue = value?.trim();

  return nextValue ? nextValue : undefined;
}

function isProductionEnvironment(env: EnterpriseEvidenceTenantEnvironment): boolean {
  return [env.APP_ENV, env.NODE_ENV]
    .map((value) => value?.trim().toLowerCase())
    .some((value) => Boolean(value && productionEnvironmentValues.has(value)));
}

function assertTenantExternalKey(value: string, sourceName: string): string {
  if (!tenantExternalKeyPattern.test(value)) {
    throw new Error(`${sourceName} must be a server-side tenant external key.`);
  }

  return value;
}

export function resolveEnterpriseEvidenceTenantExternalKey(
  options: ResolveEnterpriseEvidenceTenantOptions = {}
): string {
  const env = options.env ?? process.env;
  const explicitTenantExternalKey = trimmed(options.explicitTenantExternalKey);
  const evidenceTenantExternalKey = trimmed(env.ENTERPRISE_EVIDENCE_TENANT_ID);
  const runtimeTenantExternalKey = trimmed(env.ENTERPRISE_RUNTIME_TENANT_ID);
  const publicTenantExternalKey = trimmed(env.EXPO_PUBLIC_ENTERPRISE_TENANT_ID);

  if (explicitTenantExternalKey) {
    return assertTenantExternalKey(explicitTenantExternalKey, "--tenant-id");
  }

  if (evidenceTenantExternalKey) {
    return assertTenantExternalKey(
      evidenceTenantExternalKey,
      "ENTERPRISE_EVIDENCE_TENANT_ID"
    );
  }

  if (runtimeTenantExternalKey) {
    return assertTenantExternalKey(runtimeTenantExternalKey, "ENTERPRISE_RUNTIME_TENANT_ID");
  }

  if (publicTenantExternalKey && isProductionEnvironment(env)) {
    throw new Error(
      "EXPO_PUBLIC_ENTERPRISE_TENANT_ID cannot select database operations tenants. Set ENTERPRISE_EVIDENCE_TENANT_ID or pass --tenant-id."
    );
  }

  if (options.allowDefaultTenant) {
    return assertTenantExternalKey(
      options.defaultTenantExternalKey ?? defaultEnterpriseEvidenceTenantExternalKey,
      "default enterprise evidence tenant"
    );
  }

  throw new Error(
    options.missingMessage ??
      "Provide --tenant-id or ENTERPRISE_EVIDENCE_TENANT_ID for database operations tenant authority."
  );
}
