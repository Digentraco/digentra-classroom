import {
  constants,
  createPublicKey,
  verify as verifySignature,
  type KeyObject
} from "crypto";
import type { Request } from "express";
import type {
  CreateEnterpriseSsoSessionInput,
  SsoClaimValue
} from "../../src/features/enterprise/types";
import { AuthorizationError } from "./authorization";
import {
  isEnterpriseProductionRuntime,
  type EnterpriseRuntimeEnvironment
} from "./enterpriseRuntimeBackend";

interface EnterpriseSsoJwtKey {
  alg?: string;
  key: KeyObject;
  kid?: string;
}

interface EnterpriseSsoJwtHeader {
  alg?: unknown;
  kid?: unknown;
  typ?: unknown;
}

type EnterpriseSsoJwtPayload = Record<string, unknown>;

export interface EnterpriseSsoSessionJwtInput {
  claims?: Record<string, SsoClaimValue>;
  deviceName: string;
  email?: string;
  idToken?: string;
  name?: string;
}

const defaultAllowedAlgorithms = ["RS256", "RS384", "RS512", "PS256", "PS384", "PS512"];
const defaultTenantClaimName = "digentra_tenant_id";
const maxJwtLength = 16_384;

function splitList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function safeJwtProof(value: string | undefined): string | undefined {
  const trimmed = value?.trim() ?? "";

  if (!trimmed) {
    return undefined;
  }

  if (trimmed.length > maxJwtLength || /[\r\n]/.test(trimmed)) {
    throw new AuthorizationError(401, "Enterprise SSO JWT proof is malformed.");
  }

  return trimmed;
}

function bearerToken(request: Request): string | undefined {
  const authorization = request.header("authorization")?.trim();
  const match = authorization?.match(/^Bearer\s+(.+)$/i);

  if (authorization && /^Bearer\b/i.test(authorization) && !match) {
    throw new AuthorizationError(401, "Enterprise SSO JWT proof is malformed.");
  }

  return safeJwtProof(match?.[1]);
}

export function extractEnterpriseSsoJwtProof(
  request: Request,
  input: EnterpriseSsoSessionJwtInput
): string | undefined {
  return (
    bearerToken(request) ??
    safeJwtProof(request.header("x-digentra-sso-jwt")) ??
    safeJwtProof(input.idToken)
  );
}

export function shouldRequireEnterpriseSsoJwtProof(
  env: EnterpriseRuntimeEnvironment & NodeJS.ProcessEnv = process.env
): boolean {
  return (
    env.REQUIRE_ENTERPRISE_SSO_JWT === "true" ||
    env.NODE_ENV === "production" ||
    isEnterpriseProductionRuntime(env)
  );
}

function decodeBase64UrlJson<T>(value: string, label: string): T {
  try {
    const decoded = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as unknown;

    if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) {
      throw new Error(`${label} must be a JSON object.`);
    }

    return decoded as T;
  } catch (error) {
    throw new AuthorizationError(
      401,
      error instanceof Error ? `Invalid enterprise SSO JWT ${label}.` : "Invalid enterprise SSO JWT."
    );
  }
}

function decodeEnterpriseSsoJwt(token: string): {
  header: EnterpriseSsoJwtHeader;
  payload: EnterpriseSsoJwtPayload;
  signature: Buffer;
  signingInput: string;
} {
  const parts = token.split(".");

  if (parts.length !== 3 || parts.some((part) => !part)) {
    throw new AuthorizationError(401, "Enterprise SSO JWT proof is malformed.");
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;

  return {
    header: decodeBase64UrlJson<EnterpriseSsoJwtHeader>(encodedHeader, "header"),
    payload: decodeBase64UrlJson<EnterpriseSsoJwtPayload>(encodedPayload, "payload"),
    signature: Buffer.from(encodedSignature, "base64url"),
    signingInput: `${encodedHeader}.${encodedPayload}`
  };
}

function configuredAlgorithms(env: NodeJS.ProcessEnv): string[] {
  const configured = splitList(env.ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS);
  return configured.length ? configured : defaultAllowedAlgorithms;
}

function signingAlgorithm(alg: string): string | undefined {
  return {
    PS256: "RSA-SHA256",
    PS384: "RSA-SHA384",
    PS512: "RSA-SHA512",
    RS256: "RSA-SHA256",
    RS384: "RSA-SHA384",
    RS512: "RSA-SHA512"
  }[alg];
}

function parsePublicKeyPem(value: string): KeyObject {
  return createPublicKey(value.replace(/\\n/g, "\n"));
}

function parseJwks(value: string): EnterpriseSsoJwtKey[] {
  const parsed = JSON.parse(value) as unknown;
  const keys = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { keys?: unknown }).keys)
      ? (parsed as { keys: unknown[] }).keys
      : [];

  return keys.map((rawKey) => {
    if (!rawKey || typeof rawKey !== "object" || Array.isArray(rawKey)) {
      throw new Error("JWKS keys must be objects.");
    }

    const jwk = rawKey as Record<string, unknown> & { alg?: unknown; kid?: unknown };

    return {
      alg: typeof jwk.alg === "string" ? jwk.alg : undefined,
      kid: typeof jwk.kid === "string" ? jwk.kid : undefined,
      key: createPublicKey({ format: "jwk", key: jwk as never })
    };
  });
}

function configuredKeys(env: NodeJS.ProcessEnv): EnterpriseSsoJwtKey[] {
  const keys: EnterpriseSsoJwtKey[] = [];
  const jwksJson = env.ENTERPRISE_SSO_JWKS_JSON?.trim();
  const publicKey = env.ENTERPRISE_SSO_JWT_PUBLIC_KEY?.trim();

  try {
    if (jwksJson) {
      keys.push(...parseJwks(jwksJson));
    }

    if (publicKey) {
      keys.push({
        kid: env.ENTERPRISE_SSO_JWT_PUBLIC_KEY_ID?.trim() || undefined,
        key: parsePublicKeyPem(publicKey)
      });
    }
  } catch {
    throw new AuthorizationError(503, "Enterprise SSO JWT key configuration is invalid.");
  }

  if (!keys.length) {
    throw new AuthorizationError(503, "Enterprise SSO JWT public key configuration is required.");
  }

  return keys;
}

function verifyJwtSignature(input: {
  alg: string;
  kid?: string;
  keys: EnterpriseSsoJwtKey[];
  signature: Buffer;
  signingInput: string;
}): void {
  const algorithm = signingAlgorithm(input.alg);

  if (!algorithm) {
    throw new AuthorizationError(401, "Enterprise SSO JWT algorithm is not supported.");
  }

  const candidateKeys = input.keys.filter((candidate) => {
    if (input.kid && candidate.kid && candidate.kid !== input.kid) {
      return false;
    }

    return !candidate.alg || candidate.alg === input.alg;
  });

  if (!candidateKeys.length) {
    throw new AuthorizationError(401, "Enterprise SSO JWT signing key was not found.");
  }

  const data = Buffer.from(input.signingInput);
  const verified = candidateKeys.some((candidate) => {
    if (input.alg.startsWith("PS")) {
      return verifySignature(
        algorithm,
        data,
        {
          key: candidate.key,
          padding: constants.RSA_PKCS1_PSS_PADDING,
          saltLength: constants.RSA_PSS_SALTLEN_DIGEST
        },
        input.signature
      );
    }

    return verifySignature(algorithm, data, candidate.key, input.signature);
  });

  if (!verified) {
    throw new AuthorizationError(401, "Enterprise SSO JWT signature is invalid.");
  }
}

function numericDate(payload: EnterpriseSsoJwtPayload, claim: string): number | undefined {
  const value = payload[claim];

  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function stringClaim(payload: EnterpriseSsoJwtPayload, claim: string): string | undefined {
  const value = payload[claim];
  const text = typeof value === "string" ? value.trim() : "";

  return text || undefined;
}

function audienceValues(payload: EnterpriseSsoJwtPayload): string[] {
  const audience = payload.aud;

  if (typeof audience === "string") {
    return [audience];
  }

  if (Array.isArray(audience)) {
    return audience.filter((value): value is string => typeof value === "string");
  }

  return [];
}

function enterpriseSsoJwtClockSkewSeconds(env: NodeJS.ProcessEnv): number {
  const configured = env.ENTERPRISE_SSO_JWT_CLOCK_SKEW_SECONDS;

  if (configured === undefined) {
    return 60;
  }

  const normalized = configured.trim();
  if (!/^\d+$/u.test(normalized)) {
    throw new AuthorizationError(
      503,
      "Enterprise SSO JWT clock skew configuration is invalid."
    );
  }

  const parsed = Number(normalized);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > 300) {
    throw new AuthorizationError(
      503,
      "Enterprise SSO JWT clock skew configuration is invalid."
    );
  }

  return parsed;
}

function assertStandardClaims(input: {
  env: NodeJS.ProcessEnv;
  expectedTenantId: string;
  payload: EnterpriseSsoJwtPayload;
}): void {
  const issuer = input.env.ENTERPRISE_SSO_JWT_ISSUER?.trim();
  const audiences = splitList(input.env.ENTERPRISE_SSO_JWT_AUDIENCE);
  const nowSeconds = Date.now() / 1000;
  const skewSeconds = enterpriseSsoJwtClockSkewSeconds(input.env);
  const exp = numericDate(input.payload, "exp");
  const nbf = numericDate(input.payload, "nbf");
  const iat = numericDate(input.payload, "iat");
  const tenantClaim = input.env.ENTERPRISE_SSO_JWT_TENANT_CLAIM?.trim() || defaultTenantClaimName;
  const tenantValue = stringClaim(input.payload, tenantClaim);

  if (!issuer || !audiences.length) {
    throw new AuthorizationError(503, "Enterprise SSO JWT issuer and audience are required.");
  }

  if (stringClaim(input.payload, "iss") !== issuer) {
    throw new AuthorizationError(401, "Enterprise SSO JWT issuer is invalid.");
  }

  if (!audienceValues(input.payload).some((audience) => audiences.includes(audience))) {
    throw new AuthorizationError(401, "Enterprise SSO JWT audience is invalid.");
  }

  if (!stringClaim(input.payload, "sub")) {
    throw new AuthorizationError(401, "Enterprise SSO JWT subject is required.");
  }

  if (!exp || exp <= nowSeconds - skewSeconds) {
    throw new AuthorizationError(401, "Enterprise SSO JWT is expired.");
  }

  if (nbf && nbf > nowSeconds + skewSeconds) {
    throw new AuthorizationError(401, "Enterprise SSO JWT is not yet valid.");
  }

  if (iat && iat > nowSeconds + skewSeconds) {
    throw new AuthorizationError(401, "Enterprise SSO JWT issued-at is invalid.");
  }

  if (input.env.REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM === "true" && !tenantValue) {
    throw new AuthorizationError(401, "Enterprise SSO JWT tenant claim is required.");
  }

  if (tenantValue && tenantValue !== input.expectedTenantId) {
    throw new AuthorizationError(401, "Enterprise SSO JWT tenant claim is invalid.");
  }
}

function assertEmail(value: string | undefined): string {
  const email = value?.trim().toLowerCase() ?? "";

  if (!email || email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) {
    throw new AuthorizationError(401, "Enterprise SSO JWT email claim is invalid.");
  }

  return email;
}

function normalizeName(value: string | undefined, email: string): string | undefined {
  const name = value?.trim();

  if (!name) {
    return undefined;
  }

  if (name.length > 100 || /[\u0000-\u001F\u007F]/u.test(name)) {
    throw new AuthorizationError(401, "Enterprise SSO JWT name claim is invalid.");
  }

  return name || email.split("@")[0];
}

function claimValue(value: unknown): SsoClaimValue | undefined {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length <= 500 ? trimmed : undefined;
  }

  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (
    Array.isArray(value) &&
    value.length <= 50 &&
    value.every((item): item is string => typeof item === "string" && item.length <= 500)
  ) {
    return value;
  }

  return undefined;
}

function claimsFromPayload(payload: EnterpriseSsoJwtPayload): Record<string, SsoClaimValue> {
  const claims: Record<string, SsoClaimValue> = {};

  for (const [key, value] of Object.entries(payload)) {
    if (!key || key.length > 120 || Object.keys(claims).length >= 50) {
      continue;
    }

    const normalized = claimValue(value);

    if (normalized !== undefined) {
      claims[key] = normalized;
    }
  }

  return claims;
}

export function verifyEnterpriseSsoJwt(input: {
  env?: NodeJS.ProcessEnv;
  expectedTenantId: string;
  token: string;
}): EnterpriseSsoJwtPayload {
  const env = input.env ?? process.env;
  const decoded = decodeEnterpriseSsoJwt(input.token);
  const alg = typeof decoded.header.alg === "string" ? decoded.header.alg : "";
  const kid = typeof decoded.header.kid === "string" ? decoded.header.kid : undefined;
  const allowedAlgorithms = configuredAlgorithms(env);

  if (!alg || alg === "none" || !allowedAlgorithms.includes(alg)) {
    throw new AuthorizationError(401, "Enterprise SSO JWT algorithm is not allowed.");
  }

  verifyJwtSignature({
    alg,
    kid,
    keys: configuredKeys(env),
    signature: decoded.signature,
    signingInput: decoded.signingInput
  });
  assertStandardClaims({
    env,
    expectedTenantId: input.expectedTenantId,
    payload: decoded.payload
  });

  return decoded.payload;
}

function verifiedInputFromPayload(input: {
  deviceName: string;
  env: NodeJS.ProcessEnv;
  payload: EnterpriseSsoJwtPayload;
}): CreateEnterpriseSsoSessionInput {
  const emailClaim = input.env.ENTERPRISE_SSO_JWT_EMAIL_CLAIM?.trim() || "email";
  const nameClaim = input.env.ENTERPRISE_SSO_JWT_NAME_CLAIM?.trim() || "name";
  const email =
    stringClaim(input.payload, emailClaim) ??
    stringClaim(input.payload, "preferred_username") ??
    stringClaim(input.payload, "upn");
  const normalizedEmail = assertEmail(email);

  return {
    claims: claimsFromPayload(input.payload),
    deviceName: input.deviceName,
    email: normalizedEmail,
    name: normalizeName(stringClaim(input.payload, nameClaim), normalizedEmail)
  };
}

function legacyInput(input: EnterpriseSsoSessionJwtInput): CreateEnterpriseSsoSessionInput {
  return {
    claims: input.claims ?? {},
    deviceName: input.deviceName,
    email: assertEmail(input.email),
    name: input.name
  };
}

export function resolveEnterpriseSsoSessionInputFromJwt(input: {
  expectedTenantId: string;
  parsedInput: EnterpriseSsoSessionJwtInput;
  request: Request;
}): CreateEnterpriseSsoSessionInput {
  const token = extractEnterpriseSsoJwtProof(input.request, input.parsedInput);

  if (!token) {
    if (shouldRequireEnterpriseSsoJwtProof()) {
      throw new AuthorizationError(401, "Enterprise SSO JWT proof is required.");
    }

    return legacyInput(input.parsedInput);
  }

  const payload = verifyEnterpriseSsoJwt({
    expectedTenantId: input.expectedTenantId,
    token
  });

  return verifiedInputFromPayload({
    deviceName: input.parsedInput.deviceName,
    env: process.env,
    payload
  });
}
