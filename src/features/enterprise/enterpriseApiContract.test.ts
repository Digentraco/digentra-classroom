import { readFileSync } from "node:fs";
import { describe, expect, expectTypeOf, it } from "vitest";

import {
  ENTERPRISE_INVITATION_CREATION_CONTRACT,
  ENTERPRISE_SESSION_ISSUANCE_CONTRACT,
  type EnterpriseSessionIssuanceClientResult
} from "./enterpriseApiContract";
import {
  enterpriseInvitationAcceptanceCodePattern,
  enterpriseInvitationRoleValues
} from "./enterpriseInvitationCredentialRecoveryContract";

describe("generated enterprise API session issuance contract", () => {
  it("publishes exact route, selector, browser-cookie, and native-bearer semantics", () => {
    expect(ENTERPRISE_SESSION_ISSUANCE_CONTRACT).toEqual({
      browser: {
        custody: "browser-cookie",
        responseBodySessionToken: false,
        responseCookie: "__Host-digentra-enterprise-session-token"
      },
      native: {
        custody: "native-bearer",
        requestHeaderValue: "native",
        responseBodyPath: "auth.sessionToken",
        responseBodySessionToken: true,
        responseCookie: false
      },
      paths: [
        "/api/enterprise/auth/accept-invitation",
        "/api/enterprise/auth/demo-session",
        "/api/enterprise/auth/sso-session"
      ],
      selectorHeader: "X-Digentra-Client-Platform",
      unclassified: "browser-cookie"
    });
  });

  it("publishes the exact idempotent invitation credential response contract", () => {
    expect(ENTERPRISE_INVITATION_CREATION_CONTRACT).toEqual({
      acceptanceCodePattern: "^[A-F0-9]{32}$",
      failureStatuses: [400, 401, 403, 409, 423, 500, 503],
      forbiddenResponseKeys: ["snapshot", "tokenPreview"],
      idempotencyHeader: "Idempotency-Key",
      method: "POST",
      path: "/api/enterprise/invitations",
      replayHeader: "x-digentra-idempotency-replayed",
      responseResultKeys: ["acceptanceCode", "invitation"],
      responseStatus: 201,
      responseTopLevelKeys: ["result", "success"]
    });
  });

  it("keeps generated invitation OpenAPI request and response semantics aligned with runtime", () => {
    const document = JSON.parse(readFileSync(
      new URL("../../../docs/openapi/enterprise-api.openapi.json", import.meta.url),
      "utf8"
    )) as {
      components: { schemas: Record<string, any> };
    };
    const request = document.components.schemas.EnterpriseInvitationCreationRequest;
    const invitation = document.components.schemas.EnterprisePublicPendingInvitation;
    const success = document.components.schemas.EnterpriseInvitationCreationSuccessEnvelope;
    const allowedRoles = [...enterpriseInvitationRoleValues];

    expect(request.properties.roles.items.enum).toEqual(allowedRoles);
    expect(request.properties.roles.default).toEqual(["teacher"]);
    expect(request.properties.roles).not.toHaveProperty("uniqueItems");
    expect(request.properties.expiresInDays.default).toBe(7);
    expect(request.required).toEqual(["email"]);
    expect(invitation.properties.roles.items.enum).toEqual(allowedRoles);
    expect(invitation.properties.roles.maxItems).toBe(4);
    expect(success.properties.result.properties.acceptanceCode).toMatchObject({
      pattern: enterpriseInvitationAcceptanceCodePattern,
      readOnly: true,
      type: "string"
    });
    expect(success.properties.result.properties.acceptanceCode).not.toHaveProperty("writeOnly");
  });

  it("publishes the exactly-once invitation acceptance request and replay contract", () => {
    const document = JSON.parse(readFileSync(
      new URL("../../../docs/openapi/enterprise-api.openapi.json", import.meta.url),
      "utf8"
    )) as {
      paths: Record<string, { post: Record<string, any> }>;
    };
    const acceptance = document.paths["/api/enterprise/auth/accept-invitation"]!.post;
    const idempotency = acceptance.parameters.find(
      (parameter: { name: string }) => parameter.name === "Idempotency-Key"
    );
    const request = acceptance.requestBody.content["application/json"].schema;

    expect(idempotency).toMatchObject({
      in: "header",
      required: true,
      schema: {
        maxLength: 160,
        minLength: 8,
        pattern: "^[A-Za-z0-9._:-]+$"
      }
    });
    expect(request).toMatchObject({
      additionalProperties: false,
      properties: {
        acceptanceCode: { pattern: enterpriseInvitationAcceptanceCodePattern },
        deviceName: { minLength: 2 },
        invitationId: { minLength: 1 }
      },
      required: ["acceptanceCode", "deviceName", "invitationId"],
      type: "object"
    });
    expect(acceptance.responses["200"].headers).toHaveProperty(
      "x-digentra-idempotency-replayed"
    );
    expect(acceptance.responses).toHaveProperty("409");
    expect(acceptance.responses).toHaveProperty("423");
    expect(acceptance.responses).toHaveProperty("503");
  });

  it("keeps browser and native client results structurally discriminated", () => {
    type Auth = {
      session: { id: string };
      sessionToken?: string;
      snapshot: { tenantId: string };
    };

    const browser = {
      auth: {
        session: { id: "session_browser" },
        snapshot: { tenantId: "tenant_contract" }
      },
      success: true
    } satisfies EnterpriseSessionIssuanceClientResult<Auth>;
    const native = {
      auth: {
        session: { id: "session_native" },
        sessionToken: "dst1.native-contract-proof",
        snapshot: { tenantId: "tenant_contract" }
      },
      success: true
    } satisfies EnterpriseSessionIssuanceClientResult<Auth>;

    expect(browser).not.toHaveProperty("custody");
    expect(native.auth.sessionToken).toBe("dst1.native-contract-proof");
    expectTypeOf<keyof EnterpriseSessionIssuanceClientResult<Auth>>()
      .toEqualTypeOf<"auth" | "success">();
  });
});
