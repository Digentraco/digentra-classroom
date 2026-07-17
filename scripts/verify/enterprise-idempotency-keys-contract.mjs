import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";

const rootDir = process.cwd();
const reportPath = path.join(rootDir, "work", "enterprise-idempotency-keys-report.json");

const idempotencyKeyBehaviorTestFiles = [
  "cloudflare/api-worker/invitationAcceptIdempotency.test.ts",
  "cloudflare/api-worker/invitationCreateIdempotency.test.ts",
  "server/enterprise/cloudflareApiWorkerInvitationAcceptCredentialCustodyContract.test.ts",
  "server/enterprise/enterpriseInvitationRetryCustodyContract.test.ts",
  "server/enterprise/enterpriseApiIdempotency.test.ts",
  "server/enterprise/enterpriseApiIdempotencyLease.test.ts",
  "server/enterprise/enterpriseInvitationAcceptIdempotency.test.ts",
  "server/enterprise/enterpriseInvitationCreateIdempotency.test.ts",
  "server/enterprise/enterpriseInvitationCredentialRecovery.test.ts",
  "server/enterprise/enterpriseInvitationSessionCredentialAuthority.test.ts",
  "server/enterprise/enterpriseApiIdempotencyPersistence.test.ts",
  "src/features/enterprise/enterpriseApiAuth.test.ts",
  "src/features/enterprise/enterpriseInvitationAcceptRetryCustody.test.ts",
  "src/features/enterprise/enterpriseInvitationAcceptanceIdempotencyContract.test.ts",
  "src/features/enterprise/enterpriseInvitationCreateRetryCustody.test.ts",
  "src/features/enterprise/enterpriseInvitationRetryLeaseStorage.test.ts",
  "server/api/enterpriseAiRoutes.test.ts",
  "server/enterprise/enterpriseRosterImport.test.ts",
  "src/features/enterprise/enterpriseLocalRosterImport.test.ts",
  "server/db/pruneApiIdempotencyKeys.test.ts"
];

const sourceContracts = [
  {
    file: "src/features/enterprise/enterpriseInvitationAcceptRetryCustody.ts",
    title: "Invitation acceptance retries preserve one idempotency key while the outcome is unknown",
    checks: [
      {
        name: "invitation-accept-client-retry-idempotency-custody",
        tokens: [
          "enterpriseInvitationAcceptRequestFingerprint",
          "SHA-256",
          "ENTERPRISE_INVITATION_RETRY_LEASE_TTL_MS",
          "pendingByFingerprint",
          "inFlightByCanonicalRequest",
          "inFlightByFingerprint",
          "error.status === 423",
          "error.status >= 500",
          "releaseIfCurrent",
          "options.storage.read(\"invitation-accept\", fingerprint)",
          "options.storage.write(created)",
          "options.storage.remove(\"invitation-accept\", lease.fingerprint)"
        ],
        forbiddenTokens: ["pendingByFingerprint.clear()"]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseInvitationCreateRetryCustody.ts",
    title: "Invitation client retries preserve one idempotency key while the outcome is unknown",
    checks: [
      {
        name: "invitation-client-retry-idempotency-custody",
        tokens: [
          "enterpriseInvitationCreateRequestFingerprint",
          "SHA-256",
          "ENTERPRISE_INVITATION_RETRY_LEASE_TTL_MS",
          "pendingByFingerprint",
          "inFlightByCanonicalRequest",
          "inFlightByFingerprint",
          "operationPromise",
          "error.status === 423",
          "error.status >= 500",
          "releaseIfCurrent",
          "options.storage.read(\"invitation-create\", fingerprint)",
          "options.storage.write(created)",
          "options.storage.remove(\"invitation-create\", lease.fingerprint)"
        ],
        forbiddenTokens: [
          "pendingByFingerprint.clear()"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseInvitationRetryLeaseStorage.ts",
    title: "Invitation client retry leases survive reload without persisting request secrets",
    checks: [
      {
        name: "invitation-client-durable-retry-storage",
        tokens: [
          "ENTERPRISE_INVITATION_RETRY_LEASE_SCHEMA_VERSION = 1",
          "ENTERPRISE_INVITATION_RETRY_LEASE_TTL_MS = 5 * 60 * 1000",
          "window.sessionStorage",
          "import(\"expo-secure-store\")",
          "WHEN_UNLOCKED_THIS_DEVICE_ONLY",
          "options.keychainService ?? ENTERPRISE_SESSION_KEYCHAIN_SERVICE",
          "idempotency_custody_unavailable",
          "persistedRecordKeys",
          "await storage.remove(key)"
        ],
        forbiddenTokens: [
          "window.localStorage",
          "acceptanceCode: record",
          "requestBody: record",
          "sessionToken: record"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseApiAuth.ts",
    title: "Invitation client binds retry custody to the real request and response chain",
    checks: [
      {
        name: "invitation-client-retry-lease-runtime-binding",
        tokens: [
          "enterpriseInvitationCreateRetryCustody.run(input, async (lease) =>",
          "enterpriseInvitationAcceptRetryCustody.run(input, async (lease) =>",
          "createEnterpriseInvitationRetryLeaseStorage()",
          "storage: enterpriseInvitationRetryLeaseStorage",
          "\"Idempotency-Key\": lease.idempotencyKey",
          "parseEnterpriseContractResponse(response"
        ]
      }
    ]
  },
  {
    file: "server/db/migrations/014_enterprise_api_idempotency_keys.sql",
    title: "API idempotency keys are represented in PostgreSQL",
    checks: [
      {
        name: "api-idempotency-table-contract",
        tokens: [
          "CREATE TABLE enterprise_api_idempotency_keys",
          "operation_key TEXT NOT NULL",
          "idempotency_key TEXT NOT NULL",
          "request_hash TEXT NOT NULL",
          "UNIQUE (tenant_id, operation_key, idempotency_key)"
        ]
      },
      {
        name: "api-idempotency-processing-lifecycle",
        tokens: [
          "CHECK (status IN ('processing', 'completed', 'failed'))",
          "response_status INTEGER",
          "response_body JSONB",
          "locked_until TIMESTAMPTZ NOT NULL DEFAULT now()",
          "enterprise_api_idempotency_keys_status_idx"
        ]
      },
      {
        name: "api-idempotency-rls-and-down-sql",
        tokens: [
          "ALTER TABLE enterprise_api_idempotency_keys ENABLE ROW LEVEL SECURITY",
          "CREATE POLICY enterprise_api_idempotency_keys_tenant_isolation",
          "DROP TABLE IF EXISTS enterprise_api_idempotency_keys"
        ]
      }
    ]
  },
  {
    file: "server/db/migrations/027_validate_api_idempotency_request_hash.sql",
    title: "API idempotency request hashes are constrained in PostgreSQL",
    checks: [
      {
        name: "api-idempotency-request-hash-constraint",
        tokens: [
          "enterprise_api_idempotency_keys_request_hash_check",
          "CHECK (request_hash ~ '^[a-f0-9]{64}$') NOT VALID",
          "VALIDATE CONSTRAINT enterprise_api_idempotency_keys_request_hash_check",
          "DROP CONSTRAINT IF EXISTS enterprise_api_idempotency_keys_request_hash_check"
        ]
      }
    ]
  },
  {
    file: "server/db/migrations/099_event_replay_json_secret_boundary.sql",
    title: "API idempotency replay responses reject secret-bearing JSON",
    checks: [
      {
        name: "api-idempotency-response-secret-boundary-constraint",
        tokens: [
          "enterprise_api_idempotency_keys_response_secret_boundary_check",
          "digentra_jsonb_has_sensitive_key(response_body)",
          "VALIDATE CONSTRAINT enterprise_api_idempotency_keys_response_secret_boundary_check",
          "DROP CONSTRAINT IF EXISTS enterprise_api_idempotency_keys_response_secret_boundary_check"
        ]
      }
    ]
  },
  {
    file: "server/db/migrations/117_invitation_creation_credential_recovery.sql",
    title: "Invitation creation idempotency recovery establishes the initial encrypted five-minute custody constraint",
    checks: [
      {
        name: "api-idempotency-invitation-create-recovery-custody",
        tokens: [
          "enterprise_api_idempotency_keys_recovery_custody_check",
          "actor_user_id IS NOT NULL",
          "operation_key = 'enterprise.invitations.create'",
          "request_method = 'POST'",
          "request_path = '/api/enterprise/invitations'",
          "response_status = 201",
          "response_body #>> '{result,invitation,status}' = 'pending'",
          "recovery_purpose = 'invitation_acceptance_code'",
          "recovery_ciphertext ~ '^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22,}$'",
          "recovery_expires_at <= completed_at + interval '5 minutes'",
          "VALIDATE CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check"
        ],
        forbiddenTokens: [
          "acceptanceCode",
          "tokenPreview",
          "interval '15 minutes'",
          "operation_key = 'enterprise.invitations.accept'",
          "recovery_purpose = 'invitation_session_token'"
        ]
      }
    ]
  },
  {
    file: "server/db/migrations/122_sso_session_credential_recovery.sql",
    title: "Invitation acceptance recovery extends encrypted custody through a validated append-only constraint transition",
    checks: [
      {
        name: "api-idempotency-invitation-recovery-custody",
        tokens: [
          "enterprise_api_idempotency_keys_recovery_custody_check_v2",
          "actor_user_id IS NULL",
          "operation_key = 'enterprise.invitations.accept'",
          "request_method = 'POST'",
          "request_path = '/api/enterprise/auth/accept-invitation'",
          "response_status = 200",
          "response_body #>> '{result,invitationId}'",
          "response_body #>> '{result,sessionId}'",
          "recovery_purpose = 'invitation_session_token'",
          "recovery_ciphertext ~ '^v1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{22,}$'",
          "recovery_expires_at <= completed_at + interval '5 minutes'",
          "VALIDATE CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check_v2",
          "DROP CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check",
          "RENAME CONSTRAINT enterprise_api_idempotency_keys_recovery_custody_check_v2 TO enterprise_api_idempotency_keys_recovery_custody_check"
        ],
        forbiddenTokens: ["acceptanceCode", "tokenPreview", "interval '15 minutes'"]
      }
    ]
  },
  {
    file: "server/db/migrations/121_api_idempotency_lease_generation.sql",
    title: "API idempotency leases have a positive monotonic fencing generation",
    checks: [
      {
        name: "api-idempotency-lease-generation-schema",
        tokens: [
          "ADD COLUMN lease_generation BIGINT NOT NULL DEFAULT 1",
          "enterprise_api_idempotency_keys_lease_generation_check",
          "CHECK (lease_generation > 0) NOT VALID",
          "VALIDATE CONSTRAINT enterprise_api_idempotency_keys_lease_generation_check"
        ],
        forbiddenTokens: ["DEFAULT 0", "CHECK (lease_generation >= 0)"]
      }
    ]
  },
  {
    file: "server/db/verifyEnterpriseDatabase.ts",
    title: "Database readiness proves API idempotency request hash constraints live",
    checks: [
      {
        name: "api-idempotency-request-hash-live-gate",
        tokens: [
          "api-idempotency-request-hash-contract",
          "api-idempotency-request-hash-postgres",
          "enterprise_api_idempotency_keys_request_hash_check",
          "enterprise_api_idempotency_keys_response_secret_boundary_check",
          "not-a-sha256-digest",
          "verify-idempotency-response-secret",
          "23514"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseApiIdempotency.ts",
    title: "API idempotency helper claims and replays requests safely",
    checks: [
      {
        name: "api-idempotency-header-and-hash",
        tokens: [
          "idempotencyKeyFromRequest",
          "Idempotency-Key header is required for this mutation.",
          "enterpriseIdempotencyRequestHash",
          "stableValue"
        ]
      },
      {
        name: "api-idempotency-claim-replay-conflict-and-lock",
        tokens: [
          "ON CONFLICT (tenant_id, operation_key, idempotency_key) DO NOTHING",
          "FOR UPDATE",
          "locked_until > statement_timestamp() AS lock_is_valid",
          "lease_generation = lease_generation + 1",
          "locked_until <= statement_timestamp()",
          "Idempotency key conflicts with a different request payload.",
          "Idempotency key is already processing.",
          "status: \"replayed\""
        ]
      },
      {
        name: "api-idempotency-complete-and-fail",
        tokens: [
          "completeEnterpriseIdempotencyKey",
          "tenantExternalKey: string",
          "SELECT set_config('app.tenant_id', $1, true)",
          "status = 'completed'",
          "AND lease_generation = $8::bigint",
          "AND locked_until > statement_timestamp()",
          "AND tenant_id = $7",
          "response_body = $3::jsonb",
          "enterpriseJsonStringForPostgres(input.responseBody)",
          "failEnterpriseIdempotencyKey",
          "status = 'failed'",
          "AND status = 'processing'",
          "AND tenant_id = $3",
          "AND lease_generation = $4::bigint"
        ]
      }
    ]
  },
  {
    file: "cloudflare/api-worker/idempotency.ts",
    title: "Worker idempotency uses database-clock leases and generation fencing",
    checks: [
      {
        name: "worker-idempotency-database-clock-fencing",
        tokens: [
          "locked_until > statement_timestamp() AS lock_is_valid",
          "lease_generation = lease_generation + 1",
          "locked_until <= statement_timestamp()",
          "AND lease_generation = $8::bigint",
          "AND lease_generation = $4::bigint",
          "failWorkerIdempotencyKey"
        ],
        forbiddenTokens: ["Date.parse(existing.locked_until)", "dependencies.nowMs"]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseInvitationAcceptanceIdempotencyContract.ts",
    title: "Invitation acceptance replay exposes only authoritative identifiers",
    checks: [
      {
        name: "invitation-accept-exact-safe-response-contract",
        tokens: [
          "enterprise.invitations.accept",
          "/api/enterprise/auth/accept-invitation",
          "invitation_session_token",
          "enterpriseInvitationAcceptanceIdempotencySafeResponse",
          "parseEnterpriseInvitationAcceptanceIdempotencySafeResponse",
          "enterpriseInvitationAcceptanceIdempotencyAdditionalData",
          ".strict()"
        ],
        forbiddenTokens: ["sessionToken: input.sessionToken"]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseInvitationAcceptIdempotency.ts",
    title: "Node invitation acceptance seals its exact session proof in the acceptance transaction",
    checks: [
      {
        name: "node-invitation-accept-idempotency-recovery",
        tokens: [
          "actorExternalKey: undefined",
          "completeEnterpriseIdempotencyKeyInTransaction",
          "afterPersist: async",
          "enterpriseInvitationAcceptanceIdempotencySafeResponse",
          "encryptEnterpriseInvitationSessionCredential",
          "decryptEnterpriseInvitationSessionCredential",
          "validateRecoveredSessionCredential",
          "Invitation acceptance idempotency completion did not commit atomically."
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseInvitationSessionCredentialAuthority.ts",
    title: "Node invitation replay validates the encrypted proof against live database authority",
    checks: [
      {
        name: "node-invitation-accept-live-session-authority",
        tokens: [
          "JOIN enterprise_users users",
          "users.status = 'active'",
          "JOIN enterprise_invitations invitations",
          "invitations.status = 'accepted'",
          "sessions.token_hash = $4",
          "sessions.expires_at > statement_timestamp()",
          "FOR UPDATE OF sessions, users, invitations",
          "enterpriseSessionTokenHash(input.sessionToken)"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseInvitationCreateIdempotency.ts",
    title: "Node invitation creation completes encrypted recovery in the invitation transaction",
    checks: [
      {
        name: "node-invitation-create-idempotency-recovery",
        tokens: [
          "completeEnterpriseIdempotencyKeyInTransaction",
          "enterpriseInvitationCreationSafeResponse",
          "encryptEnterpriseInvitationAcceptanceCode",
          "assertReplayInvitationAuthority",
          "authority.status !== \"pending\"",
          "Invitation idempotency completion did not commit atomically."
        ]
      }
    ]
  },
  {
    file: "cloudflare/api-worker/invitationAcceptIdempotency.ts",
    title: "Worker invitation acceptance owns the same exact-once encrypted recovery contract",
    checks: [
      {
        name: "worker-invitation-accept-idempotency-recovery",
        tokens: [
          "actorUserUuid: undefined",
          "runWorkerInvitationAcceptIdempotency",
          "parseEnterpriseInvitationAcceptanceIdempotencySafeResponse",
          "enterpriseInvitationAcceptanceIdempotencyAdditionalData",
          "encryptWorkerSecret",
          "decryptWorkerSecret",
          "validateRecoveredSessionCredential",
          "completeWorkerIdempotencyKey"
        ]
      }
    ]
  },
  {
    file: "cloudflare/api-worker/invitationCreateIdempotency.ts",
    title: "Worker invitation creation owns the same encrypted recovery contract",
    checks: [
      {
        name: "worker-invitation-create-idempotency-recovery",
        tokens: [
          "runWorkerInvitationCreateIdempotency",
          "parseEnterpriseInvitationCreationSafeResponse",
          "invitationCredentialRecoveryAdditionalData",
          "encryptWorkerSecret",
          "assertReplayInvitationAuthority",
          "completeWorkerIdempotencyKey"
        ]
      }
    ]
  },
  {
    file: "scripts/db/pruneApiIdempotencyKeys.ts",
    title: "Expired invitation recovery credentials are cleared before idempotency records age out",
    checks: [
      {
        name: "invitation-recovery-expiry-pruning",
        tokens: [
          "countExpiredInvitationRecoveryCredentials",
          "clearExpiredInvitationRecoveryCredentials",
          "recovery_expires_at <= now()",
          "FOR UPDATE SKIP LOCKED",
          "SET recovery_ciphertext = NULL",
          "recovery_purpose = NULL",
          "recovery_expires_at = NULL",
          "totalClearedRecoveryCredentials"
        ],
        forbiddenTokens: ["SELECT recovery_ciphertext"]
      },
      {
        name: "api-idempotency-prune-dry-run-tenant-transaction",
        tokens: [
          "export async function countExpiredTenantKeys",
          "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
          "SELECT set_config('app.tenant_id', $1, true)",
          "await client.query(\"COMMIT\")",
          "await client.query(\"ROLLBACK\")"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseApiIdempotencyPersistence.test.ts",
    title: "API idempotency replay response JSON is redacted at persistence",
    checks: [
      {
        name: "api-idempotency-response-secret-boundary-test",
        tokens: [
          "redacts secret-bearing replay response bodies at the repository boundary",
          "sk-idempotency-response-secret",
          "expect(persisted).not.toContain(unsafe)"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseAiRoutes.ts",
    title: "AI job submission requires idempotency keys",
    checks: [
      {
        name: "ai-job-route-idempotency-wrapper",
        tokens: [
          "submitAiJobOperationKey",
          "idempotencyKeyFromRequest(request)",
          "claimEnterpriseIdempotencyKey",
          "x-digentra-idempotency-replayed",
          "completeEnterpriseIdempotencyKey",
          "markIdempotencyFailure"
        ]
      }
    ]
  },
  {
    file: "server/api/enterpriseAiRoutes.test.ts",
    title: "AI job route idempotency behavior is unit tested",
    checks: [
      {
        name: "ai-job-route-idempotency-tests",
        tokens: [
          "requires an idempotency key before submitting AI jobs",
          "replays completed idempotent AI job submissions without submitting again",
          "completes the idempotency record after submitting AI jobs"
        ]
      }
    ]
  },
  {
    file: "server/enterprise/enterpriseApiIdempotency.test.ts",
    title: "API idempotency hashing and header guards are unit tested",
    checks: [
      {
        name: "api-idempotency-helper-tests",
        tokens: [
          "normalizes request bodies before hashing",
          "requires a safe idempotency key header"
        ]
      }
    ]
  },
  {
    file: "src/features/enterprise/enterpriseApiAiJobs.ts",
    title: "Web and mobile AI job clients send idempotency keys",
    checks: [
      {
        name: "ai-job-client-idempotency-header",
        tokens: [
          "enterpriseIdempotencyKey",
          "options: { idempotencyKey?: string } = {}",
          "\"Idempotency-Key\": options.idempotencyKey ?? enterpriseIdempotencyKey(\"ai-job\")"
        ]
      }
    ]
  }
];

const packageScripts = new Map([
  [
    "verify:enterprise-idempotency-keys",
    "node scripts/verify/enterprise-idempotency-keys-contract.mjs"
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
    .replace(/(authorization|cookie|set-cookie|idempotency-key)[:=]\s*[^\s,'"<>]+/gi, "$1=[REDACTED]")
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
  const idempotencyKeyBehaviorTestRun = runVitestBehaviorTests(idempotencyKeyBehaviorTestFiles);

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
      const forbidden = (check.forbiddenTokens ?? []).filter((token) =>
        contents.includes(token)
      );

      pushResult(results, check.name, `${contract.title}: ${check.name}`, missing.length === 0 && forbidden.length === 0, {
        file: contract.file,
        forbidden,
        missing,
        requiredTokens: check.tokens,
        forbiddenTokens: check.forbiddenTokens ?? []
      });
    }
  }

  pushResult(
    results,
    "idempotency-key-behavior-tests",
    "API idempotency verifier executes helper, route, roster workflow, client, and retention behavior tests",
    idempotencyKeyBehaviorTestRun.exitCode === 0 &&
      !idempotencyKeyBehaviorTestRun.signal &&
      !idempotencyKeyBehaviorTestRun.error,
    idempotencyKeyBehaviorTestRun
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
    "production-readiness-requires-idempotency-keys",
    "Production readiness gate runs the API idempotency key contract",
    Boolean(
      readiness?.includes("verify:enterprise-idempotency-keys") &&
        readiness.includes("enterprise-idempotency-keys")
    ),
    {
      path: readinessPath
    }
  );

  const baselinePath = path.join(rootDir, "docs", "enterprise-security-baseline.md");
  const baseline = await readText(baselinePath);

  pushResult(
    results,
    "security-baseline-documents-idempotency-keys",
    "Security baseline documents API idempotency key release gate",
    Boolean(
      baseline?.includes("npm run verify:enterprise-idempotency-keys") &&
        baseline.includes("Idempotency-Key")
    ),
    {
      path: baselinePath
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
