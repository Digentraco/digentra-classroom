import { describe, expect, it } from "vitest";
import {
  ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_CONTRACTS,
  ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_MIGRATION_CONTRACTS,
  evaluateForeignKeyIndexCoverage,
  evaluateForeignKeyIndexMigrationContract,
  foreignKeyIndexCoverageCatalogSql
} from "./foreignKeyIndexCoverage";

describe("foreign key index coverage", () => {
  it("accepts one concurrent child-side FK index per migration contract", () => {
    const evaluation = evaluateForeignKeyIndexMigrationContract({
      migrations: ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_MIGRATION_CONTRACTS.map(
        (contract) => ({
          downSql: `DROP INDEX CONCURRENTLY IF EXISTS ${contract.indexName};`,
          name: contract.migrationName,
          noTransaction: true,
          upSql: `
            CREATE INDEX CONCURRENTLY IF NOT EXISTS ${contract.indexName}
            ON ${contract.tableName} (tenant_id, ${contract.whereColumnName})
            WHERE ${contract.whereColumnName} IS NOT NULL;
          `
        })
      )
    });

    expect(evaluation.failures).toEqual([]);
    expect(evaluation.missingMigrationFiles).toEqual([]);
    expect(evaluation.missingIndexDefinitions).toEqual([]);
    expect(evaluation.missingDownDefinitions).toEqual([]);
    expect(evaluation.unsafeMigrationFiles).toEqual([]);
  });

  it("flags missing, unsafe, and irreversible FK index migrations", () => {
    const [firstContract, secondContract] =
      ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_MIGRATION_CONTRACTS;
    const evaluation = evaluateForeignKeyIndexMigrationContract({
      migrations: [
        {
          downSql: "",
          name: firstContract.migrationName,
          noTransaction: false,
          upSql: `CREATE INDEX ${firstContract.indexName} ON ${firstContract.tableName} (tenant_id);`
        }
      ]
    });

    expect(evaluation.failures).toEqual(
      expect.arrayContaining([
        "missing-foreign-key-index-migrations",
        "missing-foreign-key-index-definitions",
        "missing-foreign-key-index-down-definitions",
        "unsafe-foreign-key-index-migrations"
      ])
    );
    expect(evaluation.missingMigrationFiles).toContain(secondContract.migrationName);
    expect(evaluation.missingIndexDefinitions).toContain(firstContract.indexName);
    expect(evaluation.missingDownDefinitions).toContain(firstContract.indexName);
    expect(evaluation.unsafeMigrationFiles).toContain(firstContract.migrationName);
  });

  it("accepts live catalog rows when every tenant relationship FK has a covering index", () => {
    const evaluation = evaluateForeignKeyIndexCoverage({
      rows: ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_CONTRACTS.map((contract) => ({
        columnNames: [...contract.columnNames],
        constraintName: contract.constraintName,
        coveringIndexNames: [`${contract.constraintName}_covering_idx`],
        tableName: contract.tableName
      }))
    });

    expect(evaluation.failures).toEqual([]);
    expect(evaluation.checkedConstraints).toBe(
      ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_CONTRACTS.length
    );
    expect(evaluation.missingConstraints).toEqual([]);
    expect(evaluation.underIndexedForeignKeys).toEqual([]);
  });

  it("accepts PostgreSQL text-array catalog values when pg returns arrays as strings", () => {
    const [contract] = ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_CONTRACTS;
    const evaluation = evaluateForeignKeyIndexCoverage({
      requiredContracts: [contract],
      rows: [
        {
          columnNames: `{${contract.columnNames.join(",")}}`,
          constraintName: contract.constraintName,
          coveringIndexNames: "{covered_idx}",
          tableName: contract.tableName
        }
      ]
    });

    expect(evaluation.failures).toEqual([]);
    expect(evaluation.underIndexedForeignKeys).toEqual([]);
  });

  it("flags missing constraints, column drift, and uncovered FK indexes", () => {
    const [covered, columnDrift, uncovered, missing] =
      ENTERPRISE_TENANT_RELATIONSHIP_FOREIGN_KEY_INDEX_CONTRACTS;
    const evaluation = evaluateForeignKeyIndexCoverage({
      requiredContracts: [covered, columnDrift, uncovered, missing],
      rows: [
        {
          columnNames: [...covered.columnNames],
          constraintName: covered.constraintName,
          coveringIndexNames: ["covered_idx"],
          tableName: covered.tableName
        },
        {
          columnNames: ["tenant_id", "wrong_column"],
          constraintName: columnDrift.constraintName,
          coveringIndexNames: ["wrong_idx"],
          tableName: columnDrift.tableName
        },
        {
          columnNames: [...uncovered.columnNames],
          constraintName: uncovered.constraintName,
          coveringIndexNames: [],
          tableName: uncovered.tableName
        }
      ]
    });

    expect(evaluation.failures).toEqual(
      expect.arrayContaining([
        "missing-foreign-key-constraints",
        "under-indexed-foreign-keys"
      ])
    );
    expect(evaluation.missingConstraints).toEqual([missing.constraintName]);
    expect(evaluation.underIndexedForeignKeys.map((row) => row.constraintName)).toEqual([
      columnDrift.constraintName,
      uncovered.constraintName
    ]);
  });

  it("queries PostgreSQL for valid leading-prefix FK indexes", () => {
    const sql = foreignKeyIndexCoverageCatalogSql();

    expect(sql).toContain("pg_constraint");
    expect(sql).toContain("pg_index");
    expect(sql).toContain("index_info.indisvalid");
    expect(sql).toContain("index_info.indisready");
    expect(sql).toContain("index_info.indnkeyatts");
    expect(sql).toContain("string_to_array(index_info.indkey::TEXT, ' ')");
    expect(sql).toContain("con.conname = ANY($1::TEXT[])");
  });
});
