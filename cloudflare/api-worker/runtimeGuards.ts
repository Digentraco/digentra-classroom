type WorkerHostGuardConfig = {
  allowedHosts: ReadonlySet<string>;
  isProduction: boolean;
};

const forbiddenRuntimeBindings = [
  "CLERK_SECRET_KEY",
  "DATABASE_URL",
  "DATABASE_MIGRATION_URL",
  "DATABASE_BACKUP_URL",
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "FAL_KEY",
  "ENTERPRISE_SESSION_TOKEN_SECRET"
];

export function isAllowedHost(request: Request, config: WorkerHostGuardConfig): boolean {
  if (config.allowedHosts.size === 0) {
    return !config.isProduction;
  }

  return config.allowedHosts.has(new URL(request.url).host);
}

export function hasForbiddenRuntimeBinding(env: object): boolean {
  const runtimeEnv = env as Record<string, unknown>;

  for (let index = 0; index < forbiddenRuntimeBindings.length; index += 1) {
    const key = forbiddenRuntimeBindings[index];

    if (runtimeEnv[key] !== undefined) {
      return true;
    }
  }

  return false;
}
