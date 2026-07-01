import { randomUUID } from "node:crypto";
import type { ZodError, ZodIssue } from "zod";
import { redactEnterpriseKnownCredentialText } from "../../src/features/enterprise/enterpriseSecretTextRedaction";
import { EnterpriseRepositoryError } from "../enterprise/enterpriseErrors";
import { AuthorizationError } from "../enterprise/authorization";

export interface EnterpriseRouteHeaderReader {
  header(name: string): string | undefined;
}

export interface EnterpriseRouteJsonWriter {
  json(payload: unknown): unknown;
}

export interface EnterpriseRouteResponder extends EnterpriseRouteJsonWriter {
  req?: EnterpriseRouteHeaderReader;
  setHeader(name: string, value: number | string | readonly string[]): unknown;
  status(statusCode: number): EnterpriseRouteResponder;
}

export interface EnterpriseRouteRequest extends EnterpriseRouteHeaderReader {
  body?: unknown;
  params: Record<string, string | string[] | undefined>;
  query?: Record<string, unknown>;
}

export type EnterpriseRouteHandler = (
  request: EnterpriseRouteRequest,
  response: EnterpriseRouteResponder
) => Promise<unknown> | unknown;

export interface EnterpriseRouteRegistrar {
  delete(path: string, handler: EnterpriseRouteHandler): unknown;
  get(path: string, handler: EnterpriseRouteHandler): unknown;
  patch(path: string, handler: EnterpriseRouteHandler): unknown;
  post(path: string, handler: EnterpriseRouteHandler): unknown;
  put(path: string, handler: EnterpriseRouteHandler): unknown;
}

export interface EnterpriseRouteValidationIssue {
  field: string;
  message: string;
  code: string;
}

export interface EnterpriseRouteErrorInfo {
  code: string;
  message: string;
  requestId: string;
  status: number;
  details?: EnterpriseRouteValidationIssue[];
}

export interface EnterpriseRouteErrorPayload {
  success: false;
  error: string;
  requestId: string;
  errorInfo: EnterpriseRouteErrorInfo;
}

const errorCodeByStatus: Record<number, string> = {
  400: "bad_request",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  409: "conflict",
  422: "validation_error",
  423: "locked",
  429: "rate_limit_exceeded",
  500: "internal_error",
  502: "bad_gateway",
  503: "service_unavailable"
};

const redactedRouteValue = "[redacted]";
const redactedRouteField = "[redacted-field]";
const routeRequestIdPattern = /^[a-zA-Z0-9._:-]{1,120}$/;
const routeParamPattern = /^[A-Za-z0-9_.:-]{1,160}$/;
const invalidRouteParamMessage = "Invalid enterprise route parameter.";
const invalidRouteBodyMessage = "Invalid enterprise request body.";
const routeQueryParamControlPattern = /[\u0000-\u001f\u007f]/;
const routeQueryParamMaxLength = 240;
const invalidRouteQueryParamMessage = "Invalid enterprise query parameter.";
const routeRequiredHeaderPattern = /^[A-Za-z0-9_.:-]{1,160}$/;
const invalidRouteRequiredHeaderMessage = "Invalid enterprise header value.";
const routeSignedWebhookTimestampPattern =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;
const routeSignedWebhookSignaturePattern = /^(?:sha256=)?[A-Fa-f0-9]{64}$/;
const invalidRouteSignedWebhookTimestampMessage =
  "Invalid enterprise webhook timestamp header.";
const invalidRouteSignedWebhookSignatureMessage =
  "Invalid enterprise signed webhook header.";

const routeSensitiveFieldNameFragments = [
  "access[_-]?token",
  "accessToken",
  "api[_-]?key",
  "apiKey",
  "authorization",
  "authorization[_-]?code",
  "authorizationCode",
  "authorization[_-]?header",
  "authorizationHeader",
  "bearer",
  "client[_-]?secret",
  "clientSecret",
  "connection[_-]?string",
  "connectionString",
  "cookie",
  "cookie[_-]?header",
  "cookieHeader",
  "credential",
  "csrf",
  "csrf[_-]?token",
  "csrfToken",
  "database[_-]?url",
  "databaseUrl",
  "encryption[_-]?key",
  "encryptionKey",
  "id[_-]?token",
  "idToken",
  "jwt",
  "jwt[_-]?assertion",
  "jwtAssertion",
  "oauth[_-]?code",
  "oauthCode",
  "password",
  "postgres(?:ql)?[_-]?url",
  "postgres(?:ql)?Url",
  "private[_-]?key",
  "privateKey",
  "refresh[_-]?token",
  "refreshToken",
  "secret",
  "secret[_-]?hash",
  "secretHash",
  "saml[_-]?assertion",
  "samlAssertion",
  "saml[_-]?response",
  "samlResponse",
  "session[_-]?cookie",
  "sessionCookie",
  "session[_-]?id",
  "sessionId",
  "set[_-]?cookie",
  "setCookie",
  "signature",
  "signing[_-]?key",
  "signingKey",
  "token",
  "vault[_-]?ref",
  "vaultRef",
  "webhook[_-]?secret",
  "webhookSecret",
  "xsrf",
  "xsrf[_-]?token",
  "xsrfToken"
];
const routeSensitiveFieldNameSource = routeSensitiveFieldNameFragments.join("|");
const routeStructuredRedactionMaxSpan = 2_048;
const routeSensitiveLineValueFieldNames = new Set([
  "cookie",
  "cookieheader",
  "sessioncookie",
  "setcookie"
]);

const routeSensitiveAssignmentPattern = new RegExp(
  `\\b((?:${routeSensitiveFieldNameSource})\\b\\s*[:=]\\s*)([^&\\s,;]+)`,
  "gi"
);
const routeSensitiveUrlEncodedAssignmentPattern = new RegExp(
  `(^|[^A-Za-z0-9_]|%3f|%26)((?:${routeSensitiveFieldNameSource})\\b\\s*%3d\\s*)([^\\s,;#]+)`,
  "gi"
);

const routeSensitiveExactFieldNamePattern = new RegExp(
  `^(?:${routeSensitiveFieldNameSource})$`,
  "i"
);
const routeDiagnosticFieldNamePattern = /[A-Za-z][A-Za-z0-9_-]*/y;

const routeSensitiveQuotedAssignmentPattern = new RegExp(
  `(["'])(?:${routeSensitiveFieldNameSource})\\1\\s*:\\s*(["'])(?:\\\\.|(?!\\2)[^\\\\])*\\2`,
  "gi"
);

const routeSensitiveStructuredAssignmentPattern = new RegExp(
  `(["'])(?:${routeSensitiveFieldNameSource})\\1\\s*:\\s*(\\{[^\\r\\n]{0,1024}?\\}|\\[[^\\r\\n]{0,1024}?\\])`,
  "gi"
);

const routeSensitiveFieldPattern = new RegExp(
  `\\b(?:${routeSensitiveFieldNameSource})\\b`,
  "gi"
);

const routePrivateKeyBlockPattern =
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;

export function routeParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    throw new AuthorizationError(400, invalidRouteParamMessage);
  }

  const trimmed = value?.trim() ?? "";

  if (!routeParamPattern.test(trimmed)) {
    throw new AuthorizationError(400, invalidRouteParamMessage);
  }

  return trimmed;
}

export function queryParam(value: unknown): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (Array.isArray(value) || typeof value !== "string") {
    throw new AuthorizationError(400, invalidRouteQueryParamMessage);
  }

  const trimmed = value.trim();

  if (!trimmed) {
    return undefined;
  }

  if (trimmed.length > routeQueryParamMaxLength || routeQueryParamControlPattern.test(trimmed)) {
    throw new AuthorizationError(400, invalidRouteQueryParamMessage);
  }

  return trimmed;
}

export function routeBodyObject(value: unknown): Record<string, unknown> {
  if (value === undefined || value === null) {
    return {};
  }

  if (typeof value !== "object" || Array.isArray(value)) {
    throw new AuthorizationError(400, invalidRouteBodyMessage);
  }

  const prototype = Object.getPrototypeOf(value);

  if (prototype !== Object.prototype && prototype !== null) {
    throw new AuthorizationError(400, invalidRouteBodyMessage);
  }

  return value as Record<string, unknown>;
}

export function requiredHeader(
  request: EnterpriseRouteHeaderReader,
  name: string,
  message: string
): string {
  const value = request.header(name)?.trim();

  if (!value) {
    throw new AuthorizationError(400, message);
  }

  if (!routeRequiredHeaderPattern.test(value)) {
    throw new AuthorizationError(400, invalidRouteRequiredHeaderMessage);
  }

  return value;
}

function requiredSignedWebhookHeader(input: {
  message: string;
  name: string;
  pattern: RegExp;
  request: EnterpriseRouteHeaderReader;
  invalidMessage: string;
}): string {
  const value = requestHeaderValue(input.request, input.name, input.message);

  if (!input.pattern.test(value)) {
    throw new AuthorizationError(400, input.invalidMessage);
  }

  return value;
}

function requestHeaderValue(
  request: EnterpriseRouteHeaderReader,
  name: string,
  message: string
): string {
  const value = request.header(name)?.trim();

  if (!value) {
    throw new AuthorizationError(400, message);
  }

  if (routeQueryParamControlPattern.test(value) || value.length > 240) {
    throw new AuthorizationError(400, invalidRouteRequiredHeaderMessage);
  }

  return value;
}

export function requiredSignedWebhookTimestampHeader(
  request: EnterpriseRouteHeaderReader,
  name: string,
  message: string
): string {
  return requiredSignedWebhookHeader({
    invalidMessage: invalidRouteSignedWebhookTimestampMessage,
    message,
    name,
    pattern: routeSignedWebhookTimestampPattern,
    request
  });
}

export function requiredSignedWebhookSignatureHeader(
  request: EnterpriseRouteHeaderReader,
  name: string,
  message: string
): string {
  return requiredSignedWebhookHeader({
    invalidMessage: invalidRouteSignedWebhookSignatureMessage,
    message,
    name,
    pattern: routeSignedWebhookSignaturePattern,
    request
  });
}

function sanitizedRouteRequestId(value: unknown): string | undefined {
  const requestId = Array.isArray(value) ? value[0] : value;

  if (typeof requestId !== "string") {
    return undefined;
  }

  const trimmed = requestId.trim();

  return routeRequestIdPattern.test(trimmed) ? trimmed : undefined;
}

function requestIdFromResponder(response: EnterpriseRouteResponder): string {
  return sanitizedRouteRequestId(response.req?.header("x-digentra-request-id")) ?? `api_${randomUUID()}`;
}

function codeForStatus(status: number): string {
  return errorCodeByStatus[status] ?? (status >= 500 ? "server_error" : "request_failed");
}

function setRequestIdHeader(response: EnterpriseRouteResponder, requestId: string): void {
  response.setHeader("x-digentra-request-id", requestId);
}

function validationIssueField(issue: ZodIssue): string {
  const field = issue.path.length ? issue.path.join(".") : "body";

  return redactRouteSensitiveFieldPath(field);
}

function validationIssueDetails(error: ZodError): EnterpriseRouteValidationIssue[] {
  return error.issues.map((issue) => ({
    field: validationIssueField(issue),
    message: redactRouteSensitiveText(issue.message),
    code: issue.code
  }));
}

function validationMessage(error: ZodError): string {
  return (
    error.issues.map((issue) => redactRouteSensitiveText(issue.message)).join(" ").trim() ||
    "request validation failed."
  );
}

function errorPayload(input: {
  status: number;
  message: string;
  requestId: string;
  code?: string;
  details?: EnterpriseRouteValidationIssue[];
}): EnterpriseRouteErrorPayload {
  return {
    success: false,
    error: input.message,
    requestId: input.requestId,
    errorInfo: {
      code: input.code ?? codeForStatus(input.status),
      message: input.message,
      requestId: input.requestId,
      status: input.status,
      ...(input.details ? { details: input.details } : {})
    }
  };
}

export function redactRouteSensitiveText(value: string): string {
  return redactEnterpriseKnownCredentialText(
    redactRouteSensitiveStructuredAssignments(
      value.replace(routePrivateKeyBlockPattern, redactedRouteValue)
    ),
    redactedRouteValue
  )
    .replace(
      routeSensitiveStructuredAssignmentPattern,
      (_match, keyQuote: string) =>
        `${keyQuote}${redactedRouteField}${keyQuote}:${keyQuote}${redactedRouteValue}${keyQuote}`
    )
    .replace(
      routeSensitiveQuotedAssignmentPattern,
      (_match, keyQuote: string, valueQuote: string) =>
        `${keyQuote}${redactedRouteField}${keyQuote}:${valueQuote}${redactedRouteValue}${valueQuote}`
    )
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, `Bearer ${redactedRouteValue}`)
    .replace(/\bBasic\s+[A-Za-z0-9._~+/-]+=*/gi, `Basic ${redactedRouteValue}`)
    .replace(/\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\b/g, redactedRouteValue)
    .replace(/\bsk-(?:proj-)?[A-Za-z0-9_-]{8,}\b/g, redactedRouteValue)
    .replace(/\bsha256:[A-Za-z0-9._~+/-]{8,}\b/gi, `sha256:${redactedRouteValue}`)
    .replace(/\bvault:\/\/[^\s,;]+/gi, `vault://${redactedRouteValue}`)
    .replace(/\b([a-z][a-z0-9+.-]*):\/\/([^/\s:@]+):([^/\s@]+)@/gi, "$1://[redacted]@")
    .replace(
      routeSensitiveUrlEncodedAssignmentPattern,
      (_match, prefix: string) => `${prefix}${redactedRouteField}%3D${redactedRouteValue}`
    )
    .replace(routeSensitiveAssignmentPattern, `$1${redactedRouteValue}`)
    .replace(routeSensitiveFieldPattern, redactedRouteField)
    .slice(0, 2_000);
}

function quotedStringEnd(value: string, start: number): number | undefined {
  const quote = value[start];

  for (let index = start + 1; index < value.length; index += 1) {
    if (value[index] === "\\") {
      index += 1;
      continue;
    }

    if (value[index] === quote) {
      return index;
    }
  }

  return undefined;
}

function boundedRouteDiagnosticValueEnd(value: string, start: number): number {
  const lineEnd = value.slice(start).search(/[\r\n]/);
  const boundedEnd = Math.min(value.length, start + routeStructuredRedactionMaxSpan);

  return lineEnd >= 0 ? Math.min(start + lineEnd, boundedEnd) : boundedEnd;
}

function normalizedRouteDiagnosticKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
}

function isRouteSensitiveLineValueField(key: string): boolean {
  return routeSensitiveLineValueFieldNames.has(normalizedRouteDiagnosticKey(key));
}

function routeStructuredValueEnd(value: string, start: number, key?: string): number {
  let index = start;

  while (/\s/.test(value[index] ?? "")) {
    index += 1;
  }

  if (index >= value.length) {
    return index;
  }

  if (key && isRouteSensitiveLineValueField(key)) {
    return boundedRouteDiagnosticValueEnd(value, index);
  }

  const first = value[index];

  if (first === "\"" || first === "'") {
    const end = quotedStringEnd(value, index);

    return end === undefined ? boundedRouteDiagnosticValueEnd(value, index) : end + 1;
  }

  if (first === "{" || first === "[") {
    const expectedClose = first === "{" ? "}" : "]";
    const nestedOpen = first === "{" ? "{" : "[";
    const nestedClose = expectedClose;
    let depth = 0;

    for (let cursor = index; cursor < value.length; cursor += 1) {
      if (cursor - index > routeStructuredRedactionMaxSpan) {
        return cursor;
      }

      const current = value[cursor];

      if (current === "\"" || current === "'") {
        const end = quotedStringEnd(value, cursor);
        cursor = end ?? boundedRouteDiagnosticValueEnd(value, cursor);
        continue;
      }

      if (current === nestedOpen) {
        depth += 1;
      } else if (current === nestedClose) {
        depth -= 1;

        if (depth === 0) {
          return cursor + 1;
        }
      }
    }

    return boundedRouteDiagnosticValueEnd(value, index);
  }

  let end = index;

  while (end < value.length && !/[\s,\]}]/.test(value[end])) {
    end += 1;
  }

  return end;
}

function redactRouteSensitiveStructuredAssignments(value: string): string {
  let output = "";
  let cursor = 0;
  let index = 0;

  while (index < value.length) {
    const quote = value[index];

    if (quote === "\"" || quote === "'") {
      const keyEnd = quotedStringEnd(value, index);

      if (keyEnd === undefined) {
        break;
      }

      const key = value.slice(index + 1, keyEnd);

      if (!routeSensitiveExactFieldNamePattern.test(key)) {
        index = keyEnd + 1;
        continue;
      }

      let colonIndex = keyEnd + 1;

      while (/\s/.test(value[colonIndex] ?? "")) {
        colonIndex += 1;
      }

      if (value[colonIndex] !== ":") {
        index = keyEnd + 1;
        continue;
      }

      const valueStart = colonIndex + 1;
      const valueEnd = routeStructuredValueEnd(value, valueStart, key);

      output += value.slice(cursor, index);
      output += `${quote}${redactedRouteField}${quote}:${quote}${redactedRouteValue}${quote}`;
      cursor = valueEnd;
      index = valueEnd;
      continue;
    }

    const previous = index > 0 ? value[index - 1] : "";

    if (/[A-Za-z0-9_-]/.test(previous)) {
      index += 1;
      continue;
    }

    routeDiagnosticFieldNamePattern.lastIndex = index;
    const keyMatch = routeDiagnosticFieldNamePattern.exec(value);

    if (!keyMatch) {
      index += 1;
      continue;
    }

    const key = keyMatch[0];
    const keyEnd = index + key.length;

    if (!routeSensitiveExactFieldNamePattern.test(key)) {
      index = keyEnd;
      continue;
    }

    let colonIndex = keyEnd;

    while (/\s/.test(value[colonIndex] ?? "")) {
      colonIndex += 1;
    }

    if (value[colonIndex] !== ":") {
      index = keyEnd;
      continue;
    }

    const valueStart = colonIndex + 1;
    const valueEnd = routeStructuredValueEnd(value, valueStart, key);

    output += value.slice(cursor, index);
    output += `${redactedRouteField}:${redactedRouteValue}`;
    cursor = valueEnd;
    index = valueEnd;
  }

  return output + value.slice(cursor);
}

function redactRouteSensitiveFieldPath(value: string): string {
  return (
    value
      .split(".")
      .map((segment) => redactRouteSensitiveText(segment).trim() || redactedRouteField)
      .join(".")
      .slice(0, 512) || "body"
  );
}

function safeKnownRouteErrorMessage(message: string): string {
  return redactRouteSensitiveText(message).trim() || "request failed.";
}

function publicUnexpectedErrorMessage(error: unknown): string {
  if (process.env.NODE_ENV === "production") {
    return "Unexpected server error.";
  }

  const message = error instanceof Error ? error.message : String(error);

  return redactRouteSensitiveText(message).trim() || "Unexpected server error.";
}

function logUnexpectedRouteError(error: unknown, requestId: string): void {
  if (process.env.NODE_ENV === "test" || process.env.VITEST) {
    return;
  }

  const normalizedError =
    error instanceof Error
      ? {
          message: redactRouteSensitiveText(error.message),
          stack: error.stack ? redactRouteSensitiveText(error.stack) : undefined
        }
      : { message: redactRouteSensitiveText(String(error)) };

  console.error(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: "error",
      message: "Enterprise route failed",
      requestId,
      error: normalizedError
    })
  );
}

export function sendValidationError(
  response: EnterpriseRouteResponder,
  error: ZodError,
  message = validationMessage(error)
): void {
  const requestId = requestIdFromResponder(response);
  const safeMessage = redactRouteSensitiveText(message).trim() || "request validation failed.";
  setRequestIdHeader(response, requestId);

  response.status(400).json(
    errorPayload({
      status: 400,
      code: "validation_error",
      message: safeMessage,
      requestId,
      details: validationIssueDetails(error)
    })
  );
}

export function sendRouteError(response: EnterpriseRouteResponder, error: unknown): void {
  const requestId = requestIdFromResponder(response);
  setRequestIdHeader(response, requestId);

  if (error instanceof AuthorizationError || error instanceof EnterpriseRepositoryError) {
    const message = safeKnownRouteErrorMessage(error.message);

    response.status(error.status).json(
      errorPayload({
        status: error.status,
        message,
        requestId
      })
    );
    return;
  }

  logUnexpectedRouteError(error, requestId);

  response.status(500).json(
    errorPayload({
      status: 500,
      code: "internal_error",
      message: publicUnexpectedErrorMessage(error),
      requestId
    })
  );
}
