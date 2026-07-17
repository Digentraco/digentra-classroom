import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

type OpenApiOperation = {
  parameters?: unknown[];
  responses?: Record<string, {
    content?: { "application/json"?: { schema?: unknown } };
    headers?: Record<string, unknown>;
  }>;
  "x-digentra-session-credential-custody"?: unknown;
};

type OpenApiSchema = Record<string, unknown>;

const openApi = JSON.parse(
  fs.readFileSync(
    path.join(process.cwd(), "docs/openapi/enterprise-api.openapi.json"),
    "utf8"
  )
) as {
  components: { schemas: Record<string, OpenApiSchema> };
  paths: Record<string, { post?: OpenApiOperation }>;
};

const safeAuthProperties = {
  session: { additionalProperties: true, type: "object" },
  snapshot: { additionalProperties: true, type: "object" },
  ssoEvaluation: { additionalProperties: true, type: "object" }
};

const expectedBrowserSchema = {
  allOf: [
    { $ref: "#/components/schemas/EnterpriseSuccessEnvelope" },
    {
      additionalProperties: false,
      properties: {
        auth: {
          additionalProperties: false,
          not: { required: ["sessionToken"] },
          properties: safeAuthProperties,
          required: ["session", "snapshot"],
          type: "object"
        },
        success: { const: true }
      },
      required: ["success", "auth"],
      type: "object"
    }
  ]
};

const expectedNativeSchema = {
  allOf: [
    { $ref: "#/components/schemas/EnterpriseSuccessEnvelope" },
    {
      additionalProperties: false,
      properties: {
        auth: {
          additionalProperties: false,
          properties: {
            ...safeAuthProperties,
            sessionToken: { minLength: 1, readOnly: true, type: "string" }
          },
          required: ["session", "snapshot", "sessionToken"],
          type: "object"
        },
        success: { const: true }
      },
      required: ["success", "auth"],
      type: "object"
    }
  ]
};

describe("enterprise API session credential custody contract", () => {
  it("describes mutually exclusive browser-cookie and native-bearer session custody", () => {
    const routes = [
      ["/api/enterprise/auth/accept-invitation", "200"],
      ["/api/enterprise/auth/demo-session", "201"],
      ["/api/enterprise/auth/sso-session", "201"]
    ] as const;

    for (const [route, successStatus] of routes) {
      const operation = openApi.paths[route]?.post;
      const response = operation?.responses?.[successStatus];

      expect(operation?.parameters).toContainEqual({
        description:
          "Set to native only by non-browser clients to receive auth.sessionToken instead of a browser session cookie.",
        in: "header",
        name: "X-Digentra-Client-Platform",
        required: false,
        schema: { enum: ["native"], type: "string" }
      });
      expect(response?.content?.["application/json"]?.schema).toEqual({
        $ref: "#/components/schemas/EnterpriseSessionIssuanceSuccessEnvelope"
      });
      expect(response?.headers).toHaveProperty("Set-Cookie");
      expect(operation?.["x-digentra-session-credential-custody"]).toEqual({
        browser: {
          responseBodySessionToken: false,
          responseCookie: "__Host-digentra-enterprise-session-token"
        },
        native: {
          requestHeaderValue: "native",
          responseBodyPath: "auth.sessionToken",
          responseCookie: false
        },
        selectorHeader: "X-Digentra-Client-Platform",
        unclassified: "browser"
      });
    }

    expect(openApi.components.schemas.EnterpriseBrowserSessionSuccessEnvelope).toEqual(
      expectedBrowserSchema
    );
    expect(openApi.components.schemas.EnterpriseNativeSessionSuccessEnvelope).toEqual(
      expectedNativeSchema
    );
    expect(openApi.components.schemas.EnterpriseSessionIssuanceSuccessEnvelope).toEqual({
      oneOf: [
        { $ref: "#/components/schemas/EnterpriseBrowserSessionSuccessEnvelope" },
        { $ref: "#/components/schemas/EnterpriseNativeSessionSuccessEnvelope" }
      ]
    });
  });
});
