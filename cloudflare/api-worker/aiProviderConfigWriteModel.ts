import type { PostgresClientLike } from "./postgresTransaction";
import { withWorkerPostgresTransaction } from "./postgresTransaction";
import {
  aiModelConfigFromRow,
  type WorkerAiJobModality as EnterpriseAiJobModality,
  type WorkerAiModelConfig as EnterpriseAiModelConfig,
  type WorkerAiModelConfigRow as AiModelConfigRow,
  type WorkerAiModelConfigStatus as EnterpriseAiModelConfigStatus,
  type WorkerAiProviderKey as EnterpriseAiProviderKey
} from "./aiModelConfigPrimitives";
import {
  aiProviderCredentialFromRow,
  type WorkerAiProviderCredentialResponse as EnterpriseAiProviderCredentialResponse,
  type WorkerAiProviderCredentialRow,
  type WorkerAiProviderCredentialStatus as EnterpriseAiProviderCredentialStatus,
  type WorkerAiProviderCredentialType as EnterpriseAiProviderCredentialType
} from "./aiProviderCredentialPrimitives";

/**
 * `AiModelConfigWriteInput`, `AiModelConfigPolicyRollbackInput`, and
 * `AiProviderCredentialWriteInput` are shared with the route-level request
 * parsers that stay in the entrypoint; this module defines its own
 * structurally-compatible local copies instead of importing the monolith's,
 * per the plan's "shared types stay, new module gets a compatible local
 * copy" rule (established in Slice S2).
 */
export type AiModelConfigWriteInput = {
  capabilities?: Record<string, unknown>;
  costPolicy?: Record<string, unknown>;
  displayName: string;
  modality: EnterpriseAiJobModality;
  modelId: string;
  providerKey: EnterpriseAiProviderKey;
  safetyPolicy?: Record<string, unknown>;
  status?: EnterpriseAiModelConfigStatus;
};

export type AiModelConfigPolicyRollbackInput = {
  capabilities?: Record<string, unknown>;
  costPolicy?: Record<string, unknown>;
  rollbackReason: string;
  rollbackTicket?: string;
  safetyPolicy?: Record<string, unknown>;
  status?: EnterpriseAiModelConfigStatus;
};

export type EnterpriseAiModelPolicyRollbackResult = {
  modelConfig: EnterpriseAiModelConfig;
  rollback: {
    modelConfigId: string;
    previousStatus: EnterpriseAiModelConfigStatus;
    rollbackAt: string;
    rollbackReason: string;
    rollbackTicket?: string;
    rolledBackByExternalKey: string;
    targetStatus: EnterpriseAiModelConfigStatus;
  };
};

export type AiProviderCredentialWriteInput = {
  allowedModalities?: EnterpriseAiJobModality[];
  credentialType?: EnterpriseAiProviderCredentialType;
  displayName: string;
  externalKey?: string;
  metadata?: {
    ticket?: string;
  };
  providerKey: EnterpriseAiProviderKey;
  rotateFromCredentialId?: string;
  rotationDueAt?: string;
  rotationReason?: string;
  secretHash?: string;
  secretRef: string;
  status?: EnterpriseAiProviderCredentialStatus;
};

export function aiModelProviderDefaults(providerKey: EnterpriseAiProviderKey): {
  baseUrl: string;
  config: Record<string, unknown>;
  displayName: string;
} {
  if (providerKey === "fal") {
    return {
      baseUrl: "https://fal.ai",
      config: { recommendedMode: "queue", secretEnv: "FAL_KEY" },
      displayName: "fal.ai"
    };
  }

  if (providerKey === "google") {
    return {
      baseUrl: "https://generativelanguage.googleapis.com",
      config: { secretEnv: "GOOGLE_GENERATIVE_AI_API_KEY" },
      displayName: "Google Generative AI"
    };
  }

  return {
    baseUrl: "https://api.openai.com",
    config: { secretEnv: "OPENAI_API_KEY" },
    displayName: "OpenAI"
  };
}

const aiModelProviderUpsertSql = `
INSERT INTO enterprise_ai_providers (provider_key, display_name, status, base_url, config)
VALUES ($1, $2, 'sandbox', $3, $4::jsonb)
ON CONFLICT (provider_key) DO NOTHING
`;
const aiModelConfigUpsertSql = `
INSERT INTO enterprise_ai_model_configs (
  tenant_id, provider_key, model_id, display_name, modality, status,
  capabilities, safety_policy, cost_policy
)
VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb)
ON CONFLICT (tenant_id, provider_key, model_id, modality)
WHERE tenant_id IS NOT NULL
DO UPDATE SET
  display_name = EXCLUDED.display_name,
  status = EXCLUDED.status,
  capabilities = EXCLUDED.capabilities,
  safety_policy = EXCLUDED.safety_policy,
  cost_policy = EXCLUDED.cost_policy,
  updated_at = now()
`;
const aiModelConfigReadbackSql = `
SELECT configs.id, tenants.external_key AS tenant_external_key,
  configs.provider_key, configs.model_id, configs.display_name,
  configs.modality, configs.status, configs.capabilities,
  configs.safety_policy, configs.cost_policy,
  configs.created_at, configs.updated_at
FROM enterprise_ai_model_configs configs
JOIN enterprise_tenants tenants
  ON tenants.id = configs.tenant_id
  AND tenants.deleted_at IS NULL
WHERE configs.tenant_id = $1
  AND configs.provider_key = $2
  AND configs.model_id = $3
  AND configs.modality = $4
LIMIT 1
`;
const aiModelConfigByIdForUpdateSql = `
SELECT configs.id, tenants.external_key AS tenant_external_key,
  configs.provider_key, configs.model_id, configs.display_name,
  configs.modality, configs.status, configs.capabilities,
  configs.safety_policy, configs.cost_policy,
  configs.created_at, configs.updated_at
FROM enterprise_ai_model_configs configs
JOIN enterprise_tenants tenants
  ON tenants.id = configs.tenant_id
  AND tenants.deleted_at IS NULL
WHERE configs.tenant_id = $1
  AND configs.id::text = $2
FOR UPDATE
`;
const aiModelConfigPolicyRollbackUpdateSql = `
UPDATE enterprise_ai_model_configs
SET status = $3,
  capabilities = $4::jsonb,
  safety_policy = $5::jsonb,
  cost_policy = $6::jsonb,
  updated_at = now()
WHERE tenant_id = $1
  AND id::text = $2
`;
const aiModelConfigByIdReadbackSql = `
SELECT configs.id, tenants.external_key AS tenant_external_key,
  configs.provider_key, configs.model_id, configs.display_name,
  configs.modality, configs.status, configs.capabilities,
  configs.safety_policy, configs.cost_policy,
  configs.created_at, configs.updated_at
FROM enterprise_ai_model_configs configs
JOIN enterprise_tenants tenants
  ON tenants.id = configs.tenant_id
  AND tenants.deleted_at IS NULL
WHERE configs.tenant_id = $1
  AND configs.id::text = $2
LIMIT 1
`;
const aiProviderCredentialPreviousForUpdateSql = `
SELECT credentials.id::text AS id,
  tenants.external_key AS tenant_external_key,
  credentials.provider_key,
  credentials.external_key,
  credentials.display_name,
  credentials.status,
  credentials.credential_type,
  credentials.secret_ref,
  credentials.allowed_modalities,
  credentials.metadata,
  credentials.rotated_from_credential_id::text AS rotated_from_credential_id,
  credentials.rotation_reason,
  credentials.rotation_due_at,
  credentials.rotated_at,
  credentials.last_used_at,
  credentials.disabled_at,
  credentials.created_at,
  credentials.updated_at
FROM enterprise_ai_provider_credentials credentials
JOIN enterprise_tenants tenants
  ON tenants.id = credentials.tenant_id
  AND tenants.deleted_at IS NULL
WHERE credentials.tenant_id = $1
  AND credentials.id = $2::uuid
  AND credentials.provider_key = $3
FOR UPDATE
`;
const aiProviderCredentialUpsertSql = `
INSERT INTO enterprise_ai_provider_credentials (
  tenant_id, provider_key, external_key, display_name, status,
  credential_type, secret_ref, secret_hash, allowed_modalities, metadata,
  rotated_from_credential_id, rotation_reason, rotation_due_at, rotated_at,
  disabled_at
)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb,
  $11::uuid, $12, $13::timestamptz, $14::timestamptz,
  CASE WHEN $5 = 'disabled' THEN now() ELSE NULL END)
ON CONFLICT (tenant_id, provider_key, external_key)
WHERE external_key IS NOT NULL
DO UPDATE SET
  display_name = EXCLUDED.display_name,
  status = EXCLUDED.status,
  credential_type = EXCLUDED.credential_type,
  secret_ref = EXCLUDED.secret_ref,
  secret_hash = EXCLUDED.secret_hash,
  allowed_modalities = EXCLUDED.allowed_modalities,
  metadata = EXCLUDED.metadata,
  rotated_from_credential_id = COALESCE(
    EXCLUDED.rotated_from_credential_id,
    enterprise_ai_provider_credentials.rotated_from_credential_id
  ),
  rotation_reason = COALESCE(
    EXCLUDED.rotation_reason,
    enterprise_ai_provider_credentials.rotation_reason
  ),
  rotation_due_at = COALESCE(
    EXCLUDED.rotation_due_at,
    enterprise_ai_provider_credentials.rotation_due_at
  ),
  rotated_at = COALESCE(
    EXCLUDED.rotated_at,
    enterprise_ai_provider_credentials.rotated_at
  ),
  disabled_at = CASE
    WHEN EXCLUDED.status = 'disabled' THEN COALESCE(enterprise_ai_provider_credentials.disabled_at, now())
    ELSE NULL
  END,
  updated_at = now()
RETURNING id::text AS id,
  $15::text AS tenant_external_key,
  provider_key,
  external_key,
  display_name,
  status,
  credential_type,
  secret_ref,
  allowed_modalities,
  metadata,
  rotated_from_credential_id::text AS rotated_from_credential_id,
  rotation_reason,
  rotation_due_at,
  rotated_at,
  last_used_at,
  disabled_at,
  created_at,
  updated_at
`;
const aiProviderCredentialDisablePreviousSql = `
UPDATE enterprise_ai_provider_credentials
SET status = 'disabled',
  disabled_at = COALESCE(disabled_at, now()),
  metadata = COALESCE(metadata, '{}'::jsonb) || $3::jsonb,
  updated_at = now()
WHERE tenant_id = $1
  AND id = $2::uuid
  AND id <> $4::uuid
`;

/**
 * `authorizeWorkerSessionForRoute`, `requiredSessionProof`,
 * `tenantExternalKeyToUuid`, and `serviceName` follow the same
 * shared-dependency-injection pattern used by every prior write-model
 * slice.
 */
export type AiProviderConfigWriteModelDependencies<Config> = {
  authorizeWorkerSessionForRoute(input: {
    audience: string;
    client: PostgresClientLike;
    config: Config;
    now: Date;
    permission: "security.manage";
    request: Request;
    sessionProof: string;
    tenantExternalKey: string;
    tenantUuid: string;
  }): Promise<{ userExternalKey: string }>;
  createAuthorizationError(status: 400 | 404 | 409, code: string): Error;
  requiredSessionProof(request: Request): string;
  serviceName: string;
  tenantExternalKeyToUuid(
    scope: string,
    externalKey: string | undefined
  ): Promise<string>;
};

export function createAiProviderConfigWriteModel<Config>(
  dependencies: AiProviderConfigWriteModelDependencies<Config>
): {
  rollbackAiModelConfigPolicyInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    modelConfigId: string;
    now: Date;
    request: Request;
    rollback: AiModelConfigPolicyRollbackInput;
    tenantExternalKey: string;
  }): Promise<EnterpriseAiModelPolicyRollbackResult>;
  upsertAiModelConfigInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    modelConfig: AiModelConfigWriteInput;
    now: Date;
    request: Request;
    tenantExternalKey: string;
  }): Promise<EnterpriseAiModelConfig>;
  upsertAiProviderCredentialInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    providerCredential: AiProviderCredentialWriteInput;
    request: Request;
    tenantExternalKey: string;
  }): Promise<EnterpriseAiProviderCredentialResponse>;
} {
  async function upsertAiModelConfigInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    modelConfig: AiModelConfigWriteInput;
    now: Date;
    request: Request;
    tenantExternalKey: string;
  }): Promise<EnterpriseAiModelConfig> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_model_config_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_model_config_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "security.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const providerDefaults = aiModelProviderDefaults(input.modelConfig.providerKey);
        await client.query(aiModelProviderUpsertSql, [
          input.modelConfig.providerKey,
          providerDefaults.displayName,
          providerDefaults.baseUrl,
          providerDefaults.config
        ]);
        await client.query(aiModelConfigUpsertSql, [
          tenantUuid,
          input.modelConfig.providerKey,
          input.modelConfig.modelId,
          input.modelConfig.displayName,
          input.modelConfig.modality,
          input.modelConfig.status ?? "sandbox",
          input.modelConfig.capabilities ?? {},
          input.modelConfig.safetyPolicy ?? {},
          input.modelConfig.costPolicy ?? {}
        ]);
        const result = await client.query(aiModelConfigReadbackSql, [
          tenantUuid,
          input.modelConfig.providerKey,
          input.modelConfig.modelId,
          input.modelConfig.modality
        ]);
        const row = result.rows[0];

        if (!row) {
          throw dependencies.createAuthorizationError(404, "ai_model_config_not_found");
        }

        return aiModelConfigFromRow(row as AiModelConfigRow, input.tenantExternalKey);
      }
    });
  }

  async function rollbackAiModelConfigPolicyInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    modelConfigId: string;
    now: Date;
    request: Request;
    rollback: AiModelConfigPolicyRollbackInput;
    tenantExternalKey: string;
  }): Promise<EnterpriseAiModelPolicyRollbackResult> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_model_config_policy_rollback_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_model_config_policy_rollback_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        const authority = await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "security.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const currentResult = await client.query(aiModelConfigByIdForUpdateSql, [
          tenantUuid,
          input.modelConfigId
        ]);
        const currentRow = currentResult.rows[0];

        if (!currentRow) {
          throw dependencies.createAuthorizationError(404, "ai_model_config_not_found");
        }

        const current = aiModelConfigFromRow(
          currentRow as AiModelConfigRow,
          input.tenantExternalKey
        );
        const rollbackAt = input.now.toISOString();
        const targetStatus = input.rollback.status ?? current.status;
        const rollbackMetadata = {
          modelConfigId: current.id,
          previousStatus: current.status,
          rollbackAt,
          rollbackReason: input.rollback.rollbackReason,
          ...(input.rollback.rollbackTicket
            ? { rollbackTicket: input.rollback.rollbackTicket }
            : {}),
          rolledBackByExternalKey: authority.userExternalKey,
          targetStatus
        };
        const capabilities = {
          ...(input.rollback.capabilities ?? current.capabilities),
          modelPolicyRollback: {
            ...rollbackMetadata,
            previousCapabilities: current.capabilities
          }
        };
        const safetyPolicy = {
          ...(input.rollback.safetyPolicy ?? current.safetyPolicy),
          modelPolicyRollback: {
            ...rollbackMetadata,
            previousSafetyPolicy: current.safetyPolicy
          }
        };
        const costPolicy = {
          ...(input.rollback.costPolicy ?? current.costPolicy),
          modelPolicyRollback: {
            ...rollbackMetadata,
            previousCostPolicy: current.costPolicy
          }
        };

        await client.query(aiModelConfigPolicyRollbackUpdateSql, [
          tenantUuid,
          current.id,
          targetStatus,
          capabilities,
          safetyPolicy,
          costPolicy
        ]);

        const readbackResult = await client.query(aiModelConfigByIdReadbackSql, [
          tenantUuid,
          current.id
        ]);
        const modelConfig = readbackResult.rows[0]
          ? aiModelConfigFromRow(readbackResult.rows[0] as AiModelConfigRow, input.tenantExternalKey)
          : undefined;

        if (!modelConfig) {
          throw dependencies.createAuthorizationError(404, "ai_model_config_not_found");
        }

        return {
          modelConfig,
          rollback: rollbackMetadata
        };
      }
    });
  }

  async function upsertAiProviderCredentialInPostgres(input: {
    audience: string;
    config: Config;
    connectionString: string;
    createPostgresClient(connectionString: string): PostgresClientLike;
    now: Date;
    providerCredential: AiProviderCredentialWriteInput;
    request: Request;
    tenantExternalKey: string;
  }): Promise<EnterpriseAiProviderCredentialResponse> {
    const sessionProof = dependencies.requiredSessionProof(input.request);
    const tenantUuid = await dependencies.tenantExternalKeyToUuid(
      "enterprise_tenant",
      input.tenantExternalKey
    );

    return withWorkerPostgresTransaction({
      serviceName: dependencies.serviceName,
      clientEndError: "ai_provider_credential_write_model_client_end_failed",
      connectionString: input.connectionString,
      createPostgresClient: input.createPostgresClient,
      rollbackError: "ai_provider_credential_write_model_rollback_failed",
      run: async (client) => {
        await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantUuid]);
        await dependencies.authorizeWorkerSessionForRoute({
          audience: input.audience,
          client,
          config: input.config,
          now: input.now,
          permission: "security.manage",
          request: input.request,
          sessionProof,
          tenantExternalKey: input.tenantExternalKey,
          tenantUuid
        });

        const providerDefaults = aiModelProviderDefaults(input.providerCredential.providerKey);
        await client.query(aiModelProviderUpsertSql, [
          input.providerCredential.providerKey,
          providerDefaults.displayName,
          providerDefaults.baseUrl,
          providerDefaults.config
        ]);

        const effectiveStatus = input.providerCredential.status ?? "active";
        const rotatedAt = input.providerCredential.rotateFromCredentialId
          ? new Date().toISOString()
          : undefined;
        const rotationReason = input.providerCredential.rotationReason?.trim() ||
          (input.providerCredential.rotateFromCredentialId ? "credential_rotation" : undefined);
        let previousCredential: EnterpriseAiProviderCredentialResponse | undefined;

        if (input.providerCredential.rotateFromCredentialId) {
          if (effectiveStatus !== "active") {
            throw dependencies.createAuthorizationError(400, "rotated_provider_credential_must_be_active");
          }

          if (!input.providerCredential.externalKey?.trim()) {
            throw dependencies.createAuthorizationError(400, "rotated_provider_credential_requires_external_key");
          }

          const previousResult = await client.query(aiProviderCredentialPreviousForUpdateSql, [
            tenantUuid,
            input.providerCredential.rotateFromCredentialId,
            input.providerCredential.providerKey
          ]);

          if (!previousResult.rows[0]) {
            throw dependencies.createAuthorizationError(404, "provider_credential_to_rotate_not_found");
          }

          previousCredential = await aiProviderCredentialFromRow(
            previousResult.rows[0] as WorkerAiProviderCredentialRow,
            input.tenantExternalKey
          );

          if (previousCredential.status === "disabled") {
            throw dependencies.createAuthorizationError(409, "disabled_provider_credential_cannot_be_rotated");
          }

          if (previousCredential.externalKey === input.providerCredential.externalKey) {
            throw dependencies.createAuthorizationError(409, "rotated_provider_credential_requires_new_external_key");
          }
        }

        const metadata = {
          ...(input.providerCredential.metadata ?? {}),
          ...(previousCredential
            ? {
                credentialRotation: {
                  rotatedAt,
                  rotatedFromCredentialId: previousCredential.id,
                  rotatedFromExternalKey: previousCredential.externalKey ?? null,
                  rotationDueAt: input.providerCredential.rotationDueAt ?? null,
                  rotationReason: rotationReason ?? null
                }
              }
            : {})
        };
        const result = await client.query(aiProviderCredentialUpsertSql, [
          tenantUuid,
          input.providerCredential.providerKey,
          input.providerCredential.externalKey ?? `default_${input.providerCredential.providerKey}`,
          input.providerCredential.displayName,
          effectiveStatus,
          input.providerCredential.credentialType ?? "env",
          input.providerCredential.secretRef,
          input.providerCredential.secretHash ?? null,
          JSON.stringify(input.providerCredential.allowedModalities ?? []),
          JSON.stringify(metadata),
          previousCredential?.id ?? null,
          rotationReason ?? null,
          input.providerCredential.rotationDueAt ?? null,
          rotatedAt ?? null,
          input.tenantExternalKey
        ]);
        const row = result.rows[0];

        if (!row) {
          throw dependencies.createAuthorizationError(404, "ai_provider_credential_not_found");
        }

        const credential = await aiProviderCredentialFromRow(
          row as WorkerAiProviderCredentialRow,
          input.tenantExternalKey
        );

        if (previousCredential) {
          await client.query(aiProviderCredentialDisablePreviousSql, [
            tenantUuid,
            previousCredential.id,
            JSON.stringify({
              credentialRotation: {
                rotatedAt,
                rotatedToCredentialId: credential.id,
                rotatedToExternalKey: credential.externalKey ?? null,
                rotationDueAt: input.providerCredential.rotationDueAt ?? null,
                rotationReason: rotationReason ?? null
              }
            }),
            credential.id
          ]);
        }

        return credential;
      }
    });
  }

  return {
    rollbackAiModelConfigPolicyInPostgres,
    upsertAiModelConfigInPostgres,
    upsertAiProviderCredentialInPostgres
  };
}
