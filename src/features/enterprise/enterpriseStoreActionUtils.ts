import { EnterpriseApiError } from "./enterpriseApiErrors";

function messageWithRequestId(message: string, error: EnterpriseApiError): string {
  return error.requestId ? `${message} Request ID: ${error.requestId}.` : message;
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

export function errorMessage(error: unknown): string {
  if (error instanceof EnterpriseApiError) {
    if (error.status === 401 && /session|sso/i.test(error.message)) {
      return messageWithRequestId(
        "Enterprise session expired or is missing. Sign in again through SSO before retrying this workspace action.",
        error
      );
    }

    if (error.status === 403 && /tenant|workspace|access|role|permission/i.test(error.message)) {
      return messageWithRequestId(
        "Access denied for this tenant workspace. Switch to the authorized tenant or ask an administrator to grant the required role.",
        error
      );
    }
  }

  if (isAbortError(error)) {
    return "Operation was cancelled before completion.";
  }

  return error instanceof Error ? error.message : "Enterprise request failed.";
}
