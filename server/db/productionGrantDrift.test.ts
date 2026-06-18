import { describe, expect, it } from "vitest";
import {
  evaluateProductionGrantDrift,
  type ProductionBackupPolicyRow,
  type ProductionGrantDriftInput,
  type ProductionRoleCatalogRow,
  type ProductionRoleNames,
  type ProductionTableGrantRow
} from "./productionGrantDrift";

const roleNames: ProductionRoleNames = {
  backup: "digentra_backup",
  migration: "digentra_migrator",
  owner: "digentra_owner",
  restore: "digentra_restore",
  runtime: "digentra_app"
};

function role(
  rolname: string,
  overrides: Partial<ProductionRoleCatalogRow> = {}
): ProductionRoleCatalogRow {
  return {
    rolbypassrls: false,
    rolcanlogin: rolname !== roleNames.owner,
    rolcreatedb: rolname === roleNames.restore,
    rolcreaterole: false,
    rolinherit: false,
    rolname,
    rolsuper: false,
    ...overrides
  };
}

function tableGrant(
  roleName: string,
  overrides: Partial<ProductionTableGrantRow> = {}
): ProductionTableGrantRow {
  return {
    canDelete: roleName === roleNames.runtime,
    canInsert: roleName === roleNames.runtime,
    canSelect: true,
    canUpdate: roleName === roleNames.runtime,
    roleName,
    tableName: "enterprise_users",
    ...overrides
  };
}

function backupPolicy(
  overrides: Partial<ProductionBackupPolicyRow> = {}
): ProductionBackupPolicyRow {
  return {
    hasBackupSelectPolicy: true,
    tableName: "enterprise_users",
    ...overrides
  };
}

function validInput(): ProductionGrantDriftInput {
  return {
    backupPolicies: [backupPolicy()],
    memberships: [
      {
        hasMembership: true,
        memberRole: roleNames.migration,
        roleName: roleNames.owner
      }
    ],
    objectOwners: [
      {
        objectName: "enterprise_users",
        objectType: "table",
        ownerName: roleNames.owner
      },
      {
        objectName: "digentra_current_tenant_id()",
        objectType: "function",
        ownerName: roleNames.owner
      }
    ],
    roleNames,
    roles: [
      role(roleNames.runtime),
      role(roleNames.migration),
      role(roleNames.owner),
      role(roleNames.backup),
      role(roleNames.restore)
    ],
    scopePrivileges: [
      {
        canConnectDatabase: true,
        canCreateDatabase: false,
        canCreateSchema: false,
        canUseSchema: true,
        roleName: roleNames.runtime
      },
      {
        canConnectDatabase: true,
        canCreateDatabase: false,
        canCreateSchema: false,
        canUseSchema: true,
        roleName: roleNames.migration
      },
      {
        canConnectDatabase: false,
        canCreateDatabase: true,
        canCreateSchema: true,
        canUseSchema: false,
        roleName: roleNames.owner
      },
      {
        canConnectDatabase: true,
        canCreateDatabase: false,
        canCreateSchema: false,
        canUseSchema: true,
        roleName: roleNames.backup
      },
      {
        canConnectDatabase: true,
        canCreateDatabase: false,
        canCreateSchema: false,
        canUseSchema: false,
        roleName: roleNames.restore
      }
    ],
    tableGrants: [
      tableGrant(roleNames.runtime),
      tableGrant(roleNames.backup)
    ]
  };
}

describe("production PostgreSQL grant drift evaluation", () => {
  it("accepts the expected production owner, runtime, migration, backup, and restore contract", () => {
    const report = evaluateProductionGrantDrift(validInput());

    expect(report.failures).toEqual([]);
    expect(report.missingRoles).toEqual([]);
    expect(report.objectOwnerDrift).toEqual([]);
    expect(report.tableGrantDrift).toEqual([]);
    expect(report.backupPolicyDrift).toEqual([]);
  });

  it("flags unsafe role attributes, owner drift, missing membership, and table grant drift", () => {
    const input = validInput();
    input.roles = input.roles.map((item) =>
      item.rolname === roleNames.runtime
        ? role(roleNames.runtime, { rolbypassrls: true, rolsuper: true })
        : item
    );
    input.memberships = [
      {
        hasMembership: false,
        memberRole: roleNames.migration,
        roleName: roleNames.owner
      }
    ];
    input.objectOwners = [
      {
        objectName: "enterprise_users",
        objectType: "table",
        ownerName: roleNames.runtime
      }
    ];
    input.scopePrivileges = input.scopePrivileges.map((privilege) =>
      privilege.roleName === roleNames.backup
        ? { ...privilege, canCreateSchema: true }
        : privilege
    );
    input.tableGrants = [
      tableGrant(roleNames.runtime, { canDelete: false, canUpdate: false }),
      tableGrant(roleNames.backup, { canInsert: true, canUpdate: true })
    ];
    input.backupPolicies = [backupPolicy({ hasBackupSelectPolicy: false })];

    const report = evaluateProductionGrantDrift(input);

    expect(report.failures).toEqual(
      expect.arrayContaining([
        "unsafe-role-attributes",
        "missing-role-memberships",
        "object-owner-drift",
        "scope-privilege-drift",
        "table-grant-drift",
        "backup-rls-policy-drift"
      ])
    );
    expect(report.unsafeRoleAttributes).toEqual([
      {
        failures: expect.arrayContaining(["rolbypassrls", "rolsuper"]),
        roleName: roleNames.runtime
      }
    ]);
    expect(report.missingMemberships).toEqual(["digentra_migrator->digentra_owner"]);
    expect(report.objectOwnerDrift[0]).toMatchObject({
      objectName: "enterprise_users",
      ownerName: roleNames.runtime
    });
    expect(report.scopePrivilegeDrift).toEqual([
      {
        missing: [],
        roleName: roleNames.backup,
        unexpected: ["CREATE"]
      }
    ]);
    expect(report.tableGrantDrift).toEqual(
      expect.arrayContaining([
        {
          missing: expect.arrayContaining(["UPDATE", "DELETE"]),
          roleName: roleNames.runtime,
          tableName: "enterprise_users",
          unexpected: []
        },
        {
          missing: [],
          roleName: roleNames.backup,
          tableName: "enterprise_users",
          unexpected: expect.arrayContaining(["INSERT", "UPDATE"])
        }
      ])
    );
    expect(report.backupPolicyDrift).toEqual(["enterprise_users"]);
  });

  it("reports missing production roles before evaluating deeper grant drift", () => {
    const input = validInput();
    input.roles = input.roles.filter((item) => item.rolname !== roleNames.backup);
    input.memberships = [];
    input.objectOwners = [];
    input.scopePrivileges = [];
    input.tableGrants = [];
    input.backupPolicies = [];

    const report = evaluateProductionGrantDrift(input);

    expect(report.failures).toEqual(expect.arrayContaining(["missing-production-roles"]));
    expect(report.missingRoles).toEqual(["digentra_backup"]);
  });
});
