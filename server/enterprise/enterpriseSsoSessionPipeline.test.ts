import { describe, expect, it, vi } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  AuditLogEntry,
  CreateEnterpriseSsoSessionInput,
  EnterpriseSession,
  EnterpriseSnapshot,
  SsoClaimsEvaluation,
  TeacherSeat
} from "../../src/features/enterprise/types";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";
import {
  applySsoSessionCreation,
  applySsoSessionCreationStatePatch,
  buildBlockedSsoSessionSubject,
  buildSsoSessionSubject,
  buildSsoSessionCreationAuditPayloads,
  buildSsoSessionProvisioningPlan,
  buildSsoTeacherUpsert,
  prepareSsoSessionCreation,
  resolveSsoSessionCandidate,
  runSsoSessionCreationWorkflow,
  shouldReserveSsoStaffSeat,
  ssoSessionCapacitySubject,
  ssoSessionPreflightBlock,
  ssoClaimsEvaluatedAuditMetadata,
  ssoSessionCreatedAuditMetadata,
  ssoStaffRoles,
  upsertSsoTeacherSeat,
  type EnterpriseSsoSessionCandidate
} from "./enterpriseSsoSessionPipeline";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function evaluation(overrides: Partial<SsoClaimsEvaluation> = {}): SsoClaimsEvaluation {
  return {
    allowed: true,
    assignedRoles: ["teacher", "student", "school_admin"],
    email: "teacher@northview.edu",
    matchedMappingIds: ["sso_map_unit"],
    normalizedClaims: {},
    organizationUnitId: "unit_school",
    tenantId: enterpriseSnapshot.tenant.id,
    ...overrides
  };
}

function session(overrides: Partial<EnterpriseSession> = {}): EnterpriseSession {
  return {
    createdAt: "2026-06-14T00:00:00.000Z",
    deviceName: "Managed Mac",
    expiresAt: "2026-06-15T00:00:00.000Z",
    id: "session_unit",
    ipAddress: "127.0.0.1",
    lastSeenAt: "2026-06-14T00:00:00.000Z",
    roles: ["teacher"],
    status: "active",
    tenantId: enterpriseSnapshot.tenant.id,
    userEmail: "teacher@northview.edu",
    userId: "teacher_unit",
    userName: "Teacher",
    ...overrides
  };
}

function ssoSessionSnapshot(
  overrides: Partial<EnterpriseSnapshot> = {}
): EnterpriseSnapshot {
  const organizationUnitId = enterpriseSnapshot.organizationUnits.find(
    (unit) => unit.name === "Northview Elementary"
  )?.id;

  return {
    ...clone(enterpriseSnapshot),
    sessions: [],
    sso: {
      ...enterpriseSnapshot.sso,
      status: "connected"
    },
    ssoClaimMappings: [
      {
        assignedRoles: ["teacher"],
        claimKey: "role",
        createdAt: "2026-06-14T00:00:00.000Z",
        id: "sso_map_guard",
        matchType: "claim",
        matchValue: "teacher",
        organizationUnitId,
        organizationUnitName: "Northview Elementary",
        status: "enabled",
        tenantId: enterpriseSnapshot.tenant.id,
        updatedAt: "2026-06-14T00:00:00.000Z",
        updatedByName: "Unit Test"
      }
    ],
    teachers: [],
    ...overrides
  } as EnterpriseSnapshot;
}

function snapshotWithTenant(
  snapshot: EnterpriseSnapshot,
  tenantId: string
): EnterpriseSnapshot {
  return {
    ...snapshot,
    tenant: {
      ...snapshot.tenant,
      id: tenantId
    }
  };
}

describe("enterprise SSO session pipeline", () => {
  it("derives staff roles and blocked session subject fallbacks", () => {
    const claimEvaluation = evaluation({
      assignedRoles: ["student"]
    });
    const subject = buildBlockedSsoSessionSubject({
      evaluation: claimEvaluation,
      normalizedEmail: claimEvaluation.email,
      requestedName: "",
      staffRoles: ssoStaffRoles(claimEvaluation)
    });

    expect(subject).toEqual({
      email: "teacher@northview.edu",
      id: "teacher@northview.edu",
      name: "teacher",
      organizationUnitId: "unit_school",
      roles: ["teacher"]
    });
  });

  it("resolves SSO candidates and provisioning plans from claims", () => {
    const snapshot: EnterpriseSnapshot = {
      ...clone(enterpriseSnapshot),
      ssoClaimMappings: [
        {
          assignedRoles: ["teacher"],
          claimKey: "role",
          createdAt: "2026-06-14T00:00:00.000Z",
          id: "sso_map_unit",
          matchType: "claim",
          matchValue: "teacher",
          organizationUnitId: "unit_school",
          organizationUnitName: "Unit School",
          status: "enabled",
          tenantId: enterpriseSnapshot.tenant.id,
          updatedAt: "2026-06-14T00:00:00.000Z",
          updatedByName: "Unit Test"
        }
      ],
      teachers: [
        {
          ...clone(enterpriseSnapshot.teachers[0]),
          email: "teacher@northview.edu",
          organizationUnitId: "unit_school"
        }
      ]
    };
    const candidate = resolveSsoSessionCandidate({
      request: {
        claims: {
          role: "teacher"
        },
        deviceName: "Managed Mac",
        email: "Teacher@Northview.edu",
        name: "  Updated Teacher  "
      },
      snapshot
    });
    const plan = buildSsoSessionProvisioningPlan({
      contextTenantId: enterpriseSnapshot.tenant.id,
      existingTeacher: candidate.existingTeacher,
      normalizedEmail: candidate.normalizedEmail,
      now: "2026-06-14T00:00:00.000Z",
      organizationUnitId: candidate.evaluation.organizationUnitId,
      owner: candidate.owner,
      request: {
        claims: {
          role: "teacher"
        },
        deviceName: "Managed Mac",
        email: "Teacher@Northview.edu",
        name: "  Updated Teacher  "
      },
      staffRoles: candidate.staffRoles
    });

    expect(candidate).toMatchObject({
      normalizedEmail: "teacher@northview.edu",
      staffRoles: ["teacher"]
    });
    expect(candidate.blockedSubject).toMatchObject({
      email: "teacher@northview.edu",
      name: "Updated Teacher",
      roles: ["teacher"]
    });
    expect(plan).toMatchObject({
      organizationUnitId: candidate.evaluation.organizationUnitId,
      teacherName: "Updated Teacher"
    });
    expect(plan.ssoTeacher).toMatchObject({
      email: "teacher@northview.edu",
      name: "Updated Teacher",
      roles: ["teacher"],
      status: "active"
    });
    expect(plan.subject).toMatchObject({
      email: "teacher@northview.edu",
      name: "Updated Teacher",
      roles: ["teacher"]
    });
  });

  it("prepares allowed and blocked SSO creation paths", () => {
    const snapshot: EnterpriseSnapshot = {
      ...clone(enterpriseSnapshot),
      sso: {
        ...enterpriseSnapshot.sso,
        status: "connected"
      },
      ssoClaimMappings: [
        {
          assignedRoles: ["teacher"],
          claimKey: "role",
          createdAt: "2026-06-14T00:00:00.000Z",
          id: "sso_map_unit",
          matchType: "claim",
          matchValue: "teacher",
          organizationUnitId: enterpriseSnapshot.organizationUnits.find(
            (unit) => unit.name === "Northview Elementary"
          )?.id,
          organizationUnitName: "Northview Elementary",
          status: "enabled",
          tenantId: enterpriseSnapshot.tenant.id,
          updatedAt: "2026-06-14T00:00:00.000Z",
          updatedByName: "Unit Test"
        }
      ]
    };
    const allowed = prepareSsoSessionCreation({
      contextTenantId: enterpriseSnapshot.tenant.id,
      now: "2026-06-14T00:00:00.000Z",
      request: {
        claims: {
          role: "teacher"
        },
        deviceName: "Managed Mac",
        email: "Teacher@Northview.edu",
        name: "Teacher"
      },
      resolveOrganizationUnitId: (_snapshot, organizationUnitId) =>
        organizationUnitId ?? "unit_default",
      snapshot
    });
    const blocked = prepareSsoSessionCreation({
      contextTenantId: enterpriseSnapshot.tenant.id,
      now: "2026-06-14T00:00:00.000Z",
      request: {
        claims: {
          role: "teacher"
        },
        deviceName: "Managed Mac",
        email: "Teacher@Northview.edu",
        name: "Teacher"
      },
      resolveOrganizationUnitId: () => "unit_should_not_be_used",
      snapshot: {
        ...snapshot,
        sso: {
          ...snapshot.sso,
          status: "not_connected"
        }
      }
    });

    expect(allowed.preflightBlock).toBeUndefined();
    if (!allowed.preflightBlock) {
      expect(allowed.capacitySubject).toMatchObject({
        email: "teacher@northview.edu",
        organizationUnitId: enterpriseSnapshot.organizationUnits.find(
          (unit) => unit.name === "Northview Elementary"
        )?.id,
        roles: ["teacher"]
      });
      expect(allowed.provisioningPlan.ssoTeacher).toMatchObject({
        email: "teacher@northview.edu",
        status: "active"
      });
      expect(allowed.shouldReserveStaffSeat).toBe(true);
    }

    expect(blocked.preflightBlock).toMatchObject({
      reason: "SSO provider is not connected.",
      status: 409
    });
  });

  it("runs SSO session creation through injected enterprise dependencies", async () => {
    const organizationUnitId = enterpriseSnapshot.organizationUnits.find(
      (unit) => unit.name === "Northview Elementary"
    )?.id;
    const snapshot: EnterpriseSnapshot = {
      ...clone(enterpriseSnapshot),
      sessions: [],
      sso: {
        ...enterpriseSnapshot.sso,
        status: "connected"
      },
      ssoClaimMappings: [
        {
          assignedRoles: ["teacher"],
          claimKey: "role",
          createdAt: "2026-06-14T00:00:00.000Z",
          id: "sso_map_workflow",
          matchType: "claim",
          matchValue: "teacher",
          organizationUnitId,
          organizationUnitName: "Northview Elementary",
          status: "enabled",
          tenantId: enterpriseSnapshot.tenant.id,
          updatedAt: "2026-06-14T00:00:00.000Z",
          updatedByName: "Unit Test"
        }
      ],
      teachers: []
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot,
      updatedAt: "2026-06-14T00:00:00.000Z"
    };
    const context = {
      ipAddress: "127.0.0.1",
      requestId: "req_sso_workflow",
      tenantId: enterpriseSnapshot.tenant.id,
      userAgent: "vitest"
    };
    const request: CreateEnterpriseSsoSessionInput = {
      claims: {
        role: "teacher"
      },
      deviceName: "Managed Mac",
      email: "New.Teacher@Northview.edu",
      name: "New Teacher"
    };
    const capacityChecks: unknown[] = [];

    const result = await runSsoSessionCreationWorkflow({
      context,
      dependencies: {
        actorFromSessionSubject: (sessionContext, subject, sessionId) => ({
          email: subject.email,
          id: subject.id,
          ipAddress: sessionContext.ipAddress,
          name: subject.name,
          organizationUnitId: subject.organizationUnitId,
          requestId: sessionContext.requestId,
          roles: subject.roles,
          sessionId,
          tenantId: sessionContext.tenantId,
          userAgent: sessionContext.userAgent
        }),
        assertStaffSeatCapacity: async (_snapshot, actor, projectedAdditionalSeats, unitId) => {
          capacityChecks.push({ actor, projectedAdditionalSeats, unitId });
        },
        createAuditLogEntry: (
          actor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: "2026-06-14T00:00:00.000Z",
          entityId,
          entityType,
          id: `audit_${action}`,
          metadata,
          requestId: actor.requestId,
          tenantId: actor.tenantId
        }),
        createSessionRecord: (sessionContext, subject, deviceName) =>
          session({
            deviceName,
            id: "session_sso_workflow",
            ipAddress: sessionContext.ipAddress,
            roles: subject.roles,
            tenantId: sessionContext.tenantId,
            userEmail: subject.email,
            userId: subject.id,
            userName: subject.name
          }),
        loadState: async () => state,
        recordBlockedSessionAttempt: async () => {
          throw new Error("SSO workflow should not record a blocked attempt.");
        },
        resolveOrganizationUnitId: (_snapshot, unitId) => unitId,
        sessionPolicyBlockReason: () => undefined,
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request
    });

    expect(capacityChecks).toMatchObject([
      {
        projectedAdditionalSeats: 1,
        unitId: organizationUnitId
      }
    ]);
    expect(result).toMatchObject({
      session: {
        id: "session_sso_workflow",
        userEmail: "new.teacher@northview.edu",
        userName: "New Teacher"
      },
      ssoEvaluation: {
        allowed: true,
        matchedMappingIds: ["sso_map_workflow"]
      }
    });
    expect(state.snapshot.teachers[0]).toMatchObject({
      email: "new.teacher@northview.edu",
      name: "New Teacher",
      organizationUnitId,
      roles: ["teacher"],
      status: "active"
    });
    expect(state.snapshot.sessions[0].id).toBe("session_sso_workflow");
    expect(state.auditLog.map((entry) => entry.action)).toEqual([
      "session.created",
      "sso.claims.evaluated"
    ]);
  });

  it("creates SSO sessions from the authoritative base snapshot when file state is stale", async () => {
    const organizationUnitId = enterpriseSnapshot.organizationUnits.find(
      (unit) => unit.name === "Northview Elementary"
    )?.id;
    const baseSnapshot: EnterpriseSnapshot = {
      ...clone(enterpriseSnapshot),
      sessions: [],
      sso: {
        ...enterpriseSnapshot.sso,
        status: "connected"
      },
      ssoClaimMappings: [
        {
          assignedRoles: ["teacher"],
          claimKey: "role",
          createdAt: "2026-06-14T00:00:00.000Z",
          id: "sso_map_base",
          matchType: "claim",
          matchValue: "teacher",
          organizationUnitId,
          organizationUnitName: "Northview Elementary",
          status: "enabled",
          tenantId: enterpriseSnapshot.tenant.id,
          updatedAt: "2026-06-14T00:00:00.000Z",
          updatedByName: "Unit Test"
        }
      ],
      teachers: []
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: {
        ...clone(enterpriseSnapshot),
        sessions: [],
        sso: {
          ...enterpriseSnapshot.sso,
          status: "not_connected"
        },
        ssoClaimMappings: [],
        teachers: []
      },
      updatedAt: "2026-06-14T00:00:00.000Z"
    };
    const context = {
      ipAddress: "127.0.0.1",
      requestId: "req_base_sso",
      tenantId: enterpriseSnapshot.tenant.id,
      userAgent: "vitest"
    };

    const result = await runSsoSessionCreationWorkflow({
      baseSnapshot,
      context,
      dependencies: {
        actorFromSessionSubject: (sessionContext, subject, sessionId) => ({
          email: subject.email,
          id: subject.id,
          ipAddress: sessionContext.ipAddress,
          name: subject.name,
          organizationUnitId: subject.organizationUnitId,
          requestId: sessionContext.requestId,
          roles: subject.roles,
          sessionId,
          tenantId: sessionContext.tenantId,
          userAgent: sessionContext.userAgent
        }),
        assertStaffSeatCapacity: async (snapshotForCapacity, _actor, projectedSeats, unitId) => {
          expect(snapshotForCapacity).toBe(baseSnapshot);
          expect(projectedSeats).toBe(1);
          expect(unitId).toBe(organizationUnitId);
        },
        createAuditLogEntry: (
          actor,
          action,
          entityType,
          entityId,
          metadata
        ): AuditLogEntry => ({
          action,
          actorId: actor.id,
          actorName: actor.name,
          actorRoles: actor.roles,
          createdAt: "2026-06-14T00:00:00.000Z",
          entityId,
          entityType,
          id: `audit_base_${action}`,
          metadata,
          requestId: actor.requestId,
          tenantId: actor.tenantId
        }),
        createSessionRecord: (sessionContext, subject, deviceName) =>
          session({
            deviceName,
            id: "session_base_sso",
            ipAddress: sessionContext.ipAddress,
            roles: subject.roles,
            tenantId: sessionContext.tenantId,
            userEmail: subject.email,
            userId: subject.id,
            userName: subject.name
          }),
        loadState: async () => state,
        recordBlockedSessionAttempt: async () => {
          throw new Error("Base snapshot SSO session should not block.");
        },
        resolveOrganizationUnitId: (snapshotForResolve, unitId) => {
          expect(snapshotForResolve.ssoClaimMappings).toEqual(baseSnapshot.ssoClaimMappings);
          return unitId;
        },
        sessionPolicyBlockReason: (snapshotForPolicy) => {
          expect(snapshotForPolicy.ssoClaimMappings).toEqual(baseSnapshot.ssoClaimMappings);
          return undefined;
        },
        updateState: async (mutator) => {
          state = mutator(state);
          return state;
        }
      },
      request: {
        claims: {
          role: "teacher"
        },
        deviceName: "Managed Mac",
        email: "Base.Teacher@Northview.edu",
        name: "Base Teacher"
      }
    });

    expect(result).toMatchObject({
      session: {
        id: "session_base_sso",
        userEmail: "base.teacher@northview.edu",
        userName: "Base Teacher"
      },
      ssoEvaluation: {
        allowed: true,
        matchedMappingIds: ["sso_map_base"]
      }
    });
    expect(result.snapshot.teachers[0]).toMatchObject({
      email: "base.teacher@northview.edu",
      organizationUnitId,
      status: "active"
    });
    expect(result.snapshot.sessions[0].id).toBe("session_base_sso");
    expect(state.auditLog.map((entry) => entry.action)).toEqual([
      "session.created",
      "sso.claims.evaluated"
    ]);
  });

  it("identifies SSO preflight blocks and capacity subjects", () => {
    const allowedCandidate: EnterpriseSsoSessionCandidate = {
      blockedSubject: {
        email: "teacher@northview.edu",
        id: "teacher@northview.edu",
        name: "Teacher",
        roles: ["teacher"]
      },
      evaluation: evaluation(),
      normalizedEmail: "teacher@northview.edu",
      staffRoles: ["teacher"]
    };
    const disconnectedBlock = ssoSessionPreflightBlock({
      candidate: allowedCandidate,
      snapshot: {
        ...clone(enterpriseSnapshot),
        sso: {
          ...enterpriseSnapshot.sso,
          status: "not_connected"
        }
      }
    });
    const deniedBlock = ssoSessionPreflightBlock({
      candidate: {
        ...allowedCandidate,
        evaluation: evaluation({
          allowed: false,
          blockReason: "Email domain is not allowed."
        })
      },
      snapshot: {
        ...clone(enterpriseSnapshot),
        sso: {
          ...enterpriseSnapshot.sso,
          status: "connected"
        }
      }
    });
    const deprovisionedTeacher: TeacherSeat = {
      ...clone(enterpriseSnapshot.teachers[0]),
      status: "deprovisioned"
    };

    expect(disconnectedBlock).toMatchObject({
      reason: "SSO provider is not connected.",
      status: 409
    });
    expect(deniedBlock).toMatchObject({
      reason: "Email domain is not allowed.",
      status: 403
    });
    expect(
      ssoSessionPreflightBlock({
        candidate: {
          ...allowedCandidate,
          existingTeacher: deprovisionedTeacher
        },
        snapshot: {
          ...clone(enterpriseSnapshot),
          sso: {
            ...enterpriseSnapshot.sso,
            status: "connected"
          }
        }
      })
    ).toMatchObject({
      reason: "Deprovisioned staff cannot create an SSO session.",
      status: 409
    });
    expect(shouldReserveSsoStaffSeat(allowedCandidate)).toBe(true);
    expect(
      shouldReserveSsoStaffSeat({
        ...allowedCandidate,
        existingTeacher: {
          ...clone(enterpriseSnapshot.teachers[0]),
          status: "active"
        }
      })
    ).toBe(false);
    expect(
      ssoSessionCapacitySubject({
        blockedSubject: allowedCandidate.blockedSubject,
        organizationUnitId: "unit_school"
      })
    ).toMatchObject({
      organizationUnitId: "unit_school"
    });
  });

  it("builds JIT SSO teacher records and upserts them into the teacher list", () => {
    const ssoTeacher = buildSsoTeacherUpsert({
      contextTenantId: enterpriseSnapshot.tenant.id,
      input: {
        email: "new.teacher@northview.edu",
        name: "New Teacher"
      },
      normalizedEmail: "new.teacher@northview.edu",
      now: "2026-06-14T00:00:00.000Z",
      organizationUnitId: "unit_school",
      staffRoles: ["teacher", "school_admin"]
    });
    const teachers = upsertSsoTeacherSeat({
      ssoTeacher,
      teachers: []
    });

    expect(ssoTeacher).toMatchObject({
      email: "new.teacher@northview.edu",
      lastActiveAt: "2026-06-14T00:00:00.000Z",
      name: "New Teacher",
      organizationUnitId: "unit_school",
      roles: ["teacher", "school_admin"],
      status: "active",
      tenantId: enterpriseSnapshot.tenant.id
    });
    expect(teachers).toEqual([ssoTeacher]);
  });

  it("reactivates existing deprovisioned SSO teachers when policy allows access", () => {
    const existingTeacher: TeacherSeat = {
      ...clone(enterpriseSnapshot.teachers[0]),
      deprovisionReason: "Old roster removal.",
      deprovisionedAt: "2026-06-01T00:00:00.000Z",
      deprovisionedByName: "Old Admin",
      status: "deprovisioned"
    };
    const ssoTeacher = buildSsoTeacherUpsert({
      contextTenantId: enterpriseSnapshot.tenant.id,
      existingTeacher,
      input: {
        email: existingTeacher.email,
        name: "Updated Name"
      },
      normalizedEmail: existingTeacher.email.toLowerCase(),
      now: "2026-06-14T00:00:00.000Z",
      organizationUnitId: existingTeacher.organizationUnitId,
      staffRoles: ["teacher"]
    });

    expect(ssoTeacher).toMatchObject({
      deprovisionReason: undefined,
      deprovisionedAt: undefined,
      deprovisionedByName: undefined,
      id: existingTeacher.id,
      name: "Updated Name",
      status: "active"
    });
  });

  it("builds owner and staff SSO subjects plus audit metadata", () => {
    const claimEvaluation = evaluation();
    const staffSubject = buildSsoSessionSubject({
      normalizedEmail: claimEvaluation.email,
      organizationUnitId: claimEvaluation.organizationUnitId,
      ssoTeacher: {
        ...clone(enterpriseSnapshot.teachers[0]),
        email: claimEvaluation.email,
        roles: ["teacher", "school_admin"]
      },
      staffRoles: ["teacher", "school_admin"],
      teacherName: "Teacher"
    });
    const ownerSubject = buildSsoSessionSubject({
      normalizedEmail: enterpriseSnapshot.user.email!,
      owner: enterpriseSnapshot.user,
      staffRoles: ["owner"],
      teacherName: enterpriseSnapshot.user.name
    });

    expect(staffSubject).toMatchObject({
      email: claimEvaluation.email,
      organizationUnitId: claimEvaluation.organizationUnitId,
      roles: ["teacher", "school_admin"]
    });
    expect(ownerSubject).toMatchObject({
      id: enterpriseSnapshot.user.id,
      organizationUnitId: undefined,
      roles: enterpriseSnapshot.user.roles
    });
    expect(
      ssoSessionCreatedAuditMetadata({
        evaluation: claimEvaluation,
        sessionDeviceName: "Managed Mac",
        ssoTeacher: undefined,
        subject: staffSubject
      })
    ).toMatchObject({
      assignedRoles: "teacher,school_admin",
      deviceName: "Managed Mac",
      jitProvisioned: false,
      matchedMappingCount: 1,
      source: "sso",
      userId: staffSubject.id
    });
    expect(ssoClaimsEvaluatedAuditMetadata(claimEvaluation, claimEvaluation.email)).toEqual({
      allowed: true,
      assignedRoles: "teacher,student,school_admin",
      blockReason: null,
      emailDomain: "northview.edu",
      matchedMappingCount: 1
    });
  });

  it("applies SSO session creation and bundles audit payloads", () => {
    const claimEvaluation = evaluation();
    const existingTeacher = clone(enterpriseSnapshot.teachers[0]);
    const ssoTeacher: TeacherSeat = {
      ...existingTeacher,
      email: claimEvaluation.email,
      lastActiveAt: "2026-06-14T00:00:00.000Z",
      roles: ["teacher", "school_admin"]
    };
    const subject = buildSsoSessionSubject({
      normalizedEmail: claimEvaluation.email,
      organizationUnitId: claimEvaluation.organizationUnitId,
      ssoTeacher,
      staffRoles: ["teacher", "school_admin"],
      teacherName: ssoTeacher.name
    });
    const createdSession = session({
      roles: subject.roles,
      userEmail: subject.email,
      userId: subject.id,
      userName: subject.name
    });
    const snapshot = applySsoSessionCreation({
      existingTeacher,
      session: createdSession,
      snapshot: {
        ...clone(enterpriseSnapshot),
        sessions: [],
        teachers: [existingTeacher]
      },
      ssoTeacher
    });
    const auditPayloads = buildSsoSessionCreationAuditPayloads({
      evaluation: claimEvaluation,
      existingTeacher,
      normalizedEmail: claimEvaluation.email,
      sessionDeviceName: createdSession.deviceName,
      ssoTeacher,
      subject
    });
    const auditEntry: AuditLogEntry = {
      action: "session.created",
      actorId: subject.id,
      actorName: subject.name,
      actorRoles: subject.roles,
      createdAt: "2026-06-14T00:00:00.000Z",
      entityId: createdSession.id,
      entityType: "session",
      id: "audit_session_unit",
      metadata: {
        source: "sso"
      },
      tenantId: enterpriseSnapshot.tenant.id
    };
    const state = applySsoSessionCreationStatePatch({
      auditEntries: [auditEntry],
      existingTeacher,
      session: createdSession,
      state: {
        auditLog: [],
        schemaVersion: 1,
        snapshot: {
          ...clone(enterpriseSnapshot),
          sessions: [],
          teachers: [existingTeacher]
        },
        updatedAt: "2026-06-14T00:00:00.000Z"
      },
      ssoTeacher
    });

    expect(snapshot.sessions[0].id).toBe("session_unit");
    expect(snapshot.teachers[0]).toMatchObject({
      email: claimEvaluation.email,
      roles: ["teacher", "school_admin"]
    });
    expect(state.auditLog[0]).toBe(auditEntry);
    expect(state.snapshot.sessions[0].id).toBe("session_unit");
    expect(auditPayloads).toMatchObject({
      claimsEvaluatedEntityId: "sso_map_unit",
      claimsEvaluatedMetadata: {
        allowed: true,
        emailDomain: "northview.edu"
      },
      sessionCreatedMetadata: {
        assignedRoles: "teacher,school_admin",
        deviceName: "Managed Mac",
        jitProvisioned: false,
        source: "sso",
        userId: subject.id
      }
    });
  });

  it("rejects cross-tenant SSO base snapshots before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("Cross-tenant SSO session must not load state.");
    });
    const updateState = vi.fn();
    const assertStaffSeatCapacity = vi.fn();
    const createSessionRecord = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      runSsoSessionCreationWorkflow({
        baseSnapshot: snapshotWithTenant(ssoSessionSnapshot(), "tenant_escape"),
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: vi.fn(),
          assertStaffSeatCapacity,
          createAuditLogEntry,
          createSessionRecord,
          loadState,
          recordBlockedSessionAttempt: vi.fn(),
          resolveOrganizationUnitId: vi.fn(),
          sessionPolicyBlockReason: vi.fn(),
          updateState
        },
        request: {
          claims: {
            role: "teacher"
          },
          deviceName: "Managed Mac",
          email: "Teacher@Northview.edu",
          name: "Teacher"
        }
      })
    ).rejects.toThrow("SSO session snapshot is not scoped to the request tenant.");

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertStaffSeatCapacity).not.toHaveBeenCalled();
    expect(createSessionRecord).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("requires PostgreSQL-authoritative SSO session persistence in production before state access", async () => {
    const previousAppEnv = process.env.APP_ENV;
    const previousBackend = process.env.ENTERPRISE_STATE_BACKEND;
    const baseSnapshot = ssoSessionSnapshot();
    const loadState = vi.fn(async () => {
      throw new Error("Production SSO session creation must not load file-backed state.");
    });
    const updateState = vi.fn();
    const assertStaffSeatCapacity = vi.fn();
    const createSessionRecord = vi.fn();
    const createAuditLogEntry = vi.fn();

    process.env.APP_ENV = "production";
    process.env.ENTERPRISE_STATE_BACKEND = "postgres";

    try {
      await expect(
        runSsoSessionCreationWorkflow({
          baseSnapshot,
          context: {
            tenantId: enterpriseSnapshot.tenant.id
          },
          dependencies: {
            actorFromSessionSubject: vi.fn(),
            assertStaffSeatCapacity,
            createAuditLogEntry,
            createSessionRecord,
            loadState,
            recordBlockedSessionAttempt: vi.fn(),
            resolveOrganizationUnitId: vi.fn(),
            sessionPolicyBlockReason: vi.fn(),
            updateState
          },
          request: {
            claims: {
              role: "teacher"
            },
            deviceName: "Managed Mac",
            email: "Teacher@Northview.edu",
            name: "Teacher"
          }
        })
      ).rejects.toMatchObject({
        status: 503,
        message: expect.stringContaining(
          "PostgreSQL-authoritative SSO session persistence is required"
        )
      });
    } finally {
      if (previousAppEnv === undefined) {
        delete process.env.APP_ENV;
      } else {
        process.env.APP_ENV = previousAppEnv;
      }

      if (previousBackend === undefined) {
        delete process.env.ENTERPRISE_STATE_BACKEND;
      } else {
        process.env.ENTERPRISE_STATE_BACKEND = previousBackend;
      }
    }

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertStaffSeatCapacity).not.toHaveBeenCalled();
    expect(createSessionRecord).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("persists production SSO sessions through PostgreSQL authority without file mutation", async () => {
    const previousAppEnv = process.env.APP_ENV;
    const previousBackend = process.env.ENTERPRISE_STATE_BACKEND;
    const baseSnapshot = ssoSessionSnapshot();
    const context = {
      ipAddress: "127.0.0.1",
      requestId: "req_prod_sso",
      tenantId: enterpriseSnapshot.tenant.id,
      userAgent: "vitest"
    };
    const loadState = vi.fn(async () => {
      throw new Error("Production SSO session creation must not load file-backed state.");
    });
    const updateState = vi.fn();
    const persistSsoSessionCreationToPostgres = vi.fn(async ({ snapshot }) => snapshot);

    process.env.APP_ENV = "production";
    process.env.ENTERPRISE_STATE_BACKEND = "postgres";

    try {
      const result = await runSsoSessionCreationWorkflow({
        baseSnapshot,
        context,
        dependencies: {
          actorFromSessionSubject: (sessionContext, subject, sessionId) => ({
            email: subject.email,
            id: subject.id,
            ipAddress: sessionContext.ipAddress,
            name: subject.name,
            organizationUnitId: subject.organizationUnitId,
            requestId: sessionContext.requestId,
            roles: subject.roles,
            sessionId,
            tenantId: sessionContext.tenantId,
            userAgent: sessionContext.userAgent
          }),
          assertStaffSeatCapacity: vi.fn(async () => undefined),
          createAuditLogEntry: (
            actor,
            action,
            entityType,
            entityId,
            metadata
          ): AuditLogEntry => ({
            action,
            actorId: actor.id,
            actorName: actor.name,
            actorRoles: actor.roles,
            createdAt: "2026-06-14T00:00:00.000Z",
            entityId,
            entityType,
            id: `audit_prod_${action}`,
            metadata,
            requestId: actor.requestId,
            tenantId: actor.tenantId
          }),
          createSessionRecord: (sessionContext, subject, deviceName) =>
            session({
              deviceName,
              id: "session_prod_sso",
              ipAddress: sessionContext.ipAddress,
              roles: subject.roles,
              tenantId: sessionContext.tenantId,
              userEmail: subject.email,
              userId: subject.id,
              userName: subject.name
            }),
          loadState,
          persistSsoSessionCreationToPostgres,
          recordBlockedSessionAttempt: vi.fn(),
          resolveOrganizationUnitId: (_snapshot, unitId) => unitId,
          sessionPolicyBlockReason: vi.fn(),
          updateState
        },
        request: {
          claims: {
            role: "teacher"
          },
          deviceName: "Managed Mac",
          email: "New.Teacher@Northview.edu",
          name: "New Teacher"
        }
      });

      expect(result.session.id).toBe("session_prod_sso");
      expect(result.snapshot.sessions[0].id).toBe("session_prod_sso");
      expect(result.snapshot.teachers[0]).toMatchObject({
        email: "new.teacher@northview.edu",
        status: "active"
      });
      expect(persistSsoSessionCreationToPostgres).toHaveBeenCalledWith(
        expect.objectContaining({
          auditLog: expect.arrayContaining([
            expect.objectContaining({ action: "session.created" }),
            expect.objectContaining({ action: "sso.claims.evaluated" })
          ]),
          snapshot: expect.objectContaining({
            tenant: expect.objectContaining({ id: enterpriseSnapshot.tenant.id })
          })
        })
      );
    } finally {
      if (previousAppEnv === undefined) {
        delete process.env.APP_ENV;
      } else {
        process.env.APP_ENV = previousAppEnv;
      }

      if (previousBackend === undefined) {
        delete process.env.ENTERPRISE_STATE_BACKEND;
      } else {
        process.env.ENTERPRISE_STATE_BACKEND = previousBackend;
      }
    }

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
  });

  it("persists blocked production SSO attempts through PostgreSQL authority without file mutation", async () => {
    const previousAppEnv = process.env.APP_ENV;
    const previousBackend = process.env.ENTERPRISE_STATE_BACKEND;
    const baseSnapshot = ssoSessionSnapshot({
      sso: {
        ...enterpriseSnapshot.sso,
        status: "not_connected"
      }
    });
    const loadState = vi.fn(async () => {
      throw new Error("Blocked production SSO attempts must not load file-backed state.");
    });
    const updateState = vi.fn();
    const persistSsoSessionCreationToPostgres = vi.fn(async ({ snapshot }) => snapshot);
    const recordBlockedSessionAttempt = vi.fn();
    const createSessionRecord = vi.fn();

    process.env.APP_ENV = "production";
    process.env.ENTERPRISE_STATE_BACKEND = "postgres";

    try {
      await expect(
        runSsoSessionCreationWorkflow({
          baseSnapshot,
          context: {
            tenantId: enterpriseSnapshot.tenant.id
          },
          dependencies: {
            actorFromSessionSubject: (_context, subject, sessionId) => ({
              email: subject.email,
              id: subject.id,
              name: subject.name,
              organizationUnitId: subject.organizationUnitId,
              roles: subject.roles,
              sessionId,
              tenantId: _context.tenantId
            }),
            assertStaffSeatCapacity: vi.fn(),
            createAuditLogEntry: (
              actor,
              action,
              entityType,
              entityId,
              metadata
            ): AuditLogEntry => ({
              action,
              actorId: actor.id,
              actorName: actor.name,
              actorRoles: actor.roles,
              createdAt: "2026-06-14T00:00:00.000Z",
              entityId,
              entityType,
              id: `audit_blocked_${action}`,
              metadata,
              tenantId: actor.tenantId
            }),
            createSessionRecord,
            loadState,
            persistSsoSessionCreationToPostgres,
            recordBlockedSessionAttempt,
            resolveOrganizationUnitId: vi.fn(),
            sessionPolicyBlockReason: vi.fn(),
            updateState
          },
          request: {
            claims: {
              role: "teacher"
            },
            deviceName: "Managed Mac",
            email: "Teacher@Northview.edu",
            name: "Teacher"
          }
        })
      ).rejects.toThrow("SSO provider is not connected.");
    } finally {
      if (previousAppEnv === undefined) {
        delete process.env.APP_ENV;
      } else {
        process.env.APP_ENV = previousAppEnv;
      }

      if (previousBackend === undefined) {
        delete process.env.ENTERPRISE_STATE_BACKEND;
      } else {
        process.env.ENTERPRISE_STATE_BACKEND = previousBackend;
      }
    }

    expect(persistSsoSessionCreationToPostgres).toHaveBeenCalledWith(
      expect.objectContaining({
        auditLog: [expect.objectContaining({ action: "session.blocked" })],
        snapshot: expect.objectContaining({
          adminNotifications: [
            expect.objectContaining({
              category: "security",
              entityType: "session",
              severity: "critical"
            }),
            ...baseSnapshot.adminNotifications
          ]
        })
      })
    );
    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(recordBlockedSessionAttempt).not.toHaveBeenCalled();
    expect(createSessionRecord).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant SSO existing staff subjects before capacity or session creation", async () => {
    const crossTenantTeacher: TeacherSeat = {
      ...clone(enterpriseSnapshot.teachers[0]),
      email: "teacher@northview.edu",
      status: "active",
      tenantId: "tenant_escape"
    };
    const state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: ssoSessionSnapshot({
        teachers: [crossTenantTeacher]
      }),
      updatedAt: "2026-06-14T00:00:00.000Z"
    };
    const updateState = vi.fn();
    const assertStaffSeatCapacity = vi.fn();
    const createSessionRecord = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      runSsoSessionCreationWorkflow({
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: vi.fn(),
          assertStaffSeatCapacity,
          createAuditLogEntry,
          createSessionRecord,
          loadState: async () => state,
          recordBlockedSessionAttempt: vi.fn(),
          resolveOrganizationUnitId: vi.fn(),
          sessionPolicyBlockReason: vi.fn(),
          updateState
        },
        request: {
          claims: {
            role: "teacher"
          },
          deviceName: "Managed Mac",
          email: "teacher@northview.edu",
          name: "Teacher"
        }
      })
    ).rejects.toThrow("SSO staff subject is not scoped to the request tenant.");

    expect(updateState).not.toHaveBeenCalled();
    expect(assertStaffSeatCapacity).not.toHaveBeenCalled();
    expect(createSessionRecord).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant SSO capacity actors before seat capacity checks", async () => {
    const state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: ssoSessionSnapshot(),
      updatedAt: "2026-06-14T00:00:00.000Z"
    };
    const assertStaffSeatCapacity = vi.fn();
    const createSessionRecord = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      runSsoSessionCreationWorkflow({
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: (_context, subject, sessionId) => ({
            email: subject.email,
            id: subject.id,
            name: subject.name,
            organizationUnitId: subject.organizationUnitId,
            roles: subject.roles,
            sessionId,
            tenantId: "tenant_escape"
          }),
          assertStaffSeatCapacity,
          createAuditLogEntry,
          createSessionRecord,
          loadState: async () => state,
          recordBlockedSessionAttempt: vi.fn(),
          resolveOrganizationUnitId: (_snapshot, unitId) => unitId,
          sessionPolicyBlockReason: vi.fn(),
          updateState: vi.fn()
        },
        request: {
          claims: {
            role: "teacher"
          },
          deviceName: "Managed Mac",
          email: "new.teacher@northview.edu",
          name: "New Teacher"
        }
      })
    ).rejects.toThrow("SSO session actor is not scoped to the request tenant.");

    expect(assertStaffSeatCapacity).not.toHaveBeenCalled();
    expect(createSessionRecord).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant SSO session records before audit persistence", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: ssoSessionSnapshot(),
      updatedAt: "2026-06-14T00:00:00.000Z"
    };
    const updateState = vi.fn(async (mutator) => {
      state = mutator(state);
      return state;
    });
    const createAuditLogEntry = vi.fn();

    await expect(
      runSsoSessionCreationWorkflow({
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: (_context, subject, sessionId) => ({
            email: subject.email,
            id: subject.id,
            name: subject.name,
            organizationUnitId: subject.organizationUnitId,
            roles: subject.roles,
            sessionId,
            tenantId: _context.tenantId
          }),
          assertStaffSeatCapacity: vi.fn(async () => undefined),
          createAuditLogEntry,
          createSessionRecord: (_context, subject, deviceName) =>
            session({
              deviceName,
              id: "session_cross_tenant",
              roles: subject.roles,
              tenantId: "tenant_escape",
              userEmail: subject.email,
              userId: subject.id,
              userName: subject.name
            }),
          loadState: async () => state,
          recordBlockedSessionAttempt: vi.fn(),
          resolveOrganizationUnitId: (_snapshot, unitId) => unitId,
          sessionPolicyBlockReason: vi.fn(),
          updateState
        },
        request: {
          claims: {
            role: "teacher"
          },
          deviceName: "Managed Mac",
          email: "new.teacher@northview.edu",
          name: "New Teacher"
        }
      })
    ).rejects.toThrow("SSO session record is not scoped to the request tenant.");

    expect(updateState).toHaveBeenCalledTimes(1);
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });

  it("rejects cross-tenant SSO live snapshots before audit persistence", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: ssoSessionSnapshot(),
      updatedAt: "2026-06-14T00:00:00.000Z"
    };
    const createAuditLogEntry = vi.fn();

    await expect(
      runSsoSessionCreationWorkflow({
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: (_context, subject, sessionId) => ({
            email: subject.email,
            id: subject.id,
            name: subject.name,
            organizationUnitId: subject.organizationUnitId,
            roles: subject.roles,
            sessionId,
            tenantId: _context.tenantId
          }),
          assertStaffSeatCapacity: vi.fn(async () => undefined),
          createAuditLogEntry,
          createSessionRecord: (_context, subject, deviceName) =>
            session({
              deviceName,
              id: "session_live_cross_tenant",
              roles: subject.roles,
              tenantId: _context.tenantId,
              userEmail: subject.email,
              userId: subject.id,
              userName: subject.name
            }),
          loadState: async () => state,
          recordBlockedSessionAttempt: vi.fn(),
          resolveOrganizationUnitId: (_snapshot, unitId) => unitId,
          sessionPolicyBlockReason: vi.fn(),
          updateState: async (mutator) => {
            state = {
              ...state,
              snapshot: snapshotWithTenant(state.snapshot, "tenant_escape")
            };
            state = mutator(state);
            return state;
          }
        },
        request: {
          claims: {
            role: "teacher"
          },
          deviceName: "Managed Mac",
          email: "new.teacher@northview.edu",
          name: "New Teacher"
        }
      })
    ).rejects.toThrow("SSO session snapshot is not scoped to the request tenant.");

    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(state.auditLog).toEqual([]);
  });

  it("rejects stale SSO baselines when live provider disconnects before session creation", async () => {
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: ssoSessionSnapshot(),
      updatedAt: "2026-06-14T00:00:00.000Z"
    };
    const createSessionRecord = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      runSsoSessionCreationWorkflow({
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: (_context, subject, sessionId) => ({
            email: subject.email,
            id: subject.id,
            name: subject.name,
            organizationUnitId: subject.organizationUnitId,
            roles: subject.roles,
            sessionId,
            tenantId: _context.tenantId
          }),
          assertStaffSeatCapacity: vi.fn(async () => undefined),
          createAuditLogEntry,
          createSessionRecord,
          loadState: async () => state,
          recordBlockedSessionAttempt: vi.fn(),
          resolveOrganizationUnitId: (_snapshot, unitId) => unitId,
          sessionPolicyBlockReason: vi.fn(),
          updateState: async (mutator) => {
            state = {
              ...state,
              snapshot: {
                ...state.snapshot,
                sso: {
                  ...state.snapshot.sso,
                  status: "not_connected"
                }
              }
            };
            state = mutator(state);
            return state;
          }
        },
        request: {
          claims: {
            role: "teacher"
          },
          deviceName: "Managed Mac",
          email: "new.teacher@northview.edu",
          name: "New Teacher"
        }
      })
    ).rejects.toThrow("SSO provider is not connected.");

    expect(createSessionRecord).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(state.auditLog).toEqual([]);
  });

  it("rejects stale SSO baselines when live capacity needs an unchecked seat", async () => {
    const existingTeacher: TeacherSeat = {
      ...clone(enterpriseSnapshot.teachers[0]),
      email: "new.teacher@northview.edu",
      status: "active"
    };
    let state: EnterpriseStateFile = {
      auditLog: [],
      schemaVersion: 1,
      snapshot: ssoSessionSnapshot({
        teachers: [existingTeacher]
      }),
      updatedAt: "2026-06-14T00:00:00.000Z"
    };
    const assertStaffSeatCapacity = vi.fn();
    const createSessionRecord = vi.fn();
    const createAuditLogEntry = vi.fn();

    await expect(
      runSsoSessionCreationWorkflow({
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: (_context, subject, sessionId) => ({
            email: subject.email,
            id: subject.id,
            name: subject.name,
            organizationUnitId: subject.organizationUnitId,
            roles: subject.roles,
            sessionId,
            tenantId: _context.tenantId
          }),
          assertStaffSeatCapacity,
          createAuditLogEntry,
          createSessionRecord,
          loadState: async () => state,
          recordBlockedSessionAttempt: vi.fn(),
          resolveOrganizationUnitId: (_snapshot, unitId) => unitId,
          sessionPolicyBlockReason: vi.fn(),
          updateState: async (mutator) => {
            state = {
              ...state,
              snapshot: {
                ...state.snapshot,
                teachers: []
              }
            };
            state = mutator(state);
            return state;
          }
        },
        request: {
          claims: {
            role: "teacher"
          },
          deviceName: "Managed Mac",
          email: "new.teacher@northview.edu",
          name: "New Teacher"
        }
      })
    ).rejects.toThrow("SSO session capacity must be rechecked against live tenant state.");

    expect(assertStaffSeatCapacity).not.toHaveBeenCalled();
    expect(createSessionRecord).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
    expect(state.auditLog).toEqual([]);
  });

  it("rejects malformed SSO session input before state access", async () => {
    const loadState = vi.fn(async () => {
      throw new Error("loadState should not run for invalid SSO session input.");
    });
    const updateState = vi.fn();
    const createAuditLogEntry = vi.fn();
    const assertStaffSeatCapacity = vi.fn();

    await expect(
      runSsoSessionCreationWorkflow({
        context: {
          tenantId: enterpriseSnapshot.tenant.id
        },
        dependencies: {
          actorFromSessionSubject: vi.fn(),
          assertStaffSeatCapacity,
          createAuditLogEntry,
          createSessionRecord: vi.fn(),
          loadState,
          recordBlockedSessionAttempt: vi.fn(),
          resolveOrganizationUnitId: vi.fn(),
          sessionPolicyBlockReason: vi.fn(),
          updateState
        },
        request: {
          claims: {
            role: "teacher\u0000"
          },
          deviceName: "SSO\u0000Browser",
          email: "not-an-email",
          tenantId: "tenant_escape"
        } as never
      })
    ).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining("Enterprise SSO session input is invalid")
    });

    expect(loadState).not.toHaveBeenCalled();
    expect(updateState).not.toHaveBeenCalled();
    expect(assertStaffSeatCapacity).not.toHaveBeenCalled();
    expect(createAuditLogEntry).not.toHaveBeenCalled();
  });
});
