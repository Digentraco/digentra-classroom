import {
  assert,
  printSmokeResult,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

function hasPostgresProviderGovernanceConfig() {
  return process.env.ENTERPRISE_STATE_BACKEND === "postgres" && Boolean(process.env.DATABASE_URL);
}

function resourceInput(topic) {
  return {
    resourceType: "worksheet",
    subject: "science",
    gradeLevel: "Grade 4",
    difficulty: "easy",
    detailLevel: "standard",
    questionCount: 8,
    includeAnswerKey: true,
    visualStyle: "clean",
    colorMode: "black_white",
    topic
  };
}

function assertRedactedCredentialSecretRef(secretRef, rawSecretRef, context) {
  assert(
    /^[a-z][a-z0-9+.-]*:configured:[a-f0-9]{12}$/.test(String(secretRef ?? "")),
    `${context} did not return a configured secret preview.`
  );
  assert(secretRef !== rawSecretRef, `${context} leaked the raw provider secret reference.`);
  assert(
    !String(secretRef ?? "").includes("provider-governance"),
    `${context} leaked raw provider credential path material.`
  );
}

async function upsertDemoModel(api, costPolicy, requestPrefix = "ai_provider_governance_smoke") {
  const response = await request(api.baseUrl, "/api/enterprise/ai/model-configs", {
    method: "PUT",
    body: {
      providerKey: "openai",
      modelId: "demo-resource-generator",
      displayName: "Demo Resource Generator",
      modality: "text",
      status: "approved",
      capabilities: {
        structuredResourceJson: true,
        synchronousGeneration: true
      },
      safetyPolicy: {
        aiSafetyEvaluationRequired: true,
        tenantApprovalRequired: true
      },
      costPolicy
    },
    requestPrefix
  });
  assert(response.status === 200, `Demo model upsert expected 200, got ${response.status}.`);

  return response;
}

async function main() {
  if (!hasPostgresProviderGovernanceConfig()) {
    printSmokeResult({
      aiProviderGovernance: "skipped_without_postgres_env"
    });
    return;
  }

  const api = await startEnterpriseApi({
    env: {
      ALLOW_DEMO_GENERATION: "true",
      DATABASE_SSL: process.env.DATABASE_SSL ?? "false",
      DATABASE_URL: process.env.DATABASE_URL,
      ENTERPRISE_STATE_BACKEND: "postgres"
    },
    label: "enterprise-ai-provider-governance-smoke"
  });

  let shouldResetDemoModel = false;

  try {
    const sandboxModelId = `fal-ai/governance-smoke-${Date.now()}`;
    const sandboxModel = await request(api.baseUrl, "/api/enterprise/ai/model-configs", {
      method: "PUT",
      body: {
        providerKey: "fal",
        modelId: sandboxModelId,
        displayName: "Governance Smoke Sandbox Model",
        modality: "image",
        status: "sandbox",
        capabilities: {
          asyncJob: true
        },
        safetyPolicy: {
          tenantApprovalRequired: true
        },
        costPolicy: {
          costCentsPerRun: 1,
          monthlyBudgetCents: 10
        }
      },
      requestPrefix: "ai_provider_governance_smoke"
    });
    assert(sandboxModel.status === 200, `Sandbox model upsert expected 200, got ${sandboxModel.status}.`);

    const blockedSandbox = await request(api.baseUrl, "/api/enterprise/ai/jobs", {
      method: "POST",
      headers: {
        "Idempotency-Key": `ai-provider-governance-sandbox-${Date.now()}`
      },
      body: {
        providerKey: "fal",
        modelId: sandboxModelId,
        modality: "image",
        input: {
          prompt: "A smoke-test classroom poster."
        }
      },
      requestPrefix: "ai_provider_governance_smoke"
    });
    assert(
      blockedSandbox.status === 409,
      `Sandbox model generation expected 409, got ${blockedSandbox.status}.`
    );

    const providerCredentialExternalKey = `provider-governance-openai-${Date.now()}`;
    const providerCredentialSecretRef = "demo://openai/provider-governance";
    const upsertCredential = await request(api.baseUrl, "/api/enterprise/ai/provider-credentials", {
      method: "PUT",
      body: {
        providerKey: "openai",
        externalKey: providerCredentialExternalKey,
        displayName: "Provider Governance OpenAI Vault Credential",
        status: "active",
        credentialType: "external_vault",
        secretRef: providerCredentialSecretRef,
        allowedModalities: ["text"],
        metadata: {
          smoke: "enterprise-ai-provider-governance"
        }
      },
      requestPrefix: "ai_provider_governance_smoke"
    });
    assert(
      upsertCredential.status === 200,
      `Provider credential upsert expected 200, got ${upsertCredential.status}.`
    );
    assertRedactedCredentialSecretRef(
      upsertCredential.payload.providerCredential?.secretRef,
      providerCredentialSecretRef,
      "Provider credential upsert response"
    );

    const initialBudget = await request(api.baseUrl, "/api/enterprise/ai/budget", {
      requestPrefix: "ai_provider_governance_smoke"
    });
    assert(initialBudget.status === 200, `AI budget summary expected 200, got ${initialBudget.status}.`);
    const existingUsed = Number(initialBudget.payload.budget?.budgetUsedCents ?? 0);
    const existingReserved = Number(initialBudget.payload.budget?.budgetReservedCents ?? 0);
    const smokeBudgetLimit = existingUsed + existingReserved + 5;

    await upsertDemoModel(api, {
      billingMode: "demo",
      costCentsPerRun: 5,
      monthlyBudgetCents: smokeBudgetLimit
    });
    shouldResetDemoModel = true;

    const generated = await request(api.baseUrl, "/api/generate-resource", {
      method: "POST",
      body: resourceInput(`Provider governance budget smoke ${Date.now()}`),
      requestPrefix: "ai_provider_governance_smoke"
    });
    assert(generated.status === 200, `First budgeted generation expected 200, got ${generated.status}.`);
    assert(generated.payload.resource?.id, "Budgeted generation did not return a resource.");

    const blockedBudget = await request(api.baseUrl, "/api/generate-resource", {
      method: "POST",
      body: resourceInput(`Provider governance blocked budget smoke ${Date.now()}`),
      requestPrefix: "ai_provider_governance_smoke"
    });
    assert(
      blockedBudget.status === 409,
      `Over-budget generation expected 409, got ${blockedBudget.status}.`
    );

    const credentials = await request(api.baseUrl, "/api/enterprise/ai/provider-credentials", {
      requestPrefix: "ai_provider_governance_smoke"
    });
    assert(credentials.status === 200, `Provider credentials list expected 200, got ${credentials.status}.`);
    assert(
      credentials.payload.providerCredentials.some(
        (credential) =>
          credential.externalKey === providerCredentialExternalKey &&
          credential.status === "active" &&
          /^[a-z][a-z0-9+.-]*:configured:[a-f0-9]{12}$/.test(String(credential.secretRef ?? "")) &&
          credential.secretRef !== providerCredentialSecretRef
      ),
      "Provider credentials list did not include the active smoke credential."
    );

    const finalBudget = await request(api.baseUrl, "/api/enterprise/ai/budget", {
      requestPrefix: "ai_provider_governance_smoke"
    });
    assert(finalBudget.status === 200, `Final AI budget summary expected 200, got ${finalBudget.status}.`);
    assert(
      Number(finalBudget.payload.budget?.budgetUsedCents ?? 0) >= existingUsed + 5,
      "AI budget ledger did not commit the successful generation cost."
    );

    printSmokeResult({
      aiProviderGovernance: "verified",
      blockedBudgetStatus: blockedBudget.status,
      blockedSandboxStatus: blockedSandbox.status,
      generatedResourceId: generated.payload.resource.id,
      smokeBudgetLimit
    });
  } finally {
    if (shouldResetDemoModel) {
      await upsertDemoModel(
        api,
        {
          billingMode: "demo",
          costCentsPerRun: 0,
          monthlyBudgetCents: 999_999_999
        },
        "ai_provider_governance_cleanup"
      ).catch(() => {});
    }
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
