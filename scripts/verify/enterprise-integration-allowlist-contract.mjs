import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-integration-allowlist-report.json");

const integrationAllowlistBehaviorTestFiles = [
  "server/enterprise/enterpriseIntegrationAllowlist.test.ts",
  "server/ai/aiJobPipeline.test.ts",
  "server/ai/aiOutboxHttpDelivery.test.ts",
  "server/api/enterpriseAiRoutes.test.ts"
];

const sourceContracts = [
  {
    file: "server/enterprise/enterpriseIntegrationAllowlist.ts",
    title: "Outbound integration URLs are validated through a shared allowlist",
    checks: [
      {
        name: "integration-allowlist-env-contract",
        tokens: [
          "ENTERPRISE_INTEGRATION_ALLOWED_HOSTS",
          "enterpriseIntegrationAllowedHosts",
          "parseHostPattern",
          "patternMatchesUrl"
        ]
      },
      {
        name: "integration-allowlist-ssrf-blocks",
        tokens: [
          "parsedUrl.protocol !== \"https:\"",
          "parsedUrl.username || parsedUrl.password",
          "isIP(hostname)",
          "Outbound integration destination is not allowlisted."
        ]
      },
      {
        name: "integration-allowlist-local-dev-exception",
        tokens: [
          "allowLocalDevelopment",
          "isProduction(input.env)",
          "isLocalDevelopmentTarget"
        ]
      }
    ]
  },
  {
    file: "server/ai/aiJobPipeline.ts",
    title: "AI provider webhook submissions are allowlisted before provider calls",
    checks: [
      {
        name: "ai-job-webhook-allowlist-before-submit",
        tokens: [
          "assertEnterpriseIntegrationUrlAllowed",
          "purpose: \"ai_job_webhook\"",
          "url: input.webhookUrl",
          "const webhookUrl = input.webhookUrl",
          "const job = await createQueuedAiGenerationJob",
          "webhookUrl",
          "candidate.submit"
        ]
      }
    ]
  },
  {
    file: "server/ai/aiOutboxHttpDelivery.ts",
    title: "AI outbox webhooks are allowlisted before fetch",
    checks: [
      {
        name: "ai-outbox-webhook-allowlist-before-fetch",
        tokens: [
          "assertEnterpriseIntegrationUrlAllowed",
          "purpose: \"ai_outbox_webhook\"",
          "allowedEndpointUrl",
          "fetch(allowedEndpointUrl"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseIntegrationAllowlist.test.ts",
    title: "Outbound allowlist behavior is unit tested",
    checks: [
      {
        name: "integration-allowlist-unit-tests",
        tokens: [
          "blocks local, IP literal, credentialed, and non-HTTPS production targets",
          "permits localhost receivers only for explicit local development flows",
          "requires explicit ports for non-default HTTPS destinations"
        ]
      }
    ]
  },
  {
    file: "server/ai/aiOutboxHttpDelivery.test.ts",
    title: "Outbox webhook delivery denial is unit tested",
    checks: [
      {
        name: "ai-outbox-http-delivery-tests",
        tokens: [
          "delivers signed outbox events only to allowlisted HTTPS destinations",
          "blocks non-allowlisted webhook destinations before fetch",
          "x-digentra-outbox-signature"
        ]
      }
    ]
  },
  {
    file: "server/ai/aiJobPipeline.test.ts",
    title: "AI job webhook allowlist denial is unit tested before queue mutation",
    checks: [
      {
        name: "ai-job-webhook-denial-before-queue-tests",
        tokens: [
          "rejects disallowed job webhook URLs before queueing jobs",
          "blocks submitted webhook URLs that are not in the enterprise integration allowlist before queueing",
          "expect(createQueuedAiGenerationJob).not.toHaveBeenCalled()",
          "expect(markAiGenerationJobFailed).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseAiRoutes.test.ts",
    title: "Route-level safe outbound errors are unit tested",
    checks: [
      {
        name: "ai-route-safe-outbound-error-test",
        tokens: [
          "returns a safe enterprise error when an AI webhook destination is denied",
          "Outbound integration destination is not allowlisted.",
          "req_ssrf_denied"
        ]
      }
    ]
  },
  {
    file: "scripts/verify/enterprise-production-config-contract.mjs",
    title: "Production config requires outbound integration controls",
    checks: [
      {
        name: "production-config-integration-allowlist",
        tokens: [
          "ENTERPRISE_INTEGRATION_ALLOWED_HOSTS",
          "ENTERPRISE_AI_OUTBOX_WEBHOOK_URL",
          "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET",
          "outboundPatternMatchesHostname",
          "ai-outbox-webhook-allowlisted"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records outbound allowlist controls",
    checks: [
      {
        name: "baseline-records-integration-allowlist",
        tokens: [
          "Backend integration allowlist",
          "ENTERPRISE_INTEGRATION_ALLOWED_HOSTS",
          "API7:2023 - Server Side Request Forgery",
          "A10:2025 - Mishandling of Exceptional Conditions"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-deployment.md",
    title: "Deployment runbook documents outbound integration controls",
    checks: [
      {
        name: "deployment-doc-records-integration-allowlist",
        tokens: [
          "ENTERPRISE_INTEGRATION_ALLOWED_HOSTS",
          "ENTERPRISE_AI_OUTBOX_WEBHOOK_URL",
          "verify:enterprise-integration-allowlist"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-integration-allowlist",
    "node scripts/verify/enterprise-integration-allowlist-contract.mjs"
  ]
]);

function missingTokens(contents, tokens) {
  return tokens.filter((token) => !contents.includes(token));
}

function pushResult(results, name, title, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed",
    title
  });
}

function outputTail(output, maxLines = 80) {
  if (!output) {
    return "";
  }

  return output
    .split(/\r?\n/)
    .slice(-maxLines)
    .join("\n")
    .trim();
}

function redactProcessOutput(output) {
  return output
    .replace(/(authorization|cookie|set-cookie|webhook[_-]?secret|secret|signature)[:=]\s*[^\s,'"<>]+/gi, "$1=[REDACTED]")
    .replace(/https:\/\/[^\\s,'\"<>]*token[^\\s,'\"<>]*/gi, "https://[REDACTED]")
    .replace(/bearer\s+[a-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
    .replace(/sk-[a-z0-9_-]+/gi, "sk-[REDACTED]");
}

function runVitestBehaviorTests(testFiles) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = ["exec", "--", "vitest", "run", ...testFiles, "--reporter=verbose"];
  const startedAt = Date.now();
  const result = spawnSync(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    env: {
      ...process.env,
      NODE_ENV: "test"
    },
    maxBuffer: 1024 * 1024 * 8
  });
  const output = redactProcessOutput([result.stdout, result.stderr].filter(Boolean).join("\n"));

  return {
    command: `${command} ${args.join(" ")}`,
    durationMs: Date.now() - startedAt,
    error: result.error ? result.error.message : null,
    exitCode: result.status,
    outputTail: outputTail(output),
    signal: result.signal,
    testFiles
  };
}

async function readText(filePath) {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return undefined;
    }

    throw error;
  }
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const results = [];
  const integrationAllowlistBehaviorTestRun = runVitestBehaviorTests(integrationAllowlistBehaviorTestFiles);

  for (const contract of sourceContracts) {
    const absolutePath = path.join(rootDir, contract.file);
    const contents = await readText(absolutePath);

    pushResult(results, `${contract.file}:exists`, `${contract.title} file exists`, Boolean(contents), {
      path: absolutePath
    });

    if (!contents) {
      continue;
    }

    for (const check of contract.checks) {
      const missing = missingTokens(contents, check.tokens);

      pushResult(results, check.name, `${contract.title}: ${check.name}`, missing.length === 0, {
        file: contract.file,
        missing,
        requiredTokens: check.tokens
      });
    }
  }

  pushResult(
    results,
    "integration-allowlist-behavior-tests",
    "Integration allowlist verifier executes outbound URL, provider webhook, outbox delivery, and safe route-error behavior tests",
    integrationAllowlistBehaviorTestRun.exitCode === 0 &&
      !integrationAllowlistBehaviorTestRun.signal &&
      !integrationAllowlistBehaviorTestRun.error,
    integrationAllowlistBehaviorTestRun
  );

  const packageJson = await readText(path.join(rootDir, "package.json"));
  const parsedPackage = packageJson ? JSON.parse(packageJson) : undefined;

  for (const [scriptName, expectedCommand] of packageScripts) {
    const actualCommand = parsedPackage?.scripts?.[scriptName];

    pushResult(results, `package-script-${scriptName}`, `package.json exposes ${scriptName}`, actualCommand === expectedCommand, {
      actualCommand,
      expectedCommand
    });
  }

  const readinessPath = path.join(rootDir, "scripts", "verify", "enterprise-production-readiness.mjs");
  const readiness = await readText(readinessPath);

  pushResult(
    results,
    "production-readiness-requires-integration-allowlist",
    "Production readiness gate runs the integration allowlist contract",
    Boolean(
      readiness?.includes("verify:enterprise-integration-allowlist") &&
        readiness.includes("enterprise-integration-allowlist")
    ),
    {
      path: readinessPath
    }
  );

  const failed = results.filter((result) => result.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    reportPath,
    results,
    summary: {
      failed: failed.length,
      passed: results.length - failed.length,
      total: results.length
    }
  };

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        reportPath,
        checks: results.map((result) => ({
          name: result.name,
          status: result.status
        }))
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
