import { assertNoOutboxSecretFields } from "./aiOutboxEventPrimitives";
import { sha256Hex, timingSafeTokenMatch } from "./cryptoPrimitives";
import { hmacSha256 } from "./webhookPrimitives";
import {
  isRecord,
  isValidTenantExternalKey,
  nonEmptyString
} from "./requestPrimitives";

type ClerkWebhookErrorFactory = (status: 400 | 401 | 409, code: string) => Error;

export type WorkerClerkWebhookEvent = {
  data: Record<string, unknown>;
  object?: string;
  type: string;
};

export type WorkerClerkWebhookPayload = {
  event: WorkerClerkWebhookEvent;
  rawBody: string;
};

export const workerClerkWebhookPayloadMaxBytes = 1_048_576;
export const workerClerkWebhookMaxDepth = 8;
export const workerClerkWebhookMaxEntries = 1_000;
export const workerClerkWebhookSvixIdPattern = /^[A-Za-z0-9_.:-]{1,200}$/;
export const workerClerkWebhookSvixTimestampPattern = /^\d{9,11}$/;
export const workerClerkWebhookSvixSignaturePattern =
  /^v\d+,[A-Za-z0-9+/=]{16,512}(?:\s+v\d+,[A-Za-z0-9+/=]{16,512}){0,9}$/;

function defaultClerkWebhookError(): Error {
  return new Error("invalid_clerk_webhook_payload");
}

function clerkWebhookValueError(errorFactory: () => Error = defaultClerkWebhookError): Error {
  return errorFactory();
}

function assertWorkerClerkWebhookValue(
  value: unknown,
  errorFactory: () => Error,
  state: { entries: number; seen: WeakSet<object> },
  depth = 0
): void {
  if (depth > workerClerkWebhookMaxDepth) {
    throw clerkWebhookValueError(errorFactory);
  }

  if (value === null || value === undefined) {
    return;
  }

  if (typeof value === "string") {
    if (value.length > 64_000) {
      throw clerkWebhookValueError(errorFactory);
    }

    return;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw clerkWebhookValueError(errorFactory);
    }

    return;
  }

  if (typeof value === "boolean") {
    return;
  }

  if (typeof value !== "object") {
    throw clerkWebhookValueError(errorFactory);
  }

  if (state.seen.has(value)) {
    throw clerkWebhookValueError(errorFactory);
  }

  state.seen.add(value);

  if (Array.isArray(value)) {
    for (const item of value) {
      state.entries += 1;

      if (state.entries > workerClerkWebhookMaxEntries) {
        throw clerkWebhookValueError(errorFactory);
      }

      assertWorkerClerkWebhookValue(item, errorFactory, state, depth + 1);
    }

    return;
  }

  for (const [key, nestedValue] of Object.entries(value)) {
    if (!key.trim() || key.length > 120) {
      throw clerkWebhookValueError(errorFactory);
    }

    state.entries += 1;

    if (state.entries > workerClerkWebhookMaxEntries) {
      throw clerkWebhookValueError(errorFactory);
    }

    assertWorkerClerkWebhookValue(nestedValue, errorFactory, state, depth + 1);
  }
}

export async function clerkWebhookRawBodyFromRequest(
  request: Request,
  errorFactory: () => Error = defaultClerkWebhookError
): Promise<string> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > workerClerkWebhookPayloadMaxBytes) {
    throw errorFactory();
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (!contentType.includes("application/json")) {
    throw errorFactory();
  }

  const rawBody = await request.text();

  if (!rawBody.trim() || rawBody.length > workerClerkWebhookPayloadMaxBytes) {
    throw errorFactory();
  }

  return rawBody;
}

export function clerkWebhookEventFromRawBody(
  rawBody: string,
  errorFactory: () => Error = defaultClerkWebhookError
): WorkerClerkWebhookEvent {
  let parsed: unknown;

  try {
    parsed = JSON.parse(rawBody) as unknown;
  } catch {
    throw errorFactory();
  }

  if (!isRecord(parsed) || !isRecord(parsed.data)) {
    throw errorFactory();
  }

  assertWorkerClerkWebhookValue(
    parsed,
    errorFactory,
    {
      entries: 0,
      seen: new WeakSet<object>()
    }
  );

  const type = nonEmptyString(parsed.type);

  if (!type || type.length > 120 || !/^[a-z][a-z0-9_.:-]+$/i.test(type)) {
    throw errorFactory();
  }

  return {
    data: parsed.data,
    ...(nonEmptyString(parsed.object) ? { object: nonEmptyString(parsed.object) } : {}),
    type
  };
}

export async function clerkWebhookPayloadFromRequest(
  request: Request,
  errorFactory: () => Error = defaultClerkWebhookError
): Promise<WorkerClerkWebhookPayload> {
  const rawBody = await clerkWebhookRawBodyFromRequest(request, errorFactory);

  return {
    event: clerkWebhookEventFromRawBody(rawBody, errorFactory),
    rawBody
  };
}

function base64Bytes(value: string): Uint8Array | undefined {
  try {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);

    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }

    return bytes;
  } catch {
    return undefined;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary);
}

function clerkWebhookSecretBytes(secret: string): Uint8Array | undefined {
  const trimmed = secret.trim();
  const base64Secret = trimmed.startsWith("whsec_") ? trimmed.split("_")[1] : trimmed;

  return base64Secret ? base64Bytes(base64Secret) : undefined;
}

function svixSignatures(signatureHeader: string): string[] {
  return signatureHeader
    .trim()
    .split(/\s+/u)
    .map((part) => part.split(","))
    .filter(([version, signature]) => version?.startsWith("v") && Boolean(signature))
    .map(([, signature]) => signature ?? "");
}

export async function verifyWorkerClerkWebhookSignature(input: {
  createError?: ClerkWebhookErrorFactory;
  rawBody: string;
  secret?: string;
  svixId: string;
  svixSignature: string;
  svixTimestamp: string;
}): Promise<void> {
  const createError =
    input.createError ?? ((status, code) => new Error(`${status}:${code}`));
  const secret = input.secret?.trim();

  if (!secret) {
    throw createError(409, "clerk_webhook_secret_not_configured");
  }

  const secretBytes = clerkWebhookSecretBytes(secret);

  if (!secretBytes) {
    throw createError(409, "clerk_webhook_secret_invalid");
  }

  const timestampSeconds = Number(input.svixTimestamp);

  if (!Number.isSafeInteger(timestampSeconds)) {
    throw createError(400, "clerk_webhook_timestamp_invalid");
  }

  if (Math.abs(Date.now() - timestampSeconds * 1000) > 5 * 60 * 1000) {
    throw createError(401, "clerk_webhook_timestamp_outside_replay_window");
  }

  const signedContent = `${input.svixId}.${input.svixTimestamp}.${input.rawBody}`;
  const expectedSignature = bytesToBase64(await hmacSha256(secretBytes, signedContent));
  const signatures = svixSignatures(input.svixSignature);

  if (signatures.length < 1) {
    throw createError(400, "clerk_webhook_signature_invalid");
  }

  for (const signature of signatures) {
    if (await timingSafeTokenMatch(signature, expectedSignature)) {
      return;
    }
  }

  throw createError(401, "clerk_webhook_signature_invalid");
}

function metadataTenantId(record: unknown): string | undefined {
  if (!isRecord(record)) {
    return undefined;
  }

  return (
    nonEmptyString(record.digentraTenantId) ??
    nonEmptyString(record.digentra_tenant_id) ??
    nonEmptyString(record.tenantId) ??
    nonEmptyString(record.tenant_id)
  );
}

export function clerkWebhookTenantExternalKey(
  event: WorkerClerkWebhookEvent
): string | undefined {
  const data = event.data;
  const organization = isRecord(data.organization) ? data.organization : undefined;
  const candidates = [
    metadataTenantId(data.private_metadata),
    metadataTenantId(organization?.private_metadata)
  ];
  const tenantExternalKey = candidates.find(isValidTenantExternalKey);

  return tenantExternalKey;
}

export function clerkWebhookDataId(event: WorkerClerkWebhookEvent): string | undefined {
  return (
    nonEmptyString(event.data.id) ??
    nonEmptyString(event.data.user_id) ??
    nonEmptyString(event.data.organization_id) ??
    nonEmptyString(event.data.session_id)
  );
}

export async function sanitizeClerkWebhookPayloadForPersistence(input: {
  event: WorkerClerkWebhookEvent;
  rawBody: string;
  svixId: string;
  tenantExternalKey: string;
}): Promise<Record<string, unknown>> {
  const objectType = nonEmptyString(input.event.data.object) ?? input.event.object;
  const payload = {
    dataId: clerkWebhookDataId(input.event),
    dataObject: objectType,
    eventType: input.event.type,
    rawBodySha256: await sha256Hex(input.rawBody),
    redacted: true,
    svixId: input.svixId,
    tenantId: input.tenantExternalKey
  };

  assertNoOutboxSecretFields(payload, defaultClerkWebhookError);

  return payload;
}

export function sanitizeClerkWebhookHeadersForPersistence(
  headers: Headers
): Record<string, unknown> {
  const output: Record<string, unknown> = {
    redacted: true
  };
  const contentType = nonEmptyString(headers.get("Content-Type"));
  const svixId = nonEmptyString(headers.get("svix-id"));
  const svixTimestamp = nonEmptyString(headers.get("svix-timestamp"));
  const userAgent = nonEmptyString(headers.get("User-Agent"));

  if (contentType) {
    output["content-type"] = contentType;
  }

  if (svixId) {
    output["svix-id"] = svixId;
  }

  if (svixTimestamp) {
    output["svix-timestamp"] = svixTimestamp;
  }

  if (userAgent) {
    output["user-agent"] = userAgent;
  }

  assertNoOutboxSecretFields(output, defaultClerkWebhookError);

  return output;
}

export function clerkWebhookOutboxPayload(input: {
  dataId?: string;
  eventType: string;
  svixId: string;
  tenantExternalKey: string;
  webhookEventId: string;
}): Record<string, unknown> {
  const payload = {
    ...(input.dataId ? { dataId: input.dataId } : {}),
    eventType: input.eventType,
    providerKey: "clerk",
    svixId: input.svixId,
    tenantId: input.tenantExternalKey,
    webhookEventId: input.webhookEventId
  };

  assertNoOutboxSecretFields(payload, defaultClerkWebhookError);

  return payload;
}
