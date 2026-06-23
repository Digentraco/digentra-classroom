import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-ai-provider-resilience-report.json");
const aiProviderResilienceBehaviorTestFiles = [
  "server/ai/providers/providerResilience.test.ts",
  "server/ai/providers/providerRegistry.test.ts",
  "server/ai/providers/googleProvider.test.ts",
  "server/ai/providers/openaiProvider.test.ts",
  "server/ai/providers/falProvider.test.ts",
  "server/ai/callModel.test.ts",
  "server/ai/aiJobRepository.test.ts"
];

const sourceContracts = [
  {
    file: "server/ai/providers/providerResilience.ts",
    title: "AI provider resilience core exists",
    checks: [
      {
        name: "provider-resilience-policy-env",
        tokens: [
          "AI_PROVIDER_TIMEOUT_MS",
          "AI_PROVIDER_CIRCUIT_FAILURE_THRESHOLD",
          "AI_PROVIDER_CIRCUIT_WINDOW_MS",
          "AI_PROVIDER_CIRCUIT_OPEN_MS",
          "AI_PROVIDER_RETRY_MAX_ATTEMPTS",
          "AI_PROVIDER_RETRY_BACKOFF_MS",
          "AI_PROVIDER_BULKHEAD_MAX_CONCURRENT",
          "aiProviderResiliencePolicy"
        ]
      },
      {
        name: "provider-resilience-timeout-and-circuit",
        tokens: [
          "AiProviderTimeoutError",
          "AiProviderCircuitOpenError",
          "AiProviderBulkheadRejectedError",
          "withAiProviderResilience",
          "recordProviderFailure",
          "assertCircuitClosed",
          "acquireProviderSlot",
          "shouldRetryOperation"
        ]
      },
      {
        name: "provider-resilience-redaction",
        tokens: [
          "redactEnterpriseKnownCredentialText",
          "redactAiProviderPayload",
          "redactAiProviderErrorMessage",
          "shouldRedactKey",
          "sk-(?:proj-)?",
          "base64",
          "b64"
        ]
      }
    ]
  },
  {
    file: "server/ai/callModel.ts",
    title: "Direct classroom resource generation uses shared provider resilience",
    checks: [
      {
        name: "call-model-shared-provider-resilience",
        tokens: [
          "withAiProviderResilience",
          "operation: \"generate\"",
          "operation: \"repair\"",
          "providerKey: \"google\"",
          "providerKey: \"openai\"",
          "signal"
        ]
      }
    ]
  },
  {
    file: "server/ai/providers/googleProvider.ts",
    title: "Google Gemini adapter uses provider resilience and redaction",
    checks: [
      {
        name: "google-provider-resilience",
        tokens: [
          "GEMINI_API_KEY",
          "GOOGLE_GENERATIVE_AI_API_KEY",
          "assertSafeGeminiModelId",
          "generateContent",
          "withAiProviderResilience",
          "operation: \"submit\"",
          "redactAiProviderPayload",
          "redactAiProviderErrorMessage"
        ]
      }
    ]
  },
  {
    file: "server/ai/providers/openaiProvider.ts",
    title: "OpenAI adapter uses provider resilience and redaction",
    checks: [
      {
        name: "openai-provider-resilience",
        tokens: [
          "withAiProviderResilience",
          "operation: \"submit\"",
          "operation: \"status\"",
          "operation: \"result\"",
          "operation: \"cancel\"",
          "redactAiProviderPayload",
          "redactAiProviderErrorMessage"
        ]
      }
    ]
  },
  {
    file: "server/ai/providers/falProvider.ts",
    title: "fal.ai adapter uses provider resilience and redaction",
    checks: [
      {
        name: "fal-provider-resilience",
        tokens: [
          "withAiProviderResilience",
          "operation: \"submit\"",
          "operation: \"status\"",
          "operation: \"result\"",
          "operation: \"cancel\"",
          "redactAiProviderPayload",
          "redactAiProviderErrorMessage",
          "model3d"
        ]
      }
    ]
  },
  {
    file: "server/ai/providers/providerRegistry.ts",
    title: "Provider registry keeps modality-specific enterprise defaults",
    checks: [
      {
        name: "provider-registry-fal-media-defaults",
        tokens: [
          "AI_DEFAULT_VIDEO_PROVIDER",
          "AI_DEFAULT_AUDIO_PROVIDER",
          "AI_DEFAULT_MODEL3D_PROVIDER",
          "AI_DEFAULT_MULTIMODAL_PROVIDER",
          "AI_DEFAULT_MEDIA_PROVIDER",
          "modality === \"video\"",
          "modality === \"audio\"",
          "modality === \"model3d\"",
          "AI_DEFAULT_MULTIMODAL_PROVIDER ?? process.env.AI_DEFAULT_MEDIA_PROVIDER"
        ]
      }
    ]
  },
  {
    file: "server/ai/aiJobRepository.ts",
    title: "AI job repository redacts provider raw metadata, failure messages, and fal.ai webhooks before persistence",
    checks: [
      {
        name: "repository-provider-error-redaction",
        tokens: [
          "redactAiProviderErrorMessage",
          "sanitizeAiProviderMetadataForPersistence",
          "markAiGenerationJobFailed",
          "error_message = $2"
        ]
      },
      {
        name: "repository-provider-raw-persistence-redaction",
        tokens: [
          "sanitizeAiProviderRawForPersistence",
          "providerRawSubmission: sanitizeAiProviderRawForPersistence",
          "providerRawResult: sanitizeAiProviderRawForPersistence",
          "redactAiProviderPayload"
        ]
      },
      {
        name: "repository-fal-webhook-persistence-redaction",
        tokens: [
          "sanitizeFalWebhookHeadersForPersistence",
          "sanitizeFalWebhookPayloadForPersistence",
          "sanitizeFalResultDataForPersistence",
          "providerWebhook: safeWebhookPayload",
          "payload: safeWebhookPayload"
        ]
      }
    ]
  },
  {
    file: "server/ai/providers/falResultSanitizer.ts",
    title: "fal.ai shared result sanitizer allow-lists persisted provider output",
    checks: [
      {
        name: "fal-shared-result-sanitizer",
        tokens: [
          "sanitizeFalResultDataForPersistence",
          "sanitizeFalMediaAssetForPersistence",
          "sanitizeFalWebhookPayloadForPersistence",
          "sanitizeFalWebhookHeadersForPersistence",
          "url.username = \"\"",
          "url.search = \"\""
        ]
      }
    ]
  },
  {
    file: "server/ai/providers/providerResilience.test.ts",
    title: "Provider resilience core behavior is unit tested",
    checks: [
      {
        name: "provider-resilience-unit-tests",
        tokens: [
          "times out provider operations with a safe operational error",
          "retries safe provider operations before recording a failure",
          "does not retry non-idempotent submit operations",
          "rejects excess concurrent provider operations at the bulkhead",
          "opens the provider circuit after repeated failures in the policy window",
          "redacts prompts, content, tokens, secrets, and raw provider data recursively",
          "b64_json: \"[redacted]\"",
          "base64Content: \"[redacted]\"",
          "GEMINI_API_KEY",
          "FAL_KEY=fal-provider-secret",
          "github_pat_",
          "awsAccessKeyId"
        ]
      }
    ]
  },
  {
    file: "server/ai/providers/providerRegistry.test.ts",
    title: "Provider registry default routing behavior is unit tested",
    checks: [
      {
        name: "provider-registry-routing-unit-test",
        tokens: [
          "routes enterprise defaults to Gemini text, OpenAI images, and fal.ai video/audio/3D/multimodal media",
          "getDefaultProvider(\"video\")",
          "getDefaultProvider(\"audio\")",
          "getDefaultProvider(\"model3d\")",
          "getDefaultProvider(\"multimodal\")"
        ]
      }
    ]
  },
  {
    file: "server/ai/providers/googleProvider.test.ts",
    title: "Google Gemini raw response redaction and credential boundaries are unit tested",
    checks: [
      {
        name: "google-redaction-unit-test",
        tokens: [
          "submits Gemini 3.5 Flash text generation with JSON response mode and redacted raw payloads",
          "GEMINI_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY is not configured.",
          "content: \"[redacted]\""
        ]
      }
    ]
  },
  {
    file: "server/ai/callModel.test.ts",
    title: "Resource generation defaults to Gemini text generation",
    checks: [
      {
        name: "call-model-gemini-default-unit-test",
        tokens: [
          "uses Gemini 3.5 Flash as the default text generation provider",
          "repairs invalid JSON through the configured Gemini text model",
          "retries direct Gemini generation through the shared provider resilience policy",
          "aborts direct Gemini generation when the provider timeout is exceeded",
          "gemini-3.5-flash"
        ]
      }
    ]
  },
  {
    file: "server/ai/providers/openaiProvider.test.ts",
    title: "OpenAI raw response redaction is unit tested",
    checks: [
      {
        name: "openai-redaction-unit-test",
        tokens: [
          "does not persist inline image base64 from GPT Image responses into job output metadata",
          "storageRequired: true",
          "redacts raw OpenAI response payload before returning provider metadata",
          "api_key=[redacted]",
          "output_text: \"[redacted]\""
        ]
      }
    ]
  },
  {
    file: "server/ai/providers/falProvider.test.ts",
    title: "fal.ai raw response redaction is unit tested",
    checks: [
      {
        name: "fal-redaction-unit-test",
        tokens: [
          "allow-lists fal result data before it can be persisted as job output",
          "redacts raw queue response payload before returning provider metadata",
          "redacts fal status logs before returning provider status",
          "webhookUrl: \"[redacted]\"",
          "logs: \"[redacted]\""
        ]
      }
    ]
  },
  {
    file: "server/ai/aiJobRepository.test.ts",
    title: "fal.ai webhook repository persistence redaction is unit tested",
    checks: [
      {
        name: "repository-fal-webhook-redaction-unit-test",
        tokens: [
          "redacts raw provider submission, result, and failure metadata at the repository boundary",
          "sanitizeAiProviderRawForPersistence",
          "sanitizeAiProviderMetadataForPersistence",
          "allow-lists fal webhook output, headers, and media asset metadata before DB persistence",
          "sanitizeFalWebhookPayloadForPersistence",
          "x-digentra-ai-signature",
          "raw-webhook-signature",
          "expect(serialized).not.toContain(unsafe)"
        ]
      }
    ]
  },
  {
    file: "scripts/verify/enterprise-production-config-contract.mjs",
    title: "Production config requires provider resilience policy",
    checks: [
      {
        name: "production-config-provider-resilience",
        tokens: [
          "AI_PROVIDER_TIMEOUT_MS",
          "AI_PROVIDER_CIRCUIT_FAILURE_THRESHOLD",
          "AI_PROVIDER_CIRCUIT_WINDOW_MS",
          "AI_PROVIDER_CIRCUIT_OPEN_MS",
          "AI_PROVIDER_RETRY_MAX_ATTEMPTS",
          "AI_PROVIDER_RETRY_BACKOFF_MS",
          "AI_PROVIDER_BULKHEAD_MAX_CONCURRENT",
          "ai-provider-resilience-policy"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-security-baseline.md",
    title: "Security baseline records provider resilience controls",
    checks: [
      {
        name: "baseline-records-provider-resilience",
        tokens: [
          "Backend provider resilience",
          "AI_PROVIDER_TIMEOUT_MS",
          "provider timeout",
          "safe retry",
          "bulkhead",
          "circuit-breaker",
          "response redaction"
        ]
      }
    ]
  },
  {
    file: "docs/enterprise-deployment.md",
    title: "Deployment runbook documents provider resilience controls",
    checks: [
      {
        name: "deployment-doc-records-provider-resilience",
        tokens: [
          "AI_PROVIDER_TIMEOUT_MS",
          "AI_PROVIDER_CIRCUIT_FAILURE_THRESHOLD",
          "AI_PROVIDER_RETRY_MAX_ATTEMPTS",
          "AI_PROVIDER_BULKHEAD_MAX_CONCURRENT",
          "verify:enterprise-ai-provider-resilience",
          "AI provider routing is modality-specific",
          "governed default for video, audio, model3d, multimodal, and",
          "model IDs, pricing, parameters, and output formats"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-ai-provider-resilience",
    "node scripts/verify/enterprise-ai-provider-resilience-contract.mjs"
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
  const aiProviderResilienceBehaviorTestRun = runVitestBehaviorTests(aiProviderResilienceBehaviorTestFiles);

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
    "ai-provider-resilience-behavior-tests",
    "AI provider resilience verifier executes timeout, circuit-breaker, adapter redaction, and repository redaction behavior tests",
    aiProviderResilienceBehaviorTestRun.exitCode === 0 &&
      !aiProviderResilienceBehaviorTestRun.signal &&
      !aiProviderResilienceBehaviorTestRun.error,
    aiProviderResilienceBehaviorTestRun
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
    "production-readiness-requires-provider-resilience",
    "Production readiness gate runs the provider resilience contract",
    Boolean(
      readiness?.includes("verify:enterprise-ai-provider-resilience") &&
        readiness.includes("enterprise-ai-provider-resilience")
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
