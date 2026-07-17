import { describe, expect, it } from "vitest";
import {
  validateAcceptEnterpriseInvitationInput,
  validateBlockedSessionReason,
  validateBlockedSessionSource,
  validateCompleteAccessReviewInput,
  validateCreateAccessReviewInput,
  validateCreateEnterpriseDemoSessionInput,
  validateCreateEnterpriseInvitationInput,
  validateCreateEnterpriseSsoSessionInput,
  validateCreateSessionPolicyExceptionApprovalInput,
  validateDeprovisionEnterpriseUserInput,
  validateEnterpriseInvitationId,
  validateEnterpriseSessionDeviceName,
  validateEnterpriseSessionId,
  validateEnterpriseSessionPolicySubject,
  validateEnterpriseSessionRequestContext,
  validateEnterpriseSessionSubject,
  validateHardenEnterpriseAccessReviewInput,
  validateHardenEnterpriseIdpDirectoryInput,
  validateRetryIdentityProviderDirectoryEventInput,
  validateRunIdentityProviderDirectorySyncJobInput,
  validateRunIdentityProviderDirectoryWebhookInput,
  validateUpdateSessionPolicyExceptionApprovalInput,
  validateUpsertIdentityProviderDirectorySyncJobInput
} from "./enterpriseIdentityAccessValidation";

const compactJwt = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1bml0In0.signature_unit";
const webhookSignature = `sha256=${"a".repeat(64)}`;

describe("enterprise identity-access validation", () => {
  it("accepts canonical invitation, demo-session, and SSO-session payloads", () => {
    expect(
      validateCreateEnterpriseInvitationInput({
        email: " STAFF@SCHOOL.EXAMPLE ",
        expiresInDays: 14,
        name: " Staff Unit ",
        organizationUnitId: " school_unit ",
        roles: ["teacher", "reviewer"]
      })
    ).toEqual({
      email: "staff@school.example",
      expiresInDays: 14,
      name: "Staff Unit",
      organizationUnitId: "school_unit",
      roles: ["teacher", "reviewer"]
    });

    expect(
      validateAcceptEnterpriseInvitationInput({
        acceptanceCode: " 00112233445566778899AABBCCDDEEFF ",
        deviceName: " District Laptop ",
        invitationId: " invite_unit "
      })
    ).toEqual({
      acceptanceCode: "00112233445566778899AABBCCDDEEFF",
      deviceName: "District Laptop",
      invitationId: "invite_unit"
    });

    expect(
      validateCreateEnterpriseDemoSessionInput({
        deviceName: " Preview Browser ",
        userId: " student_unit "
      })
    ).toEqual({
      deviceName: "Preview Browser",
      userId: "student_unit"
    });

    expect(
      validateCreateEnterpriseSsoSessionInput({
        claims: {
          active: true,
          department: " Science ",
          groups: [" Teachers ", " Reviewers "],
          riskScore: 2
        },
        deviceName: " Okta Managed Device ",
        email: " ADMIN@SCHOOL.EXAMPLE ",
        idToken: compactJwt,
        name: " Admin Unit "
      })
    ).toEqual({
      claims: {
        active: true,
        department: "Science",
        groups: ["Teachers", "Reviewers"],
        riskScore: 2
      },
      deviceName: "Okta Managed Device",
      email: "admin@school.example",
      idToken: compactJwt,
      name: "Admin Unit"
    });
  });

  it("rejects spoofed or unsafe auth payloads before identity workflows run", () => {
    const cases: [() => unknown, string][] = [
      [
        () =>
          validateCreateEnterpriseInvitationInput({
            email: "staff@school.example",
            expiresInDays: 14,
            roles: ["teacher"],
            tenantId: "tenant_spoof"
          }),
        "Enterprise invitation creation input is invalid"
      ],
      [
        () =>
          validateCreateEnterpriseInvitationInput({
            email: "staff@school.example",
            expiresInDays: 14,
            roles: ["owner"]
          }),
        "Enterprise invitation creation input is invalid"
      ],
      [
        () =>
          validateAcceptEnterpriseInvitationInput({
            acceptanceCode: "invite_code",
            deviceName: "District Laptop",
            invitationId: "invite/unit"
          }),
        "Enterprise invitation acceptance input is invalid"
      ],
      [
        () =>
          validateCreateEnterpriseDemoSessionInput({
            deviceName: "Bad\u0000Device",
            userId: "student_unit"
          }),
        "Enterprise demo session input is invalid"
      ],
      [
        () =>
          validateCreateEnterpriseSsoSessionInput({
            claims: {},
            deviceName: "Okta Device",
            email: "admin@school.example",
            idToken: "not-a-compact-jwt"
          }),
        "Enterprise SSO session input is invalid"
      ],
      [
        () => validateEnterpriseInvitationId("invite/unit"),
        "Enterprise invitation id input is invalid"
      ],
      [
        () => validateEnterpriseSessionId("session/unit"),
        "Enterprise session id input is invalid"
      ],
      [
        () => validateEnterpriseSessionDeviceName("Bad\u0007Device"),
        "Enterprise session device name is invalid"
      ],
      [
        () => validateBlockedSessionReason("x"),
        "Enterprise blocked session reason is invalid"
      ],
      [
        () => validateBlockedSessionSource("header"),
        "Enterprise blocked session source is invalid"
      ]
    ];

    for (const [attempt, message] of cases) {
      expect(attempt).toThrow(message);
    }
  });

  it("validates session context and strips unauthoritative policy-subject fields", () => {
    expect(
      validateEnterpriseSessionRequestContext({
        ipAddress: " 203.0.113.10 ",
        requestId: " req_unit ",
        tenantId: " tenant_unit ",
        userAgent: " Browser "
      })
    ).toEqual({
      ipAddress: "203.0.113.10",
      requestId: "req_unit",
      tenantId: "tenant_unit",
      userAgent: "Browser"
    });

    expect(
      validateEnterpriseSessionSubject({
        email: " TEACHER@SCHOOL.EXAMPLE ",
        id: " TEACHER@SCHOOL.EXAMPLE ",
        name: " Teacher Unit ",
        organizationUnitId: " school_unit ",
        roles: ["teacher", "reviewer"]
      })
    ).toEqual({
      email: "teacher@school.example",
      id: "teacher@school.example",
      name: "Teacher Unit",
      organizationUnitId: "school_unit",
      roles: ["teacher", "reviewer"]
    });

    expect(
      validateEnterpriseSessionPolicySubject({
        email: " ADMIN@SCHOOL.EXAMPLE ",
        id: "admin_unit",
        name: "Admin Unit",
        roles: ["school_admin"],
        tenantId: "tenant_spoof"
      })
    ).toEqual({
      email: "admin@school.example",
      roles: ["school_admin"]
    });

    expect(() =>
      validateEnterpriseSessionRequestContext({
        tenantId: "tenant/unit"
      })
    ).toThrow("Enterprise session context is invalid");

    expect(() =>
      validateEnterpriseSessionSubject({
        id: "teacher_unit",
        name: "Teacher Unit",
        roles: ["teacher", "teacher"]
      })
    ).toThrow("Enterprise session subject is invalid");

    expect(() =>
      validateEnterpriseSessionPolicySubject({
        roles: ["super_admin"]
      })
    ).toThrow("Enterprise session policy subject is invalid");
  });

  it("validates access-review, session-exception, and deprovisioning boundaries", () => {
    expect(
      validateCreateAccessReviewInput({
        periodEnd: "2026-06-30T00:00:00.000Z",
        periodStart: "2026-06-01T00:00:00.000Z"
      })
    ).toEqual({
      periodEnd: "2026-06-30T00:00:00.000Z",
      periodStart: "2026-06-01T00:00:00.000Z"
    });

    expect(
      validateCompleteAccessReviewInput({
        completionNote: " Reviewed privileged access ",
        id: " review_unit ",
        resolvedFindingIds: [" finding_unit "]
      })
    ).toEqual({
      completionNote: "Reviewed privileged access",
      id: "review_unit",
      resolvedFindingIds: ["finding_unit"]
    });

    expect(
      validateHardenEnterpriseAccessReviewInput({
        completionNote: "",
        periodEnd: "2026-06-30T00:00:00.000Z",
        periodStart: "2026-06-01T00:00:00.000Z"
      })
    ).toEqual({
      completionNote: "",
      periodEnd: "2026-06-30T00:00:00.000Z",
      periodStart: "2026-06-01T00:00:00.000Z"
    });

    expect(
      validateCreateSessionPolicyExceptionApprovalInput({
        reviewerNote: " Device trust verified ",
        sessionId: " session_unit "
      })
    ).toEqual({
      reviewerNote: "Device trust verified",
      sessionId: "session_unit"
    });

    expect(
      validateUpdateSessionPolicyExceptionApprovalInput({
        id: " approval_unit ",
        reviewerNote: " No longer needed ",
        status: "rejected"
      })
    ).toEqual({
      id: "approval_unit",
      reviewerNote: "No longer needed",
      status: "rejected"
    });

    expect(
      validateDeprovisionEnterpriseUserInput({
        reason: " Contract ended ",
        userId: " teacher_unit ",
        userType: "teacher"
      })
    ).toEqual({
      reason: "Contract ended",
      userId: "teacher_unit",
      userType: "teacher"
    });

    for (const [attempt, message] of [
      [
        () =>
          validateCreateAccessReviewInput({
            periodEnd: "2026-06-01T00:00:00.000Z",
            periodStart: "2026-06-30T00:00:00.000Z"
          }),
        "Enterprise access review creation input is invalid"
      ],
      [
        () =>
          validateCompleteAccessReviewInput({
            completionNote: "Bad\u0000note",
            id: "review_unit"
          }),
        "Enterprise access review completion input is invalid"
      ],
      [
        () =>
          validateUpdateSessionPolicyExceptionApprovalInput({
            id: "approval_unit",
            status: "pending"
          }),
        "Enterprise session policy exception review input is invalid"
      ],
      [
        () =>
          validateDeprovisionEnterpriseUserInput({
            reason: "no",
            userId: "teacher_unit",
            userType: "owner"
          }),
        "Enterprise user deprovisioning input is invalid"
      ]
    ] as const) {
      expect(attempt).toThrow(message);
    }
  });

  it("validates IdP directory job, webhook, retry, and readiness boundaries", () => {
    const sampleUser = {
      claims: {
        active: true,
        department: " Science ",
        riskScore: 3
      },
      email: " USER@SCHOOL.EXAMPLE ",
      externalId: " external_unit ",
      groups: [" Teachers "],
      name: " User Unit ",
      organizationUnitId: " school_unit ",
      status: "active" as const
    };

    expect(
      validateUpsertIdentityProviderDirectorySyncJobInput({
        adapter: "okta_scim",
        deprovisionMissingUsers: true,
        enabled: true,
        frequency: "daily",
        mode: "dry_run",
        nextRunAt: "2026-06-22T00:00:00.000Z",
        providerName: " Okta ",
        sampleUsers: [sampleUser],
        webhookEnabled: true,
        webhookSecret: " super-secret-value "
      })
    ).toEqual({
      adapter: "okta_scim",
      deprovisionMissingUsers: true,
      enabled: true,
      frequency: "daily",
      mode: "dry_run",
      nextRunAt: "2026-06-22T00:00:00.000Z",
      providerName: "Okta",
      sampleUsers: [
        {
          claims: {
            active: true,
            department: "Science",
            riskScore: 3
          },
          email: "user@school.example",
          externalId: "external_unit",
          groups: ["Teachers"],
          name: "User Unit",
          organizationUnitId: "school_unit",
          status: "active"
        }
      ],
      webhookEnabled: true,
      webhookSecret: "super-secret-value"
    });

    expect(
      validateRunIdentityProviderDirectorySyncJobInput({
        jobId: " job_unit ",
        trigger: "scheduled"
      })
    ).toEqual({
      jobId: "job_unit",
      trigger: "scheduled"
    });

    expect(validateRetryIdentityProviderDirectoryEventInput({ eventId: " event_unit " }))
      .toEqual({ eventId: "event_unit" });

    expect(
      validateRunIdentityProviderDirectoryWebhookInput({
        jobId: " job_unit ",
        signature: webhookSignature,
        timestamp: "2026-06-22T00:00:00.000Z",
        users: [sampleUser]
      })
    ).toEqual({
      jobId: "job_unit",
      signature: webhookSignature,
      timestamp: "2026-06-22T00:00:00.000Z",
      users: [
        {
          claims: {
            active: true,
            department: "Science",
            riskScore: 3
          },
          email: "user@school.example",
          externalId: "external_unit",
          groups: ["Teachers"],
          name: "User Unit",
          organizationUnitId: "school_unit",
          status: "active"
        }
      ]
    });

    expect(
      validateHardenEnterpriseIdpDirectoryInput({
        adminGroup: " District Admins ",
        organizationUnitId: " school_unit ",
        providerName: " Okta ",
        staffEmailDomain: " @SCHOOL.EXAMPLE "
      })
    ).toEqual({
      adminGroup: "District Admins",
      organizationUnitId: "school_unit",
      providerName: "Okta",
      staffEmailDomain: "school.example"
    });

    for (const [attempt, message] of [
      [
        () =>
          validateUpsertIdentityProviderDirectorySyncJobInput({
            enabled: true,
            frequency: "daily",
            mode: "dry_run",
            providerName: "Okta",
            sampleUsers: []
          }),
        "Enterprise IdP directory sync job input is invalid"
      ],
      [
        () =>
          validateRunIdentityProviderDirectoryWebhookInput({
            jobId: "job_unit",
            signature: "bad-signature",
            timestamp: "2026-06-22T00:00:00.000Z",
            users: [sampleUser]
          }),
        "Enterprise IdP directory webhook input is invalid"
      ],
      [
        () =>
          validateHardenEnterpriseIdpDirectoryInput({
            staffEmailDomain: "localhost"
          }),
        "Enterprise IdP directory readiness input is invalid"
      ]
    ] as const) {
      expect(attempt).toThrow(message);
    }
  });
});
