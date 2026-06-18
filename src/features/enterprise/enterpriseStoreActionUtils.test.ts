import { describe, expect, it } from "vitest";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { errorMessage } from "./enterpriseStoreActionUtils";

describe("enterprise store action utils", () => {
  it("maps expired enterprise sessions to a production auth handoff message", () => {
    const message = errorMessage(
      new EnterpriseApiError("Enterprise session is not active.", {
        requestId: "req_expired_session",
        status: 401
      })
    );

    expect(message).toBe(
      "Enterprise session expired or is missing. Sign in again through SSO before retrying this workspace action. Request ID: req_expired_session."
    );
  });

  it("maps tenant authorization denials to a cross-tenant recovery message", () => {
    const message = errorMessage(
      new EnterpriseApiError("Request tenant does not match this enterprise workspace.", {
        requestId: "req_cross_tenant",
        status: 403
      })
    );

    expect(message).toBe(
      "Access denied for this tenant workspace. Switch to the authorized tenant or ask an administrator to grant the required role. Request ID: req_cross_tenant."
    );
  });

  it("maps cancelled operations to an operator-safe message", () => {
    const error = new Error("The operation was aborted.");
    error.name = "AbortError";

    expect(errorMessage(error)).toBe("Operation was cancelled before completion.");
  });
});
