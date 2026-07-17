export interface ProductionRuntimeEnvironment {
  [key: string]: string | undefined;
  AI_DEFAULT_IMAGE_PROVIDER?: string;
  AI_DEFAULT_MEDIA_PROVIDER?: string;
  AI_DEFAULT_MODEL3D_PROVIDER?: string;
  AI_DEFAULT_MULTIMODAL_PROVIDER?: string;
  AI_DEFAULT_TEXT_PROVIDER?: string;
  AI_DEFAULT_VIDEO_PROVIDER?: string;
  ALLOW_DEMO_GENERATION?: string;
  ALLOW_ROLE_OVERRIDE?: string;
  APP_ENV?: string;
  CLERK_JWKS_URL?: string;
  CLERK_JWT_AUDIENCE?: string;
  CLERK_JWT_ISSUER?: string;
  CLERK_SECRET_KEY?: string;
  CLERK_WEBHOOK_SECRET?: string;
  CLERK_WEBHOOK_SIGNING_SECRET?: string;
  CLOUDFLARE_ENV?: string;
  CORS_ALLOWED_ORIGINS?: string;
  DATABASE_PRODUCT_DATABASE_NAME?: string;
  DATABASE_URL?: string;
  DEPLOYMENT_TARGET?: string;
  ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET?: string;
  ENTERPRISE_AI_OUTBOX_WEBHOOK_URL?: string;
  ENTERPRISE_AI_WORKER_ENABLED?: string;
  ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS?: string;
  ENTERPRISE_AI_WORKER_POLL_STALE_SECONDS?: string;
  ENTERPRISE_AI_WORKER_TENANTS?: string;
  ENTERPRISE_AUTH_PROVIDER?: string;
  ENTERPRISE_INTEGRATION_ALLOWED_HOSTS?: string;
  ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY?: string;
  ENTERPRISE_METRICS_ACCESS_TOKEN?: string;
  ENTERPRISE_SESSION_TOKEN_AUDIENCE?: string;
  ENTERPRISE_SESSION_TOKEN_SECRET?: string;
  ENTERPRISE_SSO_JWKS_JSON?: string;
  ENTERPRISE_SSO_JWT_AUDIENCE?: string;
  ENTERPRISE_SSO_JWT_ISSUER?: string;
  ENTERPRISE_SSO_JWT_PUBLIC_KEY?: string;
  ENTERPRISE_SSO_JWT_TENANT_CLAIM?: string;
  ENTERPRISE_STATE_BACKEND?: string;
  FAL_KEY?: string;
  GEMINI_API_KEY?: string;
  GEMINI_TEXT_MODEL?: string;
  GOOGLE_GENERATIVE_AI_API_KEY?: string;
  NODE_ENV?: string;
  OPENAI_API_KEY?: string;
  OPENAI_IMAGE_MODEL?: string;
  RATE_LIMIT_STORE?: string;
  REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS?: string;
  REQUIRE_ENTERPRISE_SESSION?: string;
  REQUIRE_ENTERPRISE_SSO_JWT?: string;
  REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM?: string;
  REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH?: string;
  REQUIRE_SIGNED_ENTERPRISE_SESSION?: string;
}

export interface ProductionRuntimeEvaluation {
  isProduction: boolean;
  signals: string[];
}

export interface ProductionRuntimeRequirement {
  category: "ai" | "auth" | "database" | "edge" | "observability" | "runtime";
  details?: Record<string, unknown>;
  message: string;
  name: string;
  pass: boolean;
  required: boolean;
}

export interface ProductionRuntimeClassification extends ProductionRuntimeEvaluation {
  failureMessages: string[];
  failures: ProductionRuntimeRequirement[];
  isReady: boolean;
  requirements: ProductionRuntimeRequirement[];
}

export function normalizedProductionEnvValue(value: string | undefined): string {
  return value?.trim().toLowerCase() ?? "";
}

export function productionEnvValue(
  env: ProductionRuntimeEnvironment,
  key: keyof ProductionRuntimeEnvironment
): string {
  return env[key]?.trim() ?? "";
}

export function productionClerkWebhookSecretValue(
  env: ProductionRuntimeEnvironment
): string {
  return (
    productionEnvValue(env, "CLERK_WEBHOOK_SECRET") ||
    productionEnvValue(env, "CLERK_WEBHOOK_SIGNING_SECRET")
  );
}

export function productionClerkWebhookSecretConflict(
  env: ProductionRuntimeEnvironment
): boolean {
  const canonical = productionEnvValue(env, "CLERK_WEBHOOK_SECRET");
  const signingSecret = productionEnvValue(env, "CLERK_WEBHOOK_SIGNING_SECRET");

  return Boolean(canonical && signingSecret && canonical !== signingSecret);
}

export function isProductionPlaceholderValue(value: string): boolean {
  const normalized = value.trim().toLowerCase();

  return (
    !normalized ||
    normalized === "<set>" ||
    normalized === "<secret>" ||
    normalized === "changeme" ||
    normalized === "change-me" ||
    normalized === "placeholder" ||
    normalized === "example" ||
    normalized.includes("set-in-secret-manager") ||
    /^<[^>]+>$/.test(normalized)
  );
}

export function isConfiguredProductionValue(value: string | undefined, minLength = 1): boolean {
  const trimmed = value?.trim() ?? "";

  return trimmed.length >= minLength && !isProductionPlaceholderValue(trimmed);
}

export function productionEnvListValue(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function isProductionBooleanEnabled(value: string | undefined): boolean {
  return ["1", "true", "yes", "enabled", "require", "required"].includes(
    normalizedProductionEnvValue(value)
  );
}

export function isProductionHttpsUrl(value: string | undefined): boolean {
  try {
    return new URL(value?.trim() ?? "").protocol === "https:";
  } catch {
    return false;
  }
}

function positiveInteger(value: string | undefined): boolean {
  const parsed = Number(value?.trim() ?? "");
  return Number.isInteger(parsed) && parsed > 0;
}

function productionUrlWithProtocol(value: string | undefined, protocol: "https:"): boolean {
  try {
    const parsed = new URL(value?.trim() ?? "");
    return (
      parsed.protocol === protocol &&
      !parsed.username &&
      !parsed.password &&
      !parsed.search &&
      !parsed.hash
    );
  } catch {
    return false;
  }
}

function requirement(input: Omit<ProductionRuntimeRequirement, "pass"> & {
  pass: boolean;
}): ProductionRuntimeRequirement {
  return input;
}

function requiredValueRequirement(input: {
  category: ProductionRuntimeRequirement["category"];
  env: ProductionRuntimeEnvironment;
  key: keyof ProductionRuntimeEnvironment;
  minLength?: number;
  required: boolean;
}): ProductionRuntimeRequirement {
  const minLength = input.minLength ?? 1;
  const value = productionEnvValue(input.env, input.key);
  const configured = isConfiguredProductionValue(value, minLength);
  const missing = !value;
  const placeholder = Boolean(value) && isProductionPlaceholderValue(value);

  return requirement({
    category: input.category,
    details: {
      configured,
      minLength
    },
    message: missing
      ? `${String(input.key)} is required in production.`
      : placeholder
        ? `${String(input.key)} must be set from a real production secret or value.`
        : `${String(input.key)} must be at least ${minLength} characters in production.`,
    name: `${String(input.key).toLowerCase()}-configured`,
    pass: configured,
    required: input.required
  });
}

function clerkWebhookSecretRequirement(input: {
  env: ProductionRuntimeEnvironment;
  required: boolean;
}): ProductionRuntimeRequirement {
  const minLength = 24;
  const value = productionClerkWebhookSecretValue(input.env);
  const configured = isConfiguredProductionValue(value, minLength);
  const conflict = productionClerkWebhookSecretConflict(input.env);
  const missing = !value;
  const placeholder = Boolean(value) && isProductionPlaceholderValue(value);

  return requirement({
    category: "auth",
    details: {
      canonicalConfigured: Boolean(productionEnvValue(input.env, "CLERK_WEBHOOK_SECRET")),
      configured,
      conflict,
      minLength,
      signingSecretAliasConfigured: Boolean(
        productionEnvValue(input.env, "CLERK_WEBHOOK_SIGNING_SECRET")
      )
    },
    message: conflict
      ? "CLERK_WEBHOOK_SECRET and CLERK_WEBHOOK_SIGNING_SECRET must match when both are set."
      : missing
        ? "CLERK_WEBHOOK_SECRET or CLERK_WEBHOOK_SIGNING_SECRET is required in production."
        : placeholder
          ? "CLERK_WEBHOOK_SECRET must be set from a real production secret or value."
          : "CLERK_WEBHOOK_SECRET must be at least 24 characters in production.",
    name: "clerk_webhook_secret-configured",
    pass: configured && !conflict,
    required: input.required
  });
}

function exactValueRequirement(input: {
  category: ProductionRuntimeRequirement["category"];
  env: ProductionRuntimeEnvironment;
  expected: string;
  key: keyof ProductionRuntimeEnvironment;
  message?: string;
  required: boolean;
}): ProductionRuntimeRequirement {
  const actual = normalizedProductionEnvValue(input.env[input.key]);

  return requirement({
    category: input.category,
    details: {
      actual,
      expected: input.expected
    },
    message:
      input.message ??
      `${String(input.key)} must be ${input.expected} in production.`,
    name: `${String(input.key).toLowerCase()}-${input.expected}`,
    pass: actual === input.expected,
    required: input.required
  });
}

function enabledRequirement(input: {
  category: ProductionRuntimeRequirement["category"];
  env: ProductionRuntimeEnvironment;
  key: keyof ProductionRuntimeEnvironment;
  message?: string;
  required: boolean;
}): ProductionRuntimeRequirement {
  return requirement({
    category: input.category,
    details: {
      enabled: isProductionBooleanEnabled(input.env[input.key])
    },
    message:
      input.message ??
      `${String(input.key)} must be true in production.`,
    name: `${String(input.key).toLowerCase()}-enabled`,
    pass: isProductionBooleanEnabled(input.env[input.key]),
    required: input.required
  });
}

function disabledRequirement(input: {
  category: ProductionRuntimeRequirement["category"];
  env: ProductionRuntimeEnvironment;
  key: keyof ProductionRuntimeEnvironment;
  message?: string;
  required: boolean;
}): ProductionRuntimeRequirement {
  return requirement({
    category: input.category,
    details: {
      disabled: !isProductionBooleanEnabled(input.env[input.key])
    },
    message:
      input.message ??
      `${String(input.key)} must be false in production.`,
    name: `${String(input.key).toLowerCase()}-disabled`,
    pass: !isProductionBooleanEnabled(input.env[input.key]),
    required: input.required
  });
}

export function evaluateProductionRuntime(
  env: ProductionRuntimeEnvironment = process.env
): ProductionRuntimeEvaluation {
  const appEnv = normalizedProductionEnvValue(env.APP_ENV);
  const cloudflareEnv = normalizedProductionEnvValue(env.CLOUDFLARE_ENV);
  const deploymentTarget = normalizedProductionEnvValue(env.DEPLOYMENT_TARGET);
  const nodeEnv = normalizedProductionEnvValue(env.NODE_ENV);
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

export function classifyProductionRuntime(
  env: ProductionRuntimeEnvironment = process.env
): ProductionRuntimeClassification {
  const evaluation = evaluateProductionRuntime(env);
  const required = evaluation.isProduction;
  const deploymentTarget = normalizedProductionEnvValue(env.DEPLOYMENT_TARGET);
  const cloudflareProductionRequired =
    required && ["cloudflare", "cloudflare-production"].includes(deploymentTarget);
  const corsOrigins = productionEnvListValue(env.CORS_ALLOWED_ORIGINS);
  const integrationAllowedHosts = productionEnvListValue(
    env.ENTERPRISE_INTEGRATION_ALLOWED_HOSTS
  );
  const hasSsoKeyMaterial =
    isConfiguredProductionValue(env.ENTERPRISE_SSO_JWT_PUBLIC_KEY) ||
    isConfiguredProductionValue(env.ENTERPRISE_SSO_JWKS_JSON);
  const hasGeminiKey =
    isConfiguredProductionValue(env.GEMINI_API_KEY) ||
    isConfiguredProductionValue(env.GOOGLE_GENERATIVE_AI_API_KEY);
  const requirements: ProductionRuntimeRequirement[] = [
    disabledRequirement({
      category: "runtime",
      env,
      key: "ALLOW_DEMO_GENERATION",
      required
    }),
    disabledRequirement({
      category: "runtime",
      env,
      key: "ALLOW_ROLE_OVERRIDE",
      required
    }),
    exactValueRequirement({
      category: "database",
      env,
      expected: "postgres",
      key: "ENTERPRISE_STATE_BACKEND",
      required
    }),
    requiredValueRequirement({
      category: "database",
      env,
      key: "DATABASE_URL",
      required
    }),
    requiredValueRequirement({
      category: "database",
      env,
      key: "DATABASE_PRODUCT_DATABASE_NAME",
      required
    }),
    enabledRequirement({
      category: "auth",
      env,
      key: "REQUIRE_ENTERPRISE_SESSION",
      required
    }),
    enabledRequirement({
      category: "auth",
      env,
      key: "REQUIRE_SIGNED_ENTERPRISE_SESSION",
      required
    }),
    enabledRequirement({
      category: "auth",
      env,
      key: "REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH",
      required
    }),
    requiredValueRequirement({
      category: "auth",
      env,
      key: "ENTERPRISE_SESSION_TOKEN_SECRET",
      minLength: 32,
      required
    }),
    requiredValueRequirement({
      category: "auth",
      env,
      key: "ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY",
      minLength: 32,
      required
    }),
    requiredValueRequirement({
      category: "auth",
      env,
      key: "ENTERPRISE_SESSION_TOKEN_AUDIENCE",
      required
    }),
    exactValueRequirement({
      category: "auth",
      env,
      expected: "clerk",
      key: "ENTERPRISE_AUTH_PROVIDER",
      message: "ENTERPRISE_AUTH_PROVIDER must be clerk in production.",
      required
    }),
    requirement({
      category: "auth",
      details: {
        issuer: env.CLERK_JWT_ISSUER
      },
      message: "CLERK_JWT_ISSUER must be an HTTPS Clerk issuer in production.",
      name: "clerk_jwt_issuer-https",
      pass: productionUrlWithProtocol(env.CLERK_JWT_ISSUER, "https:"),
      required
    }),
    requirement({
      category: "auth",
      details: {
        jwksUrl: env.CLERK_JWKS_URL
      },
      message: "CLERK_JWKS_URL must be an HTTPS JWKS endpoint in production.",
      name: "clerk_jwks_url-https",
      pass: productionUrlWithProtocol(env.CLERK_JWKS_URL, "https:"),
      required
    }),
    requiredValueRequirement({
      category: "auth",
      env,
      key: "CLERK_JWT_AUDIENCE",
      required
    }),
    requirement({
      category: "auth",
      details: {
        clerkJwtAudience: env.CLERK_JWT_AUDIENCE,
        enterpriseSessionAudience: env.ENTERPRISE_SESSION_TOKEN_AUDIENCE
      },
      message:
        "CLERK_JWT_AUDIENCE must match ENTERPRISE_SESSION_TOKEN_AUDIENCE in production.",
      name: "clerk_jwt_audience-product-bound",
      pass:
        productionEnvValue(env, "CLERK_JWT_AUDIENCE") ===
        productionEnvValue(env, "ENTERPRISE_SESSION_TOKEN_AUDIENCE"),
      required
    }),
    requiredValueRequirement({
      category: "auth",
      env,
      key: "CLERK_SECRET_KEY",
      minLength: 24,
      required
    }),
    clerkWebhookSecretRequirement({ env, required }),
    enabledRequirement({
      category: "auth",
      env,
      key: "REQUIRE_ENTERPRISE_SSO_JWT",
      required
    }),
    enabledRequirement({
      category: "auth",
      env,
      key: "REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM",
      required
    }),
    requirement({
      category: "auth",
      details: {
        issuer: env.ENTERPRISE_SSO_JWT_ISSUER
      },
      message: "ENTERPRISE_SSO_JWT_ISSUER must be an HTTPS URL in production.",
      name: "enterprise_sso_jwt_issuer-https",
      pass: isProductionHttpsUrl(env.ENTERPRISE_SSO_JWT_ISSUER),
      required
    }),
    requiredValueRequirement({
      category: "auth",
      env,
      key: "ENTERPRISE_SSO_JWT_AUDIENCE",
      required
    }),
    requiredValueRequirement({
      category: "auth",
      env,
      key: "ENTERPRISE_SSO_JWT_TENANT_CLAIM",
      required
    }),
    requirement({
      category: "auth",
      details: {
        configured: hasSsoKeyMaterial
      },
      message:
        "ENTERPRISE_SSO_JWT_PUBLIC_KEY or ENTERPRISE_SSO_JWKS_JSON is required in production.",
      name: "enterprise_sso_jwt_key_material-configured",
      pass: hasSsoKeyMaterial,
      required
    }),
    exactValueRequirement({
      category: "ai",
      env,
      expected: "google",
      key: "AI_DEFAULT_TEXT_PROVIDER",
      required
    }),
    exactValueRequirement({
      category: "ai",
      env,
      expected: "openai",
      key: "AI_DEFAULT_IMAGE_PROVIDER",
      required
    }),
    exactValueRequirement({
      category: "ai",
      env,
      expected: "fal",
      key: "AI_DEFAULT_MEDIA_PROVIDER",
      required
    }),
    exactValueRequirement({
      category: "ai",
      env,
      expected: "fal",
      key: "AI_DEFAULT_MODEL3D_PROVIDER",
      required
    }),
    exactValueRequirement({
      category: "ai",
      env,
      expected: "fal",
      key: "AI_DEFAULT_MULTIMODAL_PROVIDER",
      required
    }),
    exactValueRequirement({
      category: "ai",
      env,
      expected: "fal",
      key: "AI_DEFAULT_VIDEO_PROVIDER",
      required
    }),
    exactValueRequirement({
      category: "ai",
      env,
      expected: "gemini-3.5-flash",
      key: "GEMINI_TEXT_MODEL",
      required
    }),
    requirement({
      category: "ai",
      details: {
        configured: hasGeminiKey
      },
      message: "GEMINI_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY is required in production.",
      name: "gemini_api_key-configured",
      pass: hasGeminiKey,
      required
    }),
    requiredValueRequirement({
      category: "ai",
      env,
      key: "OPENAI_API_KEY",
      required
    }),
    exactValueRequirement({
      category: "ai",
      env,
      expected: "gpt-image-2",
      key: "OPENAI_IMAGE_MODEL",
      required
    }),
    requiredValueRequirement({
      category: "ai",
      env,
      key: "FAL_KEY",
      required
    }),
    requirement({
      category: "ai",
      details: {
        webhookHttps: isProductionHttpsUrl(env.ENTERPRISE_AI_OUTBOX_WEBHOOK_URL)
      },
      message: "ENTERPRISE_AI_OUTBOX_WEBHOOK_URL must be an HTTPS URL in production.",
      name: "enterprise_ai_outbox_webhook_url-https",
      pass: isProductionHttpsUrl(env.ENTERPRISE_AI_OUTBOX_WEBHOOK_URL),
      required
    }),
    requiredValueRequirement({
      category: "ai",
      env,
      key: "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET",
      minLength: 32,
      required
    }),
    requirement({
      category: "ai",
      details: {
        hostCount: integrationAllowedHosts.length
      },
      message: "ENTERPRISE_INTEGRATION_ALLOWED_HOSTS is required in production.",
      name: "enterprise_integration_allowed_hosts-configured",
      pass: integrationAllowedHosts.length > 0,
      required
    }),
    enabledRequirement({
      category: "ai",
      env,
      key: "ENTERPRISE_AI_WORKER_ENABLED",
      required
    }),
    enabledRequirement({
      category: "ai",
      env,
      key: "ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS",
      required
    }),
    requirement({
      category: "ai",
      details: {
        configured: positiveInteger(env.ENTERPRISE_AI_WORKER_POLL_STALE_SECONDS)
      },
      message: "ENTERPRISE_AI_WORKER_POLL_STALE_SECONDS must be a positive integer in production.",
      name: "enterprise_ai_worker_poll_stale_seconds-positive",
      pass: positiveInteger(env.ENTERPRISE_AI_WORKER_POLL_STALE_SECONDS),
      required
    }),
    requirement({
      category: "ai",
      details: {
        tenantCount: productionEnvListValue(env.ENTERPRISE_AI_WORKER_TENANTS).length
      },
      message: productionEnvValue(env, "ENTERPRISE_AI_WORKER_TENANTS")
        ? "ENTERPRISE_AI_WORKER_TENANTS must include at least one production tenant."
        : "ENTERPRISE_AI_WORKER_TENANTS is required in production.",
      name: "enterprise_ai_worker_tenants-configured",
      pass: productionEnvListValue(env.ENTERPRISE_AI_WORKER_TENANTS).length > 0,
      required
    }),
    requiredValueRequirement({
      category: "observability",
      env,
      key: "ENTERPRISE_METRICS_ACCESS_TOKEN",
      minLength: 32,
      required
    }),
    requirement({
      category: "edge",
      details: {
        originCount: corsOrigins.length
      },
      message: "CORS_ALLOWED_ORIGINS is required in production.",
      name: "cors_allowed_origins-configured",
      pass: corsOrigins.length > 0,
      required
    }),
    requirement({
      category: "edge",
      details: {
        wildcardAllowed: corsOrigins.includes("*")
      },
      message: "CORS_ALLOWED_ORIGINS cannot include * in production.",
      name: "cors_allowed_origins-no-wildcard",
      pass: !corsOrigins.includes("*"),
      required
    }),
    exactValueRequirement({
      category: "edge",
      env,
      expected: "postgres",
      key: "RATE_LIMIT_STORE",
      message: productionEnvValue(env, "RATE_LIMIT_STORE")
        ? "RATE_LIMIT_STORE must be postgres in production."
        : "RATE_LIMIT_STORE is required in production.",
      required
    }),
    enabledRequirement({
      category: "edge",
      env,
      key: "REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS",
      message:
        "REQUIRE_CLOUDFLARE_WAF_RATE_LIMITS must be true for Cloudflare production.",
      required: cloudflareProductionRequired
    })
  ];
  const failures = requirements.filter(
    (runtimeRequirement) => runtimeRequirement.required && !runtimeRequirement.pass
  );

  return {
    failureMessages: failures.map((failure) => failure.message),
    failures,
    isProduction: evaluation.isProduction,
    isReady: failures.length === 0,
    requirements,
    signals: evaluation.signals
  };
}

export function isProductionRuntime(
  env: ProductionRuntimeEnvironment = process.env
): boolean {
  return evaluateProductionRuntime(env).isProduction;
}
