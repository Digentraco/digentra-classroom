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

const aiPreflightPolicyId = "policy_ai_generation_preflight";

function summarizeResponse(label, result, api) {
  const payload = JSON.stringify(result.payload).slice(0, 1000);
  const serverOutput = api.output().slice(-1200);

  return `${label} expected success, got ${result.status}. Payload: ${payload}. Server output: ${serverOutput}`;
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
        costCentsPerRun: 1,
        monthlyBudgetCents: 99999999
      }
    },
    requestPrefix: "ai_policy_preflight_smoke"
  });
  assert(model.status === 200, summarizeResponse("Demo model upsert", model, api));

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
        ticket: "CHG-20260623-AI-POLICY"
      }
    },
    requestPrefix: "ai_policy_preflight_smoke"
  });
  assert(credential.status === 200, summarizeResponse("Provider credential upsert", credential, api));
}

async function assertAiPreflightPolicyExists(api) {
  const snapshot = await request(api.baseUrl, "/api/enterprise/snapshot", {
    requestPrefix: "ai_policy_preflight_smoke"
  });
  assert(snapshot.status === 200, `Enterprise snapshot expected 200, got ${snapshot.status}.`);
  const policy = snapshot.payload.snapshot?.compliancePolicies?.find(
    (item) => item.id === aiPreflightPolicyId
  );
  assert(
    policy,
    "AI generation preflight compliance policy was not present. Run db:verify:live or import the enterprise seed state."
  );

  return policy;
}

async function updateAiPreflightPolicy(api, input) {
  const response = await request(
    api.baseUrl,
    `/api/enterprise/compliance/policies/${encodeURIComponent(aiPreflightPolicyId)}`,
    {
      method: "PATCH",
      body: input,
      requestPrefix: "ai_policy_preflight_smoke"
    }
  );
  assert(response.status === 200, `AI preflight policy update expected 200, got ${response.status}.`);

  return response;
}

function policyFromUpdate(response) {
  return response.payload.snapshot?.compliancePolicies?.find(
    (item) => item.id === aiPreflightPolicyId
  );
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
    const initialPolicy = await assertAiPreflightPolicyExists(api);

    const marker = Date.now();
    const effectiveAt = new Date(marker - 1000).toISOString();
    const blockedPolicyUpdate = await updateAiPreflightPolicy(api, {
      effect: "block",
      severity: "critical",
      status: "enabled",
      approvalStatus: "approved",
      effectiveAt,
      changeSummary: `Block short AI preflight smoke ${marker}.`
    });
    const blockedPolicyRule = policyFromUpdate(blockedPolicyUpdate);
    assert(blockedPolicyRule, "Blocked policy update did not return the policy rule.");
    assert(
      (blockedPolicyRule.version ?? 0) > (initialPolicy.version ?? 1),
      "Blocked policy update did not increment the policy version."
    );
    assert(blockedPolicyRule.approvalStatus === "approved", "Blocked policy update was not approved.");
    assert(
      blockedPolicyRule.changeSummary === `Block short AI preflight smoke ${marker}.`,
      "Blocked policy update did not persist change summary."
    );
    const policyBlockedRequestId = `ai_policy_preflight_rule_block_${marker}`;
    const policyBlocked = await request(api.baseUrl, "/api/generate-resource", {
      method: "POST",
      body: resourceInput("Map"),
      headers: {
        "x-digentra-request-id": policyBlockedRequestId
      },
      requestPrefix: "ai_policy_preflight_smoke"
    });
    assert(
      policyBlocked.status === 409,
      summarizeResponse("Policy-controlled short topic block", policyBlocked, api)
    );

    const policyBlockedDecisions = await request(api.baseUrl, "/api/enterprise/ai/policy-decisions?limit=50", {
      requestPrefix: "ai_policy_preflight_smoke"
    });
    const policyBlockedDecision = policyBlockedDecisions.payload.policyDecisions.find(
      (decision) => decision.requestId === policyBlockedRequestId
    );
    assert(policyBlockedDecision, "Policy-controlled blocked preflight decision was not persisted.");
    assert(policyBlockedDecision.effect === "block", "Policy-controlled decision did not persist block effect.");
    assert(
      policyBlockedDecision.ruleIds.includes(aiPreflightPolicyId),
      "Policy-controlled decision did not retain the AI generation preflight policy rule id."
    );

    await updateAiPreflightPolicy(api, {
      effect: "allow",
      severity: "info",
      status: "enabled",
      approvalStatus: "approved",
      effectiveAt,
      changeSummary: `Allow short AI preflight smoke ${marker}.`
    });
    const policyAllowedRequestId = `ai_policy_preflight_rule_allow_${marker}`;
    const policyAllowed = await request(api.baseUrl, "/api/generate-resource", {
      method: "POST",
      body: resourceInput("Map"),
      headers: {
        "x-digentra-request-id": policyAllowedRequestId
      },
      requestPrefix: "ai_policy_preflight_smoke"
    });
    assert(
      policyAllowed.status === 200,
      summarizeResponse("Policy-controlled short topic allow", policyAllowed, api)
    );
    const policyAllowedDecisions = await request(api.baseUrl, "/api/enterprise/ai/policy-decisions?limit=50", {
      requestPrefix: "ai_policy_preflight_smoke"
    });
    const policyAllowedDecision = policyAllowedDecisions.payload.policyDecisions.find(
      (decision) => decision.requestId === policyAllowedRequestId
    );
    assert(policyAllowedDecision, "Policy-controlled allowed preflight decision was not persisted.");
    assert(policyAllowedDecision.effect === "allow", "Policy-controlled decision did not persist allow effect.");

    await updateAiPreflightPolicy(api, {
      effect: "require_approval",
      severity: "critical",
      status: "enabled",
      approvalStatus: "approved",
      effectiveAt,
      changeSummary: `Restore AI preflight review smoke ${marker}.`
    });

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
      blockedRequestCreatedJob: false,
      policyControlledAllowedDecisionId: policyAllowedDecision.id,
      policyControlledBlockedDecisionId: policyBlockedDecision.id,
      policyLifecycleVersion: blockedPolicyRule.version
    });
  } finally {
    await updateAiPreflightPolicy(api, {
      effect: "require_approval",
      severity: "critical",
      status: "enabled",
      approvalStatus: "approved",
      effectiveAt: new Date().toISOString(),
      changeSummary: "Restore enterprise AI preflight policy after smoke."
    }).catch(() => {});
    stopEnterpriseApi(api.serverProcess);
  }
}

main().catch((error) => {
  console.error(error.stack ?? error.message);
  process.exit(1);
});
