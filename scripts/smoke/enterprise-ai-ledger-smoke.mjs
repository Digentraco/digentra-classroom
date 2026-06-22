import {
  assert,
  printSmokeResult,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

function hasPostgresLedgerConfig() {
  return process.env.ENTERPRISE_STATE_BACKEND === "postgres" && Boolean(process.env.DATABASE_URL);
}

function uniqueTopic() {
  return `AI ledger smoke water cycle ${Date.now()}`;
}

function resourceInput(topic) {
  return {
    resourceType: "worksheet",
    subject: "science",
    gradeLevel: "Grade 4",
    difficulty: "easy",
    detailLevel: "standard",
    questionCount: 10,
    includeAnswerKey: true,
    visualStyle: "clean",
    colorMode: "black_white",
    topic
  };
}

async function main() {
  const shouldAssertPostgresLedger = hasPostgresLedgerConfig();
  const api = await startEnterpriseApi({
    env: shouldAssertPostgresLedger
      ? {
	          ALLOW_DEMO_GENERATION: "true",
	          DATABASE_SSL: process.env.DATABASE_SSL ?? "false",
	          DATABASE_URL: process.env.DATABASE_URL,
	          ENTERPRISE_STATE_BACKEND: "postgres"
	        }
      : undefined,
    label: "enterprise-ai-ledger-smoke"
  });

  try {
    const topic = uniqueTopic();

    if (!shouldAssertPostgresLedger) {
      const generated = await request(api.baseUrl, "/api/generate-resource", {
        method: "POST",
        body: resourceInput(topic),
        requestPrefix: "ai_ledger_smoke"
      });
      assert(generated.status === 200, `Generate resource expected 200, got ${generated.status}.`);

      printSmokeResult({
        generatedResourceId: generated.payload.resource?.id,
        postgresLedger: "skipped_without_postgres_env"
      });
      return;
    }

	    const upsertModel = await request(api.baseUrl, "/api/enterprise/ai/model-configs", {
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
        costPolicy: {
          billingMode: "demo",
          costCentsPerRun: 0,
          monthlyBudgetCents: 99999999
        }
      },
      requestPrefix: "ai_ledger_smoke"
    });
    assert(upsertModel.status === 200, `AI model config upsert expected 200, got ${upsertModel.status}.`);
    assert(upsertModel.payload.modelConfig?.status === "approved", "AI model config was not approved.");

    const upsertCredential = await request(api.baseUrl, "/api/enterprise/ai/provider-credentials", {
      method: "PUT",
      body: {
        providerKey: "openai",
        externalKey: "ledger-smoke-openai",
        displayName: "Ledger Smoke OpenAI Vault Credential",
        status: "active",
        credentialType: "external_vault",
        secretRef: "demo://openai/ledger-smoke",
        allowedModalities: ["text"],
        metadata: {
          ticket: "CHG-20260623-AI-LEDGER"
        }
      },
      requestPrefix: "ai_ledger_smoke"
    });
    assert(
      upsertCredential.status === 200,
      `AI provider credential upsert expected 200, got ${upsertCredential.status}.`
    );
    assert(
      upsertCredential.payload.providerCredential?.status === "active",
      "AI provider credential was not activated."
    );

    const generated = await request(api.baseUrl, "/api/generate-resource", {
      method: "POST",
      body: resourceInput(topic),
      requestPrefix: "ai_ledger_smoke"
    });
    assert(generated.status === 200, `Generate resource expected 200, got ${generated.status}.`);
    const resource = generated.payload.resource;
    assert(resource?.id, "Generated resource response did not include a resource id.");

    const jobs = await request(api.baseUrl, "/api/enterprise/ai/jobs?limit=20", {
      requestPrefix: "ai_ledger_smoke"
    });
    assert(jobs.status === 200, `AI jobs list expected 200, got ${jobs.status}.`);
    const generationJob = jobs.payload.jobs.find(
      (job) =>
        job.metadata?.workflow === "resource.generate" &&
        job.input?.resourceInput?.topic === topic
    );
    assert(generationJob, "AI generation job ledger did not include the generated resource request.");
    assert(generationJob.status === "succeeded", "AI generation job was not completed.");
    assert(generationJob.providerKey === "openai", "AI generation job provider was not persisted.");
    assert(generationJob.modelId === "demo-resource-generator", "AI generation job model id was not persisted.");
    assert(generationJob.latencyMs >= 0, "AI generation job latency was not persisted.");
    assert(generationJob.output?.id === resource.id, "AI generation job output did not retain the resource id.");

    const jobDetail = await request(
      api.baseUrl,
      `/api/enterprise/ai/jobs/${encodeURIComponent(generationJob.id)}`,
      {
        requestPrefix: "ai_ledger_smoke"
      }
    );
    assert(jobDetail.status === 200, `AI job detail expected 200, got ${jobDetail.status}.`);
    assert(jobDetail.payload.job?.id === generationJob.id, "AI job detail did not return the requested job.");

    const modelConfigs = await request(
      api.baseUrl,
      "/api/enterprise/ai/model-configs?providerKey=openai&modality=text",
      {
        requestPrefix: "ai_ledger_smoke"
      }
    );
    assert(modelConfigs.status === 200, `AI model configs expected 200, got ${modelConfigs.status}.`);
    const modelConfig = modelConfigs.payload.modelConfigs.find(
      (config) => config.modelId === "demo-resource-generator"
    );
    assert(modelConfig?.status === "approved", "Runtime job creation downgraded the approved model config.");

    const generatedResources = await request(
      api.baseUrl,
      "/api/enterprise/resources/generated?limit=20",
      {
        requestPrefix: "ai_ledger_smoke"
      }
    );
    assert(
      generatedResources.status === 200,
      `Generated resources history expected 200, got ${generatedResources.status}.`
    );
    assert(
      generatedResources.payload.resources.some((item) => item.id === resource.id),
      "Generated resource history did not include the resource mirrored to PostgreSQL."
    );

    printSmokeResult({
      generatedResourceId: resource.id,
      jobId: generationJob.id,
      jobStatus: generationJob.status,
      modelConfigStatus: modelConfig.status,
      postgresLedger: "verified"
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
