import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseInvitation,
  EnterpriseSession,
  EnterpriseSnapshot,
  TeacherSeat
} from "../../src/features/enterprise/types";
import type { EnterpriseActor } from "../enterprise/enterpriseActor";
import { verifyEnterpriseInvitationCreateAuthorizationInTransaction } from "../enterprise/enterpriseInvitationCreateAuthorization";
import {
  buildIdentityUserMirrorRows,
  persistEnterpriseIdentityMutationDeltaToPostgres,
  resolveInvitationTokenPreview
} from "../enterprise/enterprisePostgresIdentityWrites";
import { legacyIdToUuid } from "./legacyIds";

type EnterpriseIdentityAuthRaceScenarioName =
  | "invitation_accept_after_deprovision"
  | "invitation_create_after_role_revoke"
  | "sso_after_deprovision";

type EnterpriseIdentityDeprovisionRaceScenarioName = Exclude<
  EnterpriseIdentityAuthRaceScenarioName,
  "invitation_create_after_role_revoke"
>;

export interface EnterpriseIdentityAuthRaceScenarioEvidence {
  authErrorStatus?: number;
  authRejected: boolean;
  invitationStatus?: string;
  lockObserved: boolean;
  name: EnterpriseIdentityAuthRaceScenarioName;
  roleCount?: number;
  sessionCount: number;
  userDeprovisionedAtPresent: boolean;
  userStatus?: string;
}

export interface EnterpriseIdentityAuthRaceEvidence {
  scenarios: EnterpriseIdentityAuthRaceScenarioEvidence[];
}

export interface EnterpriseIdentityAuthRaceEvaluation {
  failures: string[];
  valid: boolean;
}

const requiredRaceScenarios: EnterpriseIdentityAuthRaceScenarioName[] = [
  "sso_after_deprovision",
  "invitation_accept_after_deprovision",
  "invitation_create_after_role_revoke"
];

const deprovisionRaceScenarios: EnterpriseIdentityDeprovisionRaceScenarioName[] = [
  "sso_after_deprovision",
  "invitation_accept_after_deprovision"
];

const raceSessionTokenHash = `sha256:${"f".repeat(64)}`;

export function evaluateEnterpriseIdentityAuthRaceEvidence(
  evidence: EnterpriseIdentityAuthRaceEvidence
): EnterpriseIdentityAuthRaceEvaluation {
  const scenarios = new Map(evidence.scenarios.map((scenario) => [scenario.name, scenario]));
  const failures: string[] = [];

  for (const name of requiredRaceScenarios) {
    const scenario = scenarios.get(name);

    if (!scenario) {
      failures.push(`${name}:scenario_missing`);
      continue;
    }

    if (!scenario.lockObserved) failures.push(`${name}:lock_not_observed`);
    if (!scenario.authRejected) failures.push(`${name}:auth_write_not_rejected`);
    if (scenario.authErrorStatus !== 409) failures.push(`${name}:auth_write_not_conflict`);
    if (name === "invitation_create_after_role_revoke") {
      if (scenario.userStatus !== "active") failures.push(`${name}:user_not_active`);
      if (scenario.userDeprovisionedAtPresent) {
        failures.push(`${name}:unexpected_deprovision_timestamp`);
      }
      if (scenario.sessionCount !== 1) failures.push(`${name}:session_authority_changed`);
      if (scenario.roleCount !== 0) failures.push(`${name}:role_not_revoked`);
      if (scenario.invitationStatus !== undefined) {
        failures.push(`${name}:invitation_created`);
      }
      continue;
    }

    if (scenario.userStatus !== "deprovisioned") failures.push(`${name}:user_reactivated`);
    if (!scenario.userDeprovisionedAtPresent) {
      failures.push(`${name}:deprovision_timestamp_missing`);
    }
    if (scenario.sessionCount !== 0) failures.push(`${name}:session_issued`);
    if (
      name === "invitation_accept_after_deprovision" &&
      scenario.invitationStatus !== "pending"
    ) {
      failures.push(`${name}:invitation_lifecycle_changed`);
    }
  }

  return { failures, valid: failures.length === 0 };
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function userUuid(externalKey: string): string {
  return legacyIdToUuid("enterprise_user", externalKey);
}

function invitationUuid(externalKey: string): string {
  return legacyIdToUuid("enterprise_invitation", externalKey);
}

function sessionUuid(externalKey: string): string {
  return legacyIdToUuid("enterprise_session", externalKey);
}

function raceSnapshotBase(tenantExternalKey: string): EnterpriseSnapshot {
  const snapshot = clone(enterpriseSnapshot);
  snapshot.tenant.id = tenantExternalKey;
  return snapshot;
}

function raceTeacher(input: {
  externalKey: string;
  now: string;
  roles?: TeacherSeat["roles"];
  status: "active" | "invited";
  tenantExternalKey: string;
}): TeacherSeat {
  return {
    email: `${input.externalKey}@race.invalid`,
    id: input.externalKey,
    lastActiveAt: input.now,
    name: "Identity Race Verification",
    resourcesCreated: 0,
    roles: input.roles ? [...input.roles] : ["teacher"],
    status: input.status,
    tenantId: input.tenantExternalKey
  };
}

function raceSession(input: {
  externalKey: string;
  now: string;
  teacher: TeacherSeat;
  tenantExternalKey: string;
}): EnterpriseSession {
  return {
    createdAt: input.now,
    deviceName: "Race verification device",
    expiresAt: new Date(Date.parse(input.now) + 60 * 60 * 1_000).toISOString(),
    id: input.externalKey,
    ipAddress: "127.0.0.1",
    lastSeenAt: input.now,
    roles: [...input.teacher.roles],
    status: "active",
    tenantId: input.tenantExternalKey,
    userEmail: input.teacher.email,
    userId: input.teacher.id,
    userName: input.teacher.name
  };
}

function raceInvitation(input: {
  externalKey: string;
  now: string;
  teacher: TeacherSeat;
  tenantExternalKey: string;
}): EnterpriseInvitation {
  return {
    createdAt: input.now,
    email: input.teacher.email,
    expiresAt: new Date(Date.parse(input.now) + 24 * 60 * 60 * 1_000).toISOString(),
    id: input.externalKey,
    invitedById: input.teacher.id,
    invitedByName: input.teacher.name,
    name: input.teacher.name,
    roles: [...input.teacher.roles],
    status: "pending",
    tenantId: input.tenantExternalKey,
    tokenPreview: `RACE${randomUUID().replaceAll("-", "").slice(0, 27).toUpperCase()}`
  };
}

async function withTenantTransaction<T>(
  client: PoolClient,
  tenantId: string,
  callback: () => Promise<T>
): Promise<T> {
  await client.query("BEGIN");
  let committed = false;

  try {
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    const result = await callback();
    await client.query("COMMIT");
    committed = true;
    return result;
  } finally {
    if (!committed) {
      await client.query("ROLLBACK").catch(() => undefined);
    }
  }
}

async function prepareRaceFixture(input: {
  existingSession?: EnterpriseSession;
  fixturePool: Pool;
  invitation?: EnterpriseInvitation;
  previousSnapshot: EnterpriseSnapshot;
  teacher: TeacherSeat;
  tenantId: string;
}): Promise<void> {
  const client = await input.fixturePool.connect();

  try {
    await withTenantTransaction(client, input.tenantId, async () => {
      const mirror = buildIdentityUserMirrorRows(input.previousSnapshot)
        .find((row) => row.externalKey === input.teacher.id);

      if (!mirror) throw new Error("Race verification user mirror was not built.");

      await client.query(
        `
          INSERT INTO enterprise_users (
            id, tenant_id, organization_unit_id, external_key, email, name,
            user_type, status, metadata, deprovisioned_at, deleted_at
          )
          VALUES ($1, $2, NULL, $3, $4, $5, $6, $7, $8::JSONB, NULL, NULL)
        `,
        [
          userUuid(mirror.externalKey),
          input.tenantId,
          mirror.externalKey,
          mirror.email ?? null,
          mirror.name,
          mirror.userType,
          mirror.status,
          JSON.stringify(mirror.metadata)
        ]
      );
      for (const role of mirror.roles) {
        await client.query(
          `
            INSERT INTO enterprise_user_roles (tenant_id, user_id, role)
            VALUES ($1, $2, $3)
          `,
          [input.tenantId, userUuid(mirror.externalKey), role]
        );
      }

      if (input.existingSession) {
        await client.query(
          `
            INSERT INTO enterprise_sessions (
              id, tenant_id, user_id, external_key, status, device_name,
              ip_address, user_agent, created_at, last_seen_at, expires_at,
              revoked_at, token_hash, metadata
            )
            VALUES (
              $1, $2, $3, $4, 'active', $5, $6::inet, NULL,
              $7::TIMESTAMPTZ, $8::TIMESTAMPTZ, $9::TIMESTAMPTZ,
              NULL, $10, $11::JSONB
            )
          `,
          [
            sessionUuid(input.existingSession.id),
            input.tenantId,
            userUuid(input.teacher.id),
            input.existingSession.id,
            input.existingSession.deviceName,
            input.existingSession.ipAddress || null,
            input.existingSession.createdAt,
            input.existingSession.lastSeenAt,
            input.existingSession.expiresAt,
            raceSessionTokenHash,
            JSON.stringify({
              roles: input.existingSession.roles,
              source: "identity_auth_race_verifier"
            })
          ]
        );
      }

      if (input.invitation) {
        await client.query(
          `
            INSERT INTO enterprise_invitations (
              id, tenant_id, invited_by_user_id, accepted_by_user_id,
              external_key, email, name, roles, status, token_preview,
              expires_at, accepted_at, revoked_at, metadata, created_at, deleted_at
            )
            VALUES (
              $1, $2, $3, NULL, $4, $5, $6, $7::JSONB, 'pending', $8,
              $9::TIMESTAMPTZ, NULL, NULL, $10::JSONB, $11::TIMESTAMPTZ, NULL
            )
          `,
          [
            invitationUuid(input.invitation.id),
            input.tenantId,
            userUuid(input.teacher.id),
            input.invitation.id,
            input.invitation.email,
            input.invitation.name ?? null,
            JSON.stringify(input.invitation.roles),
            resolveInvitationTokenPreview(input.invitation),
            input.invitation.expiresAt,
            JSON.stringify({
              invitedByName: input.invitation.invitedByName,
              legacyId: input.invitation.id,
              tokenPreviewSource: "snapshot"
            }),
            input.invitation.createdAt
          ]
        );
      }
    });
  } finally {
    client.release();
  }
}

async function waitForRowLock(
  observer: PoolClient,
  backendPid: number,
  timeoutMs = 5_000
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const result = await observer.query<{ wait_event_type: string | null }>(
      `SELECT wait_event_type FROM pg_stat_activity WHERE pid = $1`,
      [backendPid]
    );

    if (result.rows[0]?.wait_event_type === "Lock") return true;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  return false;
}

async function readRaceState(input: {
  invitation?: EnterpriseInvitation;
  runtimePool: Pool;
  session: EnterpriseSession;
  teacher: TeacherSeat;
  tenantId: string;
}): Promise<Pick<
  EnterpriseIdentityAuthRaceScenarioEvidence,
  | "invitationStatus"
  | "roleCount"
  | "sessionCount"
  | "userDeprovisionedAtPresent"
  | "userStatus"
>> {
  const client = await input.runtimePool.connect();

  try {
    return withTenantTransaction(client, input.tenantId, async () => {
      const user = await client.query<{
        deprovisioned_at: Date | null;
        status: string;
      }>(
        `
          SELECT status, deprovisioned_at
          FROM enterprise_users
          WHERE tenant_id = $1 AND id = $2
        `,
        [input.tenantId, userUuid(input.teacher.id)]
      );
      const session = await client.query<{ count: string }>(
        `
          SELECT COUNT(*)::TEXT AS count
          FROM enterprise_sessions
          WHERE tenant_id = $1 AND id = $2
        `,
        [input.tenantId, sessionUuid(input.session.id)]
      );
      const roles = await client.query<{ count: string }>(
        `
          SELECT COUNT(*)::TEXT AS count
          FROM enterprise_user_roles
          WHERE tenant_id = $1 AND user_id = $2
        `,
        [input.tenantId, userUuid(input.teacher.id)]
      );
      const invitation = input.invitation
        ? await client.query<{ status: string }>(
            `
              SELECT status
              FROM enterprise_invitations
              WHERE tenant_id = $1 AND id = $2
            `,
            [input.tenantId, invitationUuid(input.invitation.id)]
          )
        : undefined;

      return {
        invitationStatus: invitation?.rows[0]?.status,
        roleCount: Number(roles.rows[0]?.count ?? 0),
        sessionCount: Number(session.rows[0]?.count ?? 0),
        userDeprovisionedAtPresent: Boolean(user.rows[0]?.deprovisioned_at),
        userStatus: user.rows[0]?.status
      };
    });
  } finally {
    client.release();
  }
}

async function cleanupRaceFixture(input: {
  fixturePool: Pool;
  invitation?: EnterpriseInvitation;
  session: EnterpriseSession;
  teacher: TeacherSeat;
  tenantId: string;
}): Promise<void> {
  const client = await input.fixturePool.connect();

  try {
    await withTenantTransaction(client, input.tenantId, async () => {
      await client.query(
        "DELETE FROM enterprise_sessions WHERE tenant_id = $1 AND id = $2",
        [input.tenantId, sessionUuid(input.session.id)]
      );
      if (input.invitation) {
        await client.query(
          "DELETE FROM enterprise_invitations WHERE tenant_id = $1 AND id = $2",
          [input.tenantId, invitationUuid(input.invitation.id)]
        );
      }
      await client.query(
        "DELETE FROM enterprise_user_roles WHERE tenant_id = $1 AND user_id = $2",
        [input.tenantId, userUuid(input.teacher.id)]
      );
      const deletedUser = await client.query(
        "DELETE FROM enterprise_users WHERE tenant_id = $1 AND id = $2",
        [input.tenantId, userUuid(input.teacher.id)]
      );
      if (deletedUser.rowCount !== 1) {
        throw new Error("Race verification fixture cleanup did not remove its user.");
      }
    });
  } finally {
    client.release();
  }
}

function errorStatus(error: unknown): number | undefined {
  return typeof error === "object" && error !== null && "status" in error
    ? Number((error as { status?: unknown }).status)
    : undefined;
}

async function runDeprovisionRace(input: {
  fixturePool: Pool;
  invitation?: EnterpriseInvitation;
  name: EnterpriseIdentityDeprovisionRaceScenarioName;
  nextSnapshot: EnterpriseSnapshot;
  runtimePool: Pool;
  previousSnapshot: EnterpriseSnapshot;
  session: EnterpriseSession;
  teacher: TeacherSeat;
  tenantId: string;
}): Promise<EnterpriseIdentityAuthRaceScenarioEvidence> {
  await prepareRaceFixture(input);
  const locker = await input.runtimePool.connect();
  const auth = await input.runtimePool.connect();
  const observer = await input.runtimePool.connect();
  let lockerCommitted = false;

  try {
    await locker.query("BEGIN");
    await locker.query("SELECT set_config('app.tenant_id', $1, true)", [input.tenantId]);
    const deprovisioned = await locker.query(
      `
        UPDATE enterprise_users
        SET status = 'deprovisioned', deprovisioned_at = now(), updated_at = now()
        WHERE tenant_id = $1 AND id = $2
        RETURNING id
      `,
      [input.tenantId, userUuid(input.teacher.id)]
    );
    if (deprovisioned.rows.length !== 1) {
      throw new Error("Race verification could not lock the user for deprovisioning.");
    }

    await auth.query("BEGIN");
    await auth.query("SET LOCAL lock_timeout = '5s'");
    const pidResult = await auth.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
    const backendPid = pidResult.rows[0]?.pid;
    if (!backendPid) throw new Error("Race verification auth backend PID was unavailable.");

    const authOutcome = persistEnterpriseIdentityMutationDeltaToPostgres({
      auditLog: [],
      client: auth,
      options: {
        sessionTokenHashes: new Map([
          [input.session.id, raceSessionTokenHash]
        ])
      },
      previousSnapshot: input.previousSnapshot,
      snapshot: input.nextSnapshot
    }).then(
      () => ({ rejected: false as const, status: undefined }),
      (error: unknown) => ({ rejected: true as const, status: errorStatus(error) })
    );

    const lockObserved = await waitForRowLock(observer, backendPid);
    await locker.query("COMMIT");
    lockerCommitted = true;
    const outcome = await authOutcome;
    await auth.query("ROLLBACK");
    const state = await readRaceState(input);

    return {
      authErrorStatus: outcome.status,
      authRejected: outcome.rejected,
      lockObserved,
      name: input.name,
      ...state
    };
  } finally {
    if (!lockerCommitted) await locker.query("ROLLBACK").catch(() => undefined);
    await auth.query("ROLLBACK").catch(() => undefined);
    locker.release();
    auth.release();
    observer.release();
    await cleanupRaceFixture(input);
  }
}

async function runInvitationCreateRoleRevokeRace(input: {
  actor: EnterpriseActor;
  fixturePool: Pool;
  invitation: EnterpriseInvitation;
  nextSnapshot: EnterpriseSnapshot;
  previousSnapshot: EnterpriseSnapshot;
  runtimePool: Pool;
  session: EnterpriseSession;
  teacher: TeacherSeat;
  tenantId: string;
}): Promise<EnterpriseIdentityAuthRaceScenarioEvidence> {
  await prepareRaceFixture({
    existingSession: input.session,
    fixturePool: input.fixturePool,
    previousSnapshot: input.previousSnapshot,
    teacher: input.teacher,
    tenantId: input.tenantId
  });
  const locker = await input.runtimePool.connect();
  const auth = await input.runtimePool.connect();
  const observer = await input.runtimePool.connect();
  let lockerCommitted = false;

  try {
    await locker.query("BEGIN");
    await locker.query("SELECT set_config('app.tenant_id', $1, true)", [input.tenantId]);
    const revoked = await locker.query(
      `
        DELETE FROM enterprise_user_roles
        WHERE tenant_id = $1 AND user_id = $2 AND role = 'owner'
        RETURNING role
      `,
      [input.tenantId, userUuid(input.teacher.id)]
    );
    if (revoked.rows.length !== 1) {
      throw new Error("Race verification could not lock the role for revocation.");
    }

    await auth.query("BEGIN");
    await auth.query("SET LOCAL lock_timeout = '5s'");
    const pidResult = await auth.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
    const backendPid = pidResult.rows[0]?.pid;
    if (!backendPid) throw new Error("Race verification auth backend PID was unavailable.");

    const authOutcome = persistEnterpriseIdentityMutationDeltaToPostgres({
      auditLog: [],
      beforePersist: ({ client, tenantId }) =>
        verifyEnterpriseInvitationCreateAuthorizationInTransaction({
          actor: input.actor,
          client,
          tenantId
        }),
      client: auth,
      previousSnapshot: input.previousSnapshot,
      snapshot: input.nextSnapshot
    }).then(
      () => ({ rejected: false as const, status: undefined }),
      (error: unknown) => ({ rejected: true as const, status: errorStatus(error) })
    );

    const lockObserved = await waitForRowLock(observer, backendPid);
    await locker.query("COMMIT");
    lockerCommitted = true;
    const outcome = await authOutcome;
    await auth.query("ROLLBACK");
    const state = await readRaceState({
      invitation: input.invitation,
      runtimePool: input.runtimePool,
      session: input.session,
      teacher: input.teacher,
      tenantId: input.tenantId
    });

    return {
      authErrorStatus: outcome.status,
      authRejected: outcome.rejected,
      lockObserved,
      name: "invitation_create_after_role_revoke",
      ...state
    };
  } finally {
    if (!lockerCommitted) await locker.query("ROLLBACK").catch(() => undefined);
    await auth.query("ROLLBACK").catch(() => undefined);
    locker.release();
    auth.release();
    observer.release();
    await cleanupRaceFixture({
      fixturePool: input.fixturePool,
      invitation: input.invitation,
      session: input.session,
      teacher: input.teacher,
      tenantId: input.tenantId
    });
  }
}

function buildRaceScenario(input: {
  name: EnterpriseIdentityDeprovisionRaceScenarioName;
  tenantExternalKey: string;
}): {
  invitation?: EnterpriseInvitation;
  nextSnapshot: EnterpriseSnapshot;
  previousSnapshot: EnterpriseSnapshot;
  session: EnterpriseSession;
  teacher: TeacherSeat;
} {
  const suffix = randomUUID().replaceAll("-", "");
  const now = new Date().toISOString();
  const teacher = raceTeacher({
    externalKey: `race_teacher_${suffix}`,
    now,
    status: input.name === "sso_after_deprovision" ? "active" : "invited",
    tenantExternalKey: input.tenantExternalKey
  });
  const session = raceSession({
    externalKey: `race_session_${suffix}`,
    now,
    teacher,
    tenantExternalKey: input.tenantExternalKey
  });
  const invitation = input.name === "invitation_accept_after_deprovision"
    ? raceInvitation({
        externalKey: `race_invitation_${suffix}`,
        now,
        teacher,
        tenantExternalKey: input.tenantExternalKey
      })
    : undefined;
  const previousSnapshot = raceSnapshotBase(input.tenantExternalKey);
  previousSnapshot.teachers = [...previousSnapshot.teachers, teacher];
  previousSnapshot.sessions = [...previousSnapshot.sessions];
  if (invitation) previousSnapshot.invitations = [...previousSnapshot.invitations, invitation];
  const nextSnapshot = clone(previousSnapshot);
  const nextTeacher = nextSnapshot.teachers.find(({ id }) => id === teacher.id)!;
  nextTeacher.lastActiveAt = new Date(Date.parse(now) + 1_000).toISOString();
  nextTeacher.status = "active";
  if (input.name === "sso_after_deprovision") {
    nextTeacher.roles = ["teacher", "reviewer"];
  }
  nextSnapshot.sessions = [...nextSnapshot.sessions, session];
  if (invitation) {
    nextSnapshot.invitations = nextSnapshot.invitations.map((candidate) =>
      candidate.id === invitation.id
        ? {
            ...candidate,
            acceptedAt: nextTeacher.lastActiveAt,
            acceptedByUserId: teacher.id,
            status: "accepted"
          }
        : candidate
    );
  }

  return { invitation, nextSnapshot, previousSnapshot, session, teacher };
}

function buildInvitationCreateRoleRevokeScenario(tenantExternalKey: string): {
  actor: EnterpriseActor;
  invitation: EnterpriseInvitation;
  nextSnapshot: EnterpriseSnapshot;
  previousSnapshot: EnterpriseSnapshot;
  session: EnterpriseSession;
  teacher: TeacherSeat;
} {
  const suffix = randomUUID().replaceAll("-", "");
  const now = new Date().toISOString();
  const teacher = raceTeacher({
    externalKey: `race_inviter_${suffix}`,
    now,
    roles: ["owner"],
    status: "active",
    tenantExternalKey
  });
  const session = raceSession({
    externalKey: `race_create_session_${suffix}`,
    now,
    teacher,
    tenantExternalKey
  });
  const invitation = raceInvitation({
    externalKey: `race_create_invitation_${suffix}`,
    now,
    teacher,
    tenantExternalKey
  });
  const previousSnapshot = raceSnapshotBase(tenantExternalKey);
  previousSnapshot.teachers = [...previousSnapshot.teachers, teacher];
  previousSnapshot.sessions = [...previousSnapshot.sessions, session];
  const nextSnapshot = clone(previousSnapshot);
  nextSnapshot.invitations = [...nextSnapshot.invitations, invitation];
  const actor: EnterpriseActor = {
    email: teacher.email,
    id: teacher.id,
    name: teacher.name,
    roles: ["owner"],
    sessionId: session.id,
    sessionTokenHash: raceSessionTokenHash,
    tenantId: tenantExternalKey
  };

  return { actor, invitation, nextSnapshot, previousSnapshot, session, teacher };
}

export async function verifyEnterpriseIdentityAuthDeprovisionRaces(input: {
  fixturePool: Pool;
  runtimePool: Pool;
  tenantExternalKey: string;
  tenantId: string;
}): Promise<EnterpriseIdentityAuthRaceEvidence> {
  const expectedTenantId = legacyIdToUuid(
    "enterprise_tenant",
    input.tenantExternalKey
  );

  if (expectedTenantId !== input.tenantId) {
    throw new Error("Race verification tenant UUID authority did not match the tenant key.");
  }

  const scenarios: EnterpriseIdentityAuthRaceScenarioEvidence[] = [];

  for (const name of deprovisionRaceScenarios) {
    const scenario = buildRaceScenario({ name, tenantExternalKey: input.tenantExternalKey });
    scenarios.push(await runDeprovisionRace({
      ...scenario,
      fixturePool: input.fixturePool,
      name,
      runtimePool: input.runtimePool,
      tenantId: input.tenantId
    }));
  }

  const invitationCreateScenario = buildInvitationCreateRoleRevokeScenario(
    input.tenantExternalKey
  );
  scenarios.push(await runInvitationCreateRoleRevokeRace({
    ...invitationCreateScenario,
    fixturePool: input.fixturePool,
    runtimePool: input.runtimePool,
    tenantId: input.tenantId
  }));

  return { scenarios };
}
