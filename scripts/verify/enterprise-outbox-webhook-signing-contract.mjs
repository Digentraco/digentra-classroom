import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-outbox-webhook-signing-report.json");

const behaviorTestFiles = [
  "server/ai/aiOutboxHttpDelivery.test.ts",
  "server/api/enterpriseAiRoutes.test.ts",
  "server/ai/enterpriseAiWorker.test.ts"
];

const sourceContracts = [
  {
    checks: [
      {
        name: "outbox-delivery-requires-signing-secret-before-fetch",
        tokens: [
          "assertConfiguredAiOutboxWebhookDelivery",
          "deliverySigningSecret",
          "Enterprise AI outbox webhook signing secret is not configured.",
          "headers[\"x-digentra-outbox-signature\"] = signAiWebhookPayload"
        ]
      }
    ],
    file: "server/ai/aiOutboxHttpDelivery.ts",
    title: "AI outbox HTTP delivery fails closed unless the delivery can be signed"
  },
  {
    checks: [
      {
        name: "outbox-dispatch-route-asserts-signing-before-claiming-events",
        tokens: [
          "assertConfiguredAiOutboxWebhookDelivery();",
          "dispatchEnterpriseAiOutboxBatch",
          "dispatchEvent: dispatchAiOutboxEventToWebhook"
        ]
      }
    ],
    file: "server/api/enterpriseAiRoutes.ts",
    title: "AI outbox dispatch API checks signing readiness before claiming outbox rows"
  },
  {
    checks: [
      {
        name: "outbox-worker-asserts-signing-before-batch-dispatch",
        tokens: [
          "assertOutboxDeliveryReady",
          "dependencies.assertOutboxDeliveryReady();",
          "hasConfiguredAiOutboxWebhookDestination"
        ]
      }
    ],
    file: "server/ai/enterpriseAiWorker.ts",
    title: "AI worker fails closed on misconfigured outbox signing"
  },
  {
    checks: [
      {
        name: "outbox-delivery-negative-test",
        tokens: [
          "fails closed before fetch when a destination has no signing secret",
          "Enterprise AI outbox webhook signing secret is not configured.",
          "expect(fetchMock).not.toHaveBeenCalled()"
        ]
      }
    ],
    file: "server/ai/aiOutboxHttpDelivery.test.ts",
    title: "AI outbox delivery negative signing test exists"
  },
  {
    checks: [
      {
        name: "outbox-route-negative-test",
        tokens: [
          "rejects outbox dispatch before claiming events when the signing secret is missing",
          "expect(dispatchEnterpriseAiOutboxBatch).not.toHaveBeenCalled()",
          "req_outbox_missing_signing_secret"
        ]
      }
    ],
    file: "server/api/enterpriseAiRoutes.test.ts",
    title: "AI outbox route negative signing test exists"
  },
  {
    checks: [
      {
        name: "outbox-worker-negative-test",
        tokens: [
          "fails closed before dispatching outbox when the signing secret is missing",
          "expect(deps.dispatchOutbox).not.toHaveBeenCalled()",
          "Enterprise AI outbox webhook signing secret is not configured."
        ]
      }
    ],
    file: "server/ai/enterpriseAiWorker.test.ts",
    title: "AI worker negative signing test exists"
  },
  {
    checks: [
      {
        name: "production-readiness-requires-outbox-webhook-signing",
        tokens: [
          "verify:enterprise-outbox-webhook-signing",
          "enterprise-outbox-webhook-signing",
          "Enterprise AI outbox webhook signing"
        ]
      }
    ],
    file: "scripts/verify/enterprise-production-readiness.mjs",
    title: "Production readiness runs the outbox signing verifier"
  },
  {
    checks: [
      {
        name: "database-completion-requires-outbox-webhook-signing",
        tokens: [
          "enterpriseOutboxWebhookSigning: \"verify:enterprise-outbox-webhook-signing\"",
          "runPackageScript(databaseCompletionPackageScriptEvidence.enterpriseOutboxWebhookSigning)",
          "database-completion-enterprise-outbox-webhook-signing",
          "requiredScript: \"verify:enterprise-outbox-webhook-signing\""
        ]
      }
    ],
    file: "scripts/verify/enterprise-database-completion-contract.mjs",
    title: "Database completion runs the outbox signing verifier"
  },
  {
    checks: [
      {
        name: "deployment-documents-outbox-webhook-signing-gate",
        tokens: [
          "npm run verify:enterprise-outbox-webhook-signing",
          "Enterprise AI outbox webhook signing",
          "ENTERPRISE_AI_OUTBOX_WEBHOOK_SECRET"
        ]
      }
    ],
    file: "docs/enterprise-deployment.md",
    title: "Deployment runbook documents the outbox signing gate"
  },
  {
    checks: [
      {
        name: "security-baseline-documents-outbox-webhook-signing-gate",
        tokens: [
          "npm run verify:enterprise-outbox-webhook-signing",
          "Backend outbox webhook signing",
          "Enterprise AI outbox webhook signing"
        ]
      }
    ],
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline documents the outbox signing gate"
  }
];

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
  return output
    .trim()
    .split(/\r?\n/u)
    .slice(-maxLines)
    .join("\n");
}

function redactProcessOutput(output) {
  return output
    .replace(/(authorization|cookie|set-cookie|webhook[_-]?secret|secret|signature)[:=]\s*[^\s,'"<>]+/giu, "$1=[REDACTED]")
    .replace(/\bBearer\s+[a-z0-9._~+/-]+=*/giu, "Bearer [REDACTED]")
    .replace(/sk-[a-z0-9_-]+/giu, "sk-[REDACTED]");
}

function runVitestBehaviorTests(testFiles) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = ["exec", "--", "vitest", "run", ...testFiles, "--reporter=dot"];
  const startedAt = Date.now();
  const result = spawnSync(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    env: {
      ...process.env,
      CI: "true"
    },
    maxBuffer: 1024 * 1024 * 16
  });
  const output = redactProcessOutput([result.stdout, result.stderr].filter(Boolean).join("\n"));

  return {
    command: [command, ...args].join(" "),
    durationMs: Date.now() - startedAt,
    error: result.error?.message,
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
    if (error?.code === "ENOENT") {
      return undefined;
    }

    throw error;
  }
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });
  const results = [];
  const behaviorTestRun = runVitestBehaviorTests(behaviorTestFiles);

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

  const packageJson = JSON.parse(await fs.readFile(path.join(rootDir, "package.json"), "utf8"));
  const expectedScript = "node scripts/verify/enterprise-outbox-webhook-signing-contract.mjs";

  pushResult(
    results,
    "package-script-verify-enterprise-outbox-webhook-signing",
    "package.json exposes verify:enterprise-outbox-webhook-signing",
    packageJson.scripts?.["verify:enterprise-outbox-webhook-signing"] === expectedScript,
    {
      actualCommand: packageJson.scripts?.["verify:enterprise-outbox-webhook-signing"],
      expectedCommand: expectedScript
    }
  );

  pushResult(
    results,
    "outbox-webhook-signing-behavior-tests",
    "Outbox signing verifier executes delivery, route, and worker fail-closed behavior tests",
    behaviorTestRun.exitCode === 0 && !behaviorTestRun.signal && !behaviorTestRun.error,
    behaviorTestRun
  );

  const failed = results.filter((result) => result.status !== "passed");
  const report = {
    generatedAt: new Date().toISOString(),
    ok: failed.length === 0,
    reportPath,
    results,
    schema: "digentra-enterprise-outbox-webhook-signing-v1",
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
