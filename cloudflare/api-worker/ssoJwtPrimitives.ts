import { boolEnabled } from "./configPrimitives";
import {
  base64UrlJsonPayload,
  base64UrlToBytes
} from "./cryptoPrimitives";
import { isRecord } from "./requestPrimitives";

export type WorkerSsoJwtEnv = {
  ENTERPRISE_SSO_JWKS_JSON?: string;
  ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS?: string;
  ENTERPRISE_SSO_JWT_AUDIENCE?: string;
  ENTERPRISE_SSO_JWT_CLOCK_SKEW_SECONDS?: string;
  ENTERPRISE_SSO_JWT_EMAIL_CLAIM?: string;
  ENTERPRISE_SSO_JWT_ISSUER?: string;
  ENTERPRISE_SSO_JWT_NAME_CLAIM?: string;
  ENTERPRISE_SSO_JWT_TENANT_CLAIM?: string;
  REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM?: string;
};

export type WorkerSsoJwtClaimValue = string | string[] | boolean | number;

type SsoJwtErrorFactory = (status: 401 | 503, code: string) => Error;

type WorkerSsoJwtHeaderPayload = {
  encodedPayload: string;
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signature: Uint8Array;
  signingInput: string;
};

type WorkerSsoJwtCryptoAlgorithm = {
  hash: "SHA-256" | "SHA-384" | "SHA-512";
  name: "RSA-PSS" | "RSASSA-PKCS1-v1_5";
  saltLength?: number;
};

export const workerSsoJwtMaxLength = 16_384;
export const workerSsoJwtAllowedDefaultAlgorithms = [
  "RS256",
  "RS384",
  "RS512",
  "PS256",
  "PS384",
  "PS512"
];
export const workerSsoJwtDefaultTenantClaim = "digentra_tenant_id";
export const workerSsoJwtProofPattern = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

const workerSsoEmailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const workerSsoSafeTextPattern = /^[^\u0000-\u001F\u007F]*$/;

function defaultSsoJwtError(status: 401 | 503, code: string): Error {
  return new Error(`${status}:${code}`);
}

export function workerSsoJwtProof(
  value: string | undefined,
  createError: SsoJwtErrorFactory = defaultSsoJwtError
): string | undefined {
  const token = value?.trim();

  if (!token) {
    return undefined;
  }

  if (token.length > workerSsoJwtMaxLength || /[\r\n]/.test(token) || !workerSsoJwtProofPattern.test(token)) {
    throw createError(401, "sso_jwt_malformed");
  }

  return token;
}

export function workerSsoJwtBearerToken(
  request: Request,
  createError: SsoJwtErrorFactory = defaultSsoJwtError
): string | undefined {
  const authorization = request.headers.get("Authorization")?.trim();
  const match = authorization?.match(/^Bearer\s+(.+)$/i);

  if (authorization && /^Bearer\b/i.test(authorization) && !match) {
    throw createError(401, "sso_jwt_malformed");
  }

  return workerSsoJwtProof(match?.[1], createError);
}

export function workerSsoJwtList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function workerSsoJwtHeaderPayload(
  token: string,
  createError: SsoJwtErrorFactory
): WorkerSsoJwtHeaderPayload {
  const [encodedHeader, encodedPayload, encodedSignature, extra] = token.split(".");

  if (!encodedHeader || !encodedPayload || !encodedSignature || extra !== undefined) {
    throw createError(401, "sso_jwt_malformed");
  }

  try {
    const header = base64UrlJsonPayload(encodedHeader);
    const payload = base64UrlJsonPayload(encodedPayload);

    if (!isRecord(header) || !isRecord(payload)) {
      throw new Error("SSO JWT header and payload must be objects.");
    }

    return {
      encodedPayload,
      header,
      payload,
      signature: base64UrlToBytes(encodedSignature),
      signingInput: `${encodedHeader}.${encodedPayload}`
    };
  } catch {
    throw createError(401, "sso_jwt_invalid");
  }
}

function workerSsoJwtAlgorithms(env: WorkerSsoJwtEnv): string[] {
  const configured = workerSsoJwtList(env.ENTERPRISE_SSO_JWT_ALLOWED_ALGORITHMS);

  return configured.length ? configured : workerSsoJwtAllowedDefaultAlgorithms;
}

function workerSsoJwtCryptoAlgorithm(
  alg: string,
  createError: SsoJwtErrorFactory
): WorkerSsoJwtCryptoAlgorithm {
  const hash = alg.endsWith("256")
    ? "SHA-256"
    : alg.endsWith("384")
      ? "SHA-384"
      : alg.endsWith("512")
        ? "SHA-512"
        : undefined;

  if (!hash) {
    throw createError(401, "sso_jwt_algorithm_not_supported");
  }

  if (alg.startsWith("PS")) {
    return {
      hash,
      name: "RSA-PSS",
      saltLength: hash === "SHA-256" ? 32 : hash === "SHA-384" ? 48 : 64
    };
  }

  if (alg.startsWith("RS")) {
    return {
      hash,
      name: "RSASSA-PKCS1-v1_5"
    };
  }

  throw createError(401, "sso_jwt_algorithm_not_supported");
}

function workerSsoJwks(
  env: WorkerSsoJwtEnv,
  createError: SsoJwtErrorFactory
): (JsonWebKey & { alg?: string; kid?: string })[] {
  const raw = env.ENTERPRISE_SSO_JWKS_JSON?.trim();

  if (!raw) {
    throw createError(503, "sso_jwks_required");
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    const rawKeys = Array.isArray(parsed)
      ? parsed
      : isRecord(parsed) && Array.isArray(parsed.keys)
        ? parsed.keys
        : [];
    const keys = rawKeys.filter(isRecord).map((key) => key as JsonWebKey & { alg?: string; kid?: string });

    if (!keys.length) {
      throw new Error("JWKS contains no public keys.");
    }

    return keys;
  } catch {
    throw createError(503, "sso_jwks_invalid");
  }
}

async function verifyWorkerSsoJwtSignature(input: {
  alg: string;
  createError: SsoJwtErrorFactory;
  env: WorkerSsoJwtEnv;
  kid?: string;
  signature: Uint8Array;
  signingInput: string;
}): Promise<void> {
  const algorithm = workerSsoJwtCryptoAlgorithm(input.alg, input.createError);
  const candidateKeys = workerSsoJwks(input.env, input.createError).filter((key) => {
    if (input.kid && key.kid && key.kid !== input.kid) {
      return false;
    }

    return !key.alg || key.alg === input.alg;
  });

  if (!candidateKeys.length) {
    throw input.createError(401, "sso_jwt_key_not_found");
  }

  const data = new TextEncoder().encode(input.signingInput);
  const signature = input.signature as Uint8Array<ArrayBuffer>;

  for (const jwk of candidateKeys) {
    try {
      const key = await crypto.subtle.importKey(
        "jwk",
        jwk,
        {
          hash: algorithm.hash,
          name: algorithm.name
        },
        false,
        ["verify"]
      );
      const verified = await crypto.subtle.verify(
        algorithm.name === "RSA-PSS"
          ? {
              name: algorithm.name,
              saltLength: algorithm.saltLength ?? 32
            }
          : algorithm.name,
        key,
        signature,
        data
      );

      if (verified) {
        return;
      }
    } catch {
      continue;
    }
  }

  throw input.createError(401, "sso_jwt_signature_invalid");
}

function workerSsoJwtStringClaim(
  payload: Record<string, unknown>,
  claim: string
): string | undefined {
  const value = payload[claim];
  const text = typeof value === "string" ? value.trim() : "";

  return text || undefined;
}

function workerSsoJwtNumericDate(
  payload: Record<string, unknown>,
  claim: string
): number | undefined {
  const value = payload[claim];

  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function workerSsoJwtAudiences(payload: Record<string, unknown>): string[] {
  const audience = payload.aud;

  if (typeof audience === "string") {
    return [audience];
  }

  if (Array.isArray(audience)) {
    return audience.filter((item): item is string => typeof item === "string");
  }

  return [];
}

function workerSsoJwtClockSkewSeconds(
  env: WorkerSsoJwtEnv,
  createError: SsoJwtErrorFactory
): number {
  const configured = env.ENTERPRISE_SSO_JWT_CLOCK_SKEW_SECONDS;

  if (configured === undefined) {
    return 60;
  }

  const normalized = configured.trim();
  if (!/^\d+$/u.test(normalized)) {
    throw createError(503, "sso_jwt_clock_skew_invalid");
  }

  const parsed = Number(normalized);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > 300) {
    throw createError(503, "sso_jwt_clock_skew_invalid");
  }

  return parsed;
}

function assertWorkerSsoJwtStandardClaims(input: {
  createError: SsoJwtErrorFactory;
  env: WorkerSsoJwtEnv;
  expectedTenantId: string;
  payload: Record<string, unknown>;
}): void {
  const issuer = input.env.ENTERPRISE_SSO_JWT_ISSUER?.trim();
  const audiences = workerSsoJwtList(input.env.ENTERPRISE_SSO_JWT_AUDIENCE);
  const nowSeconds = Date.now() / 1000;
  const skewSeconds = workerSsoJwtClockSkewSeconds(input.env, input.createError);
  const exp = workerSsoJwtNumericDate(input.payload, "exp");
  const nbf = workerSsoJwtNumericDate(input.payload, "nbf");
  const iat = workerSsoJwtNumericDate(input.payload, "iat");
  const tenantClaim = input.env.ENTERPRISE_SSO_JWT_TENANT_CLAIM?.trim() ||
    workerSsoJwtDefaultTenantClaim;
  const tenantValue = workerSsoJwtStringClaim(input.payload, tenantClaim);

  if (!issuer || !audiences.length) {
    throw input.createError(503, "sso_jwt_issuer_audience_required");
  }

  if (workerSsoJwtStringClaim(input.payload, "iss") !== issuer) {
    throw input.createError(401, "sso_jwt_issuer_invalid");
  }

  if (!workerSsoJwtAudiences(input.payload).some((audience) => audiences.includes(audience))) {
    throw input.createError(401, "sso_jwt_audience_invalid");
  }

  if (!workerSsoJwtStringClaim(input.payload, "sub")) {
    throw input.createError(401, "sso_jwt_subject_required");
  }

  if (!exp || exp <= nowSeconds - skewSeconds) {
    throw input.createError(401, "sso_jwt_expired");
  }

  if (nbf && nbf > nowSeconds + skewSeconds) {
    throw input.createError(401, "sso_jwt_not_yet_valid");
  }

  if (iat && iat > nowSeconds + skewSeconds) {
    throw input.createError(401, "sso_jwt_issued_at_invalid");
  }

  if (boolEnabled(input.env.REQUIRE_ENTERPRISE_SSO_JWT_TENANT_CLAIM, false) && !tenantValue) {
    throw input.createError(401, "sso_jwt_tenant_claim_required");
  }

  if (tenantValue && tenantValue !== input.expectedTenantId) {
    throw input.createError(401, "sso_jwt_tenant_claim_invalid");
  }
}

function workerSsoJwtClaimValue(value: unknown): WorkerSsoJwtClaimValue | undefined {
  if (typeof value === "string") {
    const text = value.trim();

    return text.length <= 500 ? text : undefined;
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

export function workerSsoJwtClaimsFromPayload(
  payload: Record<string, unknown>
): Record<string, WorkerSsoJwtClaimValue> {
  const claims: Record<string, WorkerSsoJwtClaimValue> = {};

  for (const [key, value] of Object.entries(payload)) {
    if (!key || key.length > 120 || Object.keys(claims).length >= 50) {
      continue;
    }

    const normalized = workerSsoJwtClaimValue(value);

    if (normalized !== undefined) {
      claims[key] = normalized;
    }
  }

  return claims;
}

export async function verifyWorkerSsoJwt(input: {
  createError?: SsoJwtErrorFactory;
  env: WorkerSsoJwtEnv;
  expectedTenantId: string;
  token: string;
}): Promise<Record<string, unknown>> {
  const createError = input.createError ?? defaultSsoJwtError;
  const decoded = workerSsoJwtHeaderPayload(input.token, createError);
  const alg = typeof decoded.header.alg === "string" ? decoded.header.alg : "";
  const kid = typeof decoded.header.kid === "string" ? decoded.header.kid : undefined;
  const allowedAlgorithms = workerSsoJwtAlgorithms(input.env);

  if (!alg || alg === "none" || !allowedAlgorithms.includes(alg)) {
    throw createError(401, "sso_jwt_algorithm_not_allowed");
  }

  await verifyWorkerSsoJwtSignature({
    alg,
    createError,
    env: input.env,
    ...(kid ? { kid } : {}),
    signature: decoded.signature,
    signingInput: decoded.signingInput
  });
  assertWorkerSsoJwtStandardClaims({
    createError,
    env: input.env,
    expectedTenantId: input.expectedTenantId,
    payload: decoded.payload
  });

  return decoded.payload;
}

export function workerSsoEmailFromPayload(input: {
  createError?: SsoJwtErrorFactory;
  env: WorkerSsoJwtEnv;
  payload: Record<string, unknown>;
}): string {
  const createError = input.createError ?? defaultSsoJwtError;
  const emailClaim = input.env.ENTERPRISE_SSO_JWT_EMAIL_CLAIM?.trim() || "email";
  const email = workerSsoJwtStringClaim(input.payload, emailClaim) ??
    workerSsoJwtStringClaim(input.payload, "preferred_username") ??
    workerSsoJwtStringClaim(input.payload, "upn");
  const normalized = email?.trim().toLowerCase() ?? "";

  if (!normalized || normalized.length > 160 || !workerSsoEmailPattern.test(normalized)) {
    throw createError(401, "sso_jwt_email_invalid");
  }

  return normalized;
}

export function workerSsoNameFromPayload(input: {
  createError?: SsoJwtErrorFactory;
  email: string;
  env: WorkerSsoJwtEnv;
  payload: Record<string, unknown>;
}): string | undefined {
  const createError = input.createError ?? defaultSsoJwtError;
  const nameClaim = input.env.ENTERPRISE_SSO_JWT_NAME_CLAIM?.trim() || "name";
  const name = workerSsoJwtStringClaim(input.payload, nameClaim);

  if (!name) {
    return undefined;
  }

  if (name.length > 100 || !workerSsoSafeTextPattern.test(name)) {
    throw createError(401, "sso_jwt_name_invalid");
  }

  return name || input.email.split("@")[0];
}
