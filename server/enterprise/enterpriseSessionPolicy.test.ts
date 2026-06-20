import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type { AuditLogEntry } from "../../src/features/enterprise/types";
import {
  actorFromSessionSubject,
  createSessionRecord,
  recordBlockedSessionAttempt,
  sessionPolicyBlockReason,
  type EnterpriseSessionActor,
  type EnterpriseSessionRequestContext,
  type EnterpriseSessionSubject
} from "./enterpriseSessionPolicy";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

const now = new Date("2026-06-15T12:00:00.000Z");

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function context(
  overrides: Partial<EnterpriseSessionRequestContext> = {}
): EnterpriseSessionRequestContext {
  return {
    tenantId: enterpriseSnapshot.tenant.id,
    requestId: "request_unit",
    ipAddress: "127.0.0.1",
    userAgent: "Unit Browser",
    ...overrides
  };
}

function subject(overrides: Partial<EnterpriseSessionSubject> = {}): EnterpriseSessionSubject {
  return {
    id: "teacher_unit",
    name: "Unit Teacher",
    email: "teacher@northview.edu",
    roles: ["teacher"],
    organizationUnitId: "org_unit",
    ...overrides
  };
}

function stateFile(tenantId = enterpriseSnapshot.tenant.id): EnterpriseStateFile {
  return {
    auditLog: [],
    schemaVersion: 1,
    snapshot: {
      ...clone(enterpriseSnapshot),
      adminNotifications: [],
      tenant: {
        ...enterpriseSnapshot.tenant,
        id: tenantId
      }
    },
    updatedAt: now.toISOString()
  };
}

function auditEntry(
  actor: EnterpriseSessionActor,
  action: AuditLogEntry["action"],
  entityType: AuditLogEntry["entityType"],
  entityId?: string,
  metadata?: AuditLogEntry["metadata"]
): AuditLogEntry {
  return {
    action,
    actorId: actor.id,
    actorName: actor.name,
    actorRoles: actor.roles,
    createdAt: now.toISOString(),
    entityId,
    entityType,
    id: `audit_${action}_${entityId ?? "none"}`,
    metadata,
    requestId: actor.requestId,
    tenantId: actor.tenantId
  };
}

describe("enterprise session policy core", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("creates bounded active session records from validated context and subject", () => {
    const session = createSessionRecord(
      context({
        tenantId: ` ${enterpriseSnapshot.tenant.id} `
      }),
      subject({
        name: " Unit Teacher "
      }),
      " Managed Mac "
    );

    expect(session).toMatchObject({
      tenantId: enterpriseSnapshot.tenant.id,
      userId: "teacher_unit",
      userName: "Unit Teacher",
      userEmail: "teacher@northview.edu",
      roles: ["teacher"],
      deviceName: "Managed Mac",
      ipAddress: "127.0.0.1",
      status: "active",
      createdAt: now.toISOString(),
      lastSeenAt: now.toISOString(),
      reauthRequiredAt: "2026-06-16T00:00:00.000Z",
      expiresAt: "2026-06-16T12:00:00.000Z"
    });
    expect(session.id).toMatch(/^session_1781524800000_[A-Za-z0-9-]+$/);
  });

  it("rejects malformed session records before returning spoofable identity", () => {
    expect(
      createSessionRecord(
        context(),
        subject({
          id: "New.Teacher@Northview.edu"
        }),
        "Managed Mac"
      )
    ).toMatchObject({
      userId: "new.teacher@northview.edu",
      userEmail: "teacher@northview.edu"
    });

    expect(() =>
      createSessionRecord(
        context({
          tenantId: "../tenant_escape"
        }),
        subject(),
        "Managed Mac"
      )
    ).toThrow("Enterprise session context is invalid");

    expect(() =>
      createSessionRecord(
        context(),
        subject({
          roles: ["teacher", "teacher"]
        }),
        "Managed Mac"
      )
    ).toThrow("Enterprise session subject is invalid");

    expect(() =>
      createSessionRecord(
        context(),
        subject(),
        "Unsafe\u0000device"
      )
    ).toThrow("Enterprise session device name is invalid");
  });

  it("validates actor derivation and session policy subjects", () => {
    const actor = actorFromSessionSubject(context(), subject(), " session_unit ");

    expect(actor).toMatchObject({
      id: "teacher_unit",
      tenantId: enterpriseSnapshot.tenant.id,
      name: "Unit Teacher",
      sessionId: "session_unit",
      requestId: "request_unit"
    });

    expect(() =>
      actorFromSessionSubject(context(), subject(), "../session_unit")
    ).toThrow("Enterprise session id input is invalid");
    expect(() =>
      sessionPolicyBlockReason(enterpriseSnapshot, {
        email: "teacher@northview.edu",
        roles: ["teacher", "teacher"]
      })
    ).toThrow("Enterprise session policy subject is invalid");
  });

  it("records blocked session attempts with tenant-scoped audit and notification evidence", async () => {
    let state = stateFile();

    await recordBlockedSessionAttempt({
      snapshot: state.snapshot,
      context: context(),
      subject: subject(),
      reason: "Staff SSO is enforced but the identity provider is not connected.",
      source: "sso",
      dependencies: {
        createAuditLogEntry: auditEntry,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      }
    });

    expect(state.snapshot.adminNotifications[0]).toMatchObject({
      category: "security",
      entityId: "teacher_unit",
      message: "Staff SSO is enforced but the identity provider is not connected.",
      severity: "critical",
      tenantId: enterpriseSnapshot.tenant.id,
      title: "Session blocked for Unit Teacher"
    });
    expect(state.auditLog[0]).toMatchObject({
      action: "session.blocked",
      entityId: "teacher_unit",
      tenantId: enterpriseSnapshot.tenant.id,
      metadata: {
        reason: "Staff SSO is enforced but the identity provider is not connected.",
        roles: "teacher",
        source: "sso"
      }
    });
  });

  it("rejects malformed blocked session attempts before state or audit work", async () => {
    const updateState = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      recordBlockedSessionAttempt({
        snapshot: stateFile().snapshot,
        context: context(),
        subject: subject(),
        reason: "No",
        source: "oauth" as never,
        dependencies: {
          createAuditLogEntry,
          updateState
        }
      })
    ).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining("Enterprise blocked session reason is invalid")
    });
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects blocked session attempts for cross-tenant snapshots before state access", async () => {
    const updateState = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      recordBlockedSessionAttempt({
        snapshot: stateFile("tenant_escape").snapshot,
        context: context(),
        subject: subject(),
        reason: "Staff SSO is enforced but the identity provider is not connected.",
        source: "sso",
        dependencies: {
          createAuditLogEntry,
          updateState
        }
      })
    ).rejects.toMatchObject({
      status: 403,
      message: "Cross-tenant blocked session attempt snapshot rejected."
    });
    expect(updateState).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects blocked session attempts for cross-tenant live state before audit persistence", async () => {
    let state = stateFile("tenant_escape");
    const createAuditLogEntry = vi.fn(auditEntry);

    await expect(
      recordBlockedSessionAttempt({
        snapshot: stateFile().snapshot,
        context: context(),
        subject: subject(),
        reason: "Staff SSO is enforced but the identity provider is not connected.",
        source: "sso",
        dependencies: {
          createAuditLogEntry,
          updateState: async (mutator) => {
            state = mutator(state);
            return state;
          }
        }
      })
    ).rejects.toMatchObject({
      status: 403,
      message: "Cross-tenant blocked session attempt state rejected."
    });
    expect(state.auditLog).toEqual([]);
    expect(state.snapshot.adminNotifications).toEqual([]);
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });
});
