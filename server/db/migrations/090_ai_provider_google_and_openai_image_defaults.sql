-- migrate:up
INSERT INTO enterprise_ai_providers (provider_key, display_name, status, base_url, config)
VALUES
  (
    'google',
    'Google Gemini',
    'enabled',
    'https://generativelanguage.googleapis.com',
    '{
      "alternateSecretEnv": "GOOGLE_GENERATIVE_AI_API_KEY",
      "defaultTextModel": "gemini-3.5-flash",
      "secretEnv": "GEMINI_API_KEY"
    }'::JSONB
  )
ON CONFLICT (provider_key) DO UPDATE
SET
  base_url = EXCLUDED.base_url,
  config = enterprise_ai_providers.config || EXCLUDED.config,
  display_name = EXCLUDED.display_name,
  status = 'enabled';

UPDATE enterprise_ai_providers
SET config = config || '{"defaultImageModel": "gpt-image-2"}'::JSONB
WHERE provider_key = 'openai';

INSERT INTO enterprise_ai_model_configs (
  provider_key,
  model_id,
  display_name,
  modality,
  status,
  capabilities,
  safety_policy,
  cost_policy
)
VALUES
  (
    'google',
    'gemini-3.5-flash',
    'Gemini 3.5 Flash',
    'text',
    'approved',
    '{
      "defaultFor": "text_generation",
      "jsonResponseMode": true,
      "structuredEducationalResources": true
    }'::JSONB,
    '{
      "studentDataMinimization": true,
      "teacherReviewRequired": true,
      "unsafeOutputEscalation": "needs_review"
    }'::JSONB,
    '{
      "budgetOwner": "finance",
      "costCentsPerRun": 0,
      "monthlyBudgetCents": 0
    }'::JSONB
  ),
  (
    'openai',
    'gpt-image-2',
    'OpenAI GPT Image 2',
    'image',
    'approved',
    '{
      "defaultFor": "image_generation",
      "generatedAssetReview": true,
      "supportsPromptRevision": true
    }'::JSONB,
    '{
      "studentDataMinimization": true,
      "teacherReviewRequired": true,
      "unsafeOutputEscalation": "needs_review"
    }'::JSONB,
    '{
      "budgetOwner": "finance",
      "costCentsPerRun": 0,
      "monthlyBudgetCents": 0
    }'::JSONB
  )
ON CONFLICT (provider_key, model_id, modality) WHERE tenant_id IS NULL DO UPDATE
SET
  capabilities = EXCLUDED.capabilities,
  cost_policy = EXCLUDED.cost_policy,
  display_name = EXCLUDED.display_name,
  safety_policy = EXCLUDED.safety_policy,
  status = EXCLUDED.status;

-- migrate:down
DELETE FROM enterprise_ai_model_configs
WHERE tenant_id IS NULL
  AND (
    (provider_key = 'google' AND model_id = 'gemini-3.5-flash' AND modality = 'text')
    OR (provider_key = 'openai' AND model_id = 'gpt-image-2' AND modality = 'image')
  );

UPDATE enterprise_ai_providers
SET config = config - 'defaultImageModel'
WHERE provider_key = 'openai';

DELETE FROM enterprise_ai_providers provider
WHERE provider.provider_key = 'google'
  AND NOT EXISTS (
    SELECT 1
    FROM enterprise_ai_model_configs model_config
    WHERE model_config.provider_key = provider.provider_key
  )
  AND NOT EXISTS (
    SELECT 1
    FROM enterprise_ai_generation_jobs generation_job
    WHERE generation_job.provider_key = provider.provider_key
  )
  AND NOT EXISTS (
    SELECT 1
    FROM enterprise_ai_provider_credentials credential
    WHERE credential.provider_key = provider.provider_key
  );
