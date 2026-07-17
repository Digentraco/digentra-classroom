import { randomUUID } from "crypto";
import { Request } from "express";
import {
  EnterprisePermission,
  EnterpriseRole,
  EnterpriseSession,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import { redactEnterpriseKnownCredentialText } from "../../src/features/enterprise/enterpriseSecretTextRedaction";
import type { EnterpriseActor } from "./enterpriseActor";
import {
  getEnterpriseSessionAuthorityRecord,
  shouldRequirePostgresEnterpriseSessionAuthority
} from "./enterpriseSessionAuthority";
import {
  shouldRequireSignedEnterpriseSessionProof,
  enterpriseSessionTokenHash,
  verifyEnterpriseSessionToken,
  verifyEnterpriseSessionTokenHash
} from "./enterpriseSessionTokens";
import { enterpriseSessionTokenFromCookie } from "./enterpriseSessionCookies";
import { enterpriseSessionCredentialCustodyForClient } from "../../src/features/enterprise/enterpriseSessionResponsePolicy";

const enterpriseRoles: EnterpriseRole[] = [
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
];
const enterpriseRequestIdPattern = /^[a-zA-Z0-9._:-]{1,120}$/;
const enterpriseUserAgentMaxLength = 256;
const enterprisePrintableHeaderPattern = /^[\x20-\x7e]+$/;
const enterpriseRedactedEvidenceValue = "[redacted]";
const enterpriseSensitiveEvidencePattern =
  /\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/-]+=*|\bsk-(?:proj-)?[A-Za-z0-9_-]{16,}\b|\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b|\bvault:\/\/[^\s,;]+|\bpostgres:\/\/[^\s,;]+/i;
const enterpriseSessionProofMaxLength = 1024;
const enterpriseSessionProofPattern = /^dst1\.[A-Za-z0-9_-]{16,768}\.[A-Za-z0-9_-]{32,128}$/;
const enterpriseIdentityHeaderPattern = /^[A-Za-z0-9_.:-]{1,160}$/;
const generatedEnterpriseRequestIds = new WeakMap<Request, string>();

function shouldRequireTenantHeader(): boolean {
  return process.env.REQUIRE_TENANT_HEADER === "true" || process.env.NODE_ENV === "production";
}

function shouldRequireEnterpriseSession(): boolean {
  return process.env.REQUIRE_ENTERPRISE_SESSION === "true" || process.env.NODE_ENV === "production";
}

function shouldAllowRoleOverride(): boolean {
  return process.env.ALLOW_ROLE_OVERRIDE === "true" && process.env.NODE_ENV !== "production";
}

export class AuthorizationError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = "AuthorizationError";
  }
}

function isEnterpriseRole(value: string | undefined): value is EnterpriseRole {
  return !!value && enterpriseRoles.includes(value as EnterpriseRole);
}

function sanitizedEnterpriseRequestId(value: string | undefined): string | undefined {
  const trimmed = value?.trim();

  if (!trimmed) {
    return undefined;
  }

  return enterpriseRequestIdPattern.test(trimmed) ? trimmed : undefined;
}

function containsSensitiveEnterpriseEvidence(value: string): boolean {
  return (
    enterpriseSensitiveEvidencePattern.test(value) ||
    redactEnterpriseKnownCredentialText(value, enterpriseRedactedEvidenceValue) !== value
  );
}

function sanitizedEnterpriseUserAgent(value: string | undefined): string | undefined {
  const trimmed = value?.trim();

  if (!trimmed) {
    return undefined;
  }

  if (
    trimmed.length > enterpriseUserAgentMaxLength ||
    !enterprisePrintableHeaderPattern.test(trimmed) ||
    containsSensitiveEnterpriseEvidence(trimmed)
  ) {
    return undefined;
  }

  return trimmed;
}

function sanitizedEnterpriseSessionProof(value: string | undefined): string | undefined {
  const trimmed = value?.trim();

  if (!trimmed) {
    return undefined;
  }

  if (
    trimmed.length > enterpriseSessionProofMaxLength ||
    !enterpriseSessionProofPattern.test(trimmed)
  ) {
    throw new AuthorizationError(401, "Signed enterprise session proof is invalid.");
  }

  return trimmed;
}

function generatedEnterpriseRequestId(request: Request): string {
  const existing = generatedEnterpriseRequestIds.get(request);

  if (existing) {
    return existing;
  }

  const generated = `req_${randomUUID()}`;
  generatedEnterpriseRequestIds.set(request, generated);
  return generated;
}

function requestId(request: Request): string {
  return sanitizedEnterpriseRequestId(request.header("x-digentra-request-id")) ?? generatedEnterpriseRequestId(request);
}

function enterpriseIdentityHeader(value: string | undefined, invalidMessage: string): string | undefined {
  const trimmed = value?.trim();

  if (!trimmed) {
    return undefined;
  }

  if (!enterpriseIdentityHeaderPattern.test(trimmed)) {
    throw new AuthorizationError(400, invalidMessage);
  }

  return trimmed;
}

function normalizeNetworkAddress(value: string | undefined): string | undefined {
  const trimmed = value?.trim().toLowerCase();

  if (!trimmed) {
    return undefined;
  }

  return trimmed.startsWith("::ffff:") ? trimmed.slice("::ffff:".length) : trimmed;
}

function requestIpAddress(request: Request): string | undefined {
  return normalizeNetworkAddress(request.socket?.remoteAddress || request.ip);
}

function requestSessionProof(request: Request): string | undefined {
  const explicitProof = sanitizedEnterpriseSessionProof(request.header("x-digentra-session-token"));

  if (explicitProof) {
    return explicitProof;
  }

  if (enterpriseSessionCredentialCustodyForClient(request) === "native-bearer") {
    return undefined;
  }

  const cookieProof = sanitizedEnterpriseSessionProof(enterpriseSessionTokenFromCookie(request));

  if (cookieProof) {
    return cookieProof;
  }

  const authorization = request.header("authorization")?.trim();
  const bearerMatch = authorization?.match(/^Bearer\s+(.+)$/i);

  return sanitizedEnterpriseSessionProof(bearerMatch?.[1]);
}

function requestActorUserId(request: Request): string | undefined {
  return enterpriseIdentityHeader(
    request.header("x-digentra-user-id"),
    "Invalid enterprise actor header."
  );
}

function requestSessionId(request: Request): string | undefined {
  return enterpriseIdentityHeader(
    request.header("x-digentra-session-id"),
    "Invalid enterprise session header."
  );
}

function requestRoleOverride(request: Request): string | undefined {
  return enterpriseIdentityHeader(
    request.header("x-digentra-role"),
    "Invalid enterprise role header."
  );
}

function assertRequestActorHeaderMatchesSession(
  requestUserId: string | undefined,
  session: EnterpriseSession
): void {
  if (requestUserId && requestUserId !== session.userId) {
    throw new AuthorizationError(401, "Enterprise session does not match requested actor.");
  }
}

function resolveRequestTenantId(snapshot: EnterpriseSnapshot, request: Request): string {
  const tenantId = enterpriseIdentityHeader(
    request.header("x-digentra-tenant-id"),
    "Invalid enterprise tenant header."
  );

  if (!tenantId) {
    if (shouldRequireTenantHeader()) {
      throw new AuthorizationError(400, "Tenant header is required for enterprise requests.");
    }

    return snapshot.tenant.id;
  }

  if (tenantId !== snapshot.tenant.id) {
    throw new AuthorizationError(403, "Request tenant does not match this enterprise workspace.");
  }

  return tenantId;
}

export function getEnterpriseRequestContext(snapshot: EnterpriseSnapshot, request: Request) {
  return {
    tenantId: resolveRequestTenantId(snapshot, request),
    requestId: requestId(request),
    ipAddress: requestIpAddress(request),
    userAgent: sanitizedEnterpriseUserAgent(request.header("user-agent"))
  };
}

function resolveRoleOverride(request: Request): EnterpriseRole | undefined {
  const roleOverride = requestRoleOverride(request);

  if (!roleOverride) {
    return undefined;
  }

  if (!shouldAllowRoleOverride()) {
    throw new AuthorizationError(403, "Role override headers are disabled for this environment.");
  }

  if (!isEnterpriseRole(roleOverride)) {
    throw new AuthorizationError(400, "Role override header is not a recognized enterprise role.");
  }

  return roleOverride;
}

function applyRoleOverride(
  actor: EnterpriseActor,
  roleOverride?: EnterpriseRole
): EnterpriseActor {
  if (!roleOverride) {
    return actor;
  }

  if (!actor.roles.includes(roleOverride)) {
    throw new AuthorizationError(403, "Role override cannot grant a role the actor does not already hold.");
  }

  return {
    ...actor,
    roles: [roleOverride],
    roleOverride
  };
}

function enrichActorFromRequest(
  actor: EnterpriseActor,
  request: Request
): EnterpriseActor {
  const sessionProof = actor.sessionId ? requestSessionProof(request) : undefined;

  return {
    ...actor,
    ...(sessionProof
      ? { sessionTokenHash: enterpriseSessionTokenHash(sessionProof) }
      : {}),
    requestId: requestId(request),
    ipAddress: requestIpAddress(request),
    userAgent: sanitizedEnterpriseUserAgent(request.header("user-agent"))
  };
}

function assertActorEmailDomain(snapshot: EnterpriseSnapshot, actor: EnterpriseActor): void {
  if (!actor.email || actor.roles.includes("student")) {
    return;
  }

  const emailDomain = actor.email.split("@")[1]?.toLowerCase();

  if (
    emailDomain &&
    snapshot.securityPolicy.allowedEmailDomains.length &&
    !snapshot.securityPolicy.allowedEmailDomains.includes(emailDomain)
  ) {
    throw new AuthorizationError(403, "Actor email domain is not allowed for this tenant.");
  }
}

function assertTenantStatus(snapshot: EnterpriseSnapshot, actor: EnterpriseActor): void {
  if (snapshot.tenant.status !== "suspended") {
    return;
  }

  if (!actor.roles.includes("owner")) {
    throw new AuthorizationError(423, "This tenant is suspended.");
  }
}

function readValidatedSession(
  snapshot: EnterpriseSnapshot,
  request: Request,
  expectedUserId?: string
): EnterpriseSession | undefined {
  const sessionId = requestSessionId(request);

  if (!sessionId) {
    return undefined;
  }

  const session = snapshot.sessions.find((item) => item.id === sessionId);
  const isExpired = session ? new Date(session.expiresAt).getTime() <= Date.now() : false;

  if (
    !session ||
    (expectedUserId && session.userId !== expectedUserId) ||
    session.status !== "active" ||
    isExpired ||
    (session.tenantId && session.tenantId !== resolveRequestTenantId(snapshot, request))
  ) {
    throw new AuthorizationError(401, "Enterprise session is not active.");
  }

  const postgresSessionAuthorityRequired =
    shouldRequirePostgresEnterpriseSessionAuthority(snapshot);

  if (shouldRequireSignedEnterpriseSessionProof() || postgresSessionAuthorityRequired) {
    const proof = requestSessionProof(request);

    if (!proof) {
      throw new AuthorizationError(401, "Signed enterprise session proof is required.");
    }

    const proofVerification = verifyEnterpriseSessionToken({
      session,
      token: proof
    });

    if (!proofVerification.ok) {
      throw new AuthorizationError(401, "Signed enterprise session proof is invalid.");
    }

    const authority = getEnterpriseSessionAuthorityRecord(snapshot, session.id);

    if (authority) {
      const authorityExpired = new Date(authority.expiresAt).getTime() <= Date.now();

      if (
        authority.userId !== session.userId ||
        authority.tenantId !== session.tenantId ||
        authority.status !== "active" ||
        authorityExpired ||
        Boolean(authority.revokedAt)
      ) {
        throw new AuthorizationError(401, "Enterprise session is not active.");
      }

      if (!authority.tokenHash) {
        throw new AuthorizationError(401, "Enterprise session token hash is missing.");
      }

      if (!verifyEnterpriseSessionTokenHash({ token: proof, tokenHash: authority.tokenHash })) {
        throw new AuthorizationError(401, "Signed enterprise session proof is invalid.");
      }
    } else if (postgresSessionAuthorityRequired) {
      throw new AuthorizationError(401, "PostgreSQL enterprise session authority is required.");
    }
  }

  return session;
}

function actorFromUserId(
  snapshot: EnterpriseSnapshot,
  userId: string | undefined,
  tenantId: string,
  session?: EnterpriseSession
): EnterpriseActor {
  const resolvedUserId = userId || snapshot.user.id;

  if (resolvedUserId === snapshot.user.id) {
    return {
      id: snapshot.user.id,
      tenantId,
      name: snapshot.user.name,
      email: snapshot.user.email,
      roles: session?.roles ?? snapshot.user.roles,
      sessionId: session?.id
    };
  }

  const teacher = snapshot.teachers.find((item) => item.id === resolvedUserId);

  if (teacher) {
    if (teacher.tenantId && teacher.tenantId !== tenantId) {
      throw new AuthorizationError(401, "Enterprise actor was not recognized.");
    }

    if (teacher.status !== "active") {
      throw new AuthorizationError(401, "Enterprise actor is not active.");
    }

    return {
      id: teacher.id,
      tenantId,
      name: teacher.name,
      email: teacher.email,
      roles: session?.roles ?? teacher.roles,
      organizationUnitId: teacher.organizationUnitId,
      sessionId: session?.id
    };
  }

  const student = snapshot.students.find((item) => item.id === resolvedUserId);

  if (!student) {
    throw new AuthorizationError(401, "Enterprise actor was not recognized.");
  }

  if (student.tenantId && student.tenantId !== tenantId) {
    throw new AuthorizationError(401, "Enterprise actor was not recognized.");
  }

  if (student.status !== "active") {
    throw new AuthorizationError(401, "Enterprise actor is not active.");
  }

  return {
    id: student.id,
    tenantId,
    name: student.name,
    roles: session?.roles ?? ["student"],
    organizationUnitId: student.organizationUnitId,
    sessionId: session?.id
  };
}

function isStaffActor(actor: EnterpriseActor): boolean {
  return actor.roles.some((role) => role !== "student");
}

function assertSsoSessionEnforcement(snapshot: EnterpriseSnapshot, actor: EnterpriseActor): void {
  if (!shouldRequireEnterpriseSession()) {
    return;
  }

  const staffActor = isStaffActor(actor);

  if (staffActor && snapshot.sso.enforcedForStaff && !actor.sessionId) {
    throw new AuthorizationError(401, "Staff SSO enforcement requires an active enterprise session.");
  }

  if (!staffActor && snapshot.sso.enforcedForStudents && !actor.sessionId) {
    throw new AuthorizationError(401, "Student SSO enforcement requires an active enterprise session.");
  }
}

export function resolveEnterpriseActor(
  snapshot: EnterpriseSnapshot,
  request: Request
): EnterpriseActor {
  const requestUserId = requestActorUserId(request);
  const tenantId = resolveRequestTenantId(snapshot, request);
  const roleOverride = resolveRoleOverride(request);
  const enterpriseSessionRequired = shouldRequireEnterpriseSession();
  let actor: EnterpriseActor;

  if (enterpriseSessionRequired) {
    const session = readValidatedSession(snapshot, request);

    if (!session) {
      throw new AuthorizationError(401, "Enterprise session is required.");
    }

    assertRequestActorHeaderMatchesSession(requestUserId, session);
    actor = actorFromUserId(snapshot, session.userId, tenantId, session);
  } else {
    actor = actorFromUserId(snapshot, requestUserId, tenantId);

    const session = readValidatedSession(snapshot, request, actor.id);
    if (session) {
      actor = actorFromUserId(snapshot, actor.id, tenantId, session);
    }
  }

  const scopedActor = applyRoleOverride(actor, roleOverride);
  const enrichedActor = enrichActorFromRequest(scopedActor, request);
  assertActorEmailDomain(snapshot, enrichedActor);
  assertTenantStatus(snapshot, enrichedActor);
  assertSsoSessionEnforcement(snapshot, enrichedActor);
  return enrichedActor;
}

export function assertEnterpriseRole(
  actor: EnterpriseActor,
  allowedRoles: EnterpriseRole[]
): void {
  const isAllowed = actor.roles.some((role) => allowedRoles.includes(role));

  if (!isAllowed) {
    throw new AuthorizationError(403, "Actor does not have access to this enterprise action.");
  }
}

export function assertEnterprisePermission(
  snapshot: EnterpriseSnapshot,
  actor: EnterpriseActor,
  permission: EnterprisePermission
): void {
  const isAllowed = actor.roles.some((role) => {
    const matrixItem = snapshot.rolePermissions.find((item) => item.role === role);
    return matrixItem?.permissions.includes(permission);
  });

  if (!isAllowed) {
    throw new AuthorizationError(403, `Actor is missing ${permission} permission.`);
  }
}

export function assertEnterpriseAnyPermission(
  snapshot: EnterpriseSnapshot,
  actor: EnterpriseActor,
  permissions: EnterprisePermission[]
): void {
  if (!permissions.length) {
    throw new AuthorizationError(500, "No enterprise permissions were configured for this route.");
  }

  const allowedPermissions = new Set(permissions);
  const isAllowed = actor.roles.some((role) => {
    const matrixItem = snapshot.rolePermissions.find((item) => item.role === role);
    return matrixItem?.permissions.some((permission) => allowedPermissions.has(permission));
  });

  if (!isAllowed) {
    throw new AuthorizationError(
      403,
      `Actor is missing one of ${permissions.join(", ")} permissions.`
    );
  }
}

export function getAuthorizedEnterpriseActor(
  snapshot: EnterpriseSnapshot,
  request: Request,
  allowedRoles: EnterpriseRole[]
): EnterpriseActor {
  const actor = resolveEnterpriseActor(snapshot, request);
  assertEnterpriseRole(actor, allowedRoles);
  return actor;
}

export function getEnterpriseActorWithPermission(
  snapshot: EnterpriseSnapshot,
  request: Request,
  permission: EnterprisePermission
): EnterpriseActor {
  const actor = resolveEnterpriseActor(snapshot, request);
  assertEnterprisePermission(snapshot, actor, permission);
  return actor;
}

export function getEnterpriseActorWithAnyPermission(
  snapshot: EnterpriseSnapshot,
  request: Request,
  permissions: EnterprisePermission[]
): EnterpriseActor {
  const actor = resolveEnterpriseActor(snapshot, request);
  assertEnterpriseAnyPermission(snapshot, actor, permissions);
  return actor;
}
