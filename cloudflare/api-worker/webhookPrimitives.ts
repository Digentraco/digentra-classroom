import {
  sha256Hex,
  timingSafeTokenMatch
} from "./cryptoPrimitives";
import { isRecord } from "./requestPrimitives";

type WebhookErrorFactory = (status: 400 | 401 | 409, code: string) => Error;

function defaultWebhookError(status: 400 | 401 | 409, code: string): Error {
  return new Error(`${status}:${code}`);
}

function arrayBufferFromBytes(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);

  copy.set(bytes);

  return copy.buffer;
}

export async function hmacSha256(key: string | Uint8Array, value: string): Promise<Uint8Array> {
  const rawKey = typeof key === "string" ? new TextEncoder().encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    arrayBufferFromBytes(rawKey),
    {
      hash: "SHA-256",
      name: "HMAC"
    },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    arrayBufferFromBytes(new TextEncoder().encode(value))
  );

  return new Uint8Array(signature);
}

export function hexBytes(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function normalizedWorkerWebhookSignature(signature: string): string {
  return signature.trim().replace(/^sha256=/i, "").toLowerCase();
}

export function requiredWorkerSignedWebhookHeader(
  request: Request,
  name: string,
  pattern: RegExp,
  missingCode: string,
  invalidCode: string,
  createError: WebhookErrorFactory = defaultWebhookError
): string {
  const value = request.headers.get(name)?.trim();

  if (!value) {
    throw createError(400, missingCode);
  }

  if (/[\u0000-\u001f\u007f]/.test(value) || value.length > 240 || !pattern.test(value)) {
    throw createError(400, invalidCode);
  }

  return value;
}

export function canonicalWebhookJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalWebhookJson).join(",")}]`;
  }

  if (isRecord(value)) {
    return `{${Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalWebhookJson(value[key])}`)
      .join(",")}}`;
  }

  return JSON.stringify(value);
}

function assertWebhookTimestampInsideReplayWindow(input: {
  createError: WebhookErrorFactory;
  invalidCode: string;
  outsideWindowCode: string;
  statusForOutsideWindow?: 401;
  timestamp: string;
}): void {
  const timestamp = Date.parse(input.timestamp);

  if (!Number.isFinite(timestamp)) {
    throw input.createError(400, input.invalidCode);
  }

  if (Math.abs(Date.now() - timestamp) > 10 * 60 * 1000) {
    throw input.createError(input.statusForOutsideWindow ?? 401, input.outsideWindowCode);
  }
}

export async function workerIdpDirectoryWebhookReplayKey(input: {
  jobId: string;
  payload: string;
  signature: string;
  timestamp: string;
}): Promise<string> {
  return sha256Hex(
    canonicalWebhookJson({
      jobId: input.jobId,
      payload: input.payload,
      signature: normalizedWorkerWebhookSignature(input.signature),
      timestamp: input.timestamp
    })
  );
}

export async function verifyWorkerIdpDirectoryWebhookSignature(input: {
  createError?: WebhookErrorFactory;
  payload: string;
  secret: string;
  signature: string;
  timestamp: string;
}): Promise<void> {
  const createError = input.createError ?? defaultWebhookError;

  assertWebhookTimestampInsideReplayWindow({
    createError,
    invalidCode: "idp_directory_webhook_timestamp_invalid",
    outsideWindowCode: "idp_directory_webhook_timestamp_outside_replay_window",
    timestamp: input.timestamp
  });

  const expectedSignature = hexBytes(
    await hmacSha256(input.secret, `${input.timestamp}.${input.payload}`)
  );

  if (!(await timingSafeTokenMatch(normalizedWorkerWebhookSignature(input.signature), expectedSignature))) {
    throw createError(401, "idp_directory_webhook_signature_invalid");
  }
}

export async function verifyWorkerAiWebhookSignature(input: {
  createError?: WebhookErrorFactory;
  payload: Record<string, unknown>;
  secret?: string;
  signature: string;
  timestamp: string;
}): Promise<void> {
  const createError = input.createError ?? defaultWebhookError;
  const secret = input.secret?.trim();

  if (!secret) {
    throw createError(409, "ai_provider_webhook_secret_not_configured");
  }

  assertWebhookTimestampInsideReplayWindow({
    createError,
    invalidCode: "ai_provider_webhook_timestamp_invalid",
    outsideWindowCode: "ai_provider_webhook_timestamp_outside_replay_window",
    timestamp: input.timestamp
  });

  const expectedSignature = hexBytes(
    await hmacSha256(secret, `${input.timestamp}.${canonicalWebhookJson(input.payload)}`)
  );

  if (!(await timingSafeTokenMatch(normalizedWorkerWebhookSignature(input.signature), expectedSignature))) {
    throw createError(401, "ai_provider_webhook_signature_invalid");
  }
}
