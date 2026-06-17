import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import type { ZodError, ZodIssue } from "zod";
import { EnterpriseRepositoryError } from "../enterprise/enterpriseErrors";
import { AuthorizationError } from "../enterprise/authorization";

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

export function routeParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] : value ?? "";
}

export function queryParam(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    return typeof value[0] === "string" ? value[0] : undefined;
  }

  return typeof value === "string" ? value : undefined;
}

export function requiredHeader(request: Request, name: string, message: string): string {
  const value = request.header(name)?.trim();

  if (!value) {
    throw new AuthorizationError(400, message);
  }

  return value;
}

function requestIdFromResponse(response: Response): string {
  return response.req?.header("x-digentra-request-id")?.trim() || `api_${randomUUID()}`;
}

function codeForStatus(status: number): string {
  return errorCodeByStatus[status] ?? (status >= 500 ? "server_error" : "request_failed");
}

function setRequestIdHeader(response: Response, requestId: string): void {
  response.setHeader("x-digentra-request-id", requestId);
}

function validationIssueField(issue: ZodIssue): string {
  return issue.path.length ? issue.path.join(".") : "body";
}

function validationIssueDetails(error: ZodError): EnterpriseRouteValidationIssue[] {
  return error.issues.map((issue) => ({
    field: validationIssueField(issue),
    message: issue.message,
    code: issue.code
  }));
}

function validationMessage(error: ZodError): string {
  return error.issues.map((issue) => issue.message).join(" ") || "Request validation failed.";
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

function publicUnexpectedErrorMessage(error: unknown): string {
  if (process.env.NODE_ENV === "production") {
    return "Unexpected server error.";
  }

  return error instanceof Error ? error.message : "Unexpected server error.";
}

function logUnexpectedRouteError(error: unknown, requestId: string): void {
  if (process.env.NODE_ENV === "test" || process.env.VITEST) {
    return;
  }

  const normalizedError =
    error instanceof Error
      ? { message: error.message, stack: error.stack }
      : { message: String(error) };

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
  response: Response,
  error: ZodError,
  message = validationMessage(error)
): void {
  const requestId = requestIdFromResponse(response);
  setRequestIdHeader(response, requestId);

  response.status(400).json(
    errorPayload({
      status: 400,
      code: "validation_error",
      message,
      requestId,
      details: validationIssueDetails(error)
    })
  );
}

export function sendRouteError(response: Response, error: unknown): void {
  const requestId = requestIdFromResponse(response);
  setRequestIdHeader(response, requestId);

  if (error instanceof AuthorizationError || error instanceof EnterpriseRepositoryError) {
    response.status(error.status).json(
      errorPayload({
        status: error.status,
        message: error.message,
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
