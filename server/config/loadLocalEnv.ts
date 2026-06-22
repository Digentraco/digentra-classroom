import { existsSync } from "fs";
import path from "path";
import { config as loadDotenvFile } from "dotenv";
import { evaluateProductionRuntime } from "./productionRuntime";

export interface LocalEnvLoadResult {
  loaded: boolean;
  path?: string;
  reason?: string;
}

let cachedResult: LocalEnvLoadResult | undefined;

export function resetLocalEnvLoaderForTests(): void {
  cachedResult = undefined;
}

function normalizedEnvValue(value: string | undefined): string {
  return value?.trim().toLowerCase() ?? "";
}

export function loadLocalEnv(options: {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
} = {}): LocalEnvLoadResult {
  if (cachedResult) {
    return cachedResult;
  }

  const env = options.env ?? process.env;
  const explicitToggle = normalizedEnvValue(env.DIGENTRA_LOAD_DOTENV);

  if (["0", "false", "no"].includes(explicitToggle)) {
    cachedResult = { loaded: false, reason: "disabled" };
    return cachedResult;
  }

  if (normalizedEnvValue(env.NODE_ENV) === "test" || env.VITEST) {
    cachedResult = { loaded: false, reason: "test-runtime" };
    return cachedResult;
  }

  if (evaluateProductionRuntime(env).isProduction) {
    cachedResult = { loaded: false, reason: "production-runtime" };
    return cachedResult;
  }

  const envFilePath = env.DIGENTRA_DOTENV_PATH?.trim()
    ? path.resolve(options.cwd ?? process.cwd(), env.DIGENTRA_DOTENV_PATH.trim())
    : path.resolve(options.cwd ?? process.cwd(), ".env");

  if (!existsSync(envFilePath)) {
    cachedResult = { loaded: false, path: envFilePath, reason: "missing" };
    return cachedResult;
  }

  const result = loadDotenvFile({
    quiet: true,
    path: envFilePath,
    override: false,
    processEnv: env
  });

  if (result.error) {
    throw new Error(`Could not load local environment file ${envFilePath}: ${result.error.message}`);
  }

  cachedResult = { loaded: true, path: envFilePath };
  return cachedResult;
}

loadLocalEnv();
