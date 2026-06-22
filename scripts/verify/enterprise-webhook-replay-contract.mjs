import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-webhook-replay-report.json");
const webhookReplayBehaviorTestFiles = [
  "server/ai/aiOutboxEventRepository.test.ts",
  "server/ai/aiWebhookEventRepository.test.ts",
  "server/api/enterpriseAiRoutes.test.ts",
  "server/enterprise/enterpriseIdpDirectoryEvents.test.ts",
  "server/enterprise/enterpriseIdpDirectoryEventLifecycle.test.ts"
];

const sourceContracts = [
  {
    file: "server/ai/aiJobRepository.ts",
    title: "fal.ai webhook events are idempotent at the PostgreSQL ledger boundary",
    checks: [
      {
        name: "ai-webhook-conflict-does-not-reset-processed-events",
        tokens: [
          "interface WebhookEventRegistration",
          "ON CONFLICT DO NOTHING",
          "existingEvent.status === \"processed\" || existingEvent.status === \"ignored\"",
          "replayed: true"
        ]
      },
      {
        name: "ai-webhook-replay-returns-without-side-effects",
        tokens: [
          "if (webhookRegistration.replayed)",
          "mediaAssets: []",
          "outboxEvents: []",
          "webhookEvent: webhookRegistration.event"
        ]
      },
      {
        name: "ai-webhook-replay-rejects-cross-tenant-event-reuse",
        tokens: [
          "existingEvent.tenantId && existingEvent.tenantId !== input.tenantExternalKey",
          "Enterprise webhook replay does not belong to this tenant."
        ]
      },
      {
        name: "ai-webhook-ledger-json-repository-secret-boundary",
        tokens: [
          "enterpriseJsonStringForPostgres(input.headers)",
          "enterpriseJsonStringForPostgres(input.payload)",
          "providerWebhook: safeWebhookPayload"
        ]
      },
      {
        name: "ai-outbox-event-json-repository-secret-boundary",
        tokens: [
          "enqueueEnterpriseAiOutboxEvent",
          "INSERT INTO enterprise_outbox_events",
          "enterpriseJsonStringForPostgres(input.payload)"
        ]
      }
    ]
  },
  {
    file: "server/ai/aiOutboxEventRepository.test.ts",
    title: "AI outbox event JSON is redacted at the repository persistence boundary",
    checks: [
      {
        name: "ai-outbox-event-json-repository-boundary-test",
        tokens: [
          "redacts secret-bearing outbox payload JSON at the repository boundary",
          "sk-outbox-payload-secret",
          "expect(persisted).not.toContain(unsafe)"
        ]
      }
    ]
  },
  {
    file: "server/db/migrations/099_event_replay_json_secret_boundary.sql",
    title: "AI outbox event payloads reject secret-bearing JSON",
    checks: [
      {
        name: "ai-outbox-payload-secret-boundary-constraint",
        tokens: [
          "enterprise_outbox_events_payload_secret_boundary_check",
          "digentra_jsonb_has_sensitive_key(payload)",
          "VALIDATE CONSTRAINT enterprise_outbox_events_payload_secret_boundary_check",
          "DROP CONSTRAINT IF EXISTS enterprise_outbox_events_payload_secret_boundary_check"
        ]
      }
    ]
  },
  {
    file: "server/ai/aiWebhookEventRepository.test.ts",
    title: "fal.ai webhook event JSON is redacted at the repository persistence boundary",
    checks: [
      {
        name: "ai-webhook-ledger-json-repository-boundary-test",
        tokens: [
          "redacts secret-bearing webhook ledger JSON at the repository boundary",
          "raw-webhook-authorization",
          "sk-webhook-ledger-secret",
          "expect(persisted).not.toContain(unsafe)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseIdpDirectoryEvents.ts",
    title: "IdP webhook replay keys bind the signed request envelope",
    checks: [
      {
        name: "idp-webhook-replay-key-covers-job-payload-signature-and-timestamp",
        tokens: [
          "identityProviderDirectoryWebhookReplayKey",
          "jobId: input.jobId",
          "payload",
          "signature: normalizedWebhookSignature(input.signature)",
          "timestamp: input.timestamp"
        ]
      },
      {
        name: "idp-events-persist-replay-key-metadata",
        tokens: [
          "webhookReplayKey?: string",
          "webhookTimestamp?: string",
          "webhookReplayKey: input.webhookReplayKey",
          "webhookTimestamp: input.webhookTimestamp"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseIdpDirectoryEventProcessing.ts",
    title: "IdP webhook workflow ignores completed replays without reprocessing",
    checks: [
      {
        name: "idp-webhook-replay-returns-existing-sync-run",
        tokens: [
          "returnExistingIdentityProviderDirectoryWebhookReplay",
          "idp.directory_event.replay_ignored",
          "IdP directory webhook replay is already queued or processing.",
          "syncRun: replaySyncRun"
        ]
      },
      {
        name: "idp-webhook-replay-gate-runs-before-new-queue-event",
        tokens: [
          "const replayKey = identityProviderDirectoryWebhookReplayKey",
          "event.webhookReplayKey === replayKey",
          "return returnExistingIdentityProviderDirectoryWebhookReplay",
          "webhookReplayKey: replayKey",
          "webhookTimestamp: request.timestamp"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseIdpDirectoryEventLifecycle.test.ts",
    title: "IdP replay behavior is unit tested",
    checks: [
      {
        name: "idp-webhook-replay-unit-test",
        tokens: [
          "returns completed webhook replays without queueing or reprocessing the sync",
          "expect(runIdentityProviderDirectorySync).not.toHaveBeenCalled()",
          "idp.directory_event.replay_ignored"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-webhook-replay",
    "node scripts/verify/enterprise-webhook-replay-contract.mjs"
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
  return output
    .trim()
    .split(/\r?\n/u)
    .slice(-maxLines)
    .join("\n");
}

function redactProcessOutput(output) {
  return output
    .replace(/sk-(?:proj-)?[a-z0-9_-]{8,}/giu, "[redacted]")
    .replace(/\bBearer\s+[a-z0-9._~+/-]+=*/giu, "Bearer [redacted]")
    .replace(/\bBasic\s+[a-z0-9._~+/-]+=*/giu, "Basic [redacted]")
    .replace(/(api[_-]?key|token|secret|password)=([^&\s]+)/giu, "$1=[redacted]");
}

function runVitestBehaviorTests(testFiles) {
  const command = process.platform === "win32" ? "npm.cmd" : "npm";
  const args = [
    "exec",
    "--",
    "vitest",
    "run",
    ...testFiles,
    "--reporter=dot"
  ];
  const startedAt = Date.now();
  const result = spawnSync(command, args, {
    cwd: rootDir,
    encoding: "utf8",
    env: {
      ...process.env,
      CI: "true"
    },
    maxBuffer: 1024 * 1024 * 10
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
    if (error && error.code === "ENOENT") {
      return undefined;
    }

    throw error;
  }
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const results = [];
  const webhookReplayBehaviorTestRun = runVitestBehaviorTests(webhookReplayBehaviorTestFiles);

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
    "webhook-replay-behavior-tests",
    "Webhook replay verifier executes fal.ai route replay and IdP signed-envelope replay behavior tests",
    webhookReplayBehaviorTestRun.exitCode === 0 &&
      !webhookReplayBehaviorTestRun.signal &&
      !webhookReplayBehaviorTestRun.error,
    webhookReplayBehaviorTestRun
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

  const readiness = await readText(
    path.join(rootDir, "scripts", "verify", "enterprise-production-readiness.mjs")
  );

  pushResult(
    results,
    "production-readiness-requires-webhook-replay",
    "Production readiness gate runs the webhook replay contract",
    Boolean(
      readiness?.includes("verify:enterprise-webhook-replay") &&
        readiness.includes("enterprise-webhook-replay")
    ),
    {
      path: path.join(rootDir, "scripts", "verify", "enterprise-production-readiness.mjs")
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
