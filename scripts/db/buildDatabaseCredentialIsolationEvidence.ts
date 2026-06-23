import { createHash } from "crypto";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { loadDatabaseRoleDrillConfig } from "../../server/db/config";
import { createPostgresPool, withPostgresClient } from "../../server/db/pool";
import {
  analyzeDatabaseCredentialIsolationEvidence,
  databaseCredentialIsolationEvidenceSchema
} from "../verify/enterprise-database-credential-isolation-evidence-contract.mjs";

export interface DatabaseCredentialIsolationEvidenceQueryClient {
  query<T = Record<string, unknown>>(
    text: string,
    values?: unknown[]
  ): Promise<{ rows: T[] }>;
}

export interface BuildDatabaseCredentialIsolationEvidenceOptions {
  capturedAt?: string;
  env: Record<string, string | undefined>;
  environment: "production" | "cloudflare-production";
  reviewedBy: string;
  reviewTicket: string;
}

interface CurrentUserRow {
  currentUser: string;
}

interface RoleCatalogRow {
  rolbypassrls: boolean;
  rolcanlogin: boolean;
  rolcreatedb: boolean;
  rolcreaterole: boolean;
  rolinherit: boolean;
  rolname: string;
  rolsuper: boolean;
}

interface MembershipRow {
  hasMembership: boolean;
}

interface GrantSummaryRow {
  applicationTableCount: number | string;
  backupSelectPolicyCount: number | string;
  backupWriteGrantViolations: number | string;
  missingBackupSelectPolicyCount: number | string;
  runtimeWriteGrantCount: number | string;
}

const rootDir = process.cwd();
const defaultOutputPath = path.join(
  rootDir,
  "work",
  "enterprise-database-credential-isolation-evidence.json"
);

const currentUserQuery = `
SELECT current_user AS "currentUser"
`;

const roleCatalogQuery = `
SELECT
  rolname,
  rolsuper,
  rolcreatedb,
  rolcreaterole,
  rolcanlogin,
  rolinherit,
  rolbypassrls
FROM pg_roles
WHERE rolname = ANY($1::text[])
ORDER BY rolname
`;

const migrationOwnerMembershipQuery = `
SELECT pg_has_role($1::text, $2::text, 'MEMBER') AS "hasMembership"
`;

const grantAndPolicySummaryQuery = `
WITH application_table_count AS (
  SELECT
    table_schema,
    table_name
  FROM information_schema.tables
  WHERE table_schema = 'public'
    AND table_type = 'BASE TABLE'
    AND table_name LIKE 'enterprise_%'
),
backup_select_policies AS (
  SELECT DISTINCT
    schemaname AS table_schema,
    tablename AS table_name
  FROM pg_policies
  WHERE policyname = 'digentra_backup_full_logical_backup_select'
    AND $1 = ANY(roles::text[])
),
table_grants AS (
  SELECT
    table_schema,
    table_name,
    grantee,
    privilege_type
  FROM information_schema.role_table_grants
  WHERE table_schema = 'public'
    AND table_name LIKE 'enterprise_%'
    AND grantee = ANY(ARRAY[$1, $2]::text[])
)
SELECT
  (SELECT COUNT(*) FROM application_table_count)::int AS "applicationTableCount",
  (SELECT COUNT(*) FROM backup_select_policies)::int AS "backupSelectPolicyCount",
  (
    SELECT COUNT(*)
    FROM table_grants
    WHERE grantee = $1
      AND privilege_type <> 'SELECT'
  )::int AS "backupWriteGrantViolations",
  (
    SELECT COUNT(*)
    FROM application_table_count tables
    LEFT JOIN backup_select_policies policies
      ON policies.table_schema = tables.table_schema
     AND policies.table_name = tables.table_name
    WHERE policies.table_name IS NULL
  )::int AS "missingBackupSelectPolicyCount",
  (
    SELECT COUNT(*)
    FROM table_grants
    WHERE grantee = $2
      AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')
  )::int AS "runtimeWriteGrantCount"
`;

const assertionQuerySources: Record<string, string> = {
  "backup-role-has-full-export-rls-policy": grantAndPolicySummaryQuery,
  "backup-role-is-select-only": grantAndPolicySummaryQuery,
  "managed-database-roles-are-distinct": "env:managed-database-role-bindings",
  "managed-database-roles-cannot-bypass-rls": roleCatalogQuery,
  "managed-database-urls-bind-expected-roles": "env:managed-database-url-usernames",
  "migration-role-has-owner-membership": migrationOwnerMembershipQuery,
  "owner-role-is-nologin": roleCatalogQuery,
  "restore-admin-credential-is-not-managed-role": "env:database-restore-admin-url-username",
  "restore-role-is-nocreatedb": roleCatalogQuery,
  "role-drill-credential-is-not-managed-role": currentUserQuery
};

function sha256(value: string): string {
  return `sha256:${createHash("sha256").update(value, "utf8").digest("hex")}`;
}

function required(value: string | undefined, name: string): string {
  const trimmed = value?.trim() ?? "";

  if (!trimmed) {
    throw new Error(`${name} is required to build database credential isolation evidence.`);
  }

  return trimmed;
}

function postgresUrlUsername(databaseUrl: string, name: string): string {
  try {
    const parsed = new URL(databaseUrl);
    const username = parsed.username ? decodeURIComponent(parsed.username) : "";

    if (!username) {
      throw new Error(`${name} must include a PostgreSQL username.`);
    }

    return username;
  } catch (error) {
    if (error instanceof Error && error.message.includes("must include")) {
      throw error;
    }

    throw new Error(`${name} must be a valid PostgreSQL URL.`);
  }
}

function integer(value: number | string | undefined, name: string): number {
  const parsed = typeof value === "number" ? value : Number(value);

  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`Database credential isolation metric ${name} must be a non-negative integer.`);
  }

  return parsed;
}

function bool(value: boolean | undefined, name: string): boolean {
  if (typeof value !== "boolean") {
    throw new Error(`Database credential isolation role flag ${name} must be boolean.`);
  }

  return value;
}

function assertion(name: string, passed: boolean) {
  return {
    name,
    querySha256: sha256(assertionQuerySources[name] ?? name),
    status: passed ? "passed" : "failed"
  };
}

function roleSummary(row: RoleCatalogRow | undefined, name: string) {
  if (!row) {
    throw new Error(`Role ${name} was not returned by PostgreSQL role catalog.`);
  }

  return {
    canBypassRls: bool(row.rolbypassrls, `${name}.rolbypassrls`),
    canCreateDb: bool(row.rolcreatedb, `${name}.rolcreatedb`),
    canCreateRole: bool(row.rolcreaterole, `${name}.rolcreaterole`),
    canLogin: bool(row.rolcanlogin, `${name}.rolcanlogin`),
    inheritsPrivileges: bool(row.rolinherit, `${name}.rolinherit`),
    isSuperuser: bool(row.rolsuper, `${name}.rolsuper`)
  };
}

function productionEnvironmentFromEnv(env = process.env): "production" | "cloudflare-production" {
  const target = env.DEPLOYMENT_TARGET?.trim().toLowerCase();

  return target === "cloudflare-production" ? "cloudflare-production" : "production";
}

function outputPathFromEnv(env = process.env): string {
  const configured = env.ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE_PATH?.trim();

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
      "ENTERPRISE_DB_CREDENTIAL_ISOLATION_EVIDENCE_PATH must be a relative work/*.json path."
    );
  }

  return path.resolve(rootDir, normalized);
}

function buildConnectionBindings(env: Record<string, string | undefined>) {
  const roleNames = {
    backup: required(env.DB_BACKUP_ROLE, "DB_BACKUP_ROLE"),
    migration: required(env.DB_MIGRATION_ROLE, "DB_MIGRATION_ROLE"),
    owner: required(env.DB_OWNER_ROLE, "DB_OWNER_ROLE"),
    restore: required(env.DB_RESTORE_ROLE, "DB_RESTORE_ROLE"),
    runtime: required(env.DB_RUNTIME_ROLE, "DB_RUNTIME_ROLE")
  };
  const connectionBindings = {
    backup: postgresUrlUsername(required(env.DATABASE_BACKUP_URL, "DATABASE_BACKUP_URL"), "DATABASE_BACKUP_URL"),
    migration: postgresUrlUsername(
      required(env.DATABASE_MIGRATION_URL, "DATABASE_MIGRATION_URL"),
      "DATABASE_MIGRATION_URL"
    ),
    restore: postgresUrlUsername(
      required(env.DATABASE_RESTORE_URL, "DATABASE_RESTORE_URL"),
      "DATABASE_RESTORE_URL"
    ),
    restoreAdmin: postgresUrlUsername(
      required(env.DATABASE_RESTORE_ADMIN_URL, "DATABASE_RESTORE_ADMIN_URL"),
      "DATABASE_RESTORE_ADMIN_URL"
    ),
    roleDrill: postgresUrlUsername(
      required(env.DATABASE_ROLE_DRILL_URL, "DATABASE_ROLE_DRILL_URL"),
      "DATABASE_ROLE_DRILL_URL"
    ),
    runtime: postgresUrlUsername(required(env.DATABASE_URL, "DATABASE_URL"), "DATABASE_URL")
  };

  return {
    connectionBindings,
    roleNames
  };
}

function normalizeGrantSummary(row: GrantSummaryRow | undefined) {
  if (!row) {
    throw new Error("PostgreSQL credential isolation grant summary query returned no rows.");
  }

  return {
    applicationTableCount: integer(row.applicationTableCount, "applicationTableCount"),
    backupSelectPolicyCount: integer(row.backupSelectPolicyCount, "backupSelectPolicyCount"),
    backupWriteGrantViolations: integer(
      row.backupWriteGrantViolations,
      "backupWriteGrantViolations"
    ),
    missingBackupSelectPolicyCount: integer(
      row.missingBackupSelectPolicyCount,
      "missingBackupSelectPolicyCount"
    ),
    runtimeWriteGrantCount: integer(row.runtimeWriteGrantCount, "runtimeWriteGrantCount")
  };
}

export async function buildDatabaseCredentialIsolationEvidence(
  client: DatabaseCredentialIsolationEvidenceQueryClient,
  options: BuildDatabaseCredentialIsolationEvidenceOptions
) {
  const { connectionBindings, roleNames } = buildConnectionBindings(options.env);
  const expectedBindings = {
    backup: roleNames.backup,
    migration: roleNames.migration,
    restore: roleNames.restore,
    runtime: roleNames.runtime
  };
  const managedRoleNames = Object.values(roleNames);
  const managedRolesDistinct = new Set(managedRoleNames).size === managedRoleNames.length;
  const urlBindingsMatch = Object.entries(expectedBindings).every(
    ([key, expectedRole]) => connectionBindings[key as keyof typeof expectedBindings] === expectedRole
  );
  const roleDrillIsIsolated = !managedRoleNames.includes(connectionBindings.roleDrill);
  const restoreAdminIsIsolated =
    !managedRoleNames.includes(connectionBindings.restoreAdmin) &&
    connectionBindings.restoreAdmin !== connectionBindings.roleDrill;

  const currentUserResult = await client.query<CurrentUserRow>(currentUserQuery);
  const currentUser = currentUserResult.rows[0]?.currentUser;
  const roleCatalogResult = await client.query<RoleCatalogRow>(roleCatalogQuery, [
    managedRoleNames
  ]);
  const migrationMembershipResult = await client.query<MembershipRow>(
    migrationOwnerMembershipQuery,
    [roleNames.migration, roleNames.owner]
  );
  const grantSummaryResult = await client.query<GrantSummaryRow>(grantAndPolicySummaryQuery, [
    roleNames.backup,
    roleNames.runtime
  ]);
  const roleRowByName = new Map(roleCatalogResult.rows.map((row) => [row.rolname, row]));
  const roleSummaries = {
    backup: roleSummary(roleRowByName.get(roleNames.backup), roleNames.backup),
    migration: roleSummary(roleRowByName.get(roleNames.migration), roleNames.migration),
    owner: roleSummary(roleRowByName.get(roleNames.owner), roleNames.owner),
    restore: roleSummary(roleRowByName.get(roleNames.restore), roleNames.restore),
    runtime: roleSummary(roleRowByName.get(roleNames.runtime), roleNames.runtime)
  };
  const grantSummary = normalizeGrantSummary(grantSummaryResult.rows[0]);
  const migrationHasOwnerMembership =
    migrationMembershipResult.rows[0]?.hasMembership === true;
  const managedRolesCannotBypassRls = Object.values(roleSummaries).every(
    (role) =>
      role.canBypassRls === false &&
      role.canCreateDb === false &&
      role.canCreateRole === false &&
      role.inheritsPrivileges === false &&
      role.isSuperuser === false
  );
  const assertions = [
    assertion("managed-database-urls-bind-expected-roles", urlBindingsMatch),
    assertion(
      "managed-database-roles-are-distinct",
      managedRolesDistinct && roleDrillIsIsolated && currentUser === connectionBindings.roleDrill
    ),
    assertion("managed-database-roles-cannot-bypass-rls", managedRolesCannotBypassRls),
    assertion("owner-role-is-nologin", roleSummaries.owner.canLogin === false),
    assertion("migration-role-has-owner-membership", migrationHasOwnerMembership),
    assertion("backup-role-is-select-only", grantSummary.backupWriteGrantViolations === 0),
    assertion(
      "backup-role-has-full-export-rls-policy",
      grantSummary.applicationTableCount > 0 &&
        grantSummary.backupSelectPolicyCount === grantSummary.applicationTableCount &&
        grantSummary.missingBackupSelectPolicyCount === 0
    ),
    assertion("restore-admin-credential-is-not-managed-role", restoreAdminIsIsolated),
    assertion("restore-role-is-nocreatedb", roleSummaries.restore.canCreateDb === false),
    assertion("role-drill-credential-is-not-managed-role", roleDrillIsIsolated)
  ];
  const capturedAt = options.capturedAt ?? new Date().toISOString();
  const evidence = {
    assertions,
    capturedAt,
    connectionBindings,
    environment: options.environment,
    grantSummary,
    membershipSummary: {
      migrationHasOwnerMembership
    },
    reviewedBy: required(options.reviewedBy, "reviewedBy"),
    reviewTicket: required(options.reviewTicket, "reviewTicket"),
    roleSummary: roleSummaries,
    schema: databaseCredentialIsolationEvidenceSchema
  };
  const analysis = analyzeDatabaseCredentialIsolationEvidence(evidence, {
    now: capturedAt
  });

  if (!analysis.ok) {
    const failed = analysis.results
      .filter((result) => result.status !== "passed")
      .map((result) => result.name)
      .join(", ");
    throw new Error(`Built database credential isolation evidence failed contract analysis: ${failed}`);
  }

  return evidence;
}

export async function writeDatabaseCredentialIsolationEvidence(env = process.env) {
  const outputPath = outputPathFromEnv(env);
  const pool = createPostgresPool(loadDatabaseRoleDrillConfig(env));

  try {
    const evidence = await withPostgresClient(
      (client) =>
        buildDatabaseCredentialIsolationEvidence(client, {
          env,
          environment: productionEnvironmentFromEnv(env),
          reviewedBy: required(
            env.ENTERPRISE_DB_CREDENTIAL_ISOLATION_REVIEWED_BY ?? env.GITHUB_ACTOR,
            "ENTERPRISE_DB_CREDENTIAL_ISOLATION_REVIEWED_BY"
          ),
          reviewTicket: required(
            env.ENTERPRISE_DB_CREDENTIAL_ISOLATION_REVIEW_TICKET ??
              (env.GITHUB_RUN_ID ? `github-run-${env.GITHUB_RUN_ID}` : undefined),
            "ENTERPRISE_DB_CREDENTIAL_ISOLATION_REVIEW_TICKET"
          )
        }),
      pool
    );

    await fs.mkdir(path.dirname(outputPath), { recursive: true });
    await fs.writeFile(outputPath, `${JSON.stringify(evidence, null, 2)}\n`);

    return {
      evidence,
      outputPath
    };
  } finally {
    await pool.end();
  }
}

async function main() {
  const { evidence, outputPath } = await writeDatabaseCredentialIsolationEvidence();

  console.log(
    JSON.stringify(
      {
        capturedAt: evidence.capturedAt,
        outputPath,
        schema: evidence.schema
      },
      null,
      2
    )
  );
}

const cliPath = process.argv[1] ? path.resolve(process.argv[1]) : "";

if (cliPath && fileURLToPath(import.meta.url) === cliPath) {
  main().catch((error) => {
    console.error(error.stack ?? error.message);
    process.exitCode = 1;
  });
}
