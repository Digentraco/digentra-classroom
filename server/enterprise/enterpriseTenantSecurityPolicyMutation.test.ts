import { afterEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditAction,
  AuditLogEntry,
  EnterpriseSnapshot,
  UpdateTenantSecurityInput
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  buildTenantSecurityPolicyUpdate,
  normalizeAllowedEmailDomains,
  runTenantSecurityPolicyUpdateWorkflow,
  tenantSecurityPolicyUpdatedAuditMetadata
} from "./enterpriseTenantSecurityPolicyMutation";

function request(overrides: Partial<UpdateTenantSecurityInput> = {}): UpdateTenantSecurityInput {
  return {
    allowedEmailDomains: ["@School.edu", "school.edu", " district.org "],
    allowStudentSelfAccess: false,
    dataRetentionDays: 365,
    defaultTemplateVisibility: "school",
    legalHoldEnabled: false,
    requireApprovalBeforeSharing: true,
    ...overrides
  };
}

function snapshotFixture(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...enterpriseSnapshot,
    tenant: {
      ...enterpriseSnapshot.tenant,
      id: "tenant_unit"
    },
    ...overrides
  };
}

function stateFile(snapshot: EnterpriseSnapshot): EnterpriseStateFile {
  return {
    schemaVersion: 1,
    updatedAt: "2026-06-15T00:00:00.000Z",
    snapshot,
    auditLog: []
  };
}

function auditEntry(input: {
  action: AuditAction;
  actor: { id: string; name: string; tenantId: string };
  entityId?: string;
  entityType: AuditLogEntry["entityType"];
  metadata?: AuditLogEntry["metadata"];
}): AuditLogEntry {
  return {
    action: input.action,
    actorId: input.actor.id,
    actorName: input.actor.name,
    actorRoles: ["owner"],
    createdAt: "2026-06-15T00:00:00.000Z",
    entityId: input.entityId,
    entityType: input.entityType,
    id: "audit_security_policy",
    metadata: input.metadata,
    tenantId: input.actor.tenantId
  };
}

function workflowDependencies(stateRef: { state: EnterpriseStateFile }) {
  return {
    assertTenantScoped: vi.fn(),
    createAuditLogEntry: vi.fn(
      (
        auditActor: { id: string; name: string; tenantId: string },
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId?: string,
        metadata?: AuditLogEntry["metadata"]
      ) =>
        auditEntry({
          action,
          actor: auditActor,
          entityId,
          entityType,
          metadata
        })
    ),
    loadState: vi.fn(async () => stateRef.state),
    now: vi.fn(() => "2026-06-15T12:00:00.000Z"),
    updateState: vi.fn(async (mutator: (state: EnterpriseStateFile) => EnterpriseStateFile) => {
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    })
  };
}

describe("enterprise tenant security policy mutation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("normalizes allowed email domains and emits compact audit metadata", () => {
    const policy = buildTenantSecurityPolicyUpdate({
      actor: { name: "Security Admin" },
      now: "2026-06-15T12:00:00.000Z",
      request: request({
        legalHoldEnabled: true,
        legalHoldReason: " District matter "
      }),
      snapshot: snapshotFixture({
        securityPolicy: {
          ...enterpriseSnapshot.securityPolicy,
          legalHoldEnabled: false
        }
      })
    });

    expect(normalizeAllowedEmailDomains(["@Example.edu", " example.edu ", ""])).toEqual([
      "example.edu"
    ]);
    expect(policy).toMatchObject({
      allowedEmailDomains: ["school.edu", "district.org"],
      legalHoldEnabled: true,
      legalHoldReason: "District matter",
      legalHoldUpdatedAt: "2026-06-15T12:00:00.000Z",
      legalHoldUpdatedByName: "Security Admin",
      updatedAt: "2026-06-15T12:00:00.000Z"
    });
    expect(tenantSecurityPolicyUpdatedAuditMetadata(policy)).toEqual({
      allowStudentSelfAccess: false,
      allowedEmailDomains: "school.edu,district.org",
      dataRetentionDays: 365,
      defaultTemplateVisibility: "school",
      domainCount: 2,
      legalHoldEnabled: true,
      legalHoldReason: "District matter",
      requireApprovalBeforeSharing: true
    });
  });

  it("preserves legal hold audit ownership when the hold is unchanged", () => {
    const policy = buildTenantSecurityPolicyUpdate({
      actor: { name: "Security Admin" },
      now: "2026-06-15T12:00:00.000Z",
      request: request({
        legalHoldEnabled: true,
        legalHoldReason: "Existing hold"
      }),
      snapshot: snapshotFixture({
        securityPolicy: {
          ...enterpriseSnapshot.securityPolicy,
          legalHoldEnabled: true,
          legalHoldReason: "Existing hold",
          legalHoldUpdatedAt: "2026-06-10T00:00:00.000Z",
          legalHoldUpdatedByName: "Legal Ops"
        }
      })
    });

    expect(policy.legalHoldUpdatedAt).toBe("2026-06-10T00:00:00.000Z");
    expect(policy.legalHoldUpdatedByName).toBe("Legal Ops");
    expect(policy.updatedAt).toBe("2026-06-15T12:00:00.000Z");
  });

  it("runs policy updates against live state before writing audit evidence", async () => {
    const actor = { id: "user_security", name: "Security Admin", tenantId: "tenant_unit" };
    const stateRef = { state: stateFile(snapshotFixture({
      securityPolicy: {
        ...enterpriseSnapshot.securityPolicy,
        legalHoldEnabled: false
      }
    })) };
    const deps = workflowDependencies(stateRef);
    deps.updateState.mockImplementationOnce(async (mutator) => {
      stateRef.state = {
        ...stateRef.state,
        snapshot: {
          ...stateRef.state.snapshot,
          securityPolicy: {
            ...stateRef.state.snapshot.securityPolicy,
            legalHoldEnabled: true,
            legalHoldReason: "Live hold",
            legalHoldUpdatedAt: "2026-06-14T00:00:00.000Z",
            legalHoldUpdatedByName: "Legal Ops"
          }
        }
      };
      stateRef.state = mutator(stateRef.state);
      return stateRef.state;
    });

    const snapshot = await runTenantSecurityPolicyUpdateWorkflow({
      actor,
      dependencies: deps,
      request: request({
        legalHoldEnabled: true,
        legalHoldReason: "Live hold"
      })
    });

    expect(deps.assertTenantScoped).toHaveBeenNthCalledWith(1, actor, "tenant_unit");
    expect(deps.assertTenantScoped).toHaveBeenNthCalledWith(2, actor, "tenant_unit");
    expect(snapshot.securityPolicy).toMatchObject({
      legalHoldEnabled: true,
      legalHoldReason: "Live hold",
      legalHoldUpdatedAt: "2026-06-14T00:00:00.000Z",
      legalHoldUpdatedByName: "Legal Ops",
      updatedAt: "2026-06-15T12:00:00.000Z"
    });
    expect(stateRef.state.auditLog[0]).toMatchObject({
      action: "tenant.security.updated",
      entityId: "security-policy",
      entityType: "enterprise",
      metadata: {
        allowedEmailDomains: "school.edu,district.org",
        domainCount: 2,
        legalHoldEnabled: true,
        legalHoldReason: "Live hold"
      }
    });
  });

  it("persists production tenant security policy through PostgreSQL authority without file mutation", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const actor = { id: "user_security", name: "Security Admin", tenantId: "tenant_unit" };
    const baseSnapshot = snapshotFixture({
      securityPolicy: {
        ...enterpriseSnapshot.securityPolicy,
        legalHoldEnabled: false
      }
    });
    const loadState = vi.fn(async () => {
      throw new Error("Production tenant security policy update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production tenant security policy update must not update JSON state.");
    });
    const persistTenantSecurityPolicyUpdateToPostgres = vi.fn(
      async ({ snapshot }) => snapshot
    );
    const createAuditLogEntry = vi.fn(
      (
        auditActor: typeof actor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId?: string,
        metadata?: AuditLogEntry["metadata"]
      ) =>
        auditEntry({
          action,
          actor: auditActor,
          entityId,
          entityType,
          metadata
        })
    );

    const snapshot = await runTenantSecurityPolicyUpdateWorkflow({
      actor,
      baseSnapshot,
      dependencies: {
        assertTenantScoped: (scopedActor, tenantId) => {
          expect(scopedActor).toMatchObject(actor);
          expect(tenantId).toBe(actor.tenantId);
        },
        createAuditLogEntry,
        loadState,
        now: () => "2026-06-15T12:00:00.000Z",
        persistTenantSecurityPolicyUpdateToPostgres,
        updateState
      },
      request: request({
        legalHoldEnabled: true,
        legalHoldReason: " District matter "
      })
    });

    expect(snapshot.securityPolicy).toMatchObject({
      allowedEmailDomains: ["school.edu", "district.org"],
      legalHoldEnabled: true,
      legalHoldReason: "District matter",
      legalHoldUpdatedAt: "2026-06-15T12:00:00.000Z",
      legalHoldUpdatedByName: "Security Admin",
      updatedAt: "2026-06-15T12:00:00.000Z"
    });
    expect(persistTenantSecurityPolicyUpdateToPostgres).toHaveBeenCalledWith({
      auditLog: [
        expect.objectContaining({
          action: "tenant.security.updated",
          entityId: "security-policy",
          tenantId: actor.tenantId
        })
      ],
      snapshot: expect.objectContaining({
        securityPolicy: expect.objectContaining({
          legalHoldEnabled: true,
          legalHoldReason: "District matter"
        }),
        tenant: expect.objectContaining({ id: actor.tenantId })
      })
    });
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("requires a PostgreSQL-backed base snapshot for production tenant security policy updates", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const actor = { id: "user_security", name: "Security Admin", tenantId: "tenant_unit" };
    const loadState = vi.fn(async () => {
      throw new Error("Production tenant security policy update must not load JSON state.");
    });
    const updateState = vi.fn();

    await expect(
      runTenantSecurityPolicyUpdateWorkflow({
        actor,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry: vi.fn(),
          loadState,
          persistTenantSecurityPolicyUpdateToPostgres: vi.fn(),
          updateState
        },
        request: request()
      })
    ).rejects.toMatchObject({
      status: 503,
      message:
        "PostgreSQL-authoritative tenant security policy update requires a PostgreSQL-backed base snapshot."
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("rejects malformed security policy input before mutation state access", async () => {
    const actor = { id: "user_security", name: "Security Admin", tenantId: "tenant_unit" };
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async () => stateFile(snapshotFixture()));
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid tenant security input");
    });
    const createAuditLogEntry = vi.fn(
      (
        auditActor: typeof actor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId?: string,
        metadata?: AuditLogEntry["metadata"]
      ) =>
        auditEntry({
          action,
          actor: auditActor,
          entityId,
          entityType,
          metadata
        })
    );

    await expect(
      runTenantSecurityPolicyUpdateWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: {
          ...request({
            allowedEmailDomains: ["not a domain"],
            legalHoldEnabled: true,
            legalHoldReason: ""
          }),
          tenantId: "attacker_tenant"
        } as unknown as UpdateTenantSecurityInput
      })
    ).rejects.toThrow("Enterprise tenant security policy input is invalid");

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects malformed tenant security policy actors before state access", async () => {
    const actor = { id: "user_security", name: "Security\u0000Admin", tenantId: "tenant_unit" };
    const assertTenantScoped = vi.fn();
    const loadState = vi.fn(async () => stateFile(snapshotFixture()));
    const updateState = vi.fn(async () => {
      throw new Error("updateState should not run for invalid tenant security actor");
    });
    const createAuditLogEntry = vi.fn(
      (
        auditActor: typeof actor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId?: string,
        metadata?: AuditLogEntry["metadata"]
      ) =>
        auditEntry({
          action,
          actor: auditActor,
          entityId,
          entityType,
          metadata
        })
    );

    await expect(
      runTenantSecurityPolicyUpdateWorkflow({
        actor,
        dependencies: {
          assertTenantScoped,
          createAuditLogEntry,
          loadState,
          updateState
        },
        request: request()
      })
    ).rejects.toMatchObject({
      message: expect.stringContaining("Enterprise tenant security policy actor is invalid"),
      status: 400
    });

    expect(assertTenantScoped).not.toHaveBeenCalled();
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant tenant security policy base snapshots before state access", async () => {
    const actor = { id: "user_security", name: "Security Admin", tenantId: "tenant_unit" };
    const stateRef = { state: stateFile(snapshotFixture()) };
    const deps = workflowDependencies(stateRef);
    const baseSnapshot = snapshotFixture({
      tenant: {
        ...enterpriseSnapshot.tenant,
        id: "tenant_escape"
      }
    });

    await expect(
      runTenantSecurityPolicyUpdateWorkflow({
        actor,
        baseSnapshot,
        dependencies: deps,
        request: request()
      })
    ).rejects.toMatchObject({
      message: "Tenant security policy base snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(deps.assertTenantScoped).not.toHaveBeenCalled();
    expect(deps.loadState).not.toHaveBeenCalled();
    expect(deps.updateState).not.toHaveBeenCalled();
    expect(deps.createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant persisted production tenant security policy snapshots", async () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("ENTERPRISE_STATE_BACKEND", "postgres");

    const actor = { id: "user_security", name: "Security Admin", tenantId: "tenant_unit" };
    const baseSnapshot = snapshotFixture({
      securityPolicy: {
        ...enterpriseSnapshot.securityPolicy,
        legalHoldEnabled: false
      }
    });
    const loadState = vi.fn(async () => {
      throw new Error("Production tenant security policy update must not load JSON state.");
    });
    const updateState = vi.fn(async () => {
      throw new Error("Production tenant security policy update must not update JSON state.");
    });
    const createAuditLogEntry = vi.fn(
      (
        auditActor: typeof actor,
        action: AuditAction,
        entityType: AuditLogEntry["entityType"],
        entityId?: string,
        metadata?: AuditLogEntry["metadata"]
      ) =>
        auditEntry({
          action,
          actor: auditActor,
          entityId,
          entityType,
          metadata
        })
    );
    const persistTenantSecurityPolicyUpdateToPostgres = vi.fn(async (input: {
      auditLog: AuditLogEntry[];
      snapshot: EnterpriseSnapshot;
    }): Promise<EnterpriseSnapshot> => ({
      ...input.snapshot,
      tenant: {
        ...input.snapshot.tenant,
        id: "tenant_escape"
      }
    }));

    await expect(
      runTenantSecurityPolicyUpdateWorkflow({
        actor,
        baseSnapshot,
        dependencies: {
          assertTenantScoped: vi.fn(),
          createAuditLogEntry,
          loadState,
          now: () => "2026-06-15T12:00:00.000Z",
          persistTenantSecurityPolicyUpdateToPostgres,
          updateState
        },
        request: request({
          legalHoldEnabled: true,
          legalHoldReason: " District matter "
        })
      })
    ).rejects.toMatchObject({
      message: "Persisted tenant security policy snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).toHaveBeenCalledTimes(1);
    expect(persistTenantSecurityPolicyUpdateToPostgres).toHaveBeenCalledTimes(1);
  });

  it("rejects cross-tenant tenant security policy live state before audit or persistence", async () => {
    const actor = { id: "user_security", name: "Security Admin", tenantId: "tenant_unit" };
    const baselineState = stateFile(snapshotFixture());
    const liveState = stateFile(snapshotFixture({
      securityPolicy: {
        ...enterpriseSnapshot.securityPolicy,
        legalHoldEnabled: false
      },
      tenant: {
        ...enterpriseSnapshot.tenant,
        id: "tenant_escape"
      }
    }));
    const stateRef = { state: baselineState };
    const deps = workflowDependencies(stateRef);
    deps.updateState.mockImplementationOnce(async (mutator) => {
      stateRef.state = mutator(liveState);
      return stateRef.state;
    });

    await expect(
      runTenantSecurityPolicyUpdateWorkflow({
        actor,
        dependencies: deps,
        request: request({
          legalHoldEnabled: true,
          legalHoldReason: "New hold"
        })
      })
    ).rejects.toMatchObject({
      message: "Tenant security policy live snapshot is not scoped to the acting tenant.",
      status: 403
    });

    expect(deps.assertTenantScoped).toHaveBeenCalledTimes(1);
    expect(deps.assertTenantScoped).toHaveBeenNthCalledWith(1, expect.objectContaining(actor), "tenant_unit");
    expect(deps.createAuditLogEntry).not.toHaveBeenCalled();
    expect(liveState.snapshot.securityPolicy.legalHoldEnabled).toBe(false);
    expect(liveState.auditLog).toEqual([]);
  });
});
