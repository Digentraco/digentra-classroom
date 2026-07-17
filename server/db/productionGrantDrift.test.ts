import { describe, expect, it } from "vitest";
import {
  evaluateProductionGrantDrift,
  type ProductionBackupPolicyRow,
  type ProductionDefaultPrivilegeRow,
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
    rolcreatedb: false,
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
    canDelete: false,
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

function defaultPrivilege(
  overrides: Partial<ProductionDefaultPrivilegeRow> = {}
): ProductionDefaultPrivilegeRow {
  return {
    granteeRole: roleNames.runtime,
    grantorRole: roleNames.owner,
    objectType: "r",
    privilegeType: "INSERT",
    ...overrides
  };
}

function validInput(): ProductionGrantDriftInput {
  return {
    backupPolicies: [backupPolicy()],
    defaultPrivileges: [],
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
        canConnectDatabase: false,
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
    expect(report.defaultPrivilegeDrift).toEqual([]);
  });

  it("requires only the existing role-write capabilities plus UPDATE for runtime row locks", () => {
    const input = validInput();
    input.tableGrants = [
      tableGrant(roleNames.runtime, {
        canDelete: true,
        canInsert: true,
        canSelect: true,
        canUpdate: true,
        tableName: "enterprise_user_roles"
      }),
      tableGrant(roleNames.backup, {
        tableName: "enterprise_user_roles"
      })
    ];

    expect(evaluateProductionGrantDrift(input).tableGrantDrift).toEqual([]);

    input.tableGrants = input.tableGrants.map((grant) =>
      grant.roleName === roleNames.runtime ? { ...grant, canUpdate: false } : grant
    );
    expect(evaluateProductionGrantDrift(input).tableGrantDrift).toEqual([
      {
        missing: ["UPDATE"],
        roleName: roleNames.runtime,
        tableName: "enterprise_user_roles",
        unexpected: []
      }
    ]);
  });

  it("flags unsafe role attributes, owner drift, missing membership, table grant drift, and default privilege drift", () => {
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
        : privilege.roleName === roleNames.restore
          ? { ...privilege, canConnectDatabase: true, canCreateDatabase: true }
        : privilege
    );
    input.tableGrants = [
      tableGrant(roleNames.runtime, { canDelete: true, canUpdate: false }),
      tableGrant(roleNames.runtime, {
        canDelete: true,
        canInsert: true,
        canSelect: true,
        canUpdate: true,
        tableName: "enterprise_audit_log"
      }),
      tableGrant(roleNames.backup, { canInsert: true, canUpdate: true })
    ];
    input.backupPolicies = [backupPolicy({ hasBackupSelectPolicy: false })];
    input.defaultPrivileges = [defaultPrivilege()];

    const report = evaluateProductionGrantDrift(input);

    expect(report.failures).toEqual(
      expect.arrayContaining([
        "unsafe-role-attributes",
        "missing-role-memberships",
        "object-owner-drift",
        "scope-privilege-drift",
        "table-grant-drift",
        "backup-rls-policy-drift",
        "default-privilege-drift"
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
      },
      {
        missing: [],
        roleName: roleNames.restore,
        unexpected: ["CONNECT", "CREATE_DATABASE"]
      }
    ]);
    expect(report.tableGrantDrift).toEqual(
      expect.arrayContaining([
        {
          missing: expect.arrayContaining(["UPDATE"]),
          roleName: roleNames.runtime,
          tableName: "enterprise_users",
          unexpected: expect.arrayContaining(["DELETE"])
        },
        {
          missing: [],
          roleName: roleNames.runtime,
          tableName: "enterprise_audit_log",
          unexpected: expect.arrayContaining(["UPDATE", "DELETE"])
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
    expect(report.defaultPrivilegeDrift).toEqual([defaultPrivilege()]);
  });

  it("reports missing production roles before evaluating deeper grant drift", () => {
    const input = validInput();
    input.roles = input.roles.filter((item) => item.rolname !== roleNames.backup);
    input.memberships = [];
    input.objectOwners = [];
    input.scopePrivileges = [];
    input.tableGrants = [];
    input.backupPolicies = [];
    input.defaultPrivileges = [];

    const report = evaluateProductionGrantDrift(input);

    expect(report.failures).toEqual(expect.arrayContaining(["missing-production-roles"]));
    expect(report.missingRoles).toEqual(["digentra_backup"]);
  });

  it("treats disposable digentra role drill tables as full runtime DML fixtures", () => {
    const input = validInput();
    input.objectOwners = [
      {
        objectName: "digentra_role_drill_objects",
        objectType: "table",
        ownerName: roleNames.owner
      }
    ];
    input.tableGrants = [
      tableGrant(roleNames.runtime, {
        canDelete: true,
        canInsert: true,
        canSelect: true,
        canUpdate: true,
        tableName: "digentra_role_drill_objects"
      }),
      tableGrant(roleNames.backup, {
        canDelete: false,
        canInsert: false,
        canSelect: true,
        canUpdate: false,
        tableName: "digentra_role_drill_objects"
      })
    ];

    const report = evaluateProductionGrantDrift(input);

    expect(report.failures).toEqual([]);
    expect(report.tableGrantDrift).toEqual([]);
  });

  it("accepts intentional runtime access for encrypted IdP webhook secret authority rows", () => {
    const input = validInput();
    input.backupPolicies = [
      backupPolicy({
        tableName: "enterprise_idp_directory_webhook_secrets"
      })
    ];
    input.tableGrants = [
      tableGrant(roleNames.runtime, {
        canDelete: false,
        canInsert: true,
        canSelect: true,
        canUpdate: true,
        tableName: "enterprise_idp_directory_webhook_secrets"
      }),
      tableGrant(roleNames.backup, {
        canDelete: false,
        canInsert: false,
        canSelect: true,
        canUpdate: false,
        tableName: "enterprise_idp_directory_webhook_secrets"
      })
    ];

    const report = evaluateProductionGrantDrift(input);

    expect(report.failures).toEqual([]);
    expect(report.tableGrantDrift).toEqual([]);
    expect(report.backupPolicyDrift).toEqual([]);
  });
});
