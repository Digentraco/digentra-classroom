import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AuthorizationError } from "../enterprise/authorization";
import { EnterpriseRepositoryError } from "../enterprise/enterpriseErrors";
import {
  queryParam,
  redactRouteSensitiveText,
  requiredHeader,
  requiredSignedWebhookSignatureHeader,
  requiredSignedWebhookTimestampHeader,
  routeBodyObject,
  routeParam,
  sendRouteError,
  sendValidationError,
  type EnterpriseRouteErrorPayload,
  type EnterpriseRouteHeaderReader,
  type EnterpriseRouteResponder
} from "./enterpriseRouteUtils";

function createMockResponse(requestId = "req_route_test") {
  let response: EnterpriseRouteResponder;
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
  } as unknown as EnterpriseRouteResponder;

  return { response, headers, status, json };
}

function payloadFrom(json: ReturnType<typeof vi.fn>): EnterpriseRouteErrorPayload {
  return json.mock.calls[0]?.[0] as EnterpriseRouteErrorPayload;
}

describe("enterprise route response utilities", () => {
  it("validates route parameters before they reach repository workflows", () => {
    expect(routeParam(" tenant_northview:user_001 ")).toBe("tenant_northview:user_001");

    for (const unsafe of [
      undefined,
      "",
      "   ",
      "tenant/other",
      "tenant\nx-digentra-session-token:raw",
      "tenant other",
      "x".repeat(161),
      ["tenant_northview", "tenant_other"]
    ]) {
      expect(() => routeParam(unsafe as string | string[] | undefined)).toThrow(
        "Invalid enterprise route parameter."
      );
    }
  });

  it("validates scalar query parameters before route filters reach workflows", () => {
    expect(queryParam(undefined)).toBeUndefined();
    expect(queryParam(null)).toBeUndefined();
    expect(queryParam("  pending  ")).toBe("pending");
    expect(queryParam("")).toBeUndefined();
    expect(queryParam("   ")).toBeUndefined();

    for (const unsafe of [
      ["1", "100"],
      { nested: "1" },
      "pending\nx-digentra-session-token:raw",
      "x".repeat(241)
    ]) {
      expect(() => queryParam(unsafe)).toThrow("Invalid enterprise query parameter.");
    }
  });

  it("validates request bodies before routes merge body data with path parameters", () => {
    const body = { note: "Ready for review." };

    expect(routeBodyObject(undefined)).toEqual({});
    expect(routeBodyObject(null)).toEqual({});
    expect(routeBodyObject(body)).toBe(body);

    for (const unsafe of ["body", 42, true, ["body"], () => undefined, new Date(), new Map()]) {
      expect(() => routeBodyObject(unsafe)).toThrow("Invalid enterprise request body.");
    }
  });

  it("requires explicit headers for scoped webhook routes", () => {
    const request = {
      header(name: string) {
        return name.toLowerCase() === "x-digentra-tenant-id" ? "  tenant_unit  " : undefined;
      }
    } as EnterpriseRouteHeaderReader;

    expect(
      requiredHeader(request, "x-digentra-tenant-id", "Tenant header is required.")
    ).toBe("tenant_unit");
    expect(() =>
      requiredHeader(request, "x-digentra-session-id", "Session header is required.")
    ).toThrow("Session header is required.");
  });

  it("validates required enterprise headers before scoped webhook workflows run", () => {
    for (const unsafe of [
      "tenant_a,tenant_b",
      "tenant\nx-digentra-session-token:raw",
      "tenant other",
      "tenant/other",
      "x".repeat(161)
    ]) {
      const request = {
        header() {
          return unsafe;
        }
      } as unknown as EnterpriseRouteHeaderReader;

      expect(() =>
        requiredHeader(request, "x-digentra-tenant-id", "Tenant header is required.")
      ).toThrow("Invalid enterprise header value.");
    }
  });

  it("validates signed webhook headers before signature verification runs", () => {
    const request = {
      header(name: string) {
        return new Map([
          ["x-digentra-ai-signature", `sha256=${"a".repeat(64)}`],
          ["x-digentra-ai-timestamp", "2026-06-17T12:00:00.000Z"]
        ]).get(name.toLowerCase());
      }
    } as unknown as EnterpriseRouteHeaderReader;

    expect(
      requiredSignedWebhookSignatureHeader(
        request,
        "x-digentra-ai-signature",
        "AI webhook signature header is required."
      )
    ).toBe(`sha256=${"a".repeat(64)}`);
    expect(
      requiredSignedWebhookTimestampHeader(
        request,
        "x-digentra-ai-timestamp",
        "AI webhook timestamp header is required."
      )
    ).toBe("2026-06-17T12:00:00.000Z");

    for (const [header, value, error] of [
      ["x-digentra-ai-signature", "sha256=signature", "Invalid enterprise signed webhook header."],
      [
        "x-digentra-ai-timestamp",
        "2026-06-17T12:00:00.000Z\nx-digentra-session-token:raw",
        "Invalid enterprise header value."
      ],
      ["x-digentra-ai-timestamp", "not-a-date", "Invalid enterprise webhook timestamp header."]
    ] as const) {
      const unsafeRequest = {
        header(name: string) {
          return name.toLowerCase() === header ? value : undefined;
        }
      } as unknown as EnterpriseRouteHeaderReader;

      const attempt =
        header === "x-digentra-ai-signature"
          ? () =>
              requiredSignedWebhookSignatureHeader(
                unsafeRequest,
                header,
                "AI webhook signature header is required."
              )
          : () =>
              requiredSignedWebhookTimestampHeader(
                unsafeRequest,
                header,
                "AI webhook timestamp header is required."
              );

      expect(attempt).toThrow(error);
    }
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

  it("does not echo unsafe client request ids into route error payloads or headers", () => {
    const unsafeRequestId = [
      "req_bad",
      "x-digentra-session-token:raw-request-id-secret"
    ].join("\n");
    const { response, headers, json } = createMockResponse(unsafeRequestId);

    sendRouteError(response, new EnterpriseRepositoryError(404, "Classroom group was not found."));

    const payload = payloadFrom(json);
    const serializedPayload = JSON.stringify(payload);

    expect(payload.requestId).toMatch(/^api_/);
    expect(payload.errorInfo.requestId).toBe(payload.requestId);
    expect(headers.get("x-digentra-request-id")).toBe(payload.requestId);
    expect(serializedPayload).not.toContain("req_bad");
    expect(serializedPayload).not.toContain("raw-request-id-secret");
    expect(headers.get("x-digentra-request-id")).not.toContain("raw-request-id-secret");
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

  it("redacts sensitive material from known route error messages", () => {
    const { response, json } = createMockResponse("req_known_redaction");

    sendRouteError(
      response,
      new AuthorizationError(
        403,
        "Upstream token=raw-route-token secret=vault://route/raw-secret password leaked"
      )
    );

    const payload = payloadFrom(json);

    expect(payload.error).toContain("[redacted]");
    expect(payload.error).not.toContain("raw-route-token");
    expect(payload.error).not.toContain("vault://route/raw-secret");
    expect(payload.error).not.toContain("password");
    expect(payload.errorInfo.message).toBe(payload.error);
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

  it("redacts sensitive validation issue fields and messages before responding", () => {
    const fieldParsed = z
      .object({
        credentials: z.object({
          clientSecret: z.string().min(12)
        })
      })
      .safeParse({ credentials: { clientSecret: "" } });
    const { response: fieldResponse, json: fieldJson } = createMockResponse("req_validation_field");

    expect(fieldParsed.success).toBe(false);

    if (fieldParsed.success) {
      throw new Error("Expected validation to fail.");
    }

    sendValidationError(fieldResponse, fieldParsed.error);

    const fieldPayload = payloadFrom(fieldJson);
    expect(fieldPayload.errorInfo.details).toEqual([
      expect.objectContaining({
        field: "credentials.[redacted-field]",
        code: "too_small"
      })
    ]);
    expect(JSON.stringify(fieldPayload)).not.toContain("clientSecret");

    const messageParsed = z
      .object({ provider: z.string() })
      .strict()
      .safeParse({
        provider: "openai",
        clientSecret: "raw-client-secret",
        accessToken: "raw-access-token"
      });
    const { response: messageResponse, json: messageJson } =
      createMockResponse("req_validation_message");

    expect(messageParsed.success).toBe(false);

    if (messageParsed.success) {
      throw new Error("Expected validation to fail.");
    }

    sendValidationError(
      messageResponse,
      messageParsed.error,
      "clientSecret=raw-client-secret accessToken=raw-access-token is invalid."
    );

    const messagePayload = payloadFrom(messageJson);
    const serializedMessagePayload = JSON.stringify(messagePayload);

    expect(messagePayload.error).toContain("[redacted]");
    expect(messagePayload.errorInfo.details?.[0]?.message).toContain("[redacted-field]");
    for (const unsafe of [
      "clientSecret",
      "raw-client-secret",
      "accessToken",
      "raw-access-token"
    ]) {
      expect(serializedMessagePayload).not.toContain(unsafe);
    }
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

  it("redacts secret material from unexpected non-production error responses", () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const { response, status, json } = createMockResponse("req_nonprod_redaction");

    process.env.NODE_ENV = "development";

    try {
      sendRouteError(
        response,
        new Error(
          "provider failed with Bearer raw-route-token secret=vault://route/raw-secret sha256:raw-route-hash"
        )
      );
    } finally {
      process.env.NODE_ENV = originalNodeEnv;
    }

    const payload = payloadFrom(json);

    expect(status).toHaveBeenCalledWith(500);
    expect(payload.error).toContain("[redacted]");
    expect(payload.error).not.toContain("raw-route-token");
    expect(payload.error).not.toContain("vault://route/raw-secret");
    expect(payload.error).not.toContain("raw-route-hash");
    expect(payload.errorInfo.message).toBe(payload.error);
  });

  it("redacts unexpected route error logs before console output", () => {
    const originalNodeEnv = process.env.NODE_ENV;
    const originalVitest = process.env.VITEST;
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { response } = createMockResponse("req_log_redaction");

    process.env.NODE_ENV = "development";
    delete process.env.VITEST;

    try {
      sendRouteError(
        response,
        new Error(
          "DATABASE_URL=postgres://app:raw-db-password@db.internal/app Bearer sk-proj-openai-secret-token credential=vault://openai/raw-secret sha256:raw-secret-hash"
        )
      );
    } finally {
      process.env.NODE_ENV = originalNodeEnv;
      if (originalVitest === undefined) {
        delete process.env.VITEST;
      } else {
        process.env.VITEST = originalVitest;
      }
    }

    const logged = String(consoleError.mock.calls[0]?.[0] ?? "");

    consoleError.mockRestore();

    expect(logged).toContain("req_log_redaction");
    expect(logged).toContain("[redacted]");
    expect(logged).not.toContain("raw-db-password");
    expect(logged).not.toContain("sk-proj-openai-secret-token");
    expect(logged).not.toContain("vault://openai/raw-secret");
    expect(logged).not.toContain("raw-secret-hash");
  });

  it("redacts common enterprise secret patterns without dropping all diagnostics", () => {
    const redacted = redactRouteSensitiveText(
      "failed token=raw-token Bearer raw-bearer sk-proj-openai-secret-token postgres://app:raw-db-password@db.internal/app"
    );

    expect(redacted).toContain("failed");
    expect(redacted).toContain("[redacted]");
    expect(redacted).not.toContain("raw-token");
    expect(redacted).not.toContain("raw-bearer");
    expect(redacted).not.toContain("sk-proj-openai-secret-token");
    expect(redacted).not.toContain("raw-db-password");
  });

  it("redacts provider and supply-chain credential patterns in route diagnostics", () => {
    const googleApiKey = "AIzaSyDRouteGoogleProviderKey123456789012345";
    const githubToken = "ghp_1234567890abcdefABCDEF1234567890abcd";
    const githubPat =
      "github_pat_1234567890abcdefghij_ABCD1234567890abcdEFGH1234567890ijklMNOP";
    const awsAccessKey = "AKIA1234567890ABCDEF";
    const redacted = redactRouteSensitiveText(
      [
        "provider failed",
        `GEMINI_API_KEY=${googleApiKey}`,
        `FAL_KEY=fal-route-secret-value`,
        `githubToken=${githubToken}`,
        `pat=${githubPat}`,
        `awsAccessKeyId=${awsAccessKey}`
      ].join(" ")
    );

    expect(redacted).toContain("provider failed");
    expect(redacted).toContain("[redacted]");
    for (const unsafe of [
      googleApiKey,
      "fal-route-secret-value",
      githubToken,
      githubPat,
      awsAccessKey
    ]) {
      expect(redacted).not.toContain(unsafe);
    }
  });

  it("redacts auth transport header material in route diagnostics", () => {
    const redacted = redactRouteSensitiveText(
      [
        "auth transport payload",
        "authorizationHeader=raw-route-authorization-header",
        "authorizationCode=raw-route-authorization-code",
        "Cookie: digentra_session=raw-route-cookie; other=raw-route-cookie-secondary",
        "Set-Cookie: __Host-digentra=raw-route-set-cookie; HttpOnly; Secure",
        "sessionId=raw-route-session-id",
        "jwtAssertion=raw-route-jwt-assertion",
        "SAMLResponse=raw-route-saml-response",
        "oauthCode=raw-route-oauth-code",
        "csrfToken=raw-route-csrf-token",
        "xsrfToken=raw-route-xsrf-token"
      ].join("\n")
    );

    expect(redacted).toContain("auth transport payload");
    expect(redacted).toContain("[redacted]");
    expect(redacted).toContain("[redacted-field]");
    for (const unsafe of [
      "authorizationHeader",
      "raw-route-authorization-header",
      "authorizationCode",
      "raw-route-authorization-code",
      "Cookie",
      "raw-route-cookie",
      "raw-route-cookie-secondary",
      "Set-Cookie",
      "raw-route-set-cookie",
      "sessionId",
      "raw-route-session-id",
      "jwtAssertion",
      "raw-route-jwt-assertion",
      "SAMLResponse",
      "raw-route-saml-response",
      "oauthCode",
      "raw-route-oauth-code",
      "csrfToken",
      "raw-route-csrf-token",
      "xsrfToken",
      "raw-route-xsrf-token"
    ]) {
      expect(redacted).not.toContain(unsafe);
    }
  });

  it("redacts URL-encoded nested secret query material in route diagnostics", () => {
    const redacted = redactRouteSensitiveText(
      [
        "provider redirect failed",
        "redirect_uri=https%3A%2F%2Fidp.example%2Fcallback%3Faccess_token%3Draw-url-access-token%26refreshToken%3Draw-url-refresh-token%26clientSecret%3Draw-url-client-secret",
        "relay=https%3A%2F%2Fapp.example%2Fcallback%3FsessionId%3Draw-url-session-id%26setCookie%3Draw-url-set-cookie"
      ].join(" ")
    );

    expect(redacted).toContain("provider redirect failed");
    expect(redacted).toContain("[redacted]");
    for (const unsafe of [
      "access_token",
      "raw-url-access-token",
      "refreshToken",
      "raw-url-refresh-token",
      "clientSecret",
      "raw-url-client-secret",
      "sessionId",
      "raw-url-session-id",
      "setCookie",
      "raw-url-set-cookie"
    ]) {
      expect(redacted).not.toContain(unsafe);
    }
  });

  it("redacts structured JSON secret fields and values in route diagnostics", () => {
    const redacted = redactRouteSensitiveText(
      [
        "provider payload",
        '{"clientSecret":"raw-json-client-secret","accessToken":"raw-json-access-token"}',
        "{'refreshToken':'raw-json-refresh-token','privateKey':'raw-json-private-key'}",
        '{"nested":{"vaultRef":"vault://provider/raw-json-vault-ref"}}'
      ].join(" ")
    );

    expect(redacted).toContain("provider payload");
    expect(redacted).toContain("[redacted-field]");
    expect(redacted).toContain("[redacted]");
    for (const unsafe of [
      "clientSecret",
      "raw-json-client-secret",
      "accessToken",
      "raw-json-access-token",
      "refreshToken",
      "raw-json-refresh-token",
      "privateKey",
      "raw-json-private-key",
      "vaultRef",
      "raw-json-vault-ref"
    ]) {
      expect(redacted).not.toContain(unsafe);
    }
    expect(redacted).not.toContain("raw-json-client-secret");
    expect(redacted).not.toContain("raw-json-vault-ref");
  });

  it("redacts structured JSON secret containers in route diagnostics", () => {
    const redacted = redactRouteSensitiveText(
      [
        "provider container payload",
        '{"clientSecret":["raw-json-array-secret","still-json-array-secret"],"metadata":"safe"}',
        '{"accessToken":{"value":"raw-json-object-token","expires":"2026-06-20T00:00:00Z"}}',
        "{'refreshToken':[{'value':'raw-json-nested-refresh'}]}",
        '{"privateKey":{"pem":"raw-json-object-private-key"},"vaultRef":["vault://provider/raw-json-array-vault-ref"]}'
      ].join(" ")
    );

    expect(redacted).toContain("provider container payload");
    expect(redacted).toContain("[redacted-field]");
    expect(redacted).toContain("[redacted]");
    for (const unsafe of [
      "clientSecret",
      "raw-json-array-secret",
      "still-json-array-secret",
      "accessToken",
      "raw-json-object-token",
      "refreshToken",
      "raw-json-nested-refresh",
      "privateKey",
      "raw-json-object-private-key",
      "vaultRef",
      "raw-json-array-vault-ref"
    ]) {
      expect(redacted).not.toContain(unsafe);
    }
    expect(redacted).not.toContain("raw-json-array-secret");
    expect(redacted).not.toContain("raw-json-object-token");
  });

  it("redacts nested structured JSON secret containers after safe child objects", () => {
    const redacted = redactRouteSensitiveText(
      [
        "provider nested payload",
        '{"clientSecret":{"metadata":{},"value":"raw-json-late-client-secret"}}',
        '{"accessToken":{"headers":{"kid":"safe-key"},"token":"raw-json-late-access-token"}}',
        '{"privateKey":{"rotation":{"previous":{}},"pem":"raw-json-late-private-key"}}',
        '{"vaultRef":[{"metadata":{}},{"ref":"vault://provider/raw-json-late-vault-ref"}]}'
      ].join(" ")
    );

    expect(redacted).toContain("provider nested payload");
    expect(redacted).toContain("[redacted-field]");
    expect(redacted).toContain("[redacted]");
    for (const unsafe of [
      "clientSecret",
      "raw-json-late-client-secret",
      "accessToken",
      "raw-json-late-access-token",
      "privateKey",
      "raw-json-late-private-key",
      "vaultRef",
      "raw-json-late-vault-ref"
    ]) {
      expect(redacted).not.toContain(unsafe);
    }
    expect(redacted).not.toContain("raw-json-late-client-secret");
    expect(redacted).not.toContain("raw-json-late-access-token");
  });

  it("redacts unquoted structured secret diagnostics before route output", () => {
    const redacted = redactRouteSensitiveText(
      [
        "provider unquoted payload",
        'clientSecret: { metadata: {}, value: "raw-unquoted-client-secret" }',
        'accessToken: [{ value: "raw-unquoted-access-token" }]',
        "vaultRef: [vault://provider/raw-unquoted-vault-ref]",
        "token: raw-unquoted-token"
      ].join(" ")
    );

    expect(redacted).toContain("provider unquoted payload");
    expect(redacted).toContain("[redacted-field]");
    expect(redacted).toContain("[redacted]");
    for (const unsafe of [
      "clientSecret",
      "raw-unquoted-client-secret",
      "accessToken",
      "raw-unquoted-access-token",
      "vaultRef",
      "raw-unquoted-vault-ref",
      "token",
      "raw-unquoted-token"
    ]) {
      expect(redacted).not.toContain(unsafe);
    }
    expect(redacted).not.toContain("raw-unquoted-client-secret");
    expect(redacted).not.toContain("raw-unquoted-access-token");
  });

  it("redacts camelCase OAuth, key, hash, and vault fields in route diagnostics", () => {
    const privateKeyBlock = [
      "-----BEGIN",
      "PRIVATE KEY-----raw-pem-private-key-----END",
      "PRIVATE KEY-----"
    ].join(" ");
    const redacted = redactRouteSensitiveText(
      [
        "provider failed",
        "clientSecret=raw-client-secret",
        "accessToken=raw-access-token",
        "refreshToken=raw-refresh-token",
        "idToken=raw-id-token",
        "privateKey=raw-private-key",
        "encryptionKey=raw-encryption-key",
        "signingKey=raw-signing-key",
        "secretHash=sha256:raw-secret-hash",
        "vaultRef=vault://provider/raw-vault-ref",
        privateKeyBlock
      ].join(" ")
    );

    expect(redacted).toContain("provider failed");
    expect(redacted).toContain("[redacted]");
    for (const unsafe of [
      "clientSecret",
      "raw-client-secret",
      "accessToken",
      "raw-access-token",
      "refreshToken",
      "raw-refresh-token",
      "idToken",
      "raw-id-token",
      "privateKey",
      "raw-private-key",
      "encryptionKey",
      "raw-encryption-key",
      "signingKey",
      "raw-signing-key",
      "secretHash",
      "raw-secret-hash",
      "vaultRef",
      "raw-vault-ref",
      "raw-pem-private-key"
    ]) {
      expect(redacted).not.toContain(unsafe);
    }
    expect(redacted).not.toContain("raw-client-secret");
    expect(redacted).not.toContain("raw-pem-private-key");
  });
});
