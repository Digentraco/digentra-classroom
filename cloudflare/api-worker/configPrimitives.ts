export type WorkerGenerateResourceTextProvider = "google" | "openai";

export type WorkerAppRateLimitStore = "disabled" | "postgres";

type WorkerConfigPrimitiveEnv = {
  ENTERPRISE_SESSION_TOKEN_AUDIENCE?: string;
  WORKER_APP_RATE_LIMIT_REQUIRED?: string;
  WORKER_APP_RATE_LIMIT_STORE?: string;
  WORKER_GENERATE_RESOURCE_TEXT_MODEL?: string;
  WORKER_GENERATE_RESOURCE_TEXT_PROVIDER?: string;
};

const defaultSessionTokenAudience = "digentra-classroom-api";
export const enterpriseSessionTokenAudiencePattern = /^[A-Za-z0-9][A-Za-z0-9_.:-]{2,120}$/;

export function generateResourceTextProviderFromEnv(
  env: Pick<WorkerConfigPrimitiveEnv, "WORKER_GENERATE_RESOURCE_TEXT_PROVIDER">
): WorkerGenerateResourceTextProvider {
  return env.WORKER_GENERATE_RESOURCE_TEXT_PROVIDER?.trim() === "openai"
    ? "openai"
    : "google";
}

export function generateResourceTextModelFromEnv(
  env: Pick<
    WorkerConfigPrimitiveEnv,
    "WORKER_GENERATE_RESOURCE_TEXT_MODEL" | "WORKER_GENERATE_RESOURCE_TEXT_PROVIDER"
  >
): string {
  const configured = env.WORKER_GENERATE_RESOURCE_TEXT_MODEL?.trim();

  if (configured) {
    if (configured.length > 240 || /[\u0000-\u001F\u007F]/.test(configured)) {
      throw new Error("WORKER_GENERATE_RESOURCE_TEXT_MODEL is invalid.");
    }

    return configured;
  }

  return generateResourceTextProviderFromEnv(env) === "google"
    ? "gemini-3.5-flash"
    : "gpt-5.4";
}

export function boolEnabled(value: string | undefined, fallback: boolean): boolean {
  if (!value?.trim()) {
    return fallback;
  }

  return ["1", "true", "yes", "on", "required"].includes(value.trim().toLowerCase());
}

export function boundedIntegerEnv<Env extends object>(
  env: Env,
  key: keyof Env & string,
  fallback: number,
  min: number,
  max: number
): number {
  const value = env[key];

  if (typeof value !== "string" || !value.trim()) {
    return fallback;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${key} must be an integer between ${min} and ${max}.`);
  }

  return parsed;
}

export function parseList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function headerValue(value: string | undefined, fallback: string): string {
  return value?.trim() || fallback;
}

export function sessionTokenAudienceFor(
  env: Pick<WorkerConfigPrimitiveEnv, "ENTERPRISE_SESSION_TOKEN_AUDIENCE">,
  isProduction: boolean,
  fallbackAudience = defaultSessionTokenAudience
): string {
  const audience = env.ENTERPRISE_SESSION_TOKEN_AUDIENCE?.trim();

  if (!audience) {
    if (isProduction) {
      throw new Error("ENTERPRISE_SESSION_TOKEN_AUDIENCE is required for production API Workers.");
    }

    return fallbackAudience;
  }

  if (!enterpriseSessionTokenAudiencePattern.test(audience)) {
    throw new Error("ENTERPRISE_SESSION_TOKEN_AUDIENCE must be a bounded product audience.");
  }

  return audience;
}

export function workerAppRateLimitStoreFor(
  env: Pick<
    WorkerConfigPrimitiveEnv,
    "WORKER_APP_RATE_LIMIT_REQUIRED" | "WORKER_APP_RATE_LIMIT_STORE"
  >,
  isProduction: boolean
): WorkerAppRateLimitStore {
  const store = env.WORKER_APP_RATE_LIMIT_STORE?.trim().toLowerCase();
  const rateLimitRequired = boolEnabled(env.WORKER_APP_RATE_LIMIT_REQUIRED, false);

  if (!isProduction && !rateLimitRequired) {
    return "disabled";
  }

  if (!store) {
    if (isProduction || rateLimitRequired) {
      throw new Error("WORKER_APP_RATE_LIMIT_STORE is required for production API Workers.");
    }

    return "disabled";
  }

  if (store !== "disabled" && store !== "postgres") {
    throw new Error("WORKER_APP_RATE_LIMIT_STORE must be disabled or postgres.");
  }

  if (isProduction && store !== "postgres") {
    throw new Error("WORKER_APP_RATE_LIMIT_STORE must be postgres in production.");
  }

  return store;
}
