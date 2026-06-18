export type EnterpriseStateBackend = "file" | "postgres";

export interface EnterpriseRuntimeEnvironment {
  APP_ENV?: string;
  CLOUDFLARE_ENV?: string;
  DEPLOYMENT_TARGET?: string;
  ENTERPRISE_STATE_BACKEND?: string;
  NODE_ENV?: string;
}

function normalizedEnvValue(value: string | undefined): string {
  return value?.trim().toLowerCase() ?? "";
}

export function isEnterpriseProductionRuntime(
  env: EnterpriseRuntimeEnvironment = process.env
): boolean {
  const appEnv = normalizedEnvValue(env.APP_ENV);
  const cloudflareEnv = normalizedEnvValue(env.CLOUDFLARE_ENV);
  const deploymentTarget = normalizedEnvValue(env.DEPLOYMENT_TARGET);
  const nodeEnv = normalizedEnvValue(env.NODE_ENV);

  return (
    appEnv === "production" ||
    cloudflareEnv === "production" ||
    (deploymentTarget === "cloudflare" && nodeEnv === "production")
  );
}

export function resolveEnterpriseStateBackend(
  value?: string,
  env: EnterpriseRuntimeEnvironment = process.env
): EnterpriseStateBackend {
  const backend = normalizedEnvValue(value ?? env.ENTERPRISE_STATE_BACKEND) || "file";

  if (backend === "file" || backend === "postgres") {
    if (backend !== "postgres" && isEnterpriseProductionRuntime(env)) {
      throw new Error(
        "ENTERPRISE_STATE_BACKEND must be \"postgres\" for enterprise production runtime."
      );
    }

    return backend;
  }

  throw new Error(
    "ENTERPRISE_STATE_BACKEND must be either \"file\" or \"postgres\"."
  );
}

export function shouldUsePostgresEnterpriseState(): boolean {
  return resolveEnterpriseStateBackend() === "postgres";
}
