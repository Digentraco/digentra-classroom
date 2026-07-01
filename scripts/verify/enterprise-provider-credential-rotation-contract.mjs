import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-provider-credential-rotation-report.json");

const providerCredentialRotationBehaviorTestFiles = [
  "server/ai/callModel.test.ts",
  "server/ai/aiJobPipeline.test.ts",
  "server/ai/aiProviderCredentialRepository.test.ts",
  "server/ai/aiJobRepository.test.ts",
  "server/api/enterpriseAiRoutes.test.ts",
  "src/features/enterprise/enterpriseApiAiJobs.test.ts"
];

const sourceContracts = [
  {
    file: "server/db/migrations/013_ai_provider_credential_rotation.sql",
    title: "Provider credential rotation lineage is represented in PostgreSQL",
    checks: [
      {
        name: "credential-rotation-columns",
        tokens: [
          "rotated_from_credential_id UUID REFERENCES enterprise_ai_provider_credentials(id)",
          "rotation_reason TEXT",
          "rotation_due_at TIMESTAMPTZ",
          "rotated_at TIMESTAMPTZ"
        ]
      },
      {
        name: "credential-rotation-index-and-down-sql",
        tokens: [
          "enterprise_ai_provider_credentials_rotation_idx",
          "WHERE rotated_from_credential_id IS NOT NULL",
          "DROP COLUMN IF EXISTS rotated_from_credential_id"
        ]
      }
    ]
  },
  {
    file: "server/ai/aiJobRepository.ts",
    title: "Provider credential rotation is atomic in the repository",
    checks: [
      {
        name: "credential-rotation-locks-source-credential",
        tokens: [
          "input.rotateFromCredentialId",
          "FOR UPDATE",
          "Provider credential to rotate was not found.",
          "Disabled provider credentials cannot be rotated."
        ]
      },
      {
        name: "credential-rotation-requires-new-active-external-key",
        tokens: [
          "Rotated provider credential must be activated.",
          "Rotated provider credential requires a new external key.",
          "Rotated provider credential must use a new external key.",
          "Provider credential rotation due timestamp is invalid."
        ]
      },
      {
        name: "credential-rotation-writes-lineage-and-disables-old-credential",
        tokens: [
          "rotated_from_credential_id",
          "credentialRotation",
          "rotatedFromCredentialId",
          "rotatedToCredentialId",
          "SET status = 'disabled'",
          "disabled_at = COALESCE(disabled_at, now())"
        ]
      }
    ]
  },
  {
    file: "server/ai/aiJobRepository.ts",
    title: "Runtime provider credentials are tenant-scoped and fail closed",
    checks: [
      {
        name: "runtime-provider-credential-resolver",
        tokens: [
          "resolveEnterpriseAiProviderRuntimeCredential",
          "readApprovedAiModelConfig",
          "readActiveAiProviderCredential",
          "Enterprise AI provider credential secret resolver is not configured for this credential."
        ]
      },
      {
        name: "runtime-provider-credential-env-allowlist",
        tokens: [
          "envSecretRefMatchesProvider",
          "/OPENAI/.test(normalized)",
          "/(GEMINI|GOOGLE_GENERATIVE_AI)/.test(normalized)",
          "/FAL/.test(normalized)"
        ]
      },
      {
        name: "runtime-provider-credential-audit",
        tokens: [
          "credentialSecretRefPreview",
          "SET last_used_at = now()",
          "aiRuntimeCredential",
          "credentialSecretRefPreview: result.credentialSecretRefPreview"
        ]
      }
    ]
  },
  {
    file: "server/ai/aiJobPipeline.ts",
    title: "AI job pipeline passes runtime credentials to providers",
    checks: [
      {
        name: "pipeline-resolves-provider-credentials-per-call",
        tokens: [
          "resolveRuntimeCredential",
          "credentialSecretResolver",
          "credentials: runtimeCredential?.credentials",
          "runtimeCredentialSubmissionFields",
          "runtimeCredentialResultFields"
        ]
      }
    ]
  },
  {
    file: "server/ai/providers/types.ts",
    title: "Provider adapter request model carries runtime-only credentials",
    checks: [
      {
        name: "provider-request-runtime-credential-contract",
        tokens: [
          "credentials?: string | (() => string | undefined)",
          "credentialId?: string",
          "credentialSecretRefPreview?: string"
        ]
      }
    ]
  },
  {
    file: "server/ai/callModel.ts",
    title: "Direct text generation accepts governed runtime credentials",
    checks: [
      {
        name: "call-model-runtime-credentials",
        tokens: [
          "export interface ModelCallOptions",
          "credentials?: string | (() => string | undefined)",
          "providerKey?: \"google\" | \"openai\"",
          "callModel(prompt: string, options: ModelCallOptions = {})",
          "repairJsonWithModel("
        ]
      }
    ]
  },
  {
    file: "server/ai/aiProviderCredentialRepository.test.ts",
    title: "Provider credential metadata is redacted at the repository persistence boundary",
    checks: [
      {
        name: "provider-credential-metadata-repository-boundary-test",
        tokens: [
          "redacts secret-bearing credential metadata before PostgreSQL persistence",
          "upsertEnterpriseAiProviderCredential",
          "sk-provider-metadata-secret",
          "expect(persisted).not.toContain(unsafe)"
        ]
      },
      {
        name: "provider-runtime-credential-repository-boundary-test",
        tokens: [
          "resolves active tenant runtime credentials from env refs",
          "resolveEnterpriseAiProviderRuntimeCredential",
          "TENANT_OPENAI_API_KEY",
          "expect(JSON.stringify(credential)).not.toContain(\"tenant-openai-secret\")"
        ]
      }
    ]
  },
  {
    file: "server/ai/aiJobPipeline.test.ts",
    title: "AI job pipeline runtime credential behavior is unit tested",
    checks: [
      {
        name: "pipeline-runtime-credential-behavior-tests",
        tokens: [
          "passes tenant runtime credentials into synchronous executors",
          "fails closed before synchronous job queueing when tenant runtime credentials are unavailable",
          "credentials: expect.any(Function)",
          "credential_runtime_fal"
        ]
      }
    ]
  },
  {
    file: "server/ai/callModel.test.ts",
    title: "Text generation runtime credential behavior is unit tested",
    checks: [
      {
        name: "call-model-runtime-credential-behavior-test",
        tokens: [
          "prefers tenant runtime credentials over global Gemini environment keys",
          "tenant-gemini-key",
          "global-gemini-key"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseAiRoutes.ts",
    title: "Provider credential rotation is exposed through the secured API schema",
    checks: [
      {
        name: "credential-rotation-api-schema",
        tokens: [
          "rotateFromCredentialId",
          "rotationReason",
          "rotationDueAt",
          "getEnterpriseActorWithPermission(snapshot, request as unknown as EnterpriseAiAuthIngress, \"security.manage\")"
        ]
      },
      {
        name: "provider-credential-metadata-api-boundary",
        tokens: [
          "aiProviderCredentialMetadataSchema",
          "aiProviderCredentialMetadataTicketPattern",
          "metadata: aiProviderCredentialMetadataSchema.optional()"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseAiRoutes.test.ts",
    title: "Provider credential rotation route behavior is unit tested",
    checks: [
      {
        name: "credential-rotation-route-test",
        tokens: [
          "passes provider credential rotation metadata into the repository",
          "rotateFromCredentialId",
          "tenantExternalKey: \"tenant_prod\""
        ]
      },
      {
        name: "provider-credential-metadata-boundary-test",
        tokens: [
          "rejects provider credential metadata secrets before auth and repository mutation",
          "credentialRotation",
          "base64Content",
          "expect(upsertEnterpriseAiProviderCredential).not.toHaveBeenCalled()",
          "expect(authMocks.getEnterpriseActorWithPermission).not.toHaveBeenCalled()"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseAiJobs.ts",
    title: "Provider credential rotation is part of the shared API model",
    checks: [
      {
        name: "credential-rotation-shared-types",
        tokens: [
          "rotatedFromCredentialId?: string",
          "rotationReason?: string",
          "rotationDueAt?: string",
          "rotatedAt?: string",
          "rotateFromCredentialId?: string"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-provider-credential-rotation",
    "node scripts/verify/enterprise-provider-credential-rotation-contract.mjs"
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
    .replace(/(authorization|cookie|set-cookie|api[_-]?key|secret|secretHash|credentialRef)[:=]\s*[^\s,'"<>]+/gi, "$1=[REDACTED]")
    .replace(/vault:\/\/[^\s,'"<>]+/gi, "vault://[REDACTED]")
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
  const providerCredentialRotationBehaviorTestRun = runVitestBehaviorTests(providerCredentialRotationBehaviorTestFiles);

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
    "provider-credential-rotation-behavior-tests",
    "Provider credential rotation verifier executes repository, route, and frontend/mobile client behavior tests",
    providerCredentialRotationBehaviorTestRun.exitCode === 0 &&
      !providerCredentialRotationBehaviorTestRun.signal &&
      !providerCredentialRotationBehaviorTestRun.error,
    providerCredentialRotationBehaviorTestRun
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
    "production-readiness-requires-provider-credential-rotation",
    "Production readiness gate runs the provider credential rotation contract",
    Boolean(
      readiness?.includes("verify:enterprise-provider-credential-rotation") &&
        readiness.includes("enterprise-provider-credential-rotation")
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
