import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parse as parseYaml } from "yaml";

const rootDir = process.cwd();
const composePath = path.join(rootDir, "docker-compose.yml");
const reportPath = path.join(rootDir, "work", "enterprise-local-postgres-compose-report.json");

export const localPostgresComposeCheckName = "local-postgres-compose-dev-only-contract";

const allowedServices = new Set(["postgres"]);
const forbiddenEnvironmentKeys = [
  "APP_ENV",
  "CLOUDFLARE_API_TOKEN",
  "DATABASE_BACKUP_ENCRYPTION_KEY",
  "DATABASE_BACKUP_URL",
  "DATABASE_MIGRATION_URL",
  "DATABASE_RESTORE_ADMIN_URL",
  "DATABASE_RESTORE_URL",
  "DATABASE_ROLE_DRILL_URL",
  "DATABASE_SSL_CA_CERT",
  "DATABASE_URL",
  "ENTERPRISE_SESSION_TOKEN_SECRET",
  "FAL_KEY",
  "GEMINI_API_KEY",
  "NODE_ENV",
  "OPENAI_API_KEY"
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

function normalizeList(value) {
  if (Array.isArray(value)) {
    return value.map(String);
  }

  const single = stringValue(value).trim();

  return single ? [single] : [];
}

function environmentMap(environment) {
  if (Array.isArray(environment)) {
    return Object.fromEntries(
      environment.map((entry) => {
        const [key, ...rest] = stringValue(entry).split("=");
        return [key, rest.join("=")];
      })
    );
  }

  return isRecord(environment) ? environment : {};
}

function labelsMap(labels) {
  if (Array.isArray(labels)) {
    return Object.fromEntries(
      labels.map((entry) => {
        const [key, ...rest] = stringValue(entry).split("=");
        return [key, rest.join("=")];
      })
    );
  }

  return isRecord(labels) ? labels : {};
}

function portPublishesOnlyLocalhost(port) {
  if (typeof port === "number") {
    return false;
  }

  if (typeof port === "string") {
    return port === "127.0.0.1:5432:5432";
  }

  if (!isRecord(port)) {
    return false;
  }

  return (
    stringValue(port.host_ip) === "127.0.0.1" &&
    stringValue(port.published) === "5432" &&
    stringValue(port.target) === "5432"
  );
}

export function validateLocalPostgresComposeSource(composeSource) {
  const compose = parseYaml(composeSource);
  const services = isRecord(compose?.services) ? compose.services : {};
  const serviceNames = Object.keys(services);
  const postgres = services.postgres;
  const environment = environmentMap(postgres?.environment);
  const labels = labelsMap(postgres?.labels);
  const ports = normalizeList(postgres?.ports);
  const profiles = normalizeList(postgres?.profiles);
  const volumes = normalizeList(postgres?.volumes);

  const validation = {
    forbiddenEnvironmentKeysPresent: forbiddenEnvironmentKeys.filter((key) =>
      Object.prototype.hasOwnProperty.call(environment, key)
    ),
    hasDevOnlyLabels:
      stringValue(labels["com.digentra.classroom.scope"]) === "local-development-only" &&
      stringValue(labels["com.digentra.classroom.production"]) === "forbidden",
    hasLocalDevProfile: profiles.includes("local-dev"),
    hasLocalProjectName: stringValue(compose?.name) === "digentra-classroom-local",
    hasOnlyPostgresService:
      serviceNames.length === 1 && serviceNames.every((name) => allowedServices.has(name)),
    hasPostgres18Image: stringValue(postgres?.image) === "postgres:18",
    hasStableLocalVolume: volumes.includes("digentra_classroom_postgres:/var/lib/postgresql"),
    missingPostgresService: !isRecord(postgres),
    ports,
    portsOnlyLocalhost: ports.length === 1 && ports.every(portPublishesOnlyLocalhost),
    valid: false
  };

  validation.valid =
    !validation.missingPostgresService &&
    validation.forbiddenEnvironmentKeysPresent.length === 0 &&
    validation.hasDevOnlyLabels &&
    validation.hasLocalDevProfile &&
    validation.hasLocalProjectName &&
    validation.hasOnlyPostgresService &&
    validation.hasPostgres18Image &&
    validation.hasStableLocalVolume &&
    validation.portsOnlyLocalhost;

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

  const composeSource = await fs.readFile(composePath, "utf8");
  const validation = validateLocalPostgresComposeSource(composeSource);
  const results = [];

  pushResult(
    results,
    localPostgresComposeCheckName,
    "Local docker-compose PostgreSQL is dev-only, localhost-bound, and cannot carry production database or provider secrets",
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
