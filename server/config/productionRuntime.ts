export interface ProductionRuntimeEnvironment {
  APP_ENV?: string;
  CLOUDFLARE_ENV?: string;
  DEPLOYMENT_TARGET?: string;
  NODE_ENV?: string;
}

export interface ProductionRuntimeEvaluation {
  isProduction: boolean;
  signals: string[];
}

function normalizedEnvValue(value: string | undefined): string {
  return value?.trim().toLowerCase() ?? "";
}

export function evaluateProductionRuntime(
  env: ProductionRuntimeEnvironment = process.env
): ProductionRuntimeEvaluation {
  const appEnv = normalizedEnvValue(env.APP_ENV);
  const cloudflareEnv = normalizedEnvValue(env.CLOUDFLARE_ENV);
  const deploymentTarget = normalizedEnvValue(env.DEPLOYMENT_TARGET);
  const nodeEnv = normalizedEnvValue(env.NODE_ENV);
  const signals = [
    appEnv === "production" ? "APP_ENV=production" : undefined,
    cloudflareEnv === "production" ? "CLOUDFLARE_ENV=production" : undefined,
    nodeEnv === "production" ? "NODE_ENV=production" : undefined,
    deploymentTarget === "cloudflare-production"
      ? "DEPLOYMENT_TARGET=cloudflare-production"
      : undefined,
    deploymentTarget === "cloudflare" && nodeEnv === "production"
      ? "DEPLOYMENT_TARGET=cloudflare+NODE_ENV=production"
      : undefined
  ].filter((signal): signal is string => Boolean(signal));

  return {
    isProduction: signals.length > 0,
    signals
  };
}

export function isProductionRuntime(
  env: ProductionRuntimeEnvironment = process.env
): boolean {
  return evaluateProductionRuntime(env).isProduction;
}
