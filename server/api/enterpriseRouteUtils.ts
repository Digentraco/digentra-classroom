import type { Response } from "express";
import { EnterpriseRepositoryError } from "../enterprise/enterpriseErrors";
import { AuthorizationError } from "../enterprise/authorization";

export function routeParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] : value ?? "";
}

export function queryParam(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    return typeof value[0] === "string" ? value[0] : undefined;
  }

  return typeof value === "string" ? value : undefined;
}

export function sendRouteError(response: Response, error: unknown): void {
  if (error instanceof AuthorizationError || error instanceof EnterpriseRepositoryError) {
    response.status(error.status).json({
      success: false,
      error: error.message
    });
    return;
  }

  response.status(500).json({
    success: false,
    error: error instanceof Error ? error.message : "Unexpected server error."
  });
}
