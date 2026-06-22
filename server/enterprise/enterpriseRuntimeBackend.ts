import {
  isProductionRuntime,
  type ProductionRuntimeEnvironment
} from "../config/productionRuntime";

export type EnterpriseStateBackend = "file" | "postgres";

export interface EnterpriseRuntimeEnvironment extends ProductionRuntimeEnvironment {
  ENTERPRISE_STATE_BACKEND?: string;
}

function normalizedEnvValue(value: string | undefined): string {
  return value?.trim().toLowerCase() ?? "";
}

export function isEnterpriseProductionRuntime(
  env: EnterpriseRuntimeEnvironment = process.env
): boolean {
  return isProductionRuntime(env);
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
