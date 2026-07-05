import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parse as parseYaml } from "yaml";

const rootDir = process.cwd();
const workflowPath = path.join(rootDir, ".github", "workflows", "enterprise-readiness.yml");
const reportPath = path.join(rootDir, "work", "enterprise-production-database-parity-report.json");

export const productionDatabaseParityCheckName =
  "production-database-managed-ssl-parity-workflow-guard";

export const productionDatabaseParityJobs = [
  "production-database-release-evidence",
  "cloudflare-protected-deployment"
];

const requiredSecretRefs = new Map([
  ["DATABASE_BACKUP_ENCRYPTION_KEY", "secrets.PRODUCTION_DATABASE_BACKUP_ENCRYPTION_KEY"],
  ["DATABASE_BACKUP_URL", "secrets.PRODUCTION_DATABASE_BACKUP_URL"],
  ["DATABASE_MIGRATION_URL", "secrets.PRODUCTION_DATABASE_MIGRATION_URL"],
  ["DATABASE_RESTORE_ADMIN_URL", "secrets.PRODUCTION_DATABASE_RESTORE_ADMIN_URL"],
  ["DATABASE_RESTORE_URL", "secrets.PRODUCTION_DATABASE_RESTORE_URL"],
  ["DATABASE_ROLE_DRILL_URL", "secrets.PRODUCTION_DATABASE_ROLE_DRILL_URL"],
  ["DATABASE_SSL_CA_CERT", "secrets.PRODUCTION_DATABASE_SSL_CA_CERT"],
  ["DATABASE_URL", "secrets.PRODUCTION_DATABASE_URL"]
]);

const requiredProductionDatabaseSecretRefs = new Map([
  [
    "ENTERPRISE_BACKUP_KEY_CUSTODY_EVIDENCE_JSON",
    "secrets.PRODUCTION_BACKUP_KEY_CUSTODY_EVIDENCE_JSON"
  ]
]);

const requiredLiterals = new Map([
  ["DATABASE_PRODUCT_DATABASE_NAME", "digentra_classroom"],
  ["DATABASE_SSL", "true"],
  ["DATABASE_SSL_REJECT_UNAUTHORIZED", "true"],
  ["ENTERPRISE_STATE_BACKEND", "postgres"],
  ["REQUIRE_DB_ROLE_DRILL", "true"]
]);

const requiredProductionDatabaseCommands = [
  "npm run db:verify:live",
  "npm run test:unit",
  "npm run smoke:enterprise",
  "node scripts/verify/enterprise-production-readiness.mjs --include-postgres",
  "npm run verify:enterprise-database-completion",
  "npm run db:backup:encrypted",
  "npm run db:restore-drill -- --require-encrypted-backup",
  "npm run db:archive-ops-evidence",
  "npm run db:archive-ai-ops-evidence",
  "npm run verify:enterprise-database-provider-recovery-evidence",
  "npm run db:backup-key-custody-evidence:write",
  "npm run verify:enterprise-backup-key-custody:env",
  "npm run verify:enterprise-database-promotion-evidence"
];

const requiredProtectedDeploymentCommands = [
  "npm run verify:enterprise-production-config:env",
  "npm run verify:cloudflare-hyperdrive-live",
  "npm run verify:enterprise-signed-artifacts",
  "npm run verify:cloudflare-protected-deployment",
  "npm run verify:cloudflare-live-edge-evidence:env"
];

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function stringValue(value) {
  if (value === undefined || value === null) {
    return "";
  }

  return String(value);
}

function effectiveEnv(job, step) {
  return {
    ...(isRecord(job?.env) ? job.env : {}),
    ...(isRecord(step?.env) ? step.env : {})
  };
}

function jobSteps(job) {
  return Array.isArray(job?.steps) ? job.steps.filter(isRecord) : [];
}

function jobNeeds(job) {
  if (Array.isArray(job?.needs)) {
    return job.needs.map(String);
  }

  const need = stringValue(job?.needs).trim();

  return need ? [need] : [];
}

function jobText(job) {
  return JSON.stringify(job ?? {});
}

function jobCommands(job) {
  return jobSteps(job)
    .map((step) => stringValue(step.run))
    .filter(Boolean);
}

function envIncludesReference(env, key, reference) {
  return stringValue(env[key]).includes(reference);
}

function envEquals(env, key, expected) {
  return stringValue(env[key]) === expected;
}

function hasRunCommand(job, command) {
  return jobCommands(job).some((run) => run.includes(command));
}

function hasDownloadArtifactStep(job, artifactName) {
  return jobSteps(job).some(
    (step) =>
      stringValue(step.uses) === "actions/download-artifact@v4" &&
      stringValue(step.with?.name) === artifactName &&
      stringValue(step.with?.path) === "work"
  );
}

function pushMissingForEnv(validation, jobName, env) {
  for (const [key, reference] of requiredSecretRefs) {
    if (!envIncludesReference(env, key, reference)) {
      validation.missingSecretMappings.push(`${jobName}:${key}->${reference}`);
    }
  }

  for (const [key, expected] of requiredLiterals) {
    if (!envEquals(env, key, expected)) {
      validation.missingLiteralMappings.push(`${jobName}:${key}=${expected}`);
    }
  }
}

function pushMissingProductionDatabaseSecretRefs(validation, jobName, env) {
  for (const [key, reference] of requiredProductionDatabaseSecretRefs) {
    if (!envIncludesReference(env, key, reference)) {
      validation.missingSecretMappings.push(`${jobName}:${key}->${reference}`);
    }
  }
}

export function validateProductionDatabaseParityWorkflowSource(workflowSource) {
  const workflow = parseYaml(workflowSource);
  const jobs = isRecord(workflow?.jobs) ? workflow.jobs : {};
  const validation = {
    localRegressionUsesLocalService: false,
    missingArtifactDownloads: [],
    missingCommands: [],
    missingEnvironments: [],
    missingJobs: [],
    missingLiteralMappings: [],
    missingNeeds: [],
    missingSecretMappings: [],
    protectedJobsWithLocalDatabaseReferences: [],
    protectedJobsWithPostgresServices: [],
    valid: false
  };

  const localReadinessJob = jobs.readiness;
  validation.localRegressionUsesLocalService = Boolean(
    isRecord(localReadinessJob?.services?.postgres) &&
      jobText(localReadinessJob).includes("127.0.0.1") &&
      jobText(localReadinessJob).includes('"DATABASE_SSL":"false"')
  );

  for (const jobName of productionDatabaseParityJobs) {
    const job = jobs[jobName];

    if (!isRecord(job)) {
      validation.missingJobs.push(jobName);
      continue;
    }

    if (isRecord(job.services?.postgres)) {
      validation.protectedJobsWithPostgresServices.push(jobName);
    }

    const text = jobText(job);
    if (
      text.includes("127.0.0.1") ||
      text.includes("localhost") ||
      text.includes('"DATABASE_SSL":"false"')
    ) {
      validation.protectedJobsWithLocalDatabaseReferences.push(jobName);
    }

    const env = effectiveEnv(job);
    pushMissingForEnv(validation, jobName, env);

    if (jobName === "production-database-release-evidence") {
      pushMissingProductionDatabaseSecretRefs(validation, jobName, env);

      if (stringValue(job.environment) !== "database-production") {
        validation.missingEnvironments.push(`${jobName}:database-production`);
      }

      for (const command of requiredProductionDatabaseCommands) {
        if (!hasRunCommand(job, command)) {
          validation.missingCommands.push(`${jobName}:${command}`);
        }
      }
    }

    if (jobName === "cloudflare-protected-deployment") {
      if (stringValue(job.environment) !== "cloudflare-production") {
        validation.missingEnvironments.push(`${jobName}:cloudflare-production`);
      }

      if (!jobNeeds(job).includes("production-database-release-evidence")) {
        validation.missingNeeds.push(
          "cloudflare-protected-deployment:production-database-release-evidence"
        );
      }

      if (!hasDownloadArtifactStep(job, "production-database-release-evidence")) {
        validation.missingArtifactDownloads.push(
          "cloudflare-protected-deployment:production-database-release-evidence"
        );
      }

      for (const command of requiredProtectedDeploymentCommands) {
        if (!hasRunCommand(job, command)) {
          validation.missingCommands.push(`${jobName}:${command}`);
        }
      }
    }
  }

  validation.valid =
    validation.localRegressionUsesLocalService &&
    validation.missingArtifactDownloads.length === 0 &&
    validation.missingCommands.length === 0 &&
    validation.missingEnvironments.length === 0 &&
    validation.missingJobs.length === 0 &&
    validation.missingLiteralMappings.length === 0 &&
    validation.missingNeeds.length === 0 &&
    validation.missingSecretMappings.length === 0 &&
    validation.protectedJobsWithLocalDatabaseReferences.length === 0 &&
    validation.protectedJobsWithPostgresServices.length === 0;

  return validation;
}

function pushResult(results, name, title, passed, details = {}) {
  results.push({
    details,
    name,
    status: passed ? "passed" : "failed",
    title
  });
}

async function main() {
  await fs.mkdir(path.dirname(reportPath), { recursive: true });

  const workflowSource = await fs.readFile(workflowPath, "utf8");
  const validation = validateProductionDatabaseParityWorkflowSource(workflowSource);
  const results = [];

  pushResult(
    results,
    productionDatabaseParityCheckName,
    "Protected production database jobs use managed PostgreSQL secrets, verified TLS, and role-isolated evidence instead of localhost CI Postgres",
    validation.valid,
    validation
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

  await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);

  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        reportPath,
        summary: report.summary,
        validation
      },
      null,
      2
    )
  );

  if (!report.ok) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
