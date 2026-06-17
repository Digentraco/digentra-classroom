import { describe, expect, it } from "vitest";
import {
  assertNoDirtyMigrations,
  dirtyMigrationNames,
  type AppliedMigration
} from "./migrate";

function appliedMigration(input: Partial<AppliedMigration> = {}): AppliedMigration {
  return {
    checksum: input.checksum ?? "checksum",
    dirty: input.dirty ?? false,
    name: input.name ?? "001_enterprise_foundation.sql"
  };
}

describe("enterprise migration runner safety", () => {
  it("identifies dirty migration history entries before applying more migrations", () => {
    const applied = [
      appliedMigration({ name: "001_enterprise_foundation.sql" }),
      appliedMigration({ dirty: true, name: "008_compliance_policy_lifecycle_indexes.sql" }),
      appliedMigration({ dirty: true, name: "009_compliance_policy_payload_gin.sql" })
    ];

    expect(dirtyMigrationNames(applied)).toEqual([
      "008_compliance_policy_lifecycle_indexes.sql",
      "009_compliance_policy_payload_gin.sql"
    ]);
  });

  it("fails closed when a prior migration is marked dirty", () => {
    const applied = new Map([
      [
        "008_compliance_policy_lifecycle_indexes.sql",
        appliedMigration({ dirty: true, name: "008_compliance_policy_lifecycle_indexes.sql" })
      ]
    ]);

    expect(() => assertNoDirtyMigrations(applied)).toThrow(
      "Database migration history is dirty for 008_compliance_policy_lifecycle_indexes.sql"
    );
  });
});
