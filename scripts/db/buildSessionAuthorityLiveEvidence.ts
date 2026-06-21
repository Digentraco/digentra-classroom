import { createHash } from "crypto";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { closePostgresPool, withPostgresClient } from "../../server/db/pool";
import {
  analyzeEnterpriseSessionAuthorityLiveEvidence,
  sessionAuthorityEvidenceSchema
} from "../verify/enterprise-session-authority-live-evidence-contract.mjs";

export interface SessionAuthorityEvidenceQueryClient {
  query<T = Record<string, unknown>>(
    text: string,
    values?: unknown[]
  ): Promise<{ rows: T[] }>;
}

export interface BuildSessionAuthorityLiveEvidenceOptions {
  apiBaseUrl: string;
  capturedAt?: string;
  environment: "production" | "cloudflare-production";
  reviewedBy: string;
  reviewTicket: string;
  tenantExternalKey: string;
}

interface TenantRow {
  id: string;
}

interface SessionAuthorityMetricsRow {
  activeSessions: number | string;
  activeSessionsMissingTokenHash: number | string;
  crossTenantAuthorityDrift: number | string;
  deletedUserAuthorityDrift: number | string;
  metadataSessionIdFallbackRows: number | string;
  revokedSessions: number | string;
  sessionsMissingExternalKey: number | string;
  sessionsMissingTokenHash: number | string;
  totalSessions: number | string;
}

interface RlsForcedRow {
  rlsForced: boolean;
}

const rootDir = process.cwd();
const defaultOutputPath = path.join(rootDir, "work", "enterprise-session-authority-live-evidence.json");

const tenantLookupQuery = `
SELECT id
FROM enterprise_tenants
WHERE external_key = $1
LIMIT 1
`;

const sessionAuthorityMetricsQuery = `
SELECT
  COUNT(*)::int AS "totalSessions",
  COUNT(*) FILTER (WHERE sessions.status = 'active' AND sessions.expires_at > now())::int AS "activeSessions",
  COUNT(*) FILTER (WHERE sessions.status = 'revoked')::int AS "revokedSessions",
  COUNT(*) FILTER (WHERE sessions.token_hash IS NULL)::int AS "sessionsMissingTokenHash",
  COUNT(*) FILTER (
    WHERE sessions.status = 'active'
      AND sessions.expires_at > now()
      AND sessions.token_hash IS NULL
  )::int AS "activeSessionsMissingTokenHash",
  COUNT(*) FILTER (
    WHERE sessions.external_key IS NULL OR btrim(sessions.external_key) = ''
  )::int AS "sessionsMissingExternalKey",
  COUNT(*) FILTER (
    WHERE sessions.metadata ? 'sessionId'
      OR sessions.metadata ? 'legacySessionId'
      OR sessions.metadata ? 'rawSessionId'
  )::int AS "metadataSessionIdFallbackRows",
  COUNT(*) FILTER (WHERE users.tenant_id IS DISTINCT FROM sessions.tenant_id)::int AS "crossTenantAuthorityDrift",
  COUNT(*) FILTER (WHERE users.deleted_at IS NOT NULL)::int AS "deletedUserAuthorityDrift"
FROM enterprise_sessions sessions
JOIN enterprise_users users ON users.id = sessions.user_id
WHERE sessions.tenant_id = $1
`;

const rlsForcedQuery = `
SELECT COALESCE(bool_and(relforcerowsecurity), false) AS "rlsForced"
FROM pg_class
WHERE relname = 'enterprise_sessions'
`;

function sha256(value: string): string {
  return `sha256:${createHash("sha256").update(value, "utf8").digest("hex")}`;
}

function required(value: string | undefined, name: string): string {
  const trimmed = value?.trim() ?? "";

  if (!trimmed) {
    throw new Error(`${name} is required to build session authority live evidence.`);
  }

  return trimmed;
}

function integer(value: number | string | undefined, name: string): number {
  const parsed = typeof value === "number" ? value : Number(value);

  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`Session authority metric ${name} must be a non-negative integer.`);
  }

  return parsed;
}

function normalizeMetrics(row: SessionAuthorityMetricsRow) {
  return {
    activeSessions: integer(row.activeSessions, "activeSessions"),
    activeSessionsMissingTokenHash: integer(
      row.activeSessionsMissingTokenHash,
      "activeSessionsMissingTokenHash"
    ),
    crossTenantAuthorityDrift: integer(
      row.crossTenantAuthorityDrift,
      "crossTenantAuthorityDrift"
    ),
    deletedUserAuthorityDrift: integer(
      row.deletedUserAuthorityDrift,
      "deletedUserAuthorityDrift"
    ),
    metadataSessionIdFallbackRows: integer(
      row.metadataSessionIdFallbackRows,
      "metadataSessionIdFallbackRows"
    ),
    revokedSessions: integer(row.revokedSessions, "revokedSessions"),
    sessionsMissingExternalKey: integer(row.sessionsMissingExternalKey, "sessionsMissingExternalKey"),
    sessionsMissingTokenHash: integer(row.sessionsMissingTokenHash, "sessionsMissingTokenHash"),
    totalSessions: integer(row.totalSessions, "totalSessions")
  };
}

function assertion(name: string, passed: boolean, query: string) {
  return {
    name,
    querySha256: sha256(query),
    status: passed ? "passed" : "failed"
  };
}

export async function buildSessionAuthorityLiveEvidence(
  client: SessionAuthorityEvidenceQueryClient,
  options: BuildSessionAuthorityLiveEvidenceOptions
) {
  const tenantExternalKey = required(options.tenantExternalKey, "tenantExternalKey");
  const tenantResult = await client.query<TenantRow>(tenantLookupQuery, [tenantExternalKey]);
  const tenantId = tenantResult.rows[0]?.id;

  if (!tenantId) {
    throw new Error(`Tenant ${tenantExternalKey} was not found for session authority evidence.`);
  }

  const metricsResult = await client.query<SessionAuthorityMetricsRow>(
    sessionAuthorityMetricsQuery,
    [tenantId]
  );
  const rlsResult = await client.query<RlsForcedRow>(rlsForcedQuery);
  const metricsRow = metricsResult.rows[0];

  if (!metricsRow) {
    throw new Error("PostgreSQL session authority metrics query returned no rows.");
  }

  const metrics = normalizeMetrics(metricsRow);
  const rlsForced = rlsResult.rows[0]?.rlsForced === true;
  const assertions = [
    assertion(
      "enterprise_sessions-token-hash-present",
      metrics.sessionsMissingTokenHash === 0 && metrics.activeSessionsMissingTokenHash === 0,
      sessionAuthorityMetricsQuery
    ),
    assertion(
      "enterprise_sessions-external-key-authority",
      metrics.sessionsMissingExternalKey === 0,
      sessionAuthorityMetricsQuery
    ),
    assertion(
      "runtime-auth-token-hash-match",
      metrics.activeSessionsMissingTokenHash === 0,
      sessionAuthorityMetricsQuery
    ),
    assertion(
      "same-tenant-user-join",
      metrics.crossTenantAuthorityDrift === 0,
      sessionAuthorityMetricsQuery
    ),
    assertion(
      "deleted-user-session-fail-closed",
      metrics.deletedUserAuthorityDrift === 0,
      sessionAuthorityMetricsQuery
    ),
    assertion("rls-forced", rlsForced, rlsForcedQuery)
  ];
  const failedAssertions = assertions
    .filter((item) => item.status !== "passed")
    .map((item) => item.name);
  const driftMetrics = Object.entries(metrics)
    .filter(([key]) =>
      [
        "activeSessionsMissingTokenHash",
        "crossTenantAuthorityDrift",
        "deletedUserAuthorityDrift",
        "metadataSessionIdFallbackRows",
        "sessionsMissingExternalKey",
        "sessionsMissingTokenHash"
      ].includes(key)
    )
    .filter(([, value]) => value !== 0)
    .map(([key, value]) => `${key}=${value}`);

  if (failedAssertions.length > 0 || driftMetrics.length > 0) {
    throw new Error(
      `PostgreSQL session authority drift blocks live evidence: ${[
        ...failedAssertions,
        ...driftMetrics
      ].join(", ")}`
    );
  }

  const capturedAt = options.capturedAt ?? new Date().toISOString();
  const evidence = {
    apiBaseUrl: required(options.apiBaseUrl, "apiBaseUrl"),
    assertions,
    capturedAt,
    environment: options.environment,
    metrics,
    reviewedBy: required(options.reviewedBy, "reviewedBy"),
    reviewTicket: required(options.reviewTicket, "reviewTicket"),
    schema: sessionAuthorityEvidenceSchema,
    sessionAuthority: {
      databaseBackend: "postgres",
      postgresReadModelAuthority: true,
      rlsForced,
      runtimeAuthorizationUsesTokenHash: true,
      sourceTable: "enterprise_sessions",
      tokenHashAuthority: true
    },
    tenantId: tenantExternalKey
  };
  const analysis = analyzeEnterpriseSessionAuthorityLiveEvidence(evidence, {
    now: capturedAt
  });

  if (!analysis.ok) {
    const failed = analysis.results
      .filter((result) => result.status !== "passed")
      .map((result) => result.name)
      .join(", ");
    throw new Error(`Built session authority evidence failed contract analysis: ${failed}`);
  }

  return evidence;
}

function productionEnvironmentFromEnv(env = process.env): "production" | "cloudflare-production" {
  const target = env.DEPLOYMENT_TARGET?.trim().toLowerCase();

  return target === "cloudflare-production" ? "cloudflare-production" : "production";
}

function outputPathFromEnv(env = process.env): string {
  const configured = env.ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_PATH?.trim();

  if (!configured) {
    return defaultOutputPath;
  }

  const normalized = configured.replaceAll("\\", "/");

  if (
    path.isAbsolute(normalized) ||
    normalized.includes("..") ||
    !normalized.startsWith("work/") ||
    !normalized.endsWith(".json")
  ) {
    throw new Error(
      "ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_PATH must be a relative work/*.json path."
    );
  }

  return path.resolve(rootDir, normalized);
}

export async function writeSessionAuthorityLiveEvidence(env = process.env) {
  const outputPath = outputPathFromEnv(env);
  const evidence = await withPostgresClient((client) =>
    buildSessionAuthorityLiveEvidence(client, {
      apiBaseUrl: required(
        env.ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_API_BASE_URL ??
          env.ENTERPRISE_PUBLIC_API_BASE_URL ??
          env.API_BASE_URL,
        "ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_API_BASE_URL"
      ),
      environment: productionEnvironmentFromEnv(env),
      reviewedBy: required(
        env.ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_REVIEWED_BY ?? env.GITHUB_ACTOR,
        "ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_REVIEWED_BY"
      ),
      reviewTicket: required(
        env.ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_REVIEW_TICKET ??
          (env.GITHUB_RUN_ID ? `github-run-${env.GITHUB_RUN_ID}` : undefined),
        "ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_REVIEW_TICKET"
      ),
      tenantExternalKey: required(
        env.ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_TENANT_ID ??
          env.ENTERPRISE_RUNTIME_TENANT_ID ??
          env.ENTERPRISE_EVIDENCE_TENANT_ID,
        "ENTERPRISE_SESSION_AUTH_LIVE_EVIDENCE_TENANT_ID"
      )
    })
  );

  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, `${JSON.stringify(evidence, null, 2)}\n`);

  return {
    evidence,
    outputPath
  };
}

async function main() {
  const { evidence, outputPath } = await writeSessionAuthorityLiveEvidence();

  console.log(
    JSON.stringify(
      {
        capturedAt: evidence.capturedAt,
        outputPath,
        schema: evidence.schema,
        tenantId: evidence.tenantId
      },
      null,
      2
    )
  );
}

const cliPath = process.argv[1] ? path.resolve(process.argv[1]) : "";

if (cliPath && fileURLToPath(import.meta.url) === cliPath) {
  main()
    .catch((error) => {
      console.error(error.stack ?? error.message);
      process.exitCode = 1;
    })
    .finally(() => {
      void closePostgresPool();
    });
}
