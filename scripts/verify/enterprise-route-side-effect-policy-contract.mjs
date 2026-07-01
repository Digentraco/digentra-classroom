import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const contractPath = path.join(rootDir, "src", "features", "enterprise", "enterpriseApiContract.ts");
const policyPath = path.join(rootDir, "server", "api", "enterprise-route-side-effect-policy.json");
const reportPath = path.join(rootDir, "work", "enterprise-route-side-effect-policy-report.json");
const mutatingMethods = new Set(["DELETE", "PATCH", "POST", "PUT"]);
const allowedStatuses = new Set(["implemented", "not_required", "required_before_production", "supported"]);
const strictMode =
  process.argv.includes("--strict") ||
  process.env.ENTERPRISE_ROUTE_SIDE_EFFECT_POLICY_STRICT?.trim().toLowerCase() === "true";

function parseEnterpriseApiContract(source) {
  const match = source.match(/export const ENTERPRISE_API_ENDPOINTS = ([\s\S]*?) as const;/);

  if (!match) {
    throw new Error("Could not parse ENTERPRISE_API_ENDPOINTS from generated contract.");
  }

  return JSON.parse(match[1]);
}

function pushResult(results, name, title, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed",
    title
  });
}

function normalizeStatus(value) {
  return typeof value === "string" ? value.trim() : "";
}

function routePatternFor(endpoint) {
  const escapedPath = endpoint.path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`app\\.${endpoint.method.toLowerCase()}\\(\\s*["\`]${escapedPath}["\`]`);
}

function routeSourcePathFor(endpoint) {
  if (endpoint.operationId === "postApiGenerateResource") {
    return path.join(rootDir, "server", "api", "resourceGenerationRoutes.ts");
  }

  return path.join(rootDir, endpoint.source);
}

async function routeSourceBlock(endpoint) {
  const sourcePath = routeSourcePathFor(endpoint);
  const source = await fs.readFile(sourcePath, "utf8");
  const routePattern = routePatternFor(endpoint);
  const match = routePattern.exec(source);

  if (!match) {
    return "";
  }

  const nextRoutePattern = /\n\s*app\.(get|post|patch|put|delete)\(/g;
  nextRoutePattern.lastIndex = match.index + 1;
  const next = nextRoutePattern.exec(source);

  return source.slice(match.index, next ? next.index : source.length);
}

function routeTokensForImplementedMechanism(mechanism) {
  if (mechanism === "postgres_api_idempotency_key") {
    return [
      "idempotencyKeyFromRequest",
      "enterpriseIdempotencyRequestHash",
      "claimEnterpriseIdempotencyKey",
      "completeEnterpriseIdempotencyKey"
    ];
  }

  if (mechanism === "postgres_api_idempotency_helper") {
    return ["runIdempotentAiMutation"];
  }

  if (mechanism === "postgres_resource_generation_idempotency") {
    return ["runIdempotentResourceGeneration"];
  }

  if (mechanism === "postgres_data_governance_idempotency_helper") {
    return ["runIdempotentEnterpriseMutation"];
  }

  if (mechanism === "postgres_report_export_idempotency_helper") {
    return ["runIdempotentEnterpriseMutation"];
  }

  if (mechanism === "postgres_roster_sync_idempotency_helper") {
    return ["runIdempotentEnterpriseMutation"];
  }

  if (mechanism === "postgres_assignment_lms_idempotency_helper") {
    return ["runIdempotentEnterpriseMutation"];
  }

  if (mechanism === "postgres_identity_invitation_idp_idempotency_helper") {
    return ["runIdempotentEnterpriseMutation"];
  }

  if (mechanism === "signed_provider_replay_ledger") {
    return ["requiredSignedWebhookSignatureHeader"];
  }

  return [];
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const results = [];
  const [contractSource, policySource] = await Promise.all([
    fs.readFile(contractPath, "utf8"),
    fs.readFile(policyPath, "utf8")
  ]);
  const endpoints = parseEnterpriseApiContract(contractSource);
  const mutatingEndpoints = endpoints.filter((endpoint) => mutatingMethods.has(endpoint.method));
  const mutatingOperationIds = new Set(mutatingEndpoints.map((endpoint) => endpoint.operationId));
  const policy = JSON.parse(policySource);
  const groups = Array.isArray(policy.groups) ? policy.groups : [];
  const operationToGroup = new Map();
  const duplicateOperations = [];
  const invalidGroups = [];

  pushResult(
    results,
    "policy-schema-version",
    "Route side-effect policy uses the expected schema version",
    policy.schemaVersion === 1,
    {
      actual: policy.schemaVersion,
      expected: 1,
      path: policyPath
    }
  );

  for (const group of groups) {
    const operations = Array.isArray(group.operations) ? group.operations : [];
    const idempotencyStatus = normalizeStatus(group.idempotency?.status);
    const outboxStatus = normalizeStatus(group.outbox?.status);
    const groupErrors = [];

    if (!group.id || typeof group.id !== "string") {
      groupErrors.push("missing-group-id");
    }

    if (!allowedStatuses.has(idempotencyStatus)) {
      groupErrors.push("invalid-idempotency-status");
    }

    if (!allowedStatuses.has(outboxStatus)) {
      groupErrors.push("invalid-outbox-status");
    }

    if (!group.idempotency?.mechanism || typeof group.idempotency.mechanism !== "string") {
      groupErrors.push("missing-idempotency-mechanism");
    }

    if (!group.outbox?.mechanism || typeof group.outbox.mechanism !== "string") {
      groupErrors.push("missing-outbox-mechanism");
    }

    if (!group.rationale || typeof group.rationale !== "string" || group.rationale.length < 40) {
      groupErrors.push("missing-rationale");
    }

    if (operations.length === 0) {
      groupErrors.push("missing-operations");
    }

    for (const operationId of operations) {
      if (operationToGroup.has(operationId)) {
        duplicateOperations.push({
          existingGroup: operationToGroup.get(operationId),
          operationId,
          nextGroup: group.id
        });
      }
      operationToGroup.set(operationId, group.id);
    }

    if (groupErrors.length > 0) {
      invalidGroups.push({
        errors: groupErrors,
        id: group.id ?? "<missing>"
      });
    }
  }

  pushResult(
    results,
    "policy-groups-valid",
    "Every route side-effect policy group has valid statuses, mechanisms, rationale, and operations",
    invalidGroups.length === 0,
    {
      invalidGroups
    }
  );

  pushResult(
    results,
    "policy-no-duplicate-operations",
    "No mutating operation appears in more than one route side-effect policy group",
    duplicateOperations.length === 0,
    {
      duplicateOperations
    }
  );

  const classifiedOperations = new Set(operationToGroup.keys());
  const missingOperations = [...mutatingOperationIds]
    .filter((operationId) => !classifiedOperations.has(operationId))
    .sort();
  const unknownOperations = [...classifiedOperations]
    .filter((operationId) => !mutatingOperationIds.has(operationId))
    .sort();

  pushResult(
    results,
    "policy-covers-every-mutating-route",
    "Every generated POST/PATCH/PUT/DELETE endpoint has an explicit side-effect classification",
    missingOperations.length === 0 && unknownOperations.length === 0,
    {
      missingOperations,
      mutatingRouteCount: mutatingEndpoints.length,
      policyOperationCount: classifiedOperations.size,
      unknownOperations
    }
  );

  const implementedEvidenceFailures = [];
  for (const endpoint of mutatingEndpoints) {
    const groupId = operationToGroup.get(endpoint.operationId);
    const group = groups.find((candidate) => candidate.id === groupId);

    if (!group) {
      continue;
    }

    const requiredTokens = [
      ...routeTokensForImplementedMechanism(group.idempotency?.mechanism),
      ...routeTokensForImplementedMechanism(group.outbox?.mechanism)
    ];

    if (requiredTokens.length === 0) {
      continue;
    }

    const block = await routeSourceBlock(endpoint);
    const missingTokens = [...new Set(requiredTokens)].filter((token) => !block.includes(token));

    if (missingTokens.length > 0) {
      implementedEvidenceFailures.push({
        groupId,
        missingTokens,
        operationId: endpoint.operationId,
        route: `${endpoint.method} ${endpoint.path}`,
        source: endpoint.source
      });
    }
  }

  pushResult(
    results,
    "implemented-policy-has-source-evidence",
    "Implemented idempotency/replay policies are backed by route-source evidence instead of policy text alone",
    implementedEvidenceFailures.length === 0,
    {
      implementedEvidenceFailures
    }
  );

  const helperEvidenceChecks = [
    {
      mechanism: "postgres_api_idempotency_helper",
      name: "api-idempotency-helper-source-evidence",
      path: "server/api/enterpriseAiRoutes.ts",
      title: "Shared API idempotency helper performs claim, replay, completion, and failure marking",
      tokens: [
        "async function runIdempotentAiMutation",
        "idempotencyKeyFromRequest",
        "enterpriseIdempotencyRequestHash",
        "claimEnterpriseIdempotencyKey",
        "completeEnterpriseIdempotencyKey",
        "markIdempotencyFailure",
        "x-digentra-idempotency-replayed"
      ]
    },
    {
      mechanism: "postgres_resource_generation_idempotency",
      name: "resource-generation-idempotency-helper-source-evidence",
      path: "server/api/resourceGenerationRoutes.ts",
      title: "Resource generation helper performs PostgreSQL idempotency claim, replay, completion, and failure marking",
      tokens: [
        "async function runIdempotentResourceGeneration",
        "idempotencyKeyFromRequest",
        "enterpriseIdempotencyRequestHash",
        "claimEnterpriseIdempotencyKey",
        "completeEnterpriseIdempotencyKey",
        "markIdempotencyFailure",
        "shouldUsePostgresEnterpriseState",
        "x-digentra-idempotency-replayed"
      ]
    },
    {
      mechanism: "postgres_data_governance_idempotency_helper",
      name: "data-governance-idempotency-helper-source-evidence",
      path: "server/api/enterpriseRouteIdempotency.ts",
      title: "Data governance export and retention helper performs PostgreSQL idempotency claim, replay, completion, and failure marking",
      tokens: [
        "async function runIdempotentEnterpriseMutation",
        "idempotencyKeyFromRequest",
        "enterpriseIdempotencyRequestHash",
        "claimEnterpriseIdempotencyKey",
        "completeEnterpriseIdempotencyKey",
        "markEnterpriseRouteIdempotencyFailure",
        "shouldUsePostgresEnterpriseState",
        "x-digentra-idempotency-replayed"
      ]
    },
    {
      mechanism: "postgres_report_export_idempotency_helper",
      name: "report-export-idempotency-helper-source-evidence",
      path: "server/api/enterpriseRouteIdempotency.ts",
      title: "Report export helper performs PostgreSQL idempotency claim, replay, completion, and failure marking",
      tokens: [
        "async function runIdempotentEnterpriseMutation",
        "idempotencyKeyFromRequest",
        "enterpriseIdempotencyRequestHash",
        "claimEnterpriseIdempotencyKey",
        "completeEnterpriseIdempotencyKey",
        "markEnterpriseRouteIdempotencyFailure",
        "shouldUsePostgresEnterpriseState",
        "x-digentra-idempotency-replayed"
      ]
    },
    {
      mechanism: "postgres_roster_sync_idempotency_helper",
      name: "roster-sync-idempotency-helper-source-evidence",
      path: "server/api/enterpriseRouteIdempotency.ts",
      title: "Roster sync helper performs PostgreSQL idempotency claim, replay, completion, and failure marking",
      tokens: [
        "async function runIdempotentEnterpriseMutation",
        "idempotencyKeyFromRequest",
        "enterpriseIdempotencyRequestHash",
        "claimEnterpriseIdempotencyKey",
        "completeEnterpriseIdempotencyKey",
        "markEnterpriseRouteIdempotencyFailure",
        "shouldUsePostgresEnterpriseState",
        "x-digentra-idempotency-replayed"
      ]
    },
    {
      mechanism: "postgres_assignment_lms_idempotency_helper",
      name: "assignment-lms-idempotency-helper-source-evidence",
      path: "server/api/enterpriseRouteIdempotency.ts",
      title: "Assignment delivery and LMS helper performs PostgreSQL idempotency claim, replay, completion, and failure marking",
      tokens: [
        "async function runIdempotentEnterpriseMutation",
        "idempotencyKeyFromRequest",
        "enterpriseIdempotencyRequestHash",
        "claimEnterpriseIdempotencyKey",
        "completeEnterpriseIdempotencyKey",
        "markEnterpriseRouteIdempotencyFailure",
        "shouldUsePostgresEnterpriseState",
        "x-digentra-idempotency-replayed"
      ]
    },
    {
      mechanism: "postgres_identity_invitation_idp_idempotency_helper",
      name: "identity-invitation-idp-idempotency-helper-source-evidence",
      path: "server/api/enterpriseRouteIdempotency.ts",
      title: "Identity invitation and IdP helper performs PostgreSQL idempotency claim, replay, completion, and failure marking",
      tokens: [
        "async function runIdempotentEnterpriseMutation",
        "idempotencyKeyFromRequest",
        "enterpriseIdempotencyRequestHash",
        "claimEnterpriseIdempotencyKey",
        "completeEnterpriseIdempotencyKey",
        "markEnterpriseRouteIdempotencyFailure",
        "shouldUsePostgresEnterpriseState",
        "x-digentra-idempotency-replayed"
      ]
    }
  ];

  for (const check of helperEvidenceChecks) {
    const required = groups.some((group) => group.idempotency?.mechanism === check.mechanism);

    if (!required) {
      continue;
    }

    const source = await fs.readFile(path.join(rootDir, check.path), "utf8");
    const missingHelperTokens = check.tokens.filter((token) => !source.includes(token));

    pushResult(
      results,
      check.name,
      check.title,
      missingHelperTokens.length === 0,
      {
        missingHelperTokens,
        path: check.path,
        requiredTokens: check.tokens
      }
    );
  }

  const pendingOperations = [];
  for (const endpoint of mutatingEndpoints) {
    const group = groups.find((candidate) => candidate.id === operationToGroup.get(endpoint.operationId));

    if (
      group?.idempotency?.status === "required_before_production" ||
      group?.outbox?.status === "required_before_production"
    ) {
      pendingOperations.push({
        groupId: group.id,
        idempotencyStatus: group.idempotency.status,
        operationId: endpoint.operationId,
        outboxStatus: group.outbox.status,
        route: `${endpoint.method} ${endpoint.path}`,
        source: endpoint.source
      });
    }
  }

  pushResult(
    results,
    "protected-release-has-no-pending-side-effect-hardening",
    "Strict/protected release mode blocks routes that still require idempotency or outbox hardening",
    !strictMode || pendingOperations.length === 0,
    {
      pendingOperations,
      strictMode
    }
  );

  const failed = results.filter((result) => result.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    policyPath: path.relative(rootDir, policyPath),
    reportPath,
    results,
    strictMode,
    summary: {
      failed: failed.length,
      groups: groups.length,
      mutatingRoutes: mutatingEndpoints.length,
      passed: results.length - failed.length,
      pendingBeforeProduction: pendingOperations.length,
      total: results.length
    }
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        policyPath: report.policyPath,
        reportPath,
        strictMode,
        summary: report.summary
      },
      null,
      2
    )
  );

  if (!report.ok) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
