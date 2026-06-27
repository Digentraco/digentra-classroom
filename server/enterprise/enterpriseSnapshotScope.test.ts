import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type {
  EnterpriseSnapshot,
  IdentityProviderDirectorySyncJob,
  TemplateLibraryItem
} from "../../src/features/enterprise/types";
import {
  sanitizeEnterpriseSnapshotReferences,
  resolveScopedOrganizationUnitId,
  sanitizeEnterpriseSnapshotSecrets,
  scopeEnterpriseSnapshotForActor,
  type EnterpriseSnapshotScopeActor
} from "./enterpriseSnapshotScope";
import {
  sanitizeEnterpriseSnapshotSecrets as sanitizeSharedEnterpriseSnapshotSecrets,
  scopeEnterpriseSnapshotForActor as scopeSharedEnterpriseSnapshotForActor
} from "../../src/features/enterprise/enterpriseSnapshotSecurity";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function testSnapshot(overrides: Partial<EnterpriseSnapshot> = {}): EnterpriseSnapshot {
  return {
    ...clone(enterpriseSnapshot),
    ...overrides
  };
}

function template(overrides: Partial<TemplateLibraryItem>): TemplateLibraryItem {
  return {
    ...clone(enterpriseSnapshot.templates[0]),
    id: "template_scope_test",
    title: "Scope Test Template",
    ...overrides
  };
}

function idpJobWithSecret(): IdentityProviderDirectorySyncJob {
  return {
    id: "idp_job_secret",
    tenantId: enterpriseSnapshot.tenant.id,
    providerName: "Okta",
    adapter: "okta_scim",
    enabled: true,
    frequency: "daily",
    mode: "apply",
    status: "scheduled",
    deprovisionMissingUsers: false,
    webhookEnabled: true,
    webhookSecretConfigured: true,
    webhookSecretHash: "hashed-secret",
    webhookSecretPreview: "prev...tail",
    webhookSecret: "raw-secret-value",
    sampleUsers: [],
    updatedAt: "2026-06-15T12:00:00.000Z"
  };
}

function hiddenValue(...parts: string[]): string {
  return parts.join(":");
}

describe("enterprise snapshot scoping", () => {
  it("keeps the Worker-safe shared snapshot security helpers in parity with the server helpers", () => {
    const actor: EnterpriseSnapshotScopeActor = {
      id: "teacher_001",
      name: "Aylin Demir",
      roles: ["teacher"],
      organizationUnitId: "org_school_northview_elementary"
    };
    const snapshot = testSnapshot({
      idpDirectorySyncJobs: [idpJobWithSecret()],
      templates: [
        template({
          id: "template_same_school",
          visibility: "school",
          organizationUnitId: "org_school_northview_elementary"
        }),
        template({
          id: "template_district",
          visibility: "district",
          organizationUnitId: "org_district_northview"
        })
      ]
    });

    expect(sanitizeSharedEnterpriseSnapshotSecrets(snapshot)).toEqual(
      sanitizeEnterpriseSnapshotSecrets(snapshot)
    );
    expect(scopeSharedEnterpriseSnapshotForActor(snapshot, actor)).toEqual(
      scopeEnterpriseSnapshotForActor(snapshot, actor)
    );
  });

  it("limits student snapshots to student-visible classroom data", () => {
    const actor: EnterpriseSnapshotScopeActor = {
      id: "student_001",
      name: "Maya K.",
      roles: ["student"],
      organizationUnitId: "org_school_northview_elementary"
    };

    const scoped = scopeEnterpriseSnapshotForActor(testSnapshot(), actor);

    expect(scoped.students).toEqual([
      expect.objectContaining({
        id: "student_001",
        classroomId: "class_004"
      })
    ]);
    expect(scoped.assignments.every((assignment) => assignment.studentVisible)).toBe(true);
    expect(scoped.assignments.every((assignment) => assignment.classroomId === "class_004")).toBe(true);
    expect(scoped.studentSubmissions.every((submission) => submission.studentId === "student_001")).toBe(true);
    expect(scoped.idpDirectorySyncJobs).toEqual([]);
    expect(scoped.idpDirectoryEventQueue).toEqual([]);
    expect(scoped.enterpriseIncidents).toEqual([]);
    expect(scoped.templates).toEqual([]);
  });

  it("redacts staff snapshot secrets and keeps template visibility scoped", () => {
    const actor: EnterpriseSnapshotScopeActor = {
      id: "teacher_001",
      name: "Aylin Demir",
      roles: ["teacher"],
      organizationUnitId: "org_school_northview_elementary"
    };
    const snapshot = testSnapshot({
      idpDirectorySyncJobs: [idpJobWithSecret()],
      templates: [
        template({
          id: "template_same_school",
          visibility: "school",
          organizationUnitId: "org_school_northview_elementary"
        }),
        template({
          id: "template_sibling_school",
          visibility: "school",
          organizationUnitId: "org_school_northview_middle"
        }),
        template({
          id: "template_district",
          visibility: "district",
          organizationUnitId: "org_district_northview"
        }),
        template({
          id: "template_own_private",
          visibility: "private",
          createdById: "teacher_001",
          organizationUnitId: "org_school_northview_middle"
        }),
        template({
          id: "template_other_private",
          visibility: "private",
          createdById: "teacher_002",
          organizationUnitId: "org_school_northview_elementary"
        })
      ]
    });

    const scoped = scopeEnterpriseSnapshotForActor(snapshot, actor);
    const visibleTemplateIds = scoped.templates.map((item) => item.id);

    expect(scoped.idpDirectorySyncJobs[0]).toMatchObject({
      id: "idp_job_secret",
      webhookSecretConfigured: true
    });
    expect("webhookSecret" in scoped.idpDirectorySyncJobs[0]).toBe(false);
    expect("webhookSecretHash" in scoped.idpDirectorySyncJobs[0]).toBe(false);
    expect("webhookSecretPreview" in scoped.idpDirectorySyncJobs[0]).toBe(false);
    expect(visibleTemplateIds).toEqual([
      "template_same_school",
      "template_district",
      "template_own_private"
    ]);
  });

  it("allow-lists IdP sync job fields when sanitizing full snapshots", () => {
    const sanitized = sanitizeEnterpriseSnapshotSecrets(testSnapshot({
      idpDirectorySyncJobs: [idpJobWithSecret()]
    }));
    const safeJob = sanitized.idpDirectorySyncJobs[0];

    expect(safeJob).toMatchObject({
      id: "idp_job_secret",
      providerName: "Okta",
      webhookEnabled: true,
      webhookSecretConfigured: true
    });
    expect(safeJob).not.toHaveProperty("webhookSecret");
    expect(safeJob).not.toHaveProperty("webhookSecretHash");
    expect(safeJob).not.toHaveProperty("webhookSecretPreview");
    expect(JSON.stringify(sanitized)).not.toContain("raw-secret-value");
    expect(JSON.stringify(sanitized)).not.toContain("hashed-secret");
    expect(JSON.stringify(sanitized)).not.toContain("prev...tail");
  });

  it("redacts nested snapshot secret material outside IdP jobs", () => {
    const clientSecretValue = hiddenValue("client", "secret", "material");
    const tokenValue = hiddenValue("identity", "token", "material");
    const apiKeyValue = hiddenValue("api", "key", "material");
    const vaultRefValue = hiddenValue("vault", "provider", "credential");
    const hashValue = hiddenValue("sha256", "provider", "credential");
    const snapshot = testSnapshot({
      idpDirectorySyncJobs: [idpJobWithSecret()]
    }) as EnterpriseSnapshot & {
      enterpriseAiProviderCredentials: {
        providerKey: string;
        credentialType: string;
        secretConfigured: boolean;
        secretRef?: string;
        tokenHash?: string;
        apiKey?: string;
      }[];
      sso: EnterpriseSnapshot["sso"] & {
        webhookSecretConfigured: boolean;
        normalizedClaims: Record<string, string>;
        clientSecret?: string;
        idToken?: string;
      };
    };
    snapshot.sso = {
      ...snapshot.sso,
      webhookSecretConfigured: true,
      normalizedClaims: {
        email: "admin@example.test",
        tenantId: enterpriseSnapshot.tenant.id
      },
      clientSecret: clientSecretValue,
      idToken: tokenValue
    };
    snapshot.enterpriseAiProviderCredentials = [
      {
        providerKey: "fal",
        credentialType: "external_vault",
        secretConfigured: true,
        secretRef: vaultRefValue,
        tokenHash: hashValue,
        apiKey: apiKeyValue
      }
    ];

    const sanitized = sanitizeEnterpriseSnapshotSecrets(snapshot) as typeof snapshot;

    expect(sanitized.sso).toMatchObject({
      webhookSecretConfigured: true,
      normalizedClaims: {}
    });
    expect(sanitized.sso).not.toHaveProperty("clientSecret");
    expect(sanitized.sso).not.toHaveProperty("idToken");
    expect(sanitized.enterpriseAiProviderCredentials[0]).toMatchObject({
      providerKey: "fal",
      credentialType: "external_vault",
      secretConfigured: true
    });
    expect(sanitized.enterpriseAiProviderCredentials[0]).not.toHaveProperty("secretRef");
    expect(sanitized.enterpriseAiProviderCredentials[0]).not.toHaveProperty("tokenHash");
    expect(sanitized.enterpriseAiProviderCredentials[0]).not.toHaveProperty("apiKey");
    expect(JSON.stringify(sanitized)).not.toContain(clientSecretValue);
    expect(JSON.stringify(sanitized)).not.toContain(tokenValue);
    expect(JSON.stringify(sanitized)).not.toContain(apiKeyValue);
    expect(JSON.stringify(sanitized)).not.toContain(vaultRefValue);
    expect(JSON.stringify(sanitized)).not.toContain(hashValue);
  });

  it("redacts auth transport material from snapshots and route DTOs", () => {
    const authorizationHeaderValue = hiddenValue("authorization", "bearer", "material");
    const authorizationCodeValue = hiddenValue("authorization", "code", "material");
    const cookieHeaderValue = hiddenValue("cookie", "header", "material");
    const setCookieValue = hiddenValue("set", "cookie", "material");
    const sessionIdValue = hiddenValue("session", "id", "material");
    const jwtAssertionValue = hiddenValue("jwt", "assertion", "material");
    const samlResponseValue = hiddenValue("saml", "response", "material");
    const oauthCodeValue = hiddenValue("oauth", "code", "material");
    const csrfTokenValue = hiddenValue("csrf", "token", "material");
    const xsrfTokenValue = hiddenValue("xsrf", "token", "material");
    const snapshot = testSnapshot() as EnterpriseSnapshot & {
      authTransportProbe: {
        authorization?: string;
        authorizationHeader?: string;
        authorizationCode?: string;
        cookie?: string;
        cookieHeader?: string;
        setCookie?: string;
        sessionCookie?: string;
        sessionId?: string;
        sessionStatus: string;
        jwt?: string;
        jwtAssertion?: string;
        samlAssertion?: string;
        samlResponse?: string;
        oauthCode?: string;
        csrfToken?: string;
        xsrfToken?: string;
      };
    };
    snapshot.authTransportProbe = {
      authorization: authorizationHeaderValue,
      authorizationHeader: authorizationHeaderValue,
      authorizationCode: authorizationCodeValue,
      cookie: cookieHeaderValue,
      cookieHeader: cookieHeaderValue,
      setCookie: setCookieValue,
      sessionCookie: setCookieValue,
      sessionId: sessionIdValue,
      sessionStatus: "active",
      jwt: jwtAssertionValue,
      jwtAssertion: jwtAssertionValue,
      samlAssertion: samlResponseValue,
      samlResponse: samlResponseValue,
      oauthCode: oauthCodeValue,
      csrfToken: csrfTokenValue,
      xsrfToken: xsrfTokenValue
    };

    const sanitized = sanitizeEnterpriseSnapshotSecrets(snapshot) as typeof snapshot;
    const nestedResult = sanitizeEnterpriseSnapshotReferences({
      auth: {
        authorizationHeader: authorizationHeaderValue,
        cookieHeader: cookieHeaderValue,
        jwtAssertion: jwtAssertionValue,
        samlResponse: samlResponseValue,
        sessionId: sessionIdValue,
        sessionStatus: "active"
      }
    });
    const serialized = JSON.stringify({ sanitized, nestedResult });

    expect(sanitized.authTransportProbe).toMatchObject({
      sessionStatus: "active"
    });
    expect(nestedResult.auth).toMatchObject({
      sessionStatus: "active"
    });
    for (const unsafeField of [
      "authorization",
      "authorizationHeader",
      "authorizationCode",
      "cookie",
      "cookieHeader",
      "setCookie",
      "sessionCookie",
      "sessionId",
      "jwt",
      "jwtAssertion",
      "samlAssertion",
      "samlResponse",
      "oauthCode",
      "csrfToken",
      "xsrfToken"
    ]) {
      expect(sanitized.authTransportProbe).not.toHaveProperty(unsafeField);
      expect(serialized).not.toContain(unsafeField);
    }
    for (const unsafeValue of [
      authorizationHeaderValue,
      authorizationCodeValue,
      cookieHeaderValue,
      setCookieValue,
      sessionIdValue,
      jwtAssertionValue,
      samlResponseValue,
      oauthCodeValue,
      csrfTokenValue,
      xsrfTokenValue
    ]) {
      expect(serialized).not.toContain(unsafeValue);
    }
  });

  it("allow-lists nested snapshot references in route result DTOs", () => {
    const secretSnapshot = testSnapshot({
      idpDirectorySyncJobs: [idpJobWithSecret()]
    });
    const result = sanitizeEnterpriseSnapshotReferences({
      snapshot: secretSnapshot,
      adoptionReadiness: {
        launchApproval: {
          snapshot: secretSnapshot
        },
        lmsReadiness: {
          snapshot: secretSnapshot
        }
      }
    });

    expect(result.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty("webhookSecret");
    expect(result.adoptionReadiness.launchApproval.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(
      "webhookSecretHash"
    );
    expect(result.adoptionReadiness.lmsReadiness.snapshot.idpDirectorySyncJobs[0]).not.toHaveProperty(
      "webhookSecretPreview"
    );
    expect(JSON.stringify(result)).not.toContain("raw-secret-value");
    expect(JSON.stringify(result)).not.toContain("hashed-secret");
    expect(JSON.stringify(result)).not.toContain("prev...tail");
  });

  it("redacts sensitive fields across nested route result DTOs", () => {
    const sessionTokenValue = hiddenValue("session", "token", "material");
    const credentialRefValue = hiddenValue("provider", "credential", "ref");
    const credentialHashValue = hiddenValue("provider", "credential", "hash");
    const secretSnapshot = testSnapshot({
      idpDirectorySyncJobs: [idpJobWithSecret()]
    });
    const nested: {
      status: string;
      tokenConfigured: boolean;
      sessionToken?: string;
      child?: unknown;
    } = {
      status: "ready",
      tokenConfigured: true,
      sessionToken: sessionTokenValue
    };
    nested.child = nested;

    const result = sanitizeEnterpriseSnapshotReferences({
      snapshot: secretSnapshot,
      providerCredentials: [
        {
          providerKey: "openai",
          credentialType: "external_vault",
          credentialConfigured: true,
          secretRef: credentialRefValue,
          secretHash: credentialHashValue
        }
      ],
      ssoEvaluation: {
        status: "accepted",
        normalizedClaims: {
          email: "admin@example.test"
        }
      },
      nested
    });

    expect(result.providerCredentials[0]).toMatchObject({
      providerKey: "openai",
      credentialType: "external_vault",
      credentialConfigured: true
    });
    expect(result.providerCredentials[0]).not.toHaveProperty("secretRef");
    expect(result.providerCredentials[0]).not.toHaveProperty("secretHash");
    expect(result.ssoEvaluation.normalizedClaims).toEqual({});
    expect(result.nested.tokenConfigured).toBe(true);
    expect(result.nested).not.toHaveProperty("sessionToken");
    expect(result.nested.child).toBe(result.nested);
    expect(JSON.stringify(result.providerCredentials)).not.toContain(credentialRefValue);
    expect(JSON.stringify(result.providerCredentials)).not.toContain(credentialHashValue);
    expect(JSON.stringify(result.ssoEvaluation)).not.toContain("admin@example.test");
  });

  it("redacts secret-bearing string values inside snapshot-bearing route DTOs", () => {
    const googleApiKey = "AIzaSyDSnapshotGoogleProviderKey1234567890123";
    const githubToken = "ghp_1234567890abcdefABCDEF1234567890qrst";
    const githubPat =
      "github_pat_1234567890abcdefghij_QRST1234567890abcdEFGH1234567890uvwx";
    const awsAccessKey = "AKIA1234567890QRSTUV";
    const jwtValue = [
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9",
      "eyJzdWIiOiJyb3V0ZS1kaWFnbm9zdGljIiwidGVuYW50Ijoibm9ydGh2aWV3In0",
      "rawRouteJwtSignature"
    ].join(".");
    const result = sanitizeEnterpriseSnapshotReferences({
      statusMessage:
        "provider failed with Authorization: Bearer raw-route-bearer-token and clientSecret=raw-route-client-secret",
      diagnosticUrl: "https://raw-user:raw-pass@example.test/callback",
      encodedDiagnostic: "https%3A%2F%2Fexample.test%2Fcallback%3FaccessToken%3Draw-url-access-token",
      providerDiagnostics: [
        `GEMINI_API_KEY=${googleApiKey}`,
        "FAL_KEY=fal-snapshot-secret",
        `githubToken=${githubToken}`,
        `pat=${githubPat}`,
        `awsAccessKeyId=${awsAccessKey}`
      ].join(" "),
      nested: {
        note:
          "OpenAI key sk-proj-snapshot-secret-token and vault://secret/prod/path were present",
        jwt: jwtValue
      }
    });
    const serialized = JSON.stringify(result);

    expect(serialized).toContain("[redacted]");
    for (const unsafe of [
      "raw-route-bearer-token",
      "raw-route-client-secret",
      "raw-user:raw-pass",
      "raw-url-access-token",
      "sk-proj-snapshot-secret-token",
      "vault://secret/prod/path",
      jwtValue,
      googleApiKey,
      "fal-snapshot-secret",
      githubToken,
      githubPat,
      awsAccessKey
    ]) {
      expect(serialized).not.toContain(unsafe);
    }
  });

  it("allows parent organization scope and rejects sibling organization scope", () => {
    const districtActor: EnterpriseSnapshotScopeActor = {
      id: "district_admin",
      name: "District Admin",
      roles: ["teacher"],
      organizationUnitId: "org_district_northview"
    };
    const schoolActor: EnterpriseSnapshotScopeActor = {
      id: "school_admin",
      name: "School Admin",
      roles: ["teacher"],
      organizationUnitId: "org_school_northview_elementary"
    };
    const snapshot = testSnapshot();

    expect(
      resolveScopedOrganizationUnitId(
        snapshot,
        districtActor,
        "org_school_northview_middle"
      )
    ).toBe("org_school_northview_middle");
    expect(() =>
      resolveScopedOrganizationUnitId(
        snapshot,
        schoolActor,
        "org_school_northview_middle"
      )
    ).toThrow("Actor cannot publish or submit resources for this organization scope.");
  });
});
