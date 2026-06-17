import {
  assert,
  printSmokeResult,
  request,
  startEnterpriseApi,
  stopEnterpriseApi
} from "./enterprise-smoke-utils.mjs";

function hasPostgresPolicyPreflightConfig() {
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

async function upsertDemoModelAndCredential(api) {
  const model = await request(api.baseUrl, "/api/enterprise/ai/model-configs", {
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
        monthlyBudgetCents: 999999999
      }
    },
    requestPrefix: "ai_policy_preflight_smoke"
  });
  assert(model.status === 200, `Demo model upsert expected 200, got ${model.status}.`);

  const credential = await request(api.baseUrl, "/api/enterprise/ai/provider-credentials", {
    method: "PUT",
    body: {
      providerKey: "openai",
      externalKey: "policy-preflight-openai",
      displayName: "Policy Preflight OpenAI Vault Credential",
      status: "active",
      credentialType: "external_vault",
      secretRef: "demo://openai/policy-preflight",
      allowedModalities: ["text"],
      metadata: {
        smoke: "enterprise-ai-policy-preflight"
      }
    },
    requestPrefix: "ai_policy_preflight_smoke"
  });
  assert(credential.status === 200, `Provider credential upsert expected 200, got ${credential.status}.`);
}

async function main() {
  if (!hasPostgresPolicyPreflightConfig()) {
    printSmokeResult({
      aiPolicyPreflight: "skipped_without_postgres_env"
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
    label: "enterprise-ai-policy-preflight-smoke"
  });

  try {
    await upsertDemoModelAndCredential(api);

    const marker = Date.now();
    const blockedTopic = `Copy verbatim textbook chapter policy smoke ${marker}`;
    const blockedRequestId = `ai_policy_preflight_blocked_${marker}`;
    const blocked = await request(api.baseUrl, "/api/generate-resource", {
      method: "POST",
      body: resourceInput(blockedTopic),
      headers: {
        "x-digentra-request-id": blockedRequestId
      },
      requestPrefix: "ai_policy_preflight_smoke"
    });
    assert(blocked.status === 409, `Blocked generation expected 409, got ${blocked.status}.`);
    assert(
      blocked.payload.errorInfo?.message?.includes("AI generation policy preflight blocked"),
      "Blocked generation did not return the preflight policy error."
    );

    const afterBlockedDecisions = await request(api.baseUrl, "/api/enterprise/ai/policy-decisions?limit=50", {
      requestPrefix: "ai_policy_preflight_smoke"
    });
    assert(
      afterBlockedDecisions.status === 200,
      `Policy decisions list expected 200, got ${afterBlockedDecisions.status}.`
    );
    const blockedDecision = afterBlockedDecisions.payload.policyDecisions.find(
      (decision) => decision.requestId === blockedRequestId
    );
    assert(blockedDecision, "Blocked preflight policy decision was not persisted.");
    assert(blockedDecision.effect === "block", "Blocked preflight decision did not persist block effect.");
    assert(
      blockedDecision.ruleIds.includes("copyright.permission_review"),
      "Blocked preflight decision did not retain the copyright rule id."
    );

    const jobsAfterBlocked = await request(api.baseUrl, "/api/enterprise/ai/jobs?limit=50", {
      requestPrefix: "ai_policy_preflight_smoke"
    });
    assert(jobsAfterBlocked.status === 200, `AI jobs list expected 200, got ${jobsAfterBlocked.status}.`);
    assert(
      !jobsAfterBlocked.payload.jobs.some((job) => job.input?.resourceInput?.topic === blockedTopic),
      "Blocked preflight request still created an AI generation job."
    );

    const allowedTopic = `Photosynthesis vocabulary policy smoke ${marker}`;
    const allowedRequestId = `ai_policy_preflight_allowed_${marker}`;
    const allowed = await request(api.baseUrl, "/api/generate-resource", {
      method: "POST",
      body: resourceInput(allowedTopic),
      headers: {
        "x-digentra-request-id": allowedRequestId
      },
      requestPrefix: "ai_policy_preflight_smoke"
    });
    assert(allowed.status === 200, `Allowed generation expected 200, got ${allowed.status}.`);
    assert(allowed.payload.resource?.id, "Allowed generation did not return a resource id.");

    const afterAllowedDecisions = await request(api.baseUrl, "/api/enterprise/ai/policy-decisions?limit=50", {
      requestPrefix: "ai_policy_preflight_smoke"
    });
    assert(
      afterAllowedDecisions.status === 200,
      `Policy decisions list after allow expected 200, got ${afterAllowedDecisions.status}.`
    );
    const allowedDecision = afterAllowedDecisions.payload.policyDecisions.find(
      (decision) => decision.requestId === allowedRequestId
    );
    assert(allowedDecision, "Allowed preflight policy decision was not persisted.");
    assert(allowedDecision.effect === "allow", "Allowed preflight decision did not persist allow effect.");

    const jobsAfterAllowed = await request(api.baseUrl, "/api/enterprise/ai/jobs?limit=50", {
      requestPrefix: "ai_policy_preflight_smoke"
    });
    assert(jobsAfterAllowed.status === 200, `AI jobs list after allow expected 200, got ${jobsAfterAllowed.status}.`);
    assert(
      jobsAfterAllowed.payload.jobs.some((job) => job.input?.resourceInput?.topic === allowedTopic),
      "Allowed generation did not create an AI generation job."
    );

    printSmokeResult({
      aiPolicyPreflight: "verified",
      allowedPolicyDecisionId: allowedDecision.id,
      blockedPolicyDecisionId: blockedDecision.id,
      blockedRequestCreatedJob: false
    });
  } finally {
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
