import type { RuntimeConfig } from "../config/runtimeConfig";
import {
  classifyProductionRuntime,
  isConfiguredProductionValue,
  productionClerkWebhookSecretConflict,
  productionClerkWebhookSecretValue,
  isProductionBooleanEnabled,
  isProductionHttpsUrl,
  normalizedProductionEnvValue,
  productionEnvListValue,
  type ProductionRuntimeRequirement
} from "../config/productionRuntime";
import type { ReadinessCheck } from "./readinessResponse";

type RuntimeReadinessEnv = NodeJS.ProcessEnv;

function check(input: {
  details?: Record<string, unknown>;
  name: string;
  pass: boolean;
  required: boolean;
}): ReadinessCheck {
  return {
    details: input.details,
    name: input.name,
    required: input.required,
    status: input.required ? (input.pass ? "pass" : "fail") : "skip"
  };
}

function requirementPass(
  requirements: Map<string, ProductionRuntimeRequirement>,
  name: string
): boolean {
  return requirements.get(name)?.pass === true;
}

function checkFromRequirements(input: {
  details?: Record<string, unknown>;
  name: string;
  required: boolean;
  requirementNames: string[];
  requirements: Map<string, ProductionRuntimeRequirement>;
}): ReadinessCheck {
  return check({
    details: input.details,
    name: input.name,
    pass: input.requirementNames.every((name) => requirementPass(input.requirements, name)),
    required: input.required
  });
}

export function buildEnterpriseRuntimeReadinessChecks(
  config: RuntimeConfig,
  env: RuntimeReadinessEnv = process.env
): ReadinessCheck[] {
  const classification = classifyProductionRuntime(env);
  const required = config.isProduction || classification.isProduction;
  const requirements = new Map(
    classification.requirements.map((requirementItem) => [
      requirementItem.name,
      requirementItem
    ])
  );
  const aiWorkerTenants = productionEnvListValue(env.ENTERPRISE_AI_WORKER_TENANTS);
  const allowedHosts = productionEnvListValue(env.ENTERPRISE_INTEGRATION_ALLOWED_HOSTS);
  const hasSsoKeyMaterial =
    isConfiguredProductionValue(env.ENTERPRISE_SSO_JWT_PUBLIC_KEY) ||
    isConfiguredProductionValue(env.ENTERPRISE_SSO_JWKS_JSON);
  const clerkWebhookSecret = productionClerkWebhookSecretValue(env);

  return [
    checkFromRequirements({
      details: {
        audienceConfigured: isConfiguredProductionValue(env.CLERK_JWT_AUDIENCE),
        issuerHttps: isProductionHttpsUrl(env.CLERK_JWT_ISSUER),
        jwksHttps: isProductionHttpsUrl(env.CLERK_JWKS_URL),
        secretConfigured: isConfiguredProductionValue(env.CLERK_SECRET_KEY, 24),
        webhookSecretAliasConfigured: isConfiguredProductionValue(
          env.CLERK_WEBHOOK_SIGNING_SECRET,
          24
        ),
        webhookSecretConfigured: isConfiguredProductionValue(clerkWebhookSecret, 24),
        webhookSecretConflict: productionClerkWebhookSecretConflict(env)
      },
      name: "clerk-external-identity",
      requirementNames: [
        "enterprise_auth_provider-clerk",
        "clerk_jwt_issuer-https",
        "clerk_jwks_url-https",
        "clerk_jwt_audience-configured",
        "clerk_jwt_audience-product-bound",
        "clerk_secret_key-configured",
        "clerk_webhook_secret-configured"
      ],
      requirements,
      required
    }),
    checkFromRequirements({
      details: {
        audienceConfigured: isConfiguredProductionValue(env.ENTERPRISE_SESSION_TOKEN_AUDIENCE),
        postgresSessionAuthorityRequired: isProductionBooleanEnabled(
          env.REQUIRE_POSTGRES_ENTERPRISE_SESSION_AUTH
        ),
        sessionSecretConfigured: isConfiguredProductionValue(
          env.ENTERPRISE_SESSION_TOKEN_SECRET,
          32
        ),
        signedSessionRequired: isProductionBooleanEnabled(env.REQUIRE_SIGNED_ENTERPRISE_SESSION)
      },
      name: "auth-session-authority",
      requirementNames: [
        "require_enterprise_session-enabled",
        "require_signed_enterprise_session-enabled",
        "require_postgres_enterprise_session_auth-enabled",
        "enterprise_state_backend-postgres",
        "enterprise_session_token_secret-configured",
        "enterprise_session_token_audience-configured"
      ],
      requirements,
      required
    }),
    checkFromRequirements({
      details: {
        encryptionKeyConfigured: isConfiguredProductionValue(
          env.ENTERPRISE_INVITATION_RECOVERY_ENCRYPTION_KEY,
          32
        )
      },
      name: "invitation-credential-recovery",
      requirementNames: [
        "enterprise_invitation_recovery_encryption_key-configured"
      ],
      requirements,
      required
    }),
    checkFromRequirements({
      details: {
        audienceConfigured: isConfiguredProductionValue(env.ENTERPRISE_SSO_JWT_AUDIENCE),
        issuerHttps: isProductionHttpsUrl(env.ENTERPRISE_SSO_JWT_ISSUER),
        keyMaterialConfigured: hasSsoKeyMaterial,
        tenantClaimConfigured: isConfiguredProductionValue(env.ENTERPRISE_SSO_JWT_TENANT_CLAIM),
        tenantClaimRequired: isProductionBooleanEnabled(
          env.REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM
        )
      },
      name: "sso-jwt-authority",
      requirementNames: [
        "require_enterprise_sso_jwt-enabled",
        "require_enterprise_sso_jwt_tenant_claim-enabled",
        "enterprise_sso_jwt_issuer-https",
        "enterprise_sso_jwt_audience-configured",
        "enterprise_sso_jwt_tenant_claim-configured",
        "enterprise_sso_jwt_key_material-configured"
      ],
      requirements,
      required
    }),
    checkFromRequirements({
      details: {
        falConfigured: isConfiguredProductionValue(env.FAL_KEY),
        geminiConfigured:
          isConfiguredProductionValue(env.GEMINI_API_KEY) ||
          isConfiguredProductionValue(env.GOOGLE_GENERATIVE_AI_API_KEY),
        imageModel: normalizedProductionEnvValue(env.OPENAI_IMAGE_MODEL),
        openaiConfigured: isConfiguredProductionValue(env.OPENAI_API_KEY),
        providers: {
          image: normalizedProductionEnvValue(env.AI_DEFAULT_IMAGE_PROVIDER),
          media: normalizedProductionEnvValue(env.AI_DEFAULT_MEDIA_PROVIDER),
          model3d: normalizedProductionEnvValue(env.AI_DEFAULT_MODEL3D_PROVIDER),
          multimodal: normalizedProductionEnvValue(env.AI_DEFAULT_MULTIMODAL_PROVIDER),
          text: normalizedProductionEnvValue(env.AI_DEFAULT_TEXT_PROVIDER),
          video: normalizedProductionEnvValue(env.AI_DEFAULT_VIDEO_PROVIDER)
        },
        textModel: normalizedProductionEnvValue(env.GEMINI_TEXT_MODEL)
      },
      name: "ai-provider-runtime",
      requirementNames: [
        "ai_default_text_provider-google",
        "ai_default_image_provider-openai",
        "ai_default_media_provider-fal",
        "ai_default_model3d_provider-fal",
        "ai_default_multimodal_provider-fal",
        "ai_default_video_provider-fal",
        "gemini_text_model-gemini-3.5-flash",
        "gemini_api_key-configured",
        "openai_api_key-configured",
        "openai_image_model-gpt-image-2",
        "fal_key-configured"
      ],
      requirements,
      required
    }),
    checkFromRequirements({
      details: {
        allowedHostCount: allowedHosts.length,
        secretConfigured: isConfiguredProductionValue(
          env.ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET,
          32
        ),
        webhookHttps: isProductionHttpsUrl(env.ENTERPRISE_AI_OUTBOX_WEBHOOK_URL)
      },
      name: "ai-outbox-runtime",
      requirementNames: [
        "enterprise_ai_outbox_webhook_url-https",
        "enterprise_ai_outbox_webhook_secret-configured",
        "enterprise_integration_allowed_hosts-configured"
      ],
      requirements,
      required
    }),
    checkFromRequirements({
      details: {
        pollProviderJobs: isProductionBooleanEnabled(
          env.ENTERPRISE_AI_WORKER_POLL_PROVIDER_JOBS
        ),
        staleSecondsConfigured: requirementPass(
          requirements,
          "enterprise_ai_worker_poll_stale_seconds-positive"
        ),
        tenantCount: aiWorkerTenants.length
      },
      name: "ai-worker-runtime",
      requirementNames: [
        "enterprise_ai_worker_enabled-enabled",
        "enterprise_ai_worker_poll_provider_jobs-enabled",
        "enterprise_ai_worker_poll_stale_seconds-positive",
        "enterprise_ai_worker_tenants-configured"
      ],
      requirements,
      required
    }),
    checkFromRequirements({
      details: {
        accessTokenConfigured: isConfiguredProductionValue(
          env.ENTERPRISE_METRICS_ACCESS_TOKEN,
          32
        )
      },
      name: "metrics-access",
      requirementNames: ["enterprise_metrics_access_token-configured"],
      requirements,
      required
    })
  ];
}
