export interface TenantRelationshipForeignKeyIndexContract {
  columnNames: readonly string[];
  constraintName: string;
  tableName: string;
}

export interface ForeignKeyIndexMigrationContract extends TenantRelationshipForeignKeyIndexContract {
  indexName: string;
  migrationName: string;
  whereColumnName: string;
}

export interface ForeignKeyIndexCoverageRow {
  columnNames: string[] | string;
  constraintName: string;
  coveringIndexNames: string[] | string;
  tableName: string;
}

export interface ForeignKeyIndexCoverageEvaluation {
  checkedConstraints: number;
  failures: string[];
  missingConstraints: string[];
  underIndexedForeignKeys: ForeignKeyIndexCoverageRow[];
}

export interface ForeignKeyIndexMigrationEvaluation {
  failures: string[];
  missingDownDefinitions: string[];
  missingIndexDefinitions: string[];
  missingMigrationFiles: string[];
  unsafeMigrationFiles: string[];
}

export const ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_CONTRACTS = [
  {
    columnNames: ["tenant_id", "parent_id"],
    constraintName: "enterprise_organization_units_parent_tenant_fk",
    tableName: "enterprise_organization_units"
  },
  {
    columnNames: ["tenant_id", "organization_unit_id"],
    constraintName: "enterprise_users_organization_unit_tenant_fk",
    tableName: "enterprise_users"
  },
  {
    columnNames: ["tenant_id", "user_id"],
    constraintName: "enterprise_user_roles_user_tenant_fk",
    tableName: "enterprise_user_roles"
  },
  {
    columnNames: ["tenant_id", "granted_by_user_id"],
    constraintName: "enterprise_user_roles_granted_by_tenant_fk",
    tableName: "enterprise_user_roles"
  },
  {
    columnNames: ["tenant_id", "owner_user_id"],
    constraintName: "enterprise_resource_templates_owner_tenant_fk",
    tableName: "enterprise_resource_templates"
  },
  {
    columnNames: ["tenant_id", "created_by_user_id"],
    constraintName: "enterprise_resources_created_by_tenant_fk",
    tableName: "enterprise_resources"
  },
  {
    columnNames: ["tenant_id", "template_id"],
    constraintName: "enterprise_resources_template_tenant_fk",
    tableName: "enterprise_resources"
  },
  {
    columnNames: ["tenant_id", "created_by_user_id"],
    constraintName: "enterprise_assignments_created_by_tenant_fk",
    tableName: "enterprise_assignments"
  },
  {
    columnNames: ["tenant_id", "organization_unit_id"],
    constraintName: "enterprise_assignments_organization_unit_tenant_fk",
    tableName: "enterprise_assignments"
  },
  {
    columnNames: ["tenant_id", "resource_id"],
    constraintName: "enterprise_assignments_resource_tenant_fk",
    tableName: "enterprise_assignments"
  },
  {
    columnNames: ["tenant_id", "assignment_id"],
    constraintName: "enterprise_student_submissions_assignment_tenant_fk",
    tableName: "enterprise_student_submissions"
  },
  {
    columnNames: ["tenant_id", "student_user_id"],
    constraintName: "enterprise_student_submissions_student_tenant_fk",
    tableName: "enterprise_student_submissions"
  },
  {
    columnNames: ["tenant_id", "reviewed_by_user_id"],
    constraintName: "enterprise_student_submissions_reviewer_tenant_fk",
    tableName: "enterprise_student_submissions"
  },
  {
    columnNames: ["tenant_id", "requested_by_user_id"],
    constraintName: "enterprise_ai_generation_jobs_requested_by_tenant_fk",
    tableName: "enterprise_ai_generation_jobs"
  },
  {
    columnNames: ["tenant_id", "created_by_user_id"],
    constraintName: "enterprise_media_assets_created_by_tenant_fk",
    tableName: "enterprise_media_assets"
  },
  {
    columnNames: ["tenant_id", "generation_job_id"],
    constraintName: "enterprise_media_assets_generation_job_tenant_fk",
    tableName: "enterprise_media_assets"
  },
  {
    columnNames: ["tenant_id", "actor_user_id"],
    constraintName: "enterprise_audit_log_actor_tenant_fk",
    tableName: "enterprise_audit_log"
  },
  {
    columnNames: ["tenant_id", "actor_user_id"],
    constraintName: "enterprise_policy_decisions_actor_tenant_fk",
    tableName: "enterprise_policy_decisions"
  },
  {
    columnNames: ["tenant_id", "organization_unit_id"],
    constraintName: "enterprise_classrooms_organization_unit_tenant_fk",
    tableName: "enterprise_classrooms"
  },
  {
    columnNames: ["tenant_id", "teacher_user_id"],
    constraintName: "enterprise_classrooms_teacher_tenant_fk",
    tableName: "enterprise_classrooms"
  },
  {
    columnNames: ["tenant_id", "organization_unit_id"],
    constraintName: "enterprise_invitations_organization_unit_tenant_fk",
    tableName: "enterprise_invitations"
  },
  {
    columnNames: ["tenant_id", "invited_by_user_id"],
    constraintName: "enterprise_invitations_invited_by_tenant_fk",
    tableName: "enterprise_invitations"
  },
  {
    columnNames: ["tenant_id", "accepted_by_user_id"],
    constraintName: "enterprise_invitations_accepted_by_tenant_fk",
    tableName: "enterprise_invitations"
  },
  {
    columnNames: ["tenant_id", "reviewer_user_id"],
    constraintName: "enterprise_access_reviews_reviewer_tenant_fk",
    tableName: "enterprise_access_reviews"
  },
  {
    columnNames: ["tenant_id", "organization_unit_id"],
    constraintName: "enterprise_operational_records_organization_unit_tenant_fk",
    tableName: "enterprise_operational_records"
  },
  {
    columnNames: ["tenant_id", "generation_job_id"],
    constraintName: "enterprise_ai_budget_ledger_generation_job_tenant_fk",
    tableName: "enterprise_ai_budget_ledger"
  },
  {
    columnNames: ["tenant_id", "actor_user_id"],
    constraintName: "enterprise_api_idempotency_keys_actor_tenant_fk",
    tableName: "enterprise_api_idempotency_keys"
  },
  {
    columnNames: ["tenant_id", "user_id"],
    constraintName: "enterprise_sessions_user_tenant_fk",
    tableName: "enterprise_sessions"
  },
  {
    columnNames: ["tenant_id", "rotated_from_credential_id"],
    constraintName: "enterprise_ai_provider_credentials_rotated_from_tenant_fk",
    tableName: "enterprise_ai_provider_credentials"
  }
] as const satisfies readonly TenantRelationshipForeignKeyIndexContract[];

export const ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_MIGRATION_CONTRACTS = [
  foreignKeyIndexMigrationContract("060_fk_index_users_org_unit.sql", "enterprise_users_org_unit_fk_idx", "enterprise_users", "enterprise_users_organization_unit_tenant_fk", "organization_unit_id"),
  foreignKeyIndexMigrationContract("061_fk_index_user_roles_granted_by.sql", "enterprise_user_roles_granted_by_fk_idx", "enterprise_user_roles", "enterprise_user_roles_granted_by_tenant_fk", "granted_by_user_id"),
  foreignKeyIndexMigrationContract("062_fk_index_resource_templates_owner.sql", "enterprise_resource_templates_owner_fk_idx", "enterprise_resource_templates", "enterprise_resource_templates_owner_tenant_fk", "owner_user_id"),
  foreignKeyIndexMigrationContract("063_fk_index_resources_created_by.sql", "enterprise_resources_created_by_fk_idx", "enterprise_resources", "enterprise_resources_created_by_tenant_fk", "created_by_user_id"),
  foreignKeyIndexMigrationContract("064_fk_index_resources_template.sql", "enterprise_resources_template_fk_idx", "enterprise_resources", "enterprise_resources_template_tenant_fk", "template_id"),
  foreignKeyIndexMigrationContract("065_fk_index_assignments_created_by.sql", "enterprise_assignments_created_by_fk_idx", "enterprise_assignments", "enterprise_assignments_created_by_tenant_fk", "created_by_user_id"),
  foreignKeyIndexMigrationContract("066_fk_index_assignments_org_unit.sql", "enterprise_assignments_org_unit_fk_idx", "enterprise_assignments", "enterprise_assignments_organization_unit_tenant_fk", "organization_unit_id"),
  foreignKeyIndexMigrationContract("067_fk_index_assignments_resource.sql", "enterprise_assignments_resource_fk_idx", "enterprise_assignments", "enterprise_assignments_resource_tenant_fk", "resource_id"),
  foreignKeyIndexMigrationContract("068_fk_index_submissions_student.sql", "enterprise_submissions_student_fk_idx", "enterprise_student_submissions", "enterprise_student_submissions_student_tenant_fk", "student_user_id"),
  foreignKeyIndexMigrationContract("069_fk_index_submissions_reviewer.sql", "enterprise_submissions_reviewer_fk_idx", "enterprise_student_submissions", "enterprise_student_submissions_reviewer_tenant_fk", "reviewed_by_user_id"),
  foreignKeyIndexMigrationContract("070_fk_index_ai_jobs_requested_by.sql", "enterprise_ai_jobs_requested_by_fk_idx", "enterprise_ai_generation_jobs", "enterprise_ai_generation_jobs_requested_by_tenant_fk", "requested_by_user_id"),
  foreignKeyIndexMigrationContract("071_fk_index_media_assets_created_by.sql", "enterprise_media_assets_created_by_fk_idx", "enterprise_media_assets", "enterprise_media_assets_created_by_tenant_fk", "created_by_user_id"),
  foreignKeyIndexMigrationContract("072_fk_index_media_assets_generation_job.sql", "enterprise_media_assets_generation_job_fk_idx", "enterprise_media_assets", "enterprise_media_assets_generation_job_tenant_fk", "generation_job_id"),
  foreignKeyIndexMigrationContract("073_fk_index_audit_log_actor.sql", "enterprise_audit_log_actor_fk_idx", "enterprise_audit_log", "enterprise_audit_log_actor_tenant_fk", "actor_user_id"),
  foreignKeyIndexMigrationContract("074_fk_index_policy_decisions_actor.sql", "enterprise_policy_decisions_actor_fk_idx", "enterprise_policy_decisions", "enterprise_policy_decisions_actor_tenant_fk", "actor_user_id"),
  foreignKeyIndexMigrationContract("075_fk_index_classrooms_org_unit.sql", "enterprise_classrooms_org_unit_fk_idx", "enterprise_classrooms", "enterprise_classrooms_organization_unit_tenant_fk", "organization_unit_id"),
  foreignKeyIndexMigrationContract("076_fk_index_invitations_org_unit.sql", "enterprise_invitations_org_unit_fk_idx", "enterprise_invitations", "enterprise_invitations_organization_unit_tenant_fk", "organization_unit_id"),
  foreignKeyIndexMigrationContract("077_fk_index_invitations_invited_by.sql", "enterprise_invitations_invited_by_fk_idx", "enterprise_invitations", "enterprise_invitations_invited_by_tenant_fk", "invited_by_user_id"),
  foreignKeyIndexMigrationContract("078_fk_index_invitations_accepted_by.sql", "enterprise_invitations_accepted_by_fk_idx", "enterprise_invitations", "enterprise_invitations_accepted_by_tenant_fk", "accepted_by_user_id"),
  foreignKeyIndexMigrationContract("079_fk_index_access_reviews_reviewer.sql", "enterprise_access_reviews_reviewer_fk_idx", "enterprise_access_reviews", "enterprise_access_reviews_reviewer_tenant_fk", "reviewer_user_id"),
  foreignKeyIndexMigrationContract("080_fk_index_operational_records_org_unit.sql", "enterprise_operational_records_org_unit_fk_idx", "enterprise_operational_records", "enterprise_operational_records_organization_unit_tenant_fk", "organization_unit_id"),
  foreignKeyIndexMigrationContract("081_fk_index_ai_budget_generation_job.sql", "enterprise_ai_budget_ledger_generation_job_fk_idx", "enterprise_ai_budget_ledger", "enterprise_ai_budget_ledger_generation_job_tenant_fk", "generation_job_id"),
  foreignKeyIndexMigrationContract("082_fk_index_api_idempotency_actor.sql", "enterprise_api_idempotency_actor_fk_idx", "enterprise_api_idempotency_keys", "enterprise_api_idempotency_keys_actor_tenant_fk", "actor_user_id"),
  foreignKeyIndexMigrationContract("083_fk_index_ai_credentials_rotated_from.sql", "enterprise_ai_credentials_rotated_from_fk_idx", "enterprise_ai_provider_credentials", "enterprise_ai_provider_credentials_rotated_from_tenant_fk", "rotated_from_credential_id")
] as const satisfies readonly ForeignKeyIndexMigrationContract[];

function foreignKeyIndexMigrationContract(
  migrationName: string,
  indexName: string,
  tableName: string,
  constraintName: string,
  whereColumnName: string
): ForeignKeyIndexMigrationContract {
  return {
    columnNames: ["tenant_id", whereColumnName],
    constraintName,
    indexName,
    migrationName,
    tableName,
    whereColumnName
  };
}

export function evaluateForeignKeyIndexMigrationContract(input: {
  migrations: readonly {
    downSql: string;
    name: string;
    noTransaction: boolean;
    upSql: string;
  }[];
}): ForeignKeyIndexMigrationEvaluation {
  const migrationsByName = new Map(input.migrations.map((migration) => [
    migration.name,
    migration
  ]));
  const missingMigrationFiles: string[] = [];
  const missingIndexDefinitions: string[] = [];
  const missingDownDefinitions: string[] = [];
  const unsafeMigrationFiles: string[] = [];

  for (const contract of ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_MIGRATION_CONTRACTS) {
    const migration = migrationsByName.get(contract.migrationName);

    if (!migration) {
      missingMigrationFiles.push(contract.migrationName);
      continue;
    }

    if (!migration.noTransaction) {
      unsafeMigrationFiles.push(contract.migrationName);
    }

    if (!migrationContainsIndexDefinition(migration.upSql, contract)) {
      missingIndexDefinitions.push(contract.indexName);
    }

    if (!migration.downSql.includes(`DROP INDEX CONCURRENTLY IF EXISTS ${contract.indexName}`)) {
      missingDownDefinitions.push(contract.indexName);
    }
  }

  return {
    failures: [
      missingMigrationFiles.length ? "missing-foreign-key-index-migrations" : undefined,
      missingIndexDefinitions.length ? "missing-foreign-key-index-definitions" : undefined,
      missingDownDefinitions.length ? "missing-foreign-key-index-down-definitions" : undefined,
      unsafeMigrationFiles.length ? "unsafe-foreign-key-index-migrations" : undefined
    ].filter((failure): failure is string => Boolean(failure)),
    missingDownDefinitions,
    missingIndexDefinitions,
    missingMigrationFiles,
    unsafeMigrationFiles
  };
}

export function evaluateForeignKeyIndexCoverage(input: {
  rows: readonly ForeignKeyIndexCoverageRow[];
  requiredContracts?: readonly TenantRelationshipForeignKeyIndexContract[];
}): ForeignKeyIndexCoverageEvaluation {
  const requiredContracts =
    input.requiredContracts ?? ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_CONTRACTS;
  const rowsByConstraint = new Map(input.rows.map((row) => [row.constraintName, row]));
  const missingConstraints = requiredContracts
    .map((contract) => contract.constraintName)
    .filter((constraintName) => !rowsByConstraint.has(constraintName));
  const underIndexedForeignKeys = requiredContracts.flatMap((contract) => {
    const row = rowsByConstraint.get(contract.constraintName);

    if (!row) {
      return [];
    }

    const columnNames = normalizePostgresTextArray(row.columnNames);
    const coveringIndexNames = normalizePostgresTextArray(row.coveringIndexNames);
    const columnNamesMatch = arraysEqual(columnNames, [...contract.columnNames]);

    return columnNamesMatch && coveringIndexNames.length > 0
      ? []
      : [{
          ...row,
          columnNames,
          coveringIndexNames
        }];
  });

  return {
    checkedConstraints: requiredContracts.length,
    failures: [
      missingConstraints.length ? "missing-foreign-key-constraints" : undefined,
      underIndexedForeignKeys.length ? "under-indexed-foreign-keys" : undefined
    ].filter((failure): failure is string => Boolean(failure)),
    missingConstraints,
    underIndexedForeignKeys
  };
}

export function foreignKeyIndexCoverageCatalogSql(): string {
  return `
    WITH foreign_keys AS (
      SELECT
        con.oid AS constraint_oid,
        con.conname AS constraint_name,
        child.oid AS table_oid,
        child.relname AS table_name,
        ARRAY_AGG(att.attname ORDER BY key.ordinality) AS column_names,
        ARRAY_AGG(key.attnum::SMALLINT ORDER BY key.ordinality) AS column_attnums
      FROM pg_constraint con
      JOIN pg_class child ON child.oid = con.conrelid
      JOIN pg_namespace nsp ON nsp.oid = child.relnamespace
      JOIN UNNEST(con.conkey) WITH ORDINALITY AS key(attnum, ordinality) ON TRUE
      JOIN pg_attribute att ON att.attrelid = child.oid AND att.attnum = key.attnum
      WHERE nsp.nspname = 'public'
        AND con.contype = 'f'
        AND con.conname = ANY($1::TEXT[])
      GROUP BY con.oid, con.conname, child.oid, child.relname
    )
    SELECT
      fk.constraint_name AS "constraintName",
      fk.table_name AS "tableName",
      fk.column_names AS "columnNames",
      COALESCE(
        ARRAY_AGG(index_class.relname ORDER BY index_class.relname)
          FILTER (WHERE index_class.relname IS NOT NULL),
        ARRAY[]::TEXT[]
      ) AS "coveringIndexNames"
    FROM foreign_keys fk
    LEFT JOIN pg_index index_info
      ON index_info.indrelid = fk.table_oid
      AND index_info.indisvalid
      AND index_info.indisready
      AND index_info.indnkeyatts >= ARRAY_LENGTH(fk.column_attnums, 1)
      AND (
        string_to_array(index_info.indkey::TEXT, ' ')::SMALLINT[]
      )[1:ARRAY_LENGTH(fk.column_attnums, 1)] = fk.column_attnums
    LEFT JOIN pg_class index_class ON index_class.oid = index_info.indexrelid
    GROUP BY fk.constraint_name, fk.table_name, fk.column_names
    ORDER BY fk.table_name, fk.constraint_name
  `;
}

function migrationContainsIndexDefinition(
  sql: string,
  contract: ForeignKeyIndexMigrationContract
): boolean {
  const normalized = normalizeSql(sql);

  return normalized.includes(`create index concurrently if not exists ${contract.indexName}`) &&
    normalized.includes(`on ${contract.tableName} (tenant_id, ${contract.whereColumnName})`) &&
    normalized.includes(`where ${contract.whereColumnName} is not null`);
}

function normalizeSql(sql: string): string {
  return sql.replace(/\s+/g, " ").trim().toLowerCase();
}

function normalizePostgresTextArray(value: string[] | string): string[] {
  if (Array.isArray(value)) {
    return [...value];
  }

  const trimmed = value.trim();

  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) {
    return trimmed ? [trimmed] : [];
  }

  const body = trimmed.slice(1, -1);

  if (!body) {
    return [];
  }

  return body.split(",").map((item) => item.trim().replace(/^"|"$/g, ""));
}

function arraysEqual(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((item, index) => item === right[index]);
}
