export interface ProductionRoleNames {
  backup: string;
  migration: string;
  owner: string;
  restore: string;
  runtime: string;
}

export interface ProductionRoleCatalogRow {
  rolbypassrls: boolean;
  rolcanlogin: boolean;
  rolcreatedb: boolean;
  rolcreaterole: boolean;
  rolinherit: boolean;
  rolname: string;
  rolsuper: boolean;
}

export interface ProductionRoleMembershipRow {
  hasMembership: boolean;
  memberRole: string;
  roleName: string;
}

export interface ProductionObjectOwnerRow {
  objectName: string;
  objectType: string;
  ownerName: string;
}

export interface ProductionRoleScopePrivilegeRow {
  canConnectDatabase: boolean;
  canCreateDatabase: boolean;
  canCreateSchema: boolean;
  canUseSchema: boolean;
  roleName: string;
}

export interface ProductionTableGrantRow {
  canDelete: boolean;
  canInsert: boolean;
  canSelect: boolean;
  canUpdate: boolean;
  roleName: string;
  tableName: string;
}

export interface ProductionBackupPolicyRow {
  hasBackupSelectPolicy: boolean;
  tableName: string;
}

export interface ProductionDefaultPrivilegeRow {
  granteeRole: string;
  grantorRole: string;
  objectType: string;
  privilegeType: string;
}

export interface ProductionGrantDriftInput {
  backupPolicies: ProductionBackupPolicyRow[];
  defaultPrivileges: ProductionDefaultPrivilegeRow[];
  memberships: ProductionRoleMembershipRow[];
  objectOwners: ProductionObjectOwnerRow[];
  roleNames: ProductionRoleNames;
  roles: ProductionRoleCatalogRow[];
  scopePrivileges: ProductionRoleScopePrivilegeRow[];
  tableGrants: ProductionTableGrantRow[];
}

export interface ProductionGrantDriftReport {
  backupPolicyDrift: string[];
  defaultPrivilegeDrift: ProductionDefaultPrivilegeRow[];
  failures: string[];
  missingMemberships: string[];
  missingRoles: string[];
  objectOwnerDrift: ProductionObjectOwnerRow[];
  scopePrivilegeDrift: {
    missing: string[];
    roleName: string;
    unexpected: string[];
  }[];
  tableGrantDrift: {
    missing: string[];
    roleName: string;
    tableName: string;
    unexpected: string[];
  }[];
  unsafeRoleAttributes: {
    failures: string[];
    roleName: string;
  }[];
}

type RoleKey = keyof ProductionRoleNames;

const roleExpectations: Record<
  RoleKey,
  Omit<ProductionRoleCatalogRow, "rolname">
> = {
  backup: {
    rolbypassrls: false,
    rolcanlogin: true,
    rolcreatedb: false,
    rolcreaterole: false,
    rolinherit: false,
    rolsuper: false
  },
  migration: {
    rolbypassrls: false,
    rolcanlogin: true,
    rolcreatedb: false,
    rolcreaterole: false,
    rolinherit: false,
    rolsuper: false
  },
  owner: {
    rolbypassrls: false,
    rolcanlogin: false,
    rolcreatedb: false,
    rolcreaterole: false,
    rolinherit: false,
    rolsuper: false
  },
  restore: {
    rolbypassrls: false,
    rolcanlogin: true,
    rolcreatedb: false,
    rolcreaterole: false,
    rolinherit: false,
    rolsuper: false
  },
  runtime: {
    rolbypassrls: false,
    rolcanlogin: true,
    rolcreatedb: false,
    rolcreaterole: false,
    rolinherit: false,
    rolsuper: false
  }
};

const dmlPrivileges = ["SELECT", "INSERT", "UPDATE", "DELETE"] as const;

type TablePrivilege = (typeof dmlPrivileges)[number];

const runtimeTablePrivilegeMatrix: Record<string, readonly TablePrivilege[]> = {
  enterprise_access_reviews: ["SELECT", "INSERT", "UPDATE"],
  enterprise_ai_budget_ledger: ["SELECT", "INSERT", "UPDATE"],
  enterprise_ai_generation_jobs: ["SELECT", "INSERT", "UPDATE"],
  enterprise_ai_model_configs: ["SELECT", "INSERT", "UPDATE"],
  enterprise_ai_provider_credentials: ["SELECT", "INSERT", "UPDATE"],
  enterprise_ai_providers: ["SELECT", "INSERT", "UPDATE"],
  enterprise_api_idempotency_keys: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  enterprise_assignments: ["SELECT", "INSERT", "UPDATE"],
  enterprise_audit_log: ["SELECT", "INSERT"],
  enterprise_classrooms: ["SELECT", "INSERT", "UPDATE"],
  enterprise_idp_directory_webhook_secrets: ["SELECT", "INSERT", "UPDATE"],
  enterprise_integrations: ["SELECT", "INSERT", "UPDATE"],
  enterprise_invitations: ["SELECT", "INSERT", "UPDATE"],
  enterprise_media_assets: ["SELECT", "INSERT", "UPDATE"],
  enterprise_operational_records: ["SELECT", "INSERT", "UPDATE"],
  enterprise_organization_units: ["SELECT", "INSERT", "UPDATE"],
  enterprise_outbox_events: ["SELECT", "INSERT", "UPDATE"],
  enterprise_policy_decisions: ["SELECT", "INSERT", "UPDATE"],
  enterprise_rate_limit_counters: ["SELECT", "INSERT", "UPDATE"],
  enterprise_resource_templates: ["SELECT", "INSERT", "UPDATE"],
  enterprise_resources: ["SELECT", "INSERT", "UPDATE"],
  enterprise_schema_migrations: ["SELECT"],
  enterprise_sessions: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  enterprise_student_submissions: ["SELECT", "INSERT", "UPDATE"],
  enterprise_tenants: ["SELECT", "INSERT", "UPDATE"],
  enterprise_user_roles: ["SELECT", "INSERT", "UPDATE", "DELETE"],
  enterprise_users: ["SELECT", "INSERT", "UPDATE"],
  enterprise_webhook_events: ["SELECT", "INSERT", "UPDATE"]
};

function runtimeTablePrivileges(tableName: string): readonly TablePrivilege[] {
  if (
    tableName.startsWith("enterprise_role_drill_") ||
    tableName.startsWith("digentra_role_drill_")
  ) {
    return dmlPrivileges;
  }

  return runtimeTablePrivilegeMatrix[tableName] ?? [];
}

function expectedRoles(roleNames: ProductionRoleNames): {
  key: RoleKey;
  roleName: string;
}[] {
  return (Object.keys(roleNames) as RoleKey[]).map((key) => ({
    key,
    roleName: roleNames[key]
  }));
}

function roleAttributeFailures(
  role: ProductionRoleCatalogRow,
  expectation: Omit<ProductionRoleCatalogRow, "rolname">
): string[] {
  return (Object.keys(expectation) as (keyof typeof expectation)[]).filter(
    (key) => role[key] !== expectation[key]
  );
}

function missingScopePrivileges(
  roleName: string,
  scopePrivileges: Map<string, ProductionRoleScopePrivilegeRow>,
  required: string[]
): string[] {
  const privileges = scopePrivileges.get(roleName);

  if (!privileges) {
    return required;
  }

  return required.filter((privilege) => {
    if (privilege === "CONNECT") {
      return !privileges.canConnectDatabase;
    }

    if (privilege === "CREATE_DATABASE") {
      return !privileges.canCreateDatabase;
    }

    if (privilege === "USAGE") {
      return !privileges.canUseSchema;
    }

    if (privilege === "CREATE") {
      return !privileges.canCreateSchema;
    }

    return false;
  });
}

function unexpectedScopePrivileges(
  roleName: string,
  scopePrivileges: Map<string, ProductionRoleScopePrivilegeRow>,
  forbidden: string[]
): string[] {
  const privileges = scopePrivileges.get(roleName);

  if (!privileges) {
    return [];
  }

  return forbidden.filter((privilege) => {
    if (privilege === "CONNECT") {
      return privileges.canConnectDatabase;
    }

    if (privilege === "CREATE_DATABASE") {
      return privileges.canCreateDatabase;
    }

    if (privilege === "USAGE") {
      return privileges.canUseSchema;
    }

    if (privilege === "CREATE") {
      return privileges.canCreateSchema;
    }

    return false;
  });
}

function tableGrantDriftFor(
  roleName: string,
  tableGrant: ProductionTableGrantRow,
  required: string[],
  forbidden: string[]
): {
  missing: string[];
  roleName: string;
  tableName: string;
  unexpected: string[];
} | undefined {
  const hasPrivilege = (privilege: string): boolean => {
    if (privilege === "SELECT") {
      return tableGrant.canSelect;
    }

    if (privilege === "INSERT") {
      return tableGrant.canInsert;
    }

    if (privilege === "UPDATE") {
      return tableGrant.canUpdate;
    }

    if (privilege === "DELETE") {
      return tableGrant.canDelete;
    }

    return false;
  };
  const missing = required.filter((privilege) => !hasPrivilege(privilege));
  const unexpected = forbidden.filter((privilege) => hasPrivilege(privilege));

  if (!missing.length && !unexpected.length) {
    return undefined;
  }

  return {
    missing,
    roleName,
    tableName: tableGrant.tableName,
    unexpected
  };
}

export function evaluateProductionGrantDrift(
  input: ProductionGrantDriftInput
): ProductionGrantDriftReport {
  const rolesByName = new Map(input.roles.map((role) => [role.rolname, role]));
  const missingRoles = expectedRoles(input.roleNames)
    .filter(({ roleName }) => !rolesByName.has(roleName))
    .map(({ roleName }) => roleName);

  if (missingRoles.length) {
    return {
      backupPolicyDrift: [],
      defaultPrivilegeDrift: [],
      failures: ["missing-production-roles"],
      missingMemberships: [],
      missingRoles,
      objectOwnerDrift: [],
      scopePrivilegeDrift: [],
      tableGrantDrift: [],
      unsafeRoleAttributes: []
    };
  }

  const unsafeRoleAttributes = expectedRoles(input.roleNames).flatMap(({ key, roleName }) => {
    const role = rolesByName.get(roleName);

    if (!role) {
      return [];
    }

    const failures = roleAttributeFailures(role, roleExpectations[key]);

    return failures.length ? [{ failures, roleName }] : [];
  });
  const missingMemberships = input.memberships
    .filter((membership) => !membership.hasMembership)
    .map((membership) => `${membership.memberRole}->${membership.roleName}`);
  const objectOwnerDrift = input.objectOwners.filter(
    (owner) => owner.ownerName !== input.roleNames.owner
  );
  const scopePrivileges = new Map(
    input.scopePrivileges.map((privilege) => [privilege.roleName, privilege])
  );
  const scopePrivilegeDrift = [
    {
      forbidden: ["CREATE"],
      required: ["CONNECT", "USAGE"],
      roleName: input.roleNames.runtime
    },
    {
      forbidden: [],
      required: ["CONNECT", "USAGE"],
      roleName: input.roleNames.migration
    },
    {
      forbidden: [],
      required: ["CREATE_DATABASE", "CREATE"],
      roleName: input.roleNames.owner
    },
    {
      forbidden: ["CREATE"],
      required: ["CONNECT", "USAGE"],
      roleName: input.roleNames.backup
    },
    {
      forbidden: ["CONNECT", "CREATE_DATABASE", "CREATE", "USAGE"],
      required: [],
      roleName: input.roleNames.restore
    }
  ].flatMap(({ forbidden, required, roleName }) => {
    const missing = missingScopePrivileges(roleName, scopePrivileges, required);
    const unexpected = unexpectedScopePrivileges(roleName, scopePrivileges, forbidden);

    return missing.length || unexpected.length ? [{ missing, roleName, unexpected }] : [];
  });
  const tableGrantDrift = input.tableGrants.flatMap((grant) => {
    if (grant.roleName === input.roleNames.runtime) {
      const required = runtimeTablePrivileges(grant.tableName);
      const forbidden = dmlPrivileges.filter(
        (privilege) => !required.includes(privilege)
      );

      return tableGrantDriftFor(
        grant.roleName,
        grant,
        [...required],
        forbidden
      ) ?? [];
    }

    if (grant.roleName === input.roleNames.backup) {
      return tableGrantDriftFor(
        grant.roleName,
        grant,
        ["SELECT"],
        ["INSERT", "UPDATE", "DELETE"]
      ) ?? [];
    }

    return [];
  });
  const backupPolicyDrift = input.backupPolicies
    .filter((policy) => !policy.hasBackupSelectPolicy)
    .map((policy) => policy.tableName);
  const defaultPrivilegeDrift = input.defaultPrivileges.filter((privilege) => {
    return (
      privilege.granteeRole === input.roleNames.runtime &&
      privilege.objectType === "r" &&
      dmlPrivileges.includes(privilege.privilegeType as TablePrivilege)
    );
  });
  const failures = [
    missingRoles.length ? "missing-production-roles" : undefined,
    unsafeRoleAttributes.length ? "unsafe-role-attributes" : undefined,
    missingMemberships.length ? "missing-role-memberships" : undefined,
    objectOwnerDrift.length ? "object-owner-drift" : undefined,
    scopePrivilegeDrift.length ? "scope-privilege-drift" : undefined,
    tableGrantDrift.length ? "table-grant-drift" : undefined,
    backupPolicyDrift.length ? "backup-rls-policy-drift" : undefined,
    defaultPrivilegeDrift.length ? "default-privilege-drift" : undefined
  ].filter((failure): failure is string => Boolean(failure));

  return {
    backupPolicyDrift,
    defaultPrivilegeDrift,
    failures,
    missingMemberships,
    missingRoles,
    objectOwnerDrift,
    scopePrivilegeDrift,
    tableGrantDrift,
    unsafeRoleAttributes
  };
}
