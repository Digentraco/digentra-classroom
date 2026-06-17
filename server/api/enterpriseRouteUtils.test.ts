import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AuthorizationError } from "../enterprise/authorization";
import { EnterpriseRepositoryError } from "../enterprise/enterpriseErrors";
import {
  requiredHeader,
  sendRouteError,
  sendValidationError,
  type EnterpriseRouteErrorPayload
} from "./enterpriseRouteUtils";

function createMockResponse(requestId = "req_route_test") {
  let response: Response;
  const headers = new Map<string, string>();
  const status = vi.fn((_statusCode: number) => response);
  const json = vi.fn((_payload: unknown) => response);
  const setHeader = vi.fn(
    (name: string, value: number | string | readonly string[]) => {
      headers.set(name.toLowerCase(), Array.isArray(value) ? value.join(",") : String(value));
      return response;
    }
  );

  response = {
    req: {
      header: (name: string) =>
        name.toLowerCase() === "x-digentra-request-id" ? requestId : undefined
    },
    setHeader,
    status,
    json
  } as unknown as Response;

  return { response, headers, status, json };
}

function payloadFrom(json: ReturnType<typeof vi.fn>): EnterpriseRouteErrorPayload {
  return json.mock.calls[0]?.[0] as EnterpriseRouteErrorPayload;
}

describe("enterprise route response utilities", () => {
  it("requires explicit headers for scoped webhook routes", () => {
    const request = {
      header(name: string) {
        return name.toLowerCase() === "x-digentra-tenant-id" ? "  tenant_unit  " : undefined;
      }
    } as Request;

    expect(
      requiredHeader(request, "x-digentra-tenant-id", "Tenant header is required.")
    ).toBe("tenant_unit");
    expect(() =>
      requiredHeader(request, "x-digentra-session-id", "Session header is required.")
    ).toThrow("Session header is required.");
  });

  it("sends structured repository errors with the request id", () => {
    const { response, headers, status, json } = createMockResponse("req_repository");

    sendRouteError(
      response,
      new EnterpriseRepositoryError(404, "Classroom group was not found.")
    );

    expect(status).toHaveBeenCalledWith(404);
    expect(headers.get("x-digentra-request-id")).toBe("req_repository");
    expect(payloadFrom(json)).toMatchObject({
      success: false,
      error: "Classroom group was not found.",
      requestId: "req_repository",
      errorInfo: {
        code: "not_found",
        message: "Classroom group was not found.",
        requestId: "req_repository",
        status: 404
      }
    });
  });

  it("maps authorization errors to enterprise API error codes", () => {
    const { response, status, json } = createMockResponse("req_authorization");

    sendRouteError(response, new AuthorizationError(423, "This tenant is suspended."));

    expect(status).toHaveBeenCalledWith(423);
    expect(payloadFrom(json).errorInfo).toMatchObject({
      code: "locked",
      message: "This tenant is suspended.",
      requestId: "req_authorization",
      status: 423
    });
  });

  it("includes field-level details for validation errors", () => {
    const parsed = z.object({ name: z.string().min(3) }).safeParse({ name: "" });
    const { response, status, json } = createMockResponse("req_validation");

    expect(parsed.success).toBe(false);

    if (parsed.success) {
      throw new Error("Expected validation to fail.");
    }

    sendValidationError(response, parsed.error);

    const payload = payloadFrom(json);
    expect(status).toHaveBeenCalledWith(400);
    expect(payload.error).toBe(payload.errorInfo.message);
    expect(payload.errorInfo).toMatchObject({
      code: "validation_error",
      requestId: "req_validation",
      status: 400
    });
    expect(payload.errorInfo.details).toEqual([
      expect.objectContaining({
        field: "name",
        code: "too_small"
      })
    ]);
  });

  it("supports custom validation messages while preserving details", () => {
    const parsed = z.enum(["owner"]).safeParse("visitor");
    const { response, json } = createMockResponse("req_role");

    expect(parsed.success).toBe(false);

    if (parsed.success) {
      throw new Error("Expected validation to fail.");
    }

    sendValidationError(response, parsed.error, "Invalid enterprise role.");

    const payload = payloadFrom(json);
    expect(payload.error).toBe("Invalid enterprise role.");
    expect(payload.errorInfo.details).toEqual([
      expect.objectContaining({
        field: "body",
        code: "invalid_value"
      })
    ]);
  });

  it("hides unexpected error details in production responses", () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const { response, status, json } = createMockResponse("req_internal");

    process.env.NODE_ENV = "production";

    try {
      sendRouteError(response, new Error("database password leaked"));
    } finally {
      process.env.NODE_ENV = originalNodeEnv;
    }

    expect(status).toHaveBeenCalledWith(500);
    expect(payloadFrom(json)).toMatchObject({
      success: false,
      error: "Unexpected server error.",
      errorInfo: {
        code: "internal_error",
        message: "Unexpected server error.",
        requestId: "req_internal",
        status: 500
      }
    });
  });
});
