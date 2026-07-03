import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const rootDir = process.cwd();
const packagePath = path.join(rootDir, "package.json");
const workflowPath = path.join(rootDir, ".github", "workflows", "enterprise-readiness.yml");
const wranglerApiConfigPath = path.join(rootDir, "wrangler.api.jsonc");
const wranglerEdgeConfigPath = path.join(rootDir, "wrangler.jsonc");
const apiWorkerSourcePath = path.join(rootDir, "cloudflare", "api-worker.ts");
const reportPath = path.join(rootDir, "work", "cloudflare-remote-resources-report.json");
const checkCurrentEnv = process.argv.includes("--current-env");

const requiredApiWorkerSecretNames = [
  "ENTERPRISE_METRICS_ACCESS_TOKEN"
];

const conditionalApiWorkerSecretRules = [
  {
    flag: "ENABLE_WORKER_IDP_DIRECTORY_WEBHOOK_WRITE_MODEL",
    secretName: "ENTERPRISE_IDP_WEBHOOK_SECRET_ENCRYPTION_KEY"
  },
  {
    flag: "ENABLE_WORKER_AI_MEDIA_ASSET_ACCESS_READ_MODEL",
    secretName: "ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY"
  },
  {
    flag: "ENABLE_WORKER_AI_MEDIA_ASSET_LIFECYCLE_WRITE_MODEL",
    secretName: "ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY"
  },
  {
    flag: "ENABLE_WORKER_AI_MEDIA_ASSETS_READ_MODEL",
    secretName: "ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY"
  }
];

const forbiddenApiWorkerSecretNames = [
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

const expectedScripts = new Map([
  [
    "verify:cloudflare-remote-resources",
    "node scripts/verify/cloudflare-remote-resources-contract.mjs"
  ],
  [
    "verify:cloudflare-remote-resources:env",
    "node scripts/verify/cloudflare-remote-resources-contract.mjs --current-env"
  ]
]);

const requiredWorkflowTokens = [
  "REQUIRE_CLOUDFLARE_REMOTE_RESOURCE_EVIDENCE: \"true\"",
  "Sync Cloudflare API Worker runtime secrets",
  "printf '%s' \"$ENTERPRISE_METRICS_ACCESS_TOKEN\" | WRANGLER_LOG=none npx wrangler@latest secret put ENTERPRISE_METRICS_ACCESS_TOKEN --config wrangler.api.jsonc --env production",
  "npm run verify:cloudflare-remote-resources:env",
  "work/cloudflare-remote-resources-report.json"
];

function stripJsonComments(source) {
  let output = "";
  let inString = false;
  let quote = "";
  let escaped = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];

    if (inString) {
      output += char;

      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        inString = false;
        quote = "";
      }

      continue;
    }

    if (char === "\"" || char === "'") {
      inString = true;
      quote = char;
      output += char;
      continue;
    }

    if (char === "/" && next === "/") {
      while (index < source.length && source[index] !== "\n") {
        index += 1;
      }
      output += "\n";
      continue;
    }

    if (char === "/" && next === "*") {
      index += 2;
      while (index < source.length && !(source[index] === "*" && source[index + 1] === "/")) {
        index += 1;
      }
      index += 1;
      continue;
    }

    output += char;
  }

  return output;
}

function stripAnsi(value) {
  return String(value ?? "").replace(/\u001b\[[0-9;]*m/gu, "");
}

function excerpt(value, limit = 1600) {
  const clean = stripAnsi(value);

  return clean.length > limit ? clean.slice(-limit) : clean;
}

function envFlagEnabled(value) {
  return ["1", "true", "yes", "enabled", "require", "required"].includes(
    value?.trim().toLowerCase() ?? ""
  );
}

function passed(name, details = {}) {
  return {
    details,
    name,
    required: true,
    status: "passed"
  };
}

function failed(name, details = {}) {
  return {
    details,
    name,
    required: true,
    status: "failed"
  };
}

function skipped(name, details = {}) {
  return {
    details,
    name,
    required: false,
    status: "skipped"
  };
}

function cloudflareRemoteResourceEvidenceRequired(env = process.env) {
  return (
    checkCurrentEnv ||
    envFlagEnabled(env.REQUIRE_CLOUDFLARE_REMOTE_RESOURCE_EVIDENCE) ||
    env.APP_ENV?.trim().toLowerCase() === "production" ||
    env.NODE_ENV?.trim().toLowerCase() === "production" ||
    env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production" ||
    env.DEPLOYMENT_TARGET?.trim().toLowerCase() === "cloudflare-production" ||
    (
      env.DEPLOYMENT_TARGET?.trim().toLowerCase() === "cloudflare" &&
      (
        env.APP_ENV?.trim().toLowerCase() === "production" ||
        env.NODE_ENV?.trim().toLowerCase() === "production" ||
        env.CLOUDFLARE_ENV?.trim().toLowerCase() === "production"
      )
    )
  );
}

async function readJsonc(filePath) {
  return JSON.parse(stripJsonComments(await fs.readFile(filePath, "utf8")));
}

async function runWrangler(args) {
  try {
    const { stdout, stderr } = await execFileAsync("npx", ["wrangler", ...args], {
      cwd: rootDir,
      env: {
        ...process.env,
        CLOUDFLARE_ENV: "production"
      },
      maxBuffer: 1024 * 1024 * 4
    });

    return {
      exitCode: 0,
      stderr,
      stdout
    };
  } catch (error) {
    return {
      exitCode: typeof error.code === "number" ? error.code : 1,
      stderr: error.stderr ?? "",
      stdout: error.stdout ?? ""
    };
  }
}

function parseWranglerJson(stdout) {
  const clean = stripAnsi(stdout);
  const start = clean.indexOf("{");
  const end = clean.lastIndexOf("}");

  if (start === -1 || end === -1 || end <= start) {
    return undefined;
  }

  try {
    return JSON.parse(clean.slice(start, end + 1));
  } catch {
    return undefined;
  }
}

function parseWranglerSecretList(stdout) {
  const clean = stripAnsi(stdout).trim();

  if (!clean) {
    return [];
  }

  const starts = [clean.indexOf("["), clean.indexOf("{")].filter((index) => index !== -1);
  const start = starts.length ? Math.min(...starts) : -1;
  const end = Math.max(clean.lastIndexOf("]"), clean.lastIndexOf("}"));

  if (start === -1 || end === -1 || end <= start) {
    return [];
  }

  try {
    const payload = JSON.parse(clean.slice(start, end + 1));
    const entries = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.secrets)
        ? payload.secrets
        : Array.isArray(payload?.result)
          ? payload.result
          : [];

    return [
      ...new Set(
        entries
          .map((entry) => {
            if (typeof entry === "string") {
              return entry;
            }

            return entry?.name ?? entry?.key ?? entry?.binding ?? entry?.secret_name;
          })
          .filter((entry) => typeof entry === "string" && entry.trim().length > 0)
          .map((entry) => entry.trim())
      )
    ].sort();
  } catch {
    return [];
  }
}

function queueListContains(output, queueName) {
  return stripAnsi(output).split(/\s+/u).includes(queueName);
}

function commandDetails(command, result) {
  return {
    command,
    exitCode: result.exitCode,
    stderr: excerpt(result.stderr),
    stdout: excerpt(result.stdout)
  };
}

function checkPackageScripts(packageJson) {
  const mismatches = [];

  for (const [scriptName, expectedCommand] of expectedScripts.entries()) {
    if (packageJson.scripts?.[scriptName] !== expectedCommand) {
      mismatches.push({
        actual: packageJson.scripts?.[scriptName],
        expected: expectedCommand,
        scriptName
      });
    }
  }

  return mismatches.length
    ? failed("cloudflare-remote-resources-package-scripts", { mismatches })
    : passed("cloudflare-remote-resources-package-scripts", {
        scripts: [...expectedScripts.keys()]
      });
}

function checkWorkflowWiring(workflowSource) {
  const missingTokens = requiredWorkflowTokens.filter((token) => !workflowSource.includes(token));
  const secretSyncIndex = workflowSource.indexOf("Sync Cloudflare API Worker runtime secrets");
  const remoteResourceGateIndex = workflowSource.indexOf("npm run verify:cloudflare-remote-resources:env");

  if (
    secretSyncIndex === -1 ||
    remoteResourceGateIndex === -1 ||
    secretSyncIndex > remoteResourceGateIndex
  ) {
    missingTokens.push("cloudflare_worker_secret_sync_before_remote_resource_gate");
  }

  return missingTokens.length
    ? failed("cloudflare-remote-resources-workflow-wiring", { missingTokens })
    : passed("cloudflare-remote-resources-workflow-wiring", {
        workflow: ".github/workflows/enterprise-readiness.yml"
      });
}

function checkConfigContracts(apiConfig, edgeConfig) {
  const productionApi = apiConfig.env?.production;
  const productionEdge = edgeConfig.env?.production;
  const apiWorkerName = productionApi?.name;
  const edgeWorkerName = productionEdge?.name;
  const hyperdriveBinding = productionApi?.hyperdrive?.find(
    (binding) => binding?.binding === "HYPERDRIVE"
  );
  const producer = productionApi?.queues?.producers?.find(
    (binding) => binding?.binding === "AI_OUTBOX_DISPATCH_QUEUE"
  );
  const consumer = productionApi?.queues?.consumers?.find(
    (entry) => entry?.queue === "digentra-classroom-ai-outbox-dispatch"
  );
  const violations = [];

  if (apiWorkerName !== "digentra-classroom-api-production") {
    violations.push("api_worker_name_mismatch");
  }
  if (edgeWorkerName !== "digentra-classroom-edge-production") {
    violations.push("edge_worker_name_mismatch");
  }
  if (hyperdriveBinding?.id !== "0787991bfd2945038c15ecf606353b4a") {
    violations.push("production_hyperdrive_binding_missing");
  }
  if (producer?.queue !== "digentra-classroom-ai-outbox-dispatch") {
    violations.push("ai_outbox_dispatch_queue_producer_missing");
  }
  if (consumer?.dead_letter_queue !== "digentra-classroom-ai-outbox-dispatch-dlq") {
    violations.push("ai_outbox_dispatch_dlq_consumer_missing");
  }

  return violations.length
    ? failed("cloudflare-remote-resources-config-contract", {
        apiWorkerName,
        edgeWorkerName,
        violations
      })
    : passed("cloudflare-remote-resources-config-contract", {
        apiWorkerName,
        dispatchQueue: producer.queue,
        edgeWorkerName,
        hyperdriveId: hyperdriveBinding.id
      });
}

function expectedApiWorkerSecrets(apiConfig) {
  const productionVars = apiConfig.env?.production?.vars ?? {};
  const expected = new Set(requiredApiWorkerSecretNames);

  for (const rule of conditionalApiWorkerSecretRules) {
    if (productionVars[rule.flag] === "true") {
      expected.add(rule.secretName);
    }
  }

  return [...expected].sort();
}

function checkSecretConfigContract(apiConfig, edgeConfig, apiWorkerSource) {
  const productionApiVars = apiConfig.env?.production?.vars ?? {};
  const productionEdgeVars = edgeConfig.env?.production?.vars ?? {};
  const expectedSecrets = expectedApiWorkerSecrets(apiConfig);
  const expectedSecretsInPlainVars = expectedSecrets.filter(
    (secretName) => productionApiVars[secretName] !== undefined
  );
  const forbiddenPlainApiVars = forbiddenApiWorkerSecretNames.filter(
    (secretName) => productionApiVars[secretName] !== undefined
  );
  const edgeSecretPlainVars = [
    ...requiredApiWorkerSecretNames,
    ...conditionalApiWorkerSecretRules.map((rule) => rule.secretName),
    ...forbiddenApiWorkerSecretNames
  ].filter((secretName, index, names) => (
    names.indexOf(secretName) === index && productionEdgeVars[secretName] !== undefined
  ));
  const missingWorkerSourceTokens = [
    "forbiddenRuntimeBindings",
    ...requiredApiWorkerSecretNames,
    ...forbiddenApiWorkerSecretNames
  ].filter((token) => !apiWorkerSource.includes(token));
  const violations = [];

  if (expectedSecretsInPlainVars.length > 0) {
    violations.push("required_api_worker_secret_in_plain_vars");
  }
  if (forbiddenPlainApiVars.length > 0) {
    violations.push("forbidden_api_worker_secret_in_plain_vars");
  }
  if (edgeSecretPlainVars.length > 0) {
    violations.push("edge_worker_secret_in_plain_vars");
  }
  if (missingWorkerSourceTokens.length > 0) {
    violations.push("api_worker_secret_contract_token_missing");
  }

  return violations.length
    ? failed("cloudflare-worker-secret-config-contract", {
        edgeSecretPlainVars,
        expectedSecrets,
        expectedSecretsInPlainVars,
        forbiddenPlainApiVars,
        missingWorkerSourceTokens,
        violations
      })
    : passed("cloudflare-worker-secret-config-contract", {
        edgeWorkerSecretPolicy: "no_runtime_secrets",
        expectedApiWorkerSecrets: expectedSecrets,
        forbiddenApiWorkerSecrets: forbiddenApiWorkerSecretNames
      });
}

async function checkWorkerSecretInventory(apiConfig) {
  const expectedSecrets = expectedApiWorkerSecrets(apiConfig);
  const apiCommand = "wrangler secret list --config wrangler.api.jsonc --env production --format json";
  const edgeCommand = "wrangler secret list --config wrangler.jsonc --env production --format json";
  const [apiResult, edgeResult] = await Promise.all([
    runWrangler([
      "secret",
      "list",
      "--config",
      "wrangler.api.jsonc",
      "--env",
      "production",
      "--format",
      "json"
    ]),
    runWrangler([
      "secret",
      "list",
      "--config",
      "wrangler.jsonc",
      "--env",
      "production",
      "--format",
      "json"
    ])
  ]);

  if (apiResult.exitCode !== 0) {
    return failed("cloudflare-remote-api-worker-secrets", {
      ...commandDetails(apiCommand, apiResult),
      reason: "api_worker_secret_inventory_unavailable"
    });
  }
  if (edgeResult.exitCode !== 0) {
    return failed("cloudflare-remote-edge-worker-secrets", {
      ...commandDetails(edgeCommand, edgeResult),
      reason: "edge_worker_secret_inventory_unavailable"
    });
  }

  const apiSecretNames = parseWranglerSecretList(apiResult.stdout);
  const edgeSecretNames = parseWranglerSecretList(edgeResult.stdout);
  const apiSecretSet = new Set(apiSecretNames);
  const missingRequired = expectedSecrets.filter((secretName) => !apiSecretSet.has(secretName));
  const forbiddenPresent = forbiddenApiWorkerSecretNames.filter((secretName) => (
    apiSecretSet.has(secretName)
  ));
  const unexpectedEdgeSecrets = edgeSecretNames;

  if (
    missingRequired.length > 0 ||
    forbiddenPresent.length > 0 ||
    unexpectedEdgeSecrets.length > 0
  ) {
    return failed("cloudflare-remote-worker-secret-inventory", {
      apiCommand,
      apiSecretNames,
      edgeCommand,
      edgeSecretNames,
      expectedApiWorkerSecrets: expectedSecrets,
      forbiddenPresent,
      missingRequired,
      unexpectedEdgeSecrets
    });
  }

  return passed("cloudflare-remote-worker-secret-inventory", {
    apiCommand,
    apiSecretNames,
    edgeCommand,
    edgeSecretNames,
    expectedApiWorkerSecrets: expectedSecrets
  });
}

async function checkWorkerDeployment(name, configPath) {
  const command = `wrangler deployments list --config ${configPath} --env production`;
  const result = await runWrangler([
    "deployments",
    "list",
    "--config",
    configPath,
    "--env",
    "production"
  ]);

  if (result.exitCode === 0) {
    return passed(`cloudflare-remote-${name}-worker`, commandDetails(command, result));
  }

  return failed(`cloudflare-remote-${name}-worker`, {
    ...commandDetails(command, result),
    reason: "worker_not_deployed_or_not_accessible"
  });
}

async function checkQueues() {
  const command = "wrangler queues list --config wrangler.api.jsonc --env production";
  const result = await runWrangler([
    "queues",
    "list",
    "--config",
    "wrangler.api.jsonc",
    "--env",
    "production"
  ]);

  if (result.exitCode !== 0) {
    return failed("cloudflare-remote-ai-outbox-queues", commandDetails(command, result));
  }

  const output = `${result.stdout}\n${result.stderr}`;
  const dispatchQueuePresent = queueListContains(output, "digentra-classroom-ai-outbox-dispatch");
  const deadLetterQueuePresent = queueListContains(output, "digentra-classroom-ai-outbox-dispatch-dlq");

  return dispatchQueuePresent && deadLetterQueuePresent
    ? passed("cloudflare-remote-ai-outbox-queues", {
        command,
        deadLetterQueuePresent,
        dispatchQueuePresent
      })
    : failed("cloudflare-remote-ai-outbox-queues", {
        command,
        deadLetterQueuePresent,
        dispatchQueuePresent,
        reason: "queue_or_dlq_missing"
      });
}

async function checkHyperdrive(apiConfig) {
  const hyperdriveId = apiConfig.env?.production?.hyperdrive?.find(
    (binding) => binding?.binding === "HYPERDRIVE"
  )?.id;
  const command = `wrangler hyperdrive get ${hyperdriveId} --config wrangler.api.jsonc --env production`;
  const result = await runWrangler([
    "hyperdrive",
    "get",
    hyperdriveId,
    "--config",
    "wrangler.api.jsonc",
    "--env",
    "production"
  ]);
  const payload = parseWranglerJson(result.stdout);
  const violations = [];

  if (result.exitCode !== 0 || !payload) {
    return failed("cloudflare-remote-hyperdrive", commandDetails(command, result));
  }
  if (payload.id !== hyperdriveId) {
    violations.push("hyperdrive_id_mismatch");
  }
  if (payload.name !== "digentra-classroom-postgres-production") {
    violations.push("hyperdrive_name_mismatch");
  }
  if (payload.origin?.database !== "digentra_classroom") {
    violations.push("hyperdrive_database_mismatch");
  }
  if (payload.origin?.user !== "digentra_app") {
    violations.push("hyperdrive_user_mismatch");
  }
  if (payload.caching?.disabled !== true) {
    violations.push("hyperdrive_query_cache_must_be_disabled");
  }
  if (payload.mtls?.sslmode !== "require") {
    violations.push("hyperdrive_sslmode_must_require");
  }

  return violations.length
    ? failed("cloudflare-remote-hyperdrive", { command, violations })
    : passed("cloudflare-remote-hyperdrive", {
        command,
        hyperdriveId,
        originDatabase: payload.origin.database,
        originUser: payload.origin.user,
        queryCacheDisabled: payload.caching.disabled,
        sslmode: payload.mtls.sslmode
      });
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const [packageJson, workflowSource, apiConfig, edgeConfig, apiWorkerSource] = await Promise.all([
    readJsonc(packagePath),
    fs.readFile(workflowPath, "utf8"),
    readJsonc(wranglerApiConfigPath),
    readJsonc(wranglerEdgeConfigPath),
    fs.readFile(apiWorkerSourcePath, "utf8")
  ]);
  const required = cloudflareRemoteResourceEvidenceRequired();
  const checks = [
    checkPackageScripts(packageJson),
    checkWorkflowWiring(workflowSource),
    checkConfigContracts(apiConfig, edgeConfig),
    checkSecretConfigContract(apiConfig, edgeConfig, apiWorkerSource)
  ];

  if (required) {
    checks.push(
      await checkWorkerDeployment("api", "wrangler.api.jsonc"),
      await checkWorkerDeployment("edge", "wrangler.jsonc"),
      await checkQueues(),
      await checkHyperdrive(apiConfig),
      await checkWorkerSecretInventory(apiConfig)
    );
  } else {
    checks.push(
      skipped("cloudflare-remote-resource-inventory", {
        reason: "current environment evidence not required outside production/protected mode"
      })
    );
  }

  const failedChecks = checks.filter((check) => check.status === "failed");
  const report = {
    checkCurrentEnv,
    cloudflareRemoteResourceEvidenceRequired: required,
    generatedAt: new Date().toISOString(),
    ok: failedChecks.length === 0,
    reportPath,
    results: checks,
    summary: {
      failed: failedChecks.length,
      passed: checks.filter((check) => check.status === "passed").length,
      skipped: checks.filter((check) => check.status === "skipped").length,
      total: checks.length
    }
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        reportPath,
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
