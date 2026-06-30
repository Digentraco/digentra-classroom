import { describe, expect, it } from "vitest";
import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import type { GeneratedResource } from "../../src/features/resource-generation/types";
import {
  OPERATIONAL_COLLECTION_DEFINITIONS,
  OPERATIONAL_SINGLETON_DEFINITIONS
} from "./enterprisePostgresOperationalRecords";
import {
  mapAccessReview,
  mapAssignment,
  mapAuditEntry,
  mapAiSafetyEvaluation,
  mapClassroom,
  mapEnterpriseUser,
  mapIntegration,
  mapInvitation,
  mapPolicyDecision,
  mapResource,
  mapSession,
  mapStudentSubmission,
  mapStudentAccount,
  mapTenant,
  mapTeacherSeat,
  mapTemplate,
  resolvePostgresAccessReviewReviewerAuthority,
  resolvePostgresAiModelProviderAuthority,
  resolvePostgresAiSafetyRequesterAuthority,
  resolvePostgresAiSafetyFlagsAuthority,
  resolvePostgresAiSafetyRiskLevelAuthority,
  resolvePostgresAiSafetyStatusAuthority,
  resolvePostgresAssignmentDeliveryStatusAuthority,
  resolvePostgresAssignmentResourceType,
  resolvePostgresAssignmentStatusAuthority,
  resolvePostgresBillingStatusAuthority,
  resolvePostgresBooleanAuthority,
  resolvePostgresBooleanSettingAuthority,
  resolvePostgresAuditActorAuthority,
  resolvePostgresClassroomTeacherAuthority,
  resolvePostgresCompletionRateAuthority,
  resolvePostgresCompliancePoliciesAuthority,
  resolvePostgresConditionalNumberAuthority,
  resolvePostgresConditionalReferenceAuthority,
  resolvePostgresConditionalTextAuthority,
  resolvePostgresConditionalTimestampAuthority,
  resolvePostgresEntityAuthority,
  resolvePostgresIntegrationStatusAuthority,
  resolvePostgresInvitationInviterAuthority,
  resolvePostgresLmsIntegrationNameAuthority,
  resolvePostgresOptionalObjectSettingAuthority,
  resolvePostgresPositiveIntegerAuthority,
  resolvePostgresOperationalSingletonAuthority,
  resolvePostgresOperationalCollectionAuthorities,
  resolvePostgresOptionalStringArraySettingAuthority,
  resolvePostgresOptionalStringSettingAuthority,
  resolvePostgresObjectSettingAuthority,
  resolvePostgresOptionalNumberAuthority,
  resolvePostgresOptionalStringArrayAuthority,
  readAccessReviews,
  readAiSafetyEvaluations,
  readAssignments,
  readAuditLog,
  readClassrooms,
  readInvitations,
  readOrganizationUnits,
  readPolicyDecisions,
  readSessions,
  readStudentSubmissions,
  readTemplates,
  readUsers,
  resolvePostgresPolicyActionAuthority,
  resolvePostgresPolicyDecisionActorAuthority,
  resolvePostgresPolicyEffectAuthority,
  resolvePostgresPolicyEntityTypeAuthority,
  resolvePostgresReadTenantExternalKey,
  resolvePostgresReferenceAuthority,
  resolvePostgresRequiredNumberAuthority,
  resolvePostgresResourceSubjectAuthority,
  resolvePostgresResourceTypeAuthority,
  resolvePostgresRolePermissionsAuthority,
  resolvePostgresRootUserAuthorityRow,
  resolvePostgresSeatStatusAuthority,
  resolvePostgresSettingsStringAuthority,
  resolvePostgresSessionUserIdAuthority,
  resolvePostgresStudentAccountStatusAuthority,
  resolvePostgresStringArrayAuthority,
  resolvePostgresTenantPlanAuthority,
  resolvePostgresTenantStatusAuthority,
  resolvePostgresTemplateGovernanceStatusAuthority,
  resolvePostgresTemplateResourceTypeAuthority,
  resolvePostgresTemplateSubjectAuthority,
  resolvePostgresTextAuthority,
  resolvePostgresTimestampAuthority,
  resolvePostgresUserRoleAuthority,
  resolvePostgresWorkspaceModeAuthority
} from "./enterprisePostgresReadModels";

const tenantScopedReadModelReaders = [
  readOrganizationUnits,
  readUsers,
  readSessions,
  readClassrooms,
  readInvitations,
  readAccessReviews,
  readTemplates,
  readAssignments,
  readStudentSubmissions,
  readAiSafetyEvaluations,
  readPolicyDecisions,
  readAuditLog
] as const;

async function captureTenantScopedReadModelSql(): Promise<string> {
  const queries: string[] = [];
  const client = {
    query: async (query: string) => {
      queries.push(query);
      return { rows: [] };
    }
  } as never;

  for (const reader of tenantScopedReadModelReaders) {
    await reader(client, "00000000-0000-4000-8000-000000000001");
  }

  return queries.join("\n");
}

describe("resolvePostgresReadTenantExternalKey", () => {
  it("uses the base snapshot tenant when no server-side tenant override is configured", () => {
    expect(resolvePostgresReadTenantExternalKey(enterpriseSnapshot, {})).toBe(
      enterpriseSnapshot.tenant.id
    );
  });

  it("requires server-side tenant authority for production PostgreSQL reads", () => {
    expect(() =>
      resolvePostgresReadTenantExternalKey(enterpriseSnapshot, {
        APP_ENV: "production",
        ENTERPRISE_RUNTIME_TENANT_ID: ""
      })
    ).toThrow("ENTERPRISE_RUNTIME_TENANT_ID is required");
    expect(() =>
      resolvePostgresReadTenantExternalKey(enterpriseSnapshot, {
        DEPLOYMENT_TARGET: "cloudflare",
        NODE_ENV: "production"
      })
    ).toThrow("ENTERPRISE_RUNTIME_TENANT_ID is required");
  });

  it("uses only the server-side runtime tenant override for PostgreSQL read models", () => {
    expect(
      resolvePostgresReadTenantExternalKey(enterpriseSnapshot, {
        ENTERPRISE_RUNTIME_TENANT_ID: " tenant_enterprise_runtime "
      })
    ).toBe("tenant_enterprise_runtime");
  });

  it("uses server-side runtime tenant authority without a base snapshot", () => {
    expect(
      resolvePostgresReadTenantExternalKey(undefined, {
        ENTERPRISE_RUNTIME_TENANT_ID: "tenant_enterprise_runtime"
      })
    ).toBe("tenant_enterprise_runtime");
  });

  it("fails closed without a runtime tenant or base snapshot", () => {
    expect(() =>
      resolvePostgresReadTenantExternalKey(undefined, {})
    ).toThrow("ENTERPRISE_RUNTIME_TENANT_ID or an authoritative base snapshot");
  });

  it("does not trust public frontend tenant identifiers for server-side PostgreSQL reads", () => {
    expect(
      resolvePostgresReadTenantExternalKey(enterpriseSnapshot, {
        ENTERPRISE_RUNTIME_TENANT_ID: "",
        EXPO_PUBLIC_ENTERPRISE_TENANT_ID: "tenant_public_frontend"
      })
    ).toBe(enterpriseSnapshot.tenant.id);
  });

  it("fails closed on invalid server-side tenant keys", () => {
    expect(() =>
      resolvePostgresReadTenantExternalKey(enterpriseSnapshot, {
        ENTERPRISE_RUNTIME_TENANT_ID: "../tenant"
      })
    ).toThrow("ENTERPRISE_RUNTIME_TENANT_ID");
  });
});

describe("resolvePostgresRootUserAuthorityRow", () => {
  it("uses the PostgreSQL row matching the base snapshot root user", () => {
    const row = resolvePostgresRootUserAuthorityRow(enterpriseSnapshot, [
      {
        external_key: enterpriseSnapshot.user.id,
        roles: ["owner", "school_admin"]
      },
      {
        external_key: "user_other_owner",
        roles: ["owner"]
      }
    ]);

    expect(row.external_key).toBe(enterpriseSnapshot.user.id);
  });

  it("can use a PostgreSQL owner row when the legacy root user key is absent", () => {
    const row = resolvePostgresRootUserAuthorityRow(enterpriseSnapshot, [
      {
        external_key: "teacher_without_owner_authority",
        roles: ["teacher"]
      },
      {
        external_key: "user_postgres_owner",
        roles: ["owner"]
      }
    ]);

    expect(row.external_key).toBe("user_postgres_owner");
  });

  it("can use a PostgreSQL owner row without a base snapshot", () => {
    const row = resolvePostgresRootUserAuthorityRow(undefined, [
      {
        external_key: "teacher_without_owner_authority",
        roles: ["teacher"]
      },
      {
        external_key: "user_postgres_owner",
        roles: ["owner"]
      }
    ]);

    expect(row.external_key).toBe("user_postgres_owner");
  });

  it("fails closed instead of falling back to the JSON snapshot root user", () => {
    expect(() =>
      resolvePostgresRootUserAuthorityRow(enterpriseSnapshot, [
        {
          external_key: "teacher_without_owner_authority",
          roles: ["teacher"]
        }
      ])
    ).toThrow("PostgreSQL enterprise root user authority is required");
  });

  it("fails closed when the PostgreSQL root user has no valid role authority", () => {
    expect(() =>
      resolvePostgresRootUserAuthorityRow(enterpriseSnapshot, [
        {
          external_key: enterpriseSnapshot.user.id,
          roles: []
        }
      ])
    ).toThrow("PostgreSQL enterprise root user role authority is required");
  });
});

describe("resolvePostgresUserRoleAuthority", () => {
  it("uses only valid PostgreSQL role authority values", () => {
    expect(
      resolvePostgresUserRoleAuthority(
        ["teacher", "owner", "not_a_real_role"],
        "staff user"
      )
    ).toEqual(["teacher", "owner"]);
  });

  it("fails closed instead of falling back to default staff roles", () => {
    expect(() =>
      resolvePostgresUserRoleAuthority([], "staff user")
    ).toThrow("PostgreSQL enterprise staff user role authority is required");
  });

  it("fails closed instead of falling back to session metadata roles", () => {
    expect(() =>
      resolvePostgresUserRoleAuthority(["metadata:teacher"], "session user")
    ).toThrow("PostgreSQL enterprise session user role authority is required");
  });
});

describe("resolvePostgresSessionUserIdAuthority", () => {
  it("uses PostgreSQL session user external-key authority when present", () => {
    expect(
      resolvePostgresSessionUserIdAuthority({
        user_external_key: " user_postgres_teacher ",
        user_id: "11111111-1111-4111-8111-111111111111"
      })
    ).toBe("user_postgres_teacher");
  });

  it("uses PostgreSQL user UUID authority when no external key exists", () => {
    expect(
      resolvePostgresSessionUserIdAuthority({
        user_external_key: null,
        user_id: "11111111-1111-4111-8111-111111111111"
      })
    ).toBe("11111111-1111-4111-8111-111111111111");
  });

  it("fails closed instead of falling back to session metadata user identity", () => {
    expect(() =>
      resolvePostgresSessionUserIdAuthority({
        user_external_key: "   ",
        user_id: null
      })
    ).toThrow("PostgreSQL enterprise session user authority is required");
  });
});

describe("resolvePostgresInvitationInviterAuthority", () => {
  it("uses PostgreSQL invitation inviter external-key and name authority", () => {
    expect(
      resolvePostgresInvitationInviterAuthority({
        invited_by_external_key: " user_postgres_admin ",
        invited_by_name: " District Admin ",
        invited_by_user_id: "22222222-2222-4222-8222-222222222222"
      })
    ).toEqual({
      id: "user_postgres_admin",
      name: "District Admin"
    });
  });

  it("uses PostgreSQL invitation inviter UUID authority when no external key exists", () => {
    expect(
      resolvePostgresInvitationInviterAuthority({
        invited_by_external_key: null,
        invited_by_name: "District Admin",
        invited_by_user_id: "22222222-2222-4222-8222-222222222222"
      })
    ).toEqual({
      id: "22222222-2222-4222-8222-222222222222",
      name: "District Admin"
    });
  });

  it("fails closed instead of falling back to invitation metadata inviter identity", () => {
    expect(() =>
      resolvePostgresInvitationInviterAuthority({
        invited_by_external_key: "   ",
        invited_by_name: "District Admin",
        invited_by_user_id: null
      })
    ).toThrow("PostgreSQL enterprise invitation inviter authority is required");
  });

  it("fails closed instead of falling back to invitation metadata inviter name", () => {
    expect(() =>
      resolvePostgresInvitationInviterAuthority({
        invited_by_external_key: "user_postgres_admin",
        invited_by_name: "",
        invited_by_user_id: "22222222-2222-4222-8222-222222222222"
      })
    ).toThrow("PostgreSQL enterprise invitation inviter name authority is required");
  });
});

describe("resolvePostgresClassroomTeacherAuthority", () => {
  it("uses PostgreSQL classroom teacher external-key authority when present", () => {
    expect(
      resolvePostgresClassroomTeacherAuthority({
        teacher_external_key: " teacher_postgres_owner ",
        teacher_user_id: "33333333-3333-4333-8333-333333333333"
      })
    ).toBe("teacher_postgres_owner");
  });

  it("uses PostgreSQL classroom teacher UUID authority when no external key exists", () => {
    expect(
      resolvePostgresClassroomTeacherAuthority({
        teacher_external_key: null,
        teacher_user_id: "33333333-3333-4333-8333-333333333333"
      })
    ).toBe("33333333-3333-4333-8333-333333333333");
  });

  it("fails closed instead of rendering a classroom with an empty teacher id", () => {
    expect(() =>
      resolvePostgresClassroomTeacherAuthority({
        teacher_external_key: "   ",
        teacher_user_id: null
      })
    ).toThrow("PostgreSQL enterprise classroom teacher authority is required");
  });
});

describe("resolvePostgresAccessReviewReviewerAuthority", () => {
  it("uses PostgreSQL access-review reviewer external-key authority when present", () => {
    expect(
      resolvePostgresAccessReviewReviewerAuthority({
        reviewer_external_key: " reviewer_postgres_owner ",
        reviewer_user_id: "44444444-4444-4444-8444-444444444444"
      })
    ).toBe("reviewer_postgres_owner");
  });

  it("uses PostgreSQL access-review reviewer UUID authority when no external key exists", () => {
    expect(
      resolvePostgresAccessReviewReviewerAuthority({
        reviewer_external_key: null,
        reviewer_user_id: "44444444-4444-4444-8444-444444444444"
      })
    ).toBe("44444444-4444-4444-8444-444444444444");
  });

  it("fails closed instead of rendering an access review with an empty reviewer id", () => {
    expect(() =>
      resolvePostgresAccessReviewReviewerAuthority({
        reviewer_external_key: "   ",
        reviewer_user_id: null
      })
    ).toThrow("PostgreSQL enterprise access-review reviewer authority is required");
  });
});

describe("resolvePostgresAuditActorAuthority", () => {
  it("uses PostgreSQL audit actor external-key and name authority when an actor FK exists", () => {
    expect(
      resolvePostgresAuditActorAuthority({
        actor_external_key: " user_postgres_actor ",
        actor_name: "Security Admin",
        actor_user_id: "55555555-5555-4555-8555-555555555555"
      })
    ).toEqual({
      id: "user_postgres_actor",
      name: "Security Admin"
    });
  });

  it("uses PostgreSQL audit actor UUID authority when no external key exists", () => {
    expect(
      resolvePostgresAuditActorAuthority({
        actor_external_key: null,
        actor_name: "Security Admin",
        actor_user_id: "55555555-5555-4555-8555-555555555555"
      })
    ).toEqual({
      id: "55555555-5555-4555-8555-555555555555",
      name: "Security Admin"
    });
  });

  it("preserves explicit system audit entries when no actor FK exists", () => {
    expect(
      resolvePostgresAuditActorAuthority({
        actor_external_key: " spoofed_metadata_actor ",
        actor_name: "Spoofed Actor",
        actor_user_id: null
      })
    ).toEqual({
      id: "system",
      name: "System"
    });
  });

  it("fails closed instead of falling back to audit metadata actor names", () => {
    expect(() =>
      resolvePostgresAuditActorAuthority({
        actor_external_key: "user_postgres_actor",
        actor_name: "",
        actor_user_id: "55555555-5555-4555-8555-555555555555"
      })
    ).toThrow("PostgreSQL enterprise audit actor name authority is required");
  });
});

describe("resolvePostgresTenantPlanAuthority", () => {
  it("uses PostgreSQL tenant plan authority values", () => {
    expect(resolvePostgresTenantPlanAuthority("enterprise")).toBe("enterprise");
  });

  it("fails closed instead of falling back to JSON tenant plan", () => {
    expect(() =>
      resolvePostgresTenantPlanAuthority("legacy_plan")
    ).toThrow("PostgreSQL enterprise tenant plan authority is required");
  });
});

describe("resolvePostgresTenantStatusAuthority", () => {
  it("uses PostgreSQL tenant status authority values", () => {
    expect(resolvePostgresTenantStatusAuthority("active")).toBe("active");
  });

  it("fails closed instead of falling back to JSON tenant status", () => {
    expect(() =>
      resolvePostgresTenantStatusAuthority("enabled_from_json")
    ).toThrow("PostgreSQL enterprise tenant status authority is required");
  });
});

describe("resolvePostgresBillingStatusAuthority", () => {
  it("uses PostgreSQL tenant billing status authority values", () => {
    expect(resolvePostgresBillingStatusAuthority("trialing")).toBe("trialing");
  });

  it("fails closed instead of falling back to JSON tenant billing status", () => {
    expect(() =>
      resolvePostgresBillingStatusAuthority("paid_from_json")
    ).toThrow("PostgreSQL enterprise tenant billing-status authority is required");
  });
});

describe("resolvePostgresWorkspaceModeAuthority", () => {
  it("uses PostgreSQL root user workspace mode authority values", () => {
    expect(resolvePostgresWorkspaceModeAuthority("teacher")).toBe("teacher");
  });

  it("fails closed instead of falling back to JSON root user workspace mode", () => {
    expect(() =>
      resolvePostgresWorkspaceModeAuthority("owner_console")
    ).toThrow("PostgreSQL enterprise root user workspace-mode authority is required");
  });
});

describe("PostgreSQL LMS integration authority helpers", () => {
  it("uses PostgreSQL LMS integration authority values", () => {
    expect(resolvePostgresIntegrationStatusAuthority("connected")).toBe("connected");
    expect(resolvePostgresLmsIntegrationNameAuthority("Canvas")).toBe("Canvas");
  });

  it("fails closed instead of falling back to JSON integration status", () => {
    expect(() =>
      resolvePostgresIntegrationStatusAuthority("enabled_from_json")
    ).toThrow("PostgreSQL enterprise integration status authority is required");
  });

  it("fails closed instead of falling back to JSON integration name", () => {
    expect(() =>
      resolvePostgresLmsIntegrationNameAuthority("Legacy LMS")
    ).toThrow("PostgreSQL enterprise LMS integration name authority is required");
  });
});

describe("PostgreSQL AI safety authority helpers", () => {
  it("uses PostgreSQL AI safety enum authority values", () => {
    expect(resolvePostgresAiSafetyStatusAuthority("needs_review")).toBe("needs_review");
    expect(resolvePostgresAiSafetyRiskLevelAuthority("high")).toBe("high");
    expect(resolvePostgresAiModelProviderAuthority("openai")).toBe("openai");
  });

  it("fails closed instead of falling back to JSON AI safety status", () => {
    expect(() =>
      resolvePostgresAiSafetyStatusAuthority("approved_from_json")
    ).toThrow("PostgreSQL enterprise AI safety status authority is required");
  });

  it("fails closed instead of falling back to JSON AI safety flags", () => {
    expect(() =>
      resolvePostgresAiSafetyFlagsAuthority([
        { code: "unsafe", severity: "urgent", message: "Bad mirror payload" }
      ])
    ).toThrow("PostgreSQL enterprise AI safety flags authority is required");
  });

  it("uses PostgreSQL AI safety flag authority values", () => {
    expect(
      resolvePostgresAiSafetyFlagsAuthority([
        { code: "copyright", severity: "warning", message: "Review source rights." }
      ])
    ).toEqual([
      { code: "copyright", severity: "warning", message: "Review source rights." }
    ]);
  });

  it("fails closed instead of falling back to AI safety metadata resource identity", () => {
    expect(() =>
      resolvePostgresReferenceAuthority(undefined, "AI safety resource")
    ).toThrow("PostgreSQL enterprise AI safety resource authority is required");
  });

  it("fails closed instead of falling back to AI safety metadata resource title", () => {
    expect(() =>
      resolvePostgresTextAuthority(undefined, "AI safety resource title")
    ).toThrow("PostgreSQL enterprise AI safety resource title authority is required");
  });

  it("uses PostgreSQL AI safety requester external-key and name authority", () => {
    expect(
      resolvePostgresAiSafetyRequesterAuthority({
        requested_by_external_key: " user_ai_reviewer ",
        requested_by_name: "AI Reviewer",
        requested_by_user_id: "77777777-7777-4777-8777-777777777777"
      })
    ).toEqual({
      id: "user_ai_reviewer",
      name: "AI Reviewer"
    });
  });

  it("uses PostgreSQL AI safety requester UUID authority when no external key exists", () => {
    expect(
      resolvePostgresAiSafetyRequesterAuthority({
        requested_by_external_key: null,
        requested_by_name: "AI Reviewer",
        requested_by_user_id: "77777777-7777-4777-8777-777777777777"
      })
    ).toEqual({
      id: "77777777-7777-4777-8777-777777777777",
      name: "AI Reviewer"
    });
  });

  it("keeps AI safety requester identity absent when no requester FK exists", () => {
    expect(
      resolvePostgresAiSafetyRequesterAuthority({
        requested_by_external_key: "spoofed_output_actor",
        requested_by_name: "Spoofed Actor",
        requested_by_user_id: null
      })
    ).toEqual({});
  });

  it("fails closed instead of falling back to AI safety output requester names", () => {
    expect(() =>
      resolvePostgresAiSafetyRequesterAuthority({
        requested_by_external_key: "user_ai_reviewer",
        requested_by_name: "",
        requested_by_user_id: "77777777-7777-4777-8777-777777777777"
      })
    ).toThrow("PostgreSQL enterprise AI safety requester name authority is required");
  });
});

describe("PostgreSQL policy decision authority helpers", () => {
  it("uses PostgreSQL policy decision enum authority values", () => {
    expect(resolvePostgresPolicyActionAuthority("assignment.deliver")).toBe(
      "assignment.deliver"
    );
    expect(resolvePostgresPolicyEffectAuthority("require_approval")).toBe(
      "require_approval"
    );
    expect(resolvePostgresPolicyEntityTypeAuthority("resource")).toBe("resource");
  });

  it("fails closed instead of falling back to JSON policy decision action", () => {
    expect(() =>
      resolvePostgresPolicyActionAuthority("resource.delete")
    ).toThrow("PostgreSQL enterprise policy decision action authority is required");
  });

  it("fails closed instead of falling back to JSON policy decision effect", () => {
    expect(() =>
      resolvePostgresPolicyEffectAuthority("warn_only")
    ).toThrow("PostgreSQL enterprise policy decision effect authority is required");
  });

  it("fails closed instead of falling back to JSON policy decision entity type", () => {
    expect(() =>
      resolvePostgresPolicyEntityTypeAuthority("shadow_entity")
    ).toThrow("PostgreSQL enterprise policy decision entity-type authority is required");
  });

  it("fails closed instead of falling back to JSON policy decision booleans", () => {
    expect(() =>
      resolvePostgresBooleanAuthority("true", "policy decision allowed")
    ).toThrow("PostgreSQL enterprise policy decision allowed authority is required");
  });

  it("fails closed instead of falling back to JSON policy decision reasons", () => {
    expect(() =>
      resolvePostgresStringArrayAuthority([], "policy decision reasons", { minItems: 1 })
    ).toThrow("PostgreSQL enterprise policy decision reasons authority is required");
  });

  it("uses PostgreSQL policy decision reason authority values", () => {
    expect(
      resolvePostgresStringArrayAuthority(
        ["Tenant policy requires approval."],
        "policy decision reasons",
        { minItems: 1 }
      )
    ).toEqual(["Tenant policy requires approval."]);
  });

  it("uses PostgreSQL policy decision actor external-key and name authority", () => {
    expect(
      resolvePostgresPolicyDecisionActorAuthority({
        actor_external_key: " user_policy_actor ",
        actor_name: "Policy Admin",
        actor_user_id: "66666666-6666-4666-8666-666666666666"
      })
    ).toEqual({
      id: "user_policy_actor",
      name: "Policy Admin"
    });
  });

  it("uses PostgreSQL policy decision actor UUID authority when no external key exists", () => {
    expect(
      resolvePostgresPolicyDecisionActorAuthority({
        actor_external_key: null,
        actor_name: "Policy Admin",
        actor_user_id: "66666666-6666-4666-8666-666666666666"
      })
    ).toEqual({
      id: "66666666-6666-4666-8666-666666666666",
      name: "Policy Admin"
    });
  });

  it("hydrates legacy policy decision actor metadata when no actor FK exists", () => {
    expect(
      resolvePostgresPolicyDecisionActorAuthority({
        actor_external_key: " ",
        actor_name: "Policy Admin",
        actor_user_id: null,
        context: {
          actorName: "Archived Policy Admin",
          legacyActorId: "user_archived_policy_admin"
        }
      })
    ).toEqual({
      id: "user_archived_policy_admin",
      name: "Archived Policy Admin"
    });
  });

  it("hydrates legacy policy decision actor metadata from legacy decision context", () => {
    expect(
      resolvePostgresPolicyDecisionActorAuthority({
        actor_external_key: " ",
        actor_name: null,
        actor_user_id: null,
        context: {
          legacyDecision: {
            actorId: "user_legacy_policy_actor",
            actorName: "Legacy Policy Actor"
          }
        }
      })
    ).toEqual({
      id: "user_legacy_policy_actor",
      name: "Legacy Policy Actor"
    });
  });

  it("preserves explicit system policy decisions when no actor FK or legacy actor exists", () => {
    expect(
      resolvePostgresPolicyDecisionActorAuthority({
        actor_external_key: " spoofed_actor ",
        actor_name: "Spoofed Actor",
        actor_user_id: null,
        context: {}
      })
    ).toEqual({
      id: "system",
      name: "System"
    });
  });

  it("fails closed instead of falling back to legacy policy decision actor names", () => {
    expect(() =>
      resolvePostgresPolicyDecisionActorAuthority({
        actor_external_key: "user_policy_actor",
        actor_name: "",
        actor_user_id: "66666666-6666-4666-8666-666666666666"
      })
    ).toThrow("PostgreSQL enterprise policy decision actor name authority is required");
  });
});

describe("PostgreSQL compliance policy authority helpers", () => {
  const policy = {
    action: "resource.share",
    description: "Require approval before sharing.",
    effect: "require_approval",
    id: "policy_share_review",
    name: "Share review",
    severity: "warning",
    status: "enabled"
  } as const;

  it("uses PostgreSQL operational-record compliance policy authority values", () => {
    expect(resolvePostgresCompliancePoliciesAuthority([policy])).toEqual([policy]);
  });

  it("fails closed instead of falling back to JSON compliance policies when records are absent", () => {
    expect(() =>
      resolvePostgresCompliancePoliciesAuthority([])
    ).toThrow("PostgreSQL enterprise compliance policy authority is required");
  });

  it("fails closed instead of falling back to JSON compliance policies when records are malformed", () => {
    expect(() =>
      resolvePostgresCompliancePoliciesAuthority([
        { ...policy, effect: "warn_only" }
      ])
    ).toThrow("PostgreSQL enterprise compliance policy authority is required");
  });
});

describe("PostgreSQL operational singleton authority helpers", () => {
  it("uses PostgreSQL operational-record singleton authority values", () => {
    const analytics = { activeStudents: 120, activeTeachers: 12 };

    expect(
      resolvePostgresOperationalSingletonAuthority(
        { analytics } as Partial<typeof enterpriseSnapshot>,
        "analytics",
        "analytics"
      )
    ).toBe(analytics);
  });

  it("fails closed instead of falling back to JSON analytics when the operational record is absent", () => {
    expect(() =>
      resolvePostgresOperationalSingletonAuthority(
        {},
        "analytics",
        "analytics"
      )
    ).toThrow("PostgreSQL enterprise analytics operational-record authority is required");
  });

  it("fails closed instead of falling back to JSON tenant health when the operational record is malformed", () => {
    expect(() =>
      resolvePostgresOperationalSingletonAuthority(
        { tenantHealth: [] } as unknown as Partial<typeof enterpriseSnapshot>,
        "tenantHealth",
        "tenant health"
      )
    ).toThrow("PostgreSQL enterprise tenant health operational-record authority is required");
  });
});

describe("PostgreSQL operational collection authority helpers", () => {
  it("uses PostgreSQL operational-record collection authority values", () => {
    const patch = {
      ...Object.fromEntries([
        "adminNotifications",
        "approvals",
        "compliancePolicies",
        "continuityBackups",
        "curriculumStandards",
        "dataExports",
        "retentionRuns",
        "dataSubjectRequests",
        "enterpriseIncidents",
        "idpDirectoryEventQueue",
        "idpDirectorySyncJobs",
        "idpDirectorySyncRuns",
        "implementationChecklist",
        "launchSlaDigests",
        "launchWorkOrders",
        "legalDocuments",
        "lmsSyncRuns",
        "planLimitEvents",
        "policyViolations",
        "reportExports",
        "restoreDrills",
        "reviewTasks",
        "rolePermissions",
        "rosterImportIssueQueue",
        "rosterImportRuns",
        "rosterSyncJobs",
        "rosterSyncRuns",
        "serviceHealthChecks",
        "sessionPolicyExceptionApprovals",
        "ssoClaimMappings",
        "supportCases",
        "accessibilityArtifacts"
      ].map((field) => [field, []])),
      adminNotifications: [{ id: "notice_001" }]
    } as Partial<typeof enterpriseSnapshot>;

    expect(resolvePostgresOperationalCollectionAuthorities(patch).adminNotifications).toEqual([
      { id: "notice_001" }
    ]);
  });

  it("fails closed instead of falling back to JSON operational collections when a collection is absent", () => {
    expect(() =>
      resolvePostgresOperationalCollectionAuthorities({})
    ).toThrow("PostgreSQL enterprise adminNotifications operational-record collection authority is required");
  });

  it("fails closed instead of falling back to JSON operational collections when a collection is malformed", () => {
    expect(() =>
      resolvePostgresOperationalCollectionAuthorities({
        adminNotifications: {}
      } as Partial<typeof enterpriseSnapshot>)
    ).toThrow("PostgreSQL enterprise adminNotifications operational-record collection authority is required");
  });
});

describe("PostgreSQL role-permission operational-record authority helpers", () => {
  it("uses the explicit operational-record role permission authority", () => {
    expect(
      resolvePostgresRolePermissionsAuthority(
        enterpriseSnapshot.rolePermissions
      )
    ).toBe(enterpriseSnapshot.rolePermissions);
  });

  it("fails closed when the operational-record role matrix is empty", () => {
    expect(() =>
      resolvePostgresRolePermissionsAuthority([])
    ).toThrow("PostgreSQL enterprise role-permission operational-record authority is required");
  });

  it("fails closed when the owner role is not locked", () => {
    expect(() =>
      resolvePostgresRolePermissionsAuthority(
        enterpriseSnapshot.rolePermissions.map((item) =>
          item.role === "owner" ? { ...item, locked: false } : item
        )
      )
    ).toThrow("PostgreSQL enterprise role-permission operational-record authority is required");
  });

  it("fails closed when a role contains an unknown permission", () => {
    expect(() =>
      resolvePostgresRolePermissionsAuthority([
        {
          ...enterpriseSnapshot.rolePermissions[0],
          permissions: ["not.real.permission"]
        }
      ])
    ).toThrow("PostgreSQL enterprise role-permission operational-record authority is required");
  });
});

describe("resolvePostgresReferenceAuthority", () => {
  it("uses the PostgreSQL reference authority value", () => {
    expect(resolvePostgresReferenceAuthority(" user_template_owner ", "template owner")).toBe(
      "user_template_owner"
    );
  });

  it("fails closed instead of falling back to JSON template owner identity", () => {
    expect(() =>
      resolvePostgresReferenceAuthority(undefined, "template owner")
    ).toThrow("PostgreSQL enterprise template owner authority is required");
  });

  it("fails closed instead of falling back to JSON submission assignment identity", () => {
    expect(() =>
      resolvePostgresReferenceAuthority(undefined, "submission assignment")
    ).toThrow("PostgreSQL enterprise submission assignment authority is required");
  });

  it("fails closed instead of falling back to JSON submission student identity", () => {
    expect(() =>
      resolvePostgresReferenceAuthority("", "submission student")
    ).toThrow("PostgreSQL enterprise submission student authority is required");
  });
});

describe("resolvePostgresSettingsStringAuthority", () => {
  it("uses PostgreSQL settings string authority values", () => {
    expect(
      resolvePostgresSettingsStringAuthority(
        { classroomId: " classroom_postgres_authority " },
        "classroomId",
        "assignment classroom"
      )
    ).toBe("classroom_postgres_authority");
  });

  it("fails closed instead of falling back to JSON assignment classroom identity", () => {
    expect(() =>
      resolvePostgresSettingsStringAuthority(
        { classroomId: "   " },
        "classroomId",
        "assignment classroom"
      )
    ).toThrow("PostgreSQL enterprise assignment classroom authority is required");
  });

  it("fails closed instead of falling back to JSON submission assignment classroom identity", () => {
    expect(() =>
      resolvePostgresSettingsStringAuthority(
        {},
        "classroomId",
        "submission assignment classroom"
      )
    ).toThrow("PostgreSQL enterprise submission assignment classroom authority is required");
  });
});

describe("resolvePostgresBooleanSettingAuthority", () => {
  it("uses PostgreSQL boolean setting authority values", () => {
    expect(
      resolvePostgresBooleanSettingAuthority(
        { studentVisible: true },
        "studentVisible",
        "assignment student visibility"
      )
    ).toBe(true);
  });

  it("fails closed instead of falling back to JSON assignment student visibility", () => {
    expect(() =>
      resolvePostgresBooleanSettingAuthority(
        { studentVisible: "true" },
        "studentVisible",
        "assignment student visibility"
      )
    ).toThrow("PostgreSQL enterprise assignment student visibility authority is required");
  });
});

describe("resolvePostgresObjectSettingAuthority", () => {
  it("uses PostgreSQL object setting authority values", () => {
    const deliveryReadiness = {
      approvalReady: true,
      blockers: [],
      dueDateReady: true,
      lmsReady: false,
      recommendedActions: [],
      resourceReady: true,
      status: "ready",
      studentVisible: true,
      warnings: []
    };

    expect(
      resolvePostgresObjectSettingAuthority(
        { deliveryReadiness },
        "deliveryReadiness",
        "assignment delivery readiness"
      )
    ).toBe(deliveryReadiness);
  });

  it("fails closed instead of falling back to JSON assignment delivery readiness", () => {
    expect(() =>
      resolvePostgresObjectSettingAuthority(
        { deliveryReadiness: [] },
        "deliveryReadiness",
        "assignment delivery readiness"
      )
    ).toThrow("PostgreSQL enterprise assignment delivery readiness authority is required");
  });

  it("fails closed instead of falling back to JSON tenant branding settings", () => {
    expect(() =>
      resolvePostgresObjectSettingAuthority(
        {},
        "branding",
        "tenant branding"
      )
    ).toThrow("PostgreSQL enterprise tenant branding setting authority is required");
  });

  it("fails closed instead of falling back to JSON tenant SSO settings", () => {
    expect(() =>
      resolvePostgresObjectSettingAuthority(
        { sso: false },
        "sso",
        "tenant sso configuration"
      )
    ).toThrow("PostgreSQL enterprise tenant sso configuration setting authority is required");
  });
});

describe("resolvePostgresCompletionRateAuthority", () => {
  it("uses PostgreSQL completion-rate setting authority values", () => {
    expect(
      resolvePostgresCompletionRateAuthority(
        { studentCompletionRate: "0.75" },
        "studentCompletionRate",
        "assignment student completion rate"
      )
    ).toBe(0.75);
  });

  it("fails closed instead of falling back to JSON assignment student completion rate", () => {
    expect(() =>
      resolvePostgresCompletionRateAuthority(
        { studentCompletionRate: 1.4 },
        "studentCompletionRate",
        "assignment student completion rate"
      )
    ).toThrow("PostgreSQL enterprise assignment student completion rate authority is required");
  });
});

describe("resolvePostgresOptionalStringSettingAuthority", () => {
  it("uses PostgreSQL optional string setting authority values", () => {
    expect(
      resolvePostgresOptionalStringSettingAuthority(
        { approvalId: " approval_postgres_authority " },
        "approvalId",
        "assignment approval"
      )
    ).toBe("approval_postgres_authority");
  });

  it("does not fall back to JSON assignment approval identity when authority is absent", () => {
    expect(
      resolvePostgresOptionalStringSettingAuthority(
        {},
        "approvalId",
        "assignment approval"
      )
    ).toBeUndefined();
  });

  it("fails closed on malformed optional string setting authority", () => {
    expect(() =>
      resolvePostgresOptionalStringSettingAuthority(
        { approvalId: 42 },
        "approvalId",
        "assignment approval"
      )
    ).toThrow(
      "PostgreSQL enterprise assignment approval setting authority must be a string"
    );
  });
});

describe("resolvePostgresOptionalStringArraySettingAuthority", () => {
  it("uses PostgreSQL optional string-array setting authority values", () => {
    expect(
      resolvePostgresOptionalStringArraySettingAuthority(
        { standardIds: [" standard_a ", "standard_b"] },
        "standardIds",
        "assignment standards"
      )
    ).toEqual([" standard_a ", "standard_b"]);
  });

  it("does not fall back to JSON assignment standards when authority is absent", () => {
    expect(
      resolvePostgresOptionalStringArraySettingAuthority(
        {},
        "standardIds",
        "assignment standards"
      )
    ).toBeUndefined();
  });

  it("fails closed on malformed optional string-array setting authority", () => {
    expect(() =>
      resolvePostgresOptionalStringArraySettingAuthority(
        { standardIds: "standard_a" },
        "standardIds",
        "assignment standards"
      )
    ).toThrow(
      "PostgreSQL enterprise assignment standards setting authority must be a string array"
    );
  });
});

describe("resolvePostgresOptionalObjectSettingAuthority", () => {
  it("uses PostgreSQL optional object setting authority values", () => {
    const rubric = { id: "rubric_postgres_authority" };

    expect(
      resolvePostgresOptionalObjectSettingAuthority(
        { rubric },
        "rubric",
        "assignment rubric"
      )
    ).toBe(rubric);
  });

  it("does not fall back to JSON assignment rubric when authority is absent", () => {
    expect(
      resolvePostgresOptionalObjectSettingAuthority(
        {},
        "rubric",
        "assignment rubric"
      )
    ).toBeUndefined();
  });

  it("fails closed on malformed optional object setting authority", () => {
    expect(() =>
      resolvePostgresOptionalObjectSettingAuthority(
        { rubric: [] },
        "rubric",
        "assignment rubric"
      )
    ).toThrow(
      "PostgreSQL enterprise assignment rubric setting authority must be an object"
    );
  });
});

describe("resolvePostgresTextAuthority", () => {
  it("uses PostgreSQL template text authority values", () => {
    expect(resolvePostgresTextAuthority(" Grade 4 ", "template grade band")).toBe("Grade 4");
  });

  it("fails closed instead of falling back to JSON template grade band", () => {
    expect(() =>
      resolvePostgresTextAuthority("   ", "template grade band")
    ).toThrow("PostgreSQL enterprise template grade band authority is required");
  });
});

describe("resolvePostgresPositiveIntegerAuthority", () => {
  it("uses PostgreSQL template positive integer authority values", () => {
    expect(resolvePostgresPositiveIntegerAuthority(3, "template version")).toBe(3);
  });

  it("fails closed instead of falling back to JSON template version", () => {
    expect(() =>
      resolvePostgresPositiveIntegerAuthority(0, "template version")
    ).toThrow("PostgreSQL enterprise template version authority is required");
  });
});

describe("resolvePostgresOptionalNumberAuthority", () => {
  it("uses PostgreSQL optional numeric authority values", () => {
    expect(resolvePostgresOptionalNumberAuthority(12, "template usage count", { min: 0 })).toBe(12);
  });

  it("does not fall back to JSON template usage count when authority is absent", () => {
    expect(
      resolvePostgresOptionalNumberAuthority(undefined, "template usage count", { min: 0 })
    ).toBeUndefined();
  });

  it("fails closed on malformed template usage count authority", () => {
    expect(() =>
      resolvePostgresOptionalNumberAuthority(-1, "template usage count", { min: 0 })
    ).toThrow("PostgreSQL enterprise template usage count authority must be a number");
  });
});

describe("resolvePostgresRequiredNumberAuthority", () => {
  it("uses PostgreSQL required numeric authority values", () => {
    expect(resolvePostgresRequiredNumberAuthority(250, "tenant seat limit", { min: 0 })).toBe(250);
  });

  it("fails closed instead of falling back to JSON tenant numeric limits", () => {
    expect(() =>
      resolvePostgresRequiredNumberAuthority(undefined, "tenant seat limit", { min: 0 })
    ).toThrow("PostgreSQL enterprise tenant seat limit authority is required");
  });
});

describe("resolvePostgresOptionalStringArrayAuthority", () => {
  it("uses PostgreSQL optional string-array authority values", () => {
    expect(
      resolvePostgresOptionalStringArrayAuthority(["math", "review"], "template tags")
    ).toEqual(["math", "review"]);
  });

  it("does not fall back to JSON template tags when authority is absent", () => {
    expect(resolvePostgresOptionalStringArrayAuthority(undefined, "template tags")).toBeUndefined();
  });

  it("fails closed on malformed template tags authority", () => {
    expect(() =>
      resolvePostgresOptionalStringArrayAuthority(["valid", 42], "template tags")
    ).toThrow("PostgreSQL enterprise template tags authority must be a string array");
  });
});

describe("resolvePostgresTemplateResourceTypeAuthority", () => {
  it("keeps full template resource optional while requiring scalar template authorities", () => {
    const baseTemplateRow = {
      id: "00000000-0000-4000-8000-000000000001",
      external_key: "template_pg_authority",
      owner_external_key: "teacher_001",
      owner_name: "Teacher Owner",
      name: "PostgreSQL Template Authority",
      visibility: "school",
      lifecycle_status: "published",
      current_version: 3,
      governance: {
        governanceStatus: "school_safe",
        tags: ["science", "reviewed"]
      },
      created_at: "2026-06-01T00:00:00.000Z",
      updated_at: "2026-06-02T00:00:00.000Z"
    };
    const scalarOnlyTemplate = mapTemplate(
      {
        ...baseTemplateRow,
        template: {
          gradeBand: "Grade 6",
          resourceType: "quiz",
          subject: "science",
          usageCount: 2
        }
      } as never,
      "tenant_northview"
    );
    const resourceBackedTemplate = mapTemplate(
      {
        ...baseTemplateRow,
        external_key: "template_resource_authority",
        template: {
          usageCount: 1,
          resource: {
            id: "resource_template_authority",
            title: "Resource-backed Template",
            gradeLevel: "Grade 7",
            subject: "science",
            resourceType: "Quiz",
            sections: [],
            createdAt: "2026-06-01T00:00:00.000Z",
            input: {
              colorMode: "color",
              detailLevel: "standard",
              difficulty: "medium",
              gradeLevel: "Grade 7",
              includeAnswerKey: true,
              questionCount: 8,
              resourceType: "quiz",
              subject: "science",
              topic: "Ecosystems",
              visualStyle: "clean"
            }
          }
        }
      } as never,
      "tenant_northview"
    );

    expect(scalarOnlyTemplate).toMatchObject({
      gradeBand: "Grade 6",
      resource: undefined,
      resourceType: "quiz",
      subject: "science",
      tenantId: "tenant_northview",
      usageCount: 2
    });
    expect(resourceBackedTemplate).toMatchObject({
      gradeBand: "Grade 7",
      resourceType: "quiz",
      subject: "science",
      tenantId: "tenant_northview",
      usageCount: 1
    });
    expect(resourceBackedTemplate.resource?.id).toBe("resource_template_authority");
    expect(() =>
      mapTemplate(
        {
          ...baseTemplateRow,
          template: {
            usageCount: 1
          }
        } as never,
        "tenant_northview"
      )
    ).toThrow("PostgreSQL enterprise template resource type authority is required");
    expect(() =>
      mapTemplate(
        {
          ...baseTemplateRow,
          template: {
            gradeBand: "Grade 6",
            resourceType: "quiz",
            usageCount: 1
          }
        } as never,
        "tenant_northview"
      )
    ).toThrow("PostgreSQL enterprise template subject authority is required");
    expect(() =>
      mapTemplate(
        {
          ...baseTemplateRow,
          template: {
            resourceType: "quiz",
            subject: "science",
            usageCount: 1
          }
        } as never,
        "tenant_northview"
      )
    ).toThrow("PostgreSQL enterprise template grade band authority is required");
  });

  it("uses PostgreSQL template resource type authority values", () => {
    expect(resolvePostgresTemplateResourceTypeAuthority("quiz")).toBe("quiz");
  });

  it("fails closed instead of falling back to JSON template resource type", () => {
    expect(() =>
      resolvePostgresTemplateResourceTypeAuthority("not_a_real_resource_type")
    ).toThrow("PostgreSQL enterprise template resource type authority is required");
  });
});

describe("resolvePostgresTemplateSubjectAuthority", () => {
  it("uses PostgreSQL template subject authority values", () => {
    expect(resolvePostgresTemplateSubjectAuthority("science")).toBe("science");
  });

  it("fails closed instead of falling back to JSON template subject", () => {
    expect(() =>
      resolvePostgresTemplateSubjectAuthority("math_but_not_in_enterprise_enum")
    ).toThrow("PostgreSQL enterprise template subject authority is required");
  });
});

describe("resolvePostgresTemplateGovernanceStatusAuthority", () => {
  it("uses PostgreSQL template governance status authority values", () => {
    expect(resolvePostgresTemplateGovernanceStatusAuthority("school_safe")).toBe("school_safe");
  });

  it("fails closed instead of falling back to JSON template governance status", () => {
    expect(() =>
      resolvePostgresTemplateGovernanceStatusAuthority("approved_from_json")
    ).toThrow("PostgreSQL enterprise template governance status authority is required");
  });
});

describe("resolvePostgresAssignmentStatusAuthority", () => {
  it("uses PostgreSQL assignment status authority values", () => {
    expect(resolvePostgresAssignmentStatusAuthority("assigned")).toBe("assigned");
  });

  it("fails closed instead of falling back to JSON assignment status", () => {
    expect(() =>
      resolvePostgresAssignmentStatusAuthority("published_from_json")
    ).toThrow("PostgreSQL enterprise assignment status authority is required");
  });
});

describe("resolvePostgresAssignmentDeliveryStatusAuthority", () => {
  it("uses PostgreSQL assignment delivery status authority values", () => {
    expect(resolvePostgresAssignmentDeliveryStatusAuthority("delivered")).toBe("delivered");
  });

  it("fails closed instead of falling back to JSON assignment delivery status", () => {
    expect(() =>
      resolvePostgresAssignmentDeliveryStatusAuthority("sent_from_json")
    ).toThrow("PostgreSQL enterprise assignment delivery status authority is required");
  });
});

describe("resolvePostgresSeatStatusAuthority", () => {
  it("uses PostgreSQL staff user status authority values", () => {
    expect(resolvePostgresSeatStatusAuthority("active")).toBe("active");
  });

  it("fails closed instead of falling back to JSON staff user status", () => {
    expect(() =>
      resolvePostgresSeatStatusAuthority("enabled_from_json")
    ).toThrow("PostgreSQL enterprise staff user status authority is required");
  });
});

describe("resolvePostgresStudentAccountStatusAuthority", () => {
  it("uses PostgreSQL student account status authority values", () => {
    expect(resolvePostgresStudentAccountStatusAuthority("suspended")).toBe("suspended");
  });

  it("fails closed instead of falling back to JSON student account status", () => {
    expect(() =>
      resolvePostgresStudentAccountStatusAuthority("archived_from_json")
    ).toThrow("PostgreSQL enterprise student account status authority is required");
  });
});

describe("PostgreSQL assignment hydration source authority", () => {
  it("does not use JSON resource content payloads over PostgreSQL resource authority", () => {
    const resource = mapResource({
      id: "00000000-0000-4000-8000-000000000001",
      external_key: "resource_pg_authority",
      title: "PostgreSQL Title Authority",
      resource_type: "quiz",
      subject: "science",
      grade_level: "Grade 6",
      input: {
        gradeLevel: "Grade stale input",
        resourceType: "worksheet",
        subject: "history",
        topic: "Input topic"
      },
      content: {
        createdAt: "2099-01-01T00:00:00.000Z",
        gradeLevel: "Grade stale content",
        id: "resource_stale_content",
        resourceType: "worksheet",
        subject: "history",
        title: "Stale Content Title",
        sections: [
          {
            heading: "Trusted content body remains allowed."
          }
        ]
      },
      governance: {
        status: "cleared"
      },
      created_at: "2026-06-01T00:00:00.000Z",
      updated_at: "2026-06-02T00:00:00.000Z"
    } as never);

    expect(resource).toMatchObject({
      id: "resource_pg_authority",
      title: "PostgreSQL Title Authority",
      gradeLevel: "Grade 6",
      subject: "science",
      resourceType: "quiz",
      createdAt: "2026-06-01T00:00:00.000Z",
      input: expect.objectContaining({
        gradeLevel: "Grade 6",
        resourceType: "quiz",
        subject: "science",
        topic: "Input topic"
      })
    });
    expect(resource.sections).toEqual([
      {
        heading: "Trusted content body remains allowed."
      }
    ]);
  });

  it("does not spread JSON assignment fallback payloads into PostgreSQL assignment hydration", () => {
    const resource: GeneratedResource = {
      id: "resource_pg_authority",
      title: "PostgreSQL Resource",
      gradeLevel: "Grade 6",
      subject: "science",
      resourceType: "Quiz",
      sections: [],
      createdAt: "2026-06-01T00:00:00.000Z",
      input: {
        colorMode: "color",
        detailLevel: "standard",
        difficulty: "medium",
        gradeLevel: "Grade 6",
        includeAnswerKey: true,
        questionCount: 8,
        resourceType: "quiz",
        subject: "science",
        topic: "Ecosystems",
        visualStyle: "clean"
      }
    };
    const assignment = mapAssignment(
      {
        id: "00000000-0000-4000-8000-000000000002",
        external_key: "assignment_pg_authority",
        resource_id: "00000000-0000-4000-8000-000000000001",
        resource_external_key: resource.id,
        created_by_external_key: "teacher_001",
        created_by_name: "Teacher Owner",
        organization_unit_external_key: "school_001",
        has_organization_unit_reference: true,
        title: "PostgreSQL Assignment Title",
        status: "assigned",
        delivery_status: "delivered",
        due_at: "2026-06-20T00:00:00.000Z",
        settings: {
          approvalId: "approval_pg",
          classroomId: "classroom_pg",
          deliveryReadiness: {
            ready: true
          },
          legacyAssignment: {
            deliveryStatus: "draft",
            dueAt: "2099-01-01T00:00:00.000Z",
            resourceType: "worksheet",
            status: "closed",
            studentVisible: false,
            title: "Stale JSON Assignment"
          },
          lms: {
            externalUrl: "https://lms.example/assignment",
            integrationId: "lms_google",
            name: "Google Classroom",
            status: "synced",
            syncedAt: "2026-06-19T00:00:00.000Z"
          },
          policyDecisionId: "policy_pg",
          standardIds: ["SCI-6-1"],
          studentCompletionRate: 0.72,
          studentVisible: true
        },
        created_at: "2026-06-01T00:00:00.000Z",
        updated_at: "2026-06-02T00:00:00.000Z"
      } as never,
      resource,
      "tenant_northview"
    );

    expect(assignment).toMatchObject({
      id: "assignment_pg_authority",
      tenantId: "tenant_northview",
      title: "PostgreSQL Assignment Title",
      classroomId: "classroom_pg",
      resourceType: "quiz",
      dueAt: "2026-06-20T00:00:00.000Z",
      status: "assigned",
      deliveryStatus: "delivered",
      studentVisible: true,
      studentCompletionRate: 0.72,
      organizationUnitId: "school_001",
      approvalId: "approval_pg",
      policyDecisionId: "policy_pg",
      standardIds: ["SCI-6-1"],
      lmsIntegrationId: "lms_google",
      lmsName: "Google Classroom",
      lmsSyncStatus: "synced"
    });
    expect(assignment.resource).toBe(resource);
    expect(JSON.stringify(assignment)).not.toContain("Stale JSON Assignment");
    expect(JSON.stringify(assignment)).not.toContain("2099-01-01T00:00:00.000Z");
  });

  it("fails closed when a cross-tenant assignment relationship fixture loses resource or organization authority", () => {
    const crossTenantAssignmentRelationshipFixture = {
      organizationUnitExternalKey: undefined,
      resource: undefined as GeneratedResource | undefined
    };

    expect(() =>
      resolvePostgresEntityAuthority(
        crossTenantAssignmentRelationshipFixture.resource,
        "assignment resource"
      )
    ).toThrow("PostgreSQL enterprise assignment resource authority is required");

    expect(() =>
      resolvePostgresConditionalReferenceAuthority(
        crossTenantAssignmentRelationshipFixture.organizationUnitExternalKey,
        "assignment organization unit",
        true
      )
    ).toThrow("PostgreSQL enterprise assignment organization unit authority is required");
  });
});

describe("PostgreSQL roster hydration source authority", () => {
  it("does not use JSON teacher/student fallback payloads in PostgreSQL roster hydration", () => {
    const teacher = mapTeacherSeat(
      {
        id: "00000000-0000-4000-8000-000000000010",
        external_key: "teacher_pg_authority",
        email: "teacher.pg@example.edu",
        name: "Teacher PG Authority",
        user_type: "staff",
        status: "active",
        organization_unit_external_key: "ou_pg_authority",
        metadata: {
          originalEmail: "stale-json-teacher@example.edu",
          resourcesCreated: 4,
          lastActiveAt: "2026-06-02T00:00:00.000Z"
        },
        roles: ["teacher"],
        deprovisioned_at: null,
        created_at: "2026-06-01T00:00:00.000Z",
        updated_at: "2026-06-03T00:00:00.000Z"
      } as never,
      "tenant_northview"
    );
    const student = mapStudentAccount(
      {
        id: "00000000-0000-4000-8000-000000000011",
        external_key: "student_pg_authority",
        email: "student.pg@example.edu",
        name: "Student PG Authority",
        user_type: "student",
        status: "active",
        organization_unit_external_key: "ou_pg_authority",
        metadata: {
          gradeLevel: "Grade 6",
          classroomId: "classroom_pg_authority",
          activeAssignments: 3,
          jsonFallbackClassroomId: "classroom_stale_json"
        },
        roles: ["student"],
        deprovisioned_at: null,
        created_at: "2026-06-01T00:00:00.000Z",
        updated_at: "2026-06-03T00:00:00.000Z"
      } as never,
      "tenant_northview"
    );

    expect(teacher).toMatchObject({
      id: "teacher_pg_authority",
      tenantId: "tenant_northview",
      email: "teacher.pg@example.edu",
      organizationUnitId: "ou_pg_authority",
      status: "active",
      resourcesCreated: 4,
      roles: ["teacher"]
    });
    expect(student).toMatchObject({
      id: "student_pg_authority",
      tenantId: "tenant_northview",
      gradeLevel: "Grade 6",
      classroomId: "classroom_pg_authority",
      organizationUnitId: "ou_pg_authority",
      status: "active",
      activeAssignments: 3
    });
    expect(() =>
      mapTeacherSeat(
        {
          id: "00000000-0000-4000-8000-000000000012",
          external_key: "teacher_missing_pg_email",
          email: null,
          name: "Teacher Missing PG Email",
          user_type: "staff",
          status: "active",
          organization_unit_external_key: "ou_pg_authority",
          metadata: {
            originalEmail: "stale-json-teacher@example.edu"
          },
          roles: ["teacher"],
          deprovisioned_at: null,
          created_at: "2026-06-01T00:00:00.000Z",
          updated_at: "2026-06-03T00:00:00.000Z"
        } as never,
        "tenant_northview"
      )
    ).toThrow("PostgreSQL enterprise staff user email authority is required");
    expect(() =>
      mapStudentAccount(
        {
          id: "00000000-0000-4000-8000-000000000013",
          external_key: "student_missing_pg_metadata",
          email: "student.pg@example.edu",
          name: "Student Missing PG Metadata",
          user_type: "student",
          status: "active",
          organization_unit_external_key: "ou_pg_authority",
          metadata: {
            baseStudentGradeLevel: "Grade 8",
            baseStudentClassroomId: "classroom_stale_json"
          },
          roles: ["student"],
          deprovisioned_at: null,
          created_at: "2026-06-01T00:00:00.000Z",
          updated_at: "2026-06-03T00:00:00.000Z"
        } as never,
        "tenant_northview"
      )
    ).toThrow("PostgreSQL enterprise student grade-level authority is required");
  });

  it("tenant-scopes organization and actor relationship authority in executed read queries", async () => {
    const sql = await captureTenantScopedReadModelSql();

    expect(sql).toContain("AND parent.tenant_id = unit.tenant_id");
    expect(sql).toContain("AND parent.deleted_at IS NULL");
    expect(sql).toContain("AND org.tenant_id = users.tenant_id");
    expect(sql).toContain("AND org.deleted_at IS NULL");
    expect(sql).toContain("AND org.tenant_id = classrooms.tenant_id");
    expect(sql).toContain("AND org.tenant_id = invitations.tenant_id");
    expect(sql).toContain("AND invited_by.tenant_id = invitations.tenant_id");
    expect(sql).toContain("AND invited_by.deleted_at IS NULL");
    expect(sql).toContain("AND accepted_by.tenant_id = invitations.tenant_id");
    expect(sql).toContain("AND accepted_by.deleted_at IS NULL");
    expect(sql).toContain("AND reviewers.tenant_id = reviews.tenant_id");
    expect(sql).toContain("AND reviewers.deleted_at IS NULL");
    expect(sql).toContain("AND requesters.tenant_id = jobs.tenant_id");
    expect(sql).toContain("AND requesters.deleted_at IS NULL");
    expect(sql).toContain("AND actors.tenant_id = decisions.tenant_id");
    expect(sql).toContain("AND tenants.deleted_at IS NULL");
    expect(sql).toContain("AND users.tenant_id = audit.tenant_id");
    expect(sql).toContain("AND users.tenant_id = sessions.tenant_id");
    expect(sql).toContain("AND users.deleted_at IS NULL");
    expect(sql).toContain("AND teachers.tenant_id = classrooms.tenant_id");
    expect(sql).toContain("AND teachers.deleted_at IS NULL");
  });

  it("keeps every executed current PostgreSQL relationship join tenant and lifecycle scoped", async () => {
    const sql = await captureTenantScopedReadModelSql();
    const currentRelationshipTables = new Set([
      "enterprise_assignments",
      "enterprise_organization_units",
      "enterprise_resources",
      "enterprise_users"
    ]);
    const violations: string[] = [];
    const lines = sql.split("\n");

    for (let index = 0; index < lines.length; index += 1) {
      const match = lines[index].match(/^\s*LEFT JOIN\s+(enterprise_[a-z_]+)\s+([a-z_]+)?/u);

      if (!match || !currentRelationshipTables.has(match[1])) {
        continue;
      }

      const snippetLines: string[] = [];

      for (let scan = index; scan < Math.min(lines.length, index + 10); scan += 1) {
        if (
          scan > index &&
          /^\s*(LEFT JOIN|WHERE|GROUP BY|ORDER BY|LIMIT|`,|`)/u.test(lines[scan])
        ) {
          break;
        }

        snippetLines.push(lines[scan]);
      }

      const snippet = snippetLines.join("\n");
      const historicalActorJoin = match[1] === "enterprise_users" &&
        (
          snippet.includes("decisions.actor_user_id") ||
          snippet.includes("audit.actor_user_id")
        );
      const hasTenantScope = /\.tenant_id\s*=|tenant_id\s*=/u.test(snippet);
      const hasSoftDeleteScope = /deleted_at\s+IS\s+NULL/iu.test(snippet);

      if (!hasTenantScope || (!historicalActorJoin && !hasSoftDeleteScope)) {
        violations.push(`${match[1]} ${match[2] ?? match[1]} at line ${index + 1}`);
      }
    }

    expect(violations).toEqual([]);
  });
});

describe("PostgreSQL session hydration source authority", () => {
  it("does not use JSON session metadata fallback payloads in PostgreSQL session hydration", () => {
    const session = mapSession(
      {
        id: "00000000-0000-4000-8000-000000000020",
        external_key: "session_pg_authority",
        user_id: "00000000-0000-4000-8000-000000000021",
        user_external_key: "teacher_pg_authority",
        user_email: "teacher.pg@example.edu",
        user_name: "Teacher PG Authority",
        roles: ["teacher"],
        status: "active",
        device_name: "Managed MacBook",
        ip_address: "203.0.113.24",
        created_at: "2026-06-01T00:00:00.000Z",
        last_seen_at: "2026-06-02T00:00:00.000Z",
        expires_at: "2026-06-03T00:00:00.000Z",
        revoked_at: null,
        token_hash: "sha256:session-token-hash",
        metadata: {
          legacyId: "session_stale_json",
          userId: "user_stale_json",
          userName: "Stale JSON User",
          userEmail: "stale-json-user@example.edu",
          roles: ["student"],
          deviceTrustAttestedAt: "2026-06-01T01:00:00.000Z",
          deviceTrustLevel: "managed",
          reauthRequiredAt: "2026-06-02T12:00:00.000Z"
        }
      } as never,
      "tenant_northview"
    );

    expect(session).toMatchObject({
      id: "session_pg_authority",
      tenantId: "tenant_northview",
      userId: "teacher_pg_authority",
      userName: "Teacher PG Authority",
      userEmail: "teacher.pg@example.edu",
      roles: ["teacher"],
      deviceName: "Managed MacBook",
      deviceTrustAttestedAt: "2026-06-01T01:00:00.000Z",
      deviceTrustLevel: "managed",
      ipAddress: "203.0.113.24",
      status: "active",
      createdAt: "2026-06-01T00:00:00.000Z",
      lastSeenAt: "2026-06-02T00:00:00.000Z",
      reauthRequiredAt: "2026-06-02T12:00:00.000Z",
      expiresAt: "2026-06-03T00:00:00.000Z"
    });
    expect(() =>
      mapSession(
        {
          id: "00000000-0000-4000-8000-000000000022",
          external_key: null,
          user_id: "00000000-0000-4000-8000-000000000021",
          user_external_key: "teacher_pg_authority",
          user_email: "teacher.pg@example.edu",
          user_name: "Teacher PG Authority",
          roles: ["teacher"],
          status: "active",
          device_name: "Managed MacBook",
          ip_address: "203.0.113.24",
          created_at: "2026-06-01T00:00:00.000Z",
          last_seen_at: "2026-06-02T00:00:00.000Z",
          expires_at: "2026-06-03T00:00:00.000Z",
          revoked_at: null,
          token_hash: "sha256:session-token-hash",
          metadata: {
            legacyId: "session_stale_json"
          }
        } as never,
        "tenant_northview"
      )
    ).toThrow("PostgreSQL enterprise session external-key authority is required");
    expect(() =>
      mapSession(
        {
          id: "00000000-0000-4000-8000-000000000023",
          external_key: "session_missing_user_authority",
          user_id: null,
          user_external_key: null,
          user_email: "teacher.pg@example.edu",
          user_name: "Teacher PG Authority",
          roles: ["teacher"],
          status: "active",
          device_name: "Managed MacBook",
          ip_address: "203.0.113.24",
          created_at: "2026-06-01T00:00:00.000Z",
          last_seen_at: "2026-06-02T00:00:00.000Z",
          expires_at: "2026-06-03T00:00:00.000Z",
          revoked_at: null,
          token_hash: "sha256:session-token-hash",
          metadata: {
            userId: "user_stale_json"
          }
        } as never,
        "tenant_northview"
      )
    ).toThrow("PostgreSQL enterprise session user authority is required");
    expect(() =>
      mapSession(
        {
          id: "00000000-0000-4000-8000-000000000024",
          external_key: "session_missing_user_name_authority",
          user_id: "00000000-0000-4000-8000-000000000021",
          user_external_key: "teacher_pg_authority",
          user_email: "teacher.pg@example.edu",
          user_name: null,
          roles: ["teacher"],
          status: "active",
          device_name: "Managed MacBook",
          ip_address: "203.0.113.24",
          created_at: "2026-06-01T00:00:00.000Z",
          last_seen_at: "2026-06-02T00:00:00.000Z",
          expires_at: "2026-06-03T00:00:00.000Z",
          revoked_at: null,
          token_hash: "sha256:session-token-hash",
          metadata: {
            userName: "Stale JSON User"
          }
        } as never,
        "tenant_northview"
      )
    ).toThrow("PostgreSQL enterprise session user name authority is required");
  });

  it("fails closed when a cross-tenant session user fixture loses user authority", () => {
    const crossTenantSessionUserFixture = {
      user_external_key: null,
      user_id: null
    };

    expect(() =>
      resolvePostgresSessionUserIdAuthority(crossTenantSessionUserFixture)
    ).toThrow("PostgreSQL enterprise session user authority is required");
  });
});

describe("PostgreSQL invitation hydration source authority", () => {
  it("does not use JSON invitation metadata fallback payloads in PostgreSQL invitation hydration", () => {
    const invitation = mapInvitation(
      {
        id: "00000000-0000-4000-8000-000000000030",
        external_key: "invitation_pg_authority",
        organization_unit_external_key: "ou_pg_authority",
        invited_by_user_id: "00000000-0000-4000-8000-000000000031",
        invited_by_external_key: "district_admin_pg_authority",
        invited_by_name: "District Admin PG Authority",
        accepted_by_external_key: "teacher_pg_authority",
        email: "teacher.invited@example.edu",
        name: "Teacher Invited",
        roles: ["teacher"],
        status: "pending",
        token_preview: "tok_...preview",
        expires_at: "2026-06-04T00:00:00.000Z",
        accepted_at: null,
        revoked_at: null,
        metadata: {
          invitedById: "inviter_stale_json",
          invitedByName: "Unknown user",
          revokedByName: "Stale Revoker"
        },
        created_at: "2026-06-01T00:00:00.000Z"
      } as never,
      "tenant_northview"
    );

    expect(invitation).toMatchObject({
      id: "invitation_pg_authority",
      tenantId: "tenant_northview",
      email: "teacher.invited@example.edu",
      name: "Teacher Invited",
      roles: ["teacher"],
      organizationUnitId: "ou_pg_authority",
      status: "pending",
      tokenPreview: "tok_...preview",
      invitedById: "district_admin_pg_authority",
      invitedByName: "District Admin PG Authority",
      createdAt: "2026-06-01T00:00:00.000Z",
      expiresAt: "2026-06-04T00:00:00.000Z",
      acceptedByUserId: "teacher_pg_authority",
      revokedByName: "Stale Revoker"
    });
    expect(() =>
      mapInvitation(
        {
          id: "00000000-0000-4000-8000-000000000032",
          external_key: "invitation_missing_inviter",
          organization_unit_external_key: "ou_pg_authority",
          invited_by_user_id: null,
          invited_by_external_key: null,
          invited_by_name: "District Admin PG Authority",
          accepted_by_external_key: null,
          email: "teacher.invited@example.edu",
          name: "Teacher Invited",
          roles: ["teacher"],
          status: "pending",
          token_preview: "tok_...preview",
          expires_at: "2026-06-04T00:00:00.000Z",
          accepted_at: null,
          revoked_at: null,
          metadata: {
            invitedById: "inviter_stale_json"
          },
          created_at: "2026-06-01T00:00:00.000Z"
        } as never,
        "tenant_northview"
      )
    ).toThrow("PostgreSQL enterprise invitation inviter authority is required");
    expect(() =>
      mapInvitation(
        {
          id: "00000000-0000-4000-8000-000000000033",
          external_key: "invitation_missing_inviter_name",
          organization_unit_external_key: "ou_pg_authority",
          invited_by_user_id: "00000000-0000-4000-8000-000000000031",
          invited_by_external_key: "district_admin_pg_authority",
          invited_by_name: null,
          accepted_by_external_key: null,
          email: "teacher.invited@example.edu",
          name: "Teacher Invited",
          roles: ["teacher"],
          status: "pending",
          token_preview: "tok_...preview",
          expires_at: "2026-06-04T00:00:00.000Z",
          accepted_at: null,
          revoked_at: null,
          metadata: {
            invitedByName: "Unknown user"
          },
          created_at: "2026-06-01T00:00:00.000Z"
        } as never,
        "tenant_northview"
      )
    ).toThrow("PostgreSQL enterprise invitation inviter name authority is required");
  });
});

describe("PostgreSQL classroom hydration source authority", () => {
  it("does not use empty teacher fallback payloads in PostgreSQL classroom hydration", () => {
    const classroom = mapClassroom(
      {
        id: "00000000-0000-4000-8000-000000000040",
        external_key: "classroom_pg_authority",
        organization_unit_external_key: "ou_pg_authority",
        teacher_user_id: "00000000-0000-4000-8000-000000000041",
        teacher_external_key: "teacher_pg_authority",
        name: "PostgreSQL Classroom Authority",
        grade_level: "Grade 6",
        student_count: 28,
        subject_focus: ["science", "math"]
      } as never,
      "tenant_northview"
    );

    expect(classroom).toMatchObject({
      id: "classroom_pg_authority",
      tenantId: "tenant_northview",
      name: "PostgreSQL Classroom Authority",
      gradeLevel: "Grade 6",
      organizationUnitId: "ou_pg_authority",
      teacherId: "teacher_pg_authority",
      studentCount: 28,
      subjectFocus: ["science", "math"]
    });
    expect(() =>
      mapClassroom(
        {
          id: "00000000-0000-4000-8000-000000000042",
          external_key: "classroom_missing_teacher",
          organization_unit_external_key: "ou_pg_authority",
          teacher_user_id: null,
          teacher_external_key: null,
          name: "Classroom Missing Teacher",
          grade_level: "Grade 6",
          student_count: 28,
          subject_focus: ["science"]
        } as never,
        "tenant_northview"
      )
    ).toThrow("PostgreSQL enterprise classroom teacher authority is required");
  });

  it("fails closed when a cross-tenant classroom teacher fixture loses teacher authority", () => {
    const crossTenantClassroomTeacherFixture = {
      teacher_external_key: null,
      teacher_user_id: null
    };

    expect(() =>
      resolvePostgresClassroomTeacherAuthority(crossTenantClassroomTeacherFixture)
    ).toThrow("PostgreSQL enterprise classroom teacher authority is required");
  });
});

describe("PostgreSQL access-review hydration source authority", () => {
  it("does not use empty reviewer fallback payloads in PostgreSQL access-review hydration", () => {
    const accessReview = mapAccessReview(
      {
        id: "00000000-0000-4000-8000-000000000050",
        external_key: "access_review_pg_authority",
        reviewer_user_id: "00000000-0000-4000-8000-000000000051",
        reviewer_external_key: "reviewer_pg_authority",
        status: "open",
        period_start: "2026-06-01T00:00:00.000Z",
        period_end: "2026-06-30T00:00:00.000Z",
        reviewer_name: "Reviewer PG Authority",
        reviewer_roles: ["school_admin"],
        total_staff_accounts: 12,
        total_student_accounts: 280,
        active_sessions: 18,
        privileged_accounts: 4,
        deprovisioned_accounts: 1,
        findings: [
          {
            id: "finding_pg_authority",
            severity: "medium",
            title: "Dormant privileged account"
          }
        ],
        resolved_finding_count: 0,
        completion_note: null,
        completed_at: null,
        created_at: "2026-06-01T01:00:00.000Z"
      } as never,
      "tenant_northview"
    );

    expect(accessReview).toMatchObject({
      id: "access_review_pg_authority",
      tenantId: "tenant_northview",
      status: "open",
      periodStart: "2026-06-01T00:00:00.000Z",
      periodEnd: "2026-06-30T00:00:00.000Z",
      reviewerId: "reviewer_pg_authority",
      reviewerName: "Reviewer PG Authority",
      reviewerRoles: ["school_admin"],
      totalStaffAccounts: 12,
      totalStudentAccounts: 280,
      activeSessions: 18,
      privilegedAccounts: 4,
      deprovisionedAccounts: 1,
      resolvedFindingCount: 0
    });
    expect(accessReview.findings).toEqual([
      {
        id: "finding_pg_authority",
        severity: "medium",
        title: "Dormant privileged account"
      }
    ]);
    expect(() =>
      mapAccessReview(
        {
          id: "00000000-0000-4000-8000-000000000052",
          external_key: "access_review_missing_reviewer",
          reviewer_user_id: null,
          reviewer_external_key: null,
          status: "open",
          period_start: "2026-06-01T00:00:00.000Z",
          period_end: "2026-06-30T00:00:00.000Z",
          reviewer_name: "Reviewer PG Authority",
          reviewer_roles: ["school_admin"],
          total_staff_accounts: 12,
          total_student_accounts: 280,
          active_sessions: 18,
          privileged_accounts: 4,
          deprovisioned_accounts: 1,
          findings: [],
          resolved_finding_count: null,
          completion_note: null,
          completed_at: null,
          created_at: "2026-06-01T01:00:00.000Z"
        } as never,
        "tenant_northview"
      )
    ).toThrow("PostgreSQL enterprise access-review reviewer authority is required");
  });
});

describe("PostgreSQL audit-log hydration source authority", () => {
  it("does not use audit metadata actor fallback payloads in PostgreSQL audit hydration", () => {
    const auditEntry = mapAuditEntry(
      {
        id: "00000000-0000-4000-8000-000000000060",
        external_key: "audit_pg_authority",
        tenant_external_key: "tenant_pg_authority",
        actor_user_id: "00000000-0000-4000-8000-000000000061",
        actor_external_key: "actor_pg_authority",
        actor_name: "Actor PG Authority",
        actor_roles: ["school_admin"],
        request_id: "req_pg_authority",
        action: "session.created",
        entity_type: "session",
        entity_id: "session_pg_authority",
        ip_address: "203.0.113.45",
        user_agent: "Enterprise Test Agent",
        metadata: {
          legacyId: "audit_stale_json",
          legacyActorId: "actor_stale_json",
          actorName: "System",
          legacyAuditEntry: {
            actorId: "actor_nested_stale_json"
          },
          safeNumber: 7,
          safeBoolean: true
        },
        previous_hash: "hash_previous_pg_authority",
        hash: "hash_pg_authority",
        created_at: "2026-06-01T01:00:00.000Z"
      } as never,
      "tenant_northview"
    );

    expect(auditEntry).toMatchObject({
      id: "audit_pg_authority",
      tenantId: "tenant_pg_authority",
      requestId: "req_pg_authority",
      actorId: "actor_pg_authority",
      actorName: "Actor PG Authority",
      actorRoles: ["school_admin"],
      action: "session.created",
      entityType: "session",
      entityId: "session_pg_authority",
      createdAt: "2026-06-01T01:00:00.000Z",
      ipAddress: "203.0.113.45",
      userAgent: "Enterprise Test Agent",
      previousHash: "hash_previous_pg_authority",
      hash: "hash_pg_authority"
    });
    expect(auditEntry.metadata).toEqual({
      actorName: "System",
      legacyActorId: "actor_stale_json",
      legacyId: "audit_stale_json",
      safeBoolean: true,
      safeNumber: 7
    });
    expect(() =>
      mapAuditEntry(
        {
          id: "00000000-0000-4000-8000-000000000062",
          external_key: "audit_missing_actor_external",
          tenant_external_key: "tenant_pg_authority",
          actor_user_id: "00000000-0000-4000-8000-000000000061",
          actor_external_key: null,
          actor_name: null,
          actor_roles: ["school_admin"],
          request_id: "req_pg_authority",
          action: "session.created",
          entity_type: "session",
          entity_id: "session_pg_authority",
          ip_address: "203.0.113.45",
          user_agent: "Enterprise Test Agent",
          metadata: {
            legacyActorId: "actor_stale_json",
            actorName: "System"
          },
          previous_hash: null,
          hash: "hash_pg_authority",
          created_at: "2026-06-01T01:00:00.000Z"
        } as never,
        "tenant_northview"
      )
    ).toThrow("PostgreSQL enterprise audit actor name authority is required");
  });
});

describe("PostgreSQL submission hydration source authority", () => {
  it("does not use placeholder or feedback fallback names in PostgreSQL submission hydration", () => {
    const submission = mapStudentSubmission(
      {
        id: "00000000-0000-4000-8000-000000000070",
        external_key: "submission_pg_authority",
        assignment_external_key: "assignment_pg_authority",
        assignment_settings: {
          classroomId: "classroom_pg_authority"
        },
        student_external_key: "student_pg_authority",
        student_name: "Student PG Authority",
        reviewed_by_external_key: "reviewer_pg_authority",
        reviewed_by_name: "Reviewer PG Authority",
        status: "reviewed",
        response: {
          responseText: "PostgreSQL response text"
        },
        feedback: {
          feedback: "PostgreSQL reviewed feedback",
          maxScore: 10,
          masteryBand: "proficient",
          reviewedByName: "Stale Feedback Reviewer",
          rubricScores: [
            {
              criterionId: "criterion_pg_authority",
              score: 4,
              maxScore: 5
            }
          ],
          score: 8
        },
        submitted_at: "2026-06-02T01:00:00.000Z",
        reviewed_at: "2026-06-03T01:00:00.000Z",
        created_at: "2026-06-01T01:00:00.000Z",
        updated_at: "2026-06-03T01:00:00.000Z"
      } as never,
      "tenant_northview"
    );

    expect(submission).toMatchObject({
      id: "submission_pg_authority",
      tenantId: "tenant_northview",
      assignmentId: "assignment_pg_authority",
      studentId: "student_pg_authority",
      studentName: "Student PG Authority",
      classroomId: "classroom_pg_authority",
      status: "reviewed",
      responseText: "PostgreSQL response text",
      submittedAt: "2026-06-02T01:00:00.000Z",
      reviewedAt: "2026-06-03T01:00:00.000Z",
      reviewedById: "reviewer_pg_authority",
      reviewedByName: "Reviewer PG Authority",
      score: 8,
      maxScore: 10,
      masteryBand: "proficient",
      feedback: "PostgreSQL reviewed feedback",
      rubricScores: [
        {
          criterionId: "criterion_pg_authority",
          maxScore: 5,
          score: 4
        }
      ]
    });
    expect(submission.reviewedByName).not.toBe("Stale Feedback Reviewer");
    expect(() =>
      mapStudentSubmission(
        {
          id: "00000000-0000-4000-8000-000000000071",
          external_key: "submission_missing_student_name",
          assignment_external_key: "assignment_pg_authority",
          assignment_settings: {
            classroomId: "classroom_pg_authority"
          },
          student_external_key: "student_pg_authority",
          student_name: null,
          reviewed_by_external_key: "reviewer_pg_authority",
          reviewed_by_name: "Reviewer PG Authority",
          status: "reviewed",
          response: {
            responseText: "PostgreSQL response text"
          },
          feedback: {
            maxScore: 10,
            reviewedByName: "Stale Feedback Reviewer",
            score: 8
          },
          submitted_at: "2026-06-02T01:00:00.000Z",
          reviewed_at: "2026-06-03T01:00:00.000Z",
          created_at: "2026-06-01T01:00:00.000Z",
          updated_at: "2026-06-03T01:00:00.000Z"
        } as never,
        "tenant_northview"
      )
    ).toThrow("PostgreSQL enterprise submission student name authority is required");
    expect(() =>
      mapStudentSubmission(
        {
          id: "00000000-0000-4000-8000-000000000072",
          external_key: "submission_missing_reviewer_name",
          assignment_external_key: "assignment_pg_authority",
          assignment_settings: {
            classroomId: "classroom_pg_authority"
          },
          student_external_key: "student_pg_authority",
          student_name: "Student PG Authority",
          reviewed_by_external_key: "reviewer_pg_authority",
          reviewed_by_name: null,
          status: "reviewed",
          response: {
            responseText: "PostgreSQL response text"
          },
          feedback: {
            maxScore: 10,
            reviewedByName: "Stale Feedback Reviewer",
            score: 8
          },
          submitted_at: "2026-06-02T01:00:00.000Z",
          reviewed_at: "2026-06-03T01:00:00.000Z",
          created_at: "2026-06-01T01:00:00.000Z",
          updated_at: "2026-06-03T01:00:00.000Z"
        } as never,
        "tenant_northview"
      )
    ).toThrow("PostgreSQL enterprise submission reviewer name authority is required");
  });

  it("fails closed when a cross-tenant submission relationship fixture loses assignment, student, or reviewer authority", () => {
    const crossTenantSubmissionRelationshipFixture = {
      assignmentExternalKey: undefined,
      reviewerExternalKey: undefined,
      studentExternalKey: undefined
    };

    expect(() =>
      resolvePostgresReferenceAuthority(
        crossTenantSubmissionRelationshipFixture.assignmentExternalKey,
        "submission assignment"
      )
    ).toThrow("PostgreSQL enterprise submission assignment authority is required");

    expect(() =>
      resolvePostgresReferenceAuthority(
        crossTenantSubmissionRelationshipFixture.studentExternalKey,
        "submission student"
      )
    ).toThrow("PostgreSQL enterprise submission student authority is required");

    expect(() =>
      resolvePostgresConditionalReferenceAuthority(
        crossTenantSubmissionRelationshipFixture.reviewerExternalKey,
        "submission reviewer",
        true
      )
    ).toThrow("PostgreSQL enterprise submission reviewer authority is required");
  });
});

describe("PostgreSQL template owner hydration source authority", () => {
  it("fails closed when a cross-tenant template owner fixture loses owner authority", () => {
    const crossTenantTemplateOwnerFixture = {
      ownerExternalKey: undefined,
      ownerName: undefined
    };

    expect(() =>
      resolvePostgresReferenceAuthority(crossTenantTemplateOwnerFixture.ownerExternalKey, "template owner")
    ).toThrow("PostgreSQL enterprise template owner authority is required");

    expect(() =>
      resolvePostgresTextAuthority(crossTenantTemplateOwnerFixture.ownerName, "template owner name")
    ).toThrow("PostgreSQL enterprise template owner name authority is required");
  });
});

describe("PostgreSQL tenant and root-user hydration source authority", () => {
  it("does not spread the JSON base snapshot into PostgreSQL hydration and does not use JSON tenant/root-user fallback payloads in PostgreSQL hydration", () => {
    const tenant = mapTenant(
      {
        id: "00000000-0000-4000-8000-000000000080",
        external_key: "tenant_pg_authority",
        name: "PostgreSQL District",
        status: "active",
        plan: "enterprise",
        billing_status: "active",
        region: "us-east-1",
        settings: {
          billingEmail: "billing@pg-authority.example",
          contractStartAt: "2026-01-01T00:00:00.000Z",
          externalCustomerId: "cus_pg_authority",
          legalName: "PostgreSQL District Legal",
          primaryDomain: "pg-authority.example",
          renewalAt: "2027-01-01T00:00:00.000Z",
          seatLimit: 250,
          studentLimit: 5000
        },
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-02T00:00:00.000Z"
      } as never
    );
    const rootUser = mapEnterpriseUser(
      {
        id: "00000000-0000-4000-8000-000000000081",
        external_key: "user_pg_owner",
        email: "owner@pg-authority.example",
        name: "PostgreSQL Owner",
        user_type: "staff",
        status: "active",
        organization_unit_external_key: "ou_pg_authority",
        metadata: {
          email: "stale-json-owner@example.invalid",
          mode: "school",
          role: "teacher"
        },
        roles: ["owner"],
        deprovisioned_at: null,
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-02T00:00:00.000Z"
      } as never,
      "tenant_pg_authority"
    );

    expect(tenant).toMatchObject({
      id: "tenant_pg_authority",
      name: "PostgreSQL District",
      legalName: "PostgreSQL District Legal",
      plan: "enterprise",
      status: "active",
      billingStatus: "active",
      billingEmail: "billing@pg-authority.example",
      externalCustomerId: "cus_pg_authority",
      primaryDomain: "pg-authority.example",
      dataRegion: "us-east-1",
      seatLimit: 250,
      studentLimit: 5000,
      contractStartAt: "2026-01-01T00:00:00.000Z",
      renewalAt: "2027-01-01T00:00:00.000Z"
    });
    expect(rootUser).toMatchObject({
      id: "user_pg_owner",
      tenantId: "tenant_pg_authority",
      name: "PostgreSQL Owner",
      email: "owner@pg-authority.example",
      roles: ["owner"],
      mode: "school"
    });
    expect(JSON.stringify(rootUser)).not.toContain("stale-json-owner@example.invalid");

    expect(() =>
      mapTenant(
        {
          id: "00000000-0000-4000-8000-000000000082",
          external_key: "tenant_missing_domain",
          name: "Missing Domain District",
          status: "active",
          plan: "enterprise",
          billing_status: "active",
          region: "us-east-1",
          settings: {
            contractStartAt: "2026-01-01T00:00:00.000Z",
            renewalAt: "2027-01-01T00:00:00.000Z",
            seatLimit: 250,
            studentLimit: 5000
          },
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T00:00:00.000Z"
        } as never
      )
    ).toThrow("PostgreSQL enterprise tenant primary-domain authority is required");

    expect(() =>
      mapEnterpriseUser(
        {
          id: "00000000-0000-4000-8000-000000000083",
          external_key: "user_missing_email",
          email: null,
          name: "Missing Email Owner",
          user_type: "staff",
          status: "active",
          organization_unit_external_key: "ou_pg_authority",
          metadata: {
            mode: "school"
          },
          roles: ["owner"],
          deprovisioned_at: null,
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T00:00:00.000Z"
        } as never,
        "tenant_pg_authority"
      )
    ).toThrow("PostgreSQL enterprise root user email authority is required");

    expect(() =>
      mapEnterpriseUser(
        {
          id: "00000000-0000-4000-8000-000000000084",
          external_key: "user_missing_mode",
          email: "owner@pg-authority.example",
          name: "Missing Mode Owner",
          user_type: "staff",
          status: "active",
          organization_unit_external_key: "ou_pg_authority",
          metadata: {},
          roles: ["owner"],
          deprovisioned_at: null,
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T00:00:00.000Z"
        } as never,
        "tenant_pg_authority"
      )
    ).toThrow("PostgreSQL enterprise root user workspace mode authority is required");
  });
});

describe("PostgreSQL integration hydration source authority", () => {
  it("does not use JSON integration fallback payloads in PostgreSQL integration hydration", () => {
    const integration = mapIntegration(
      {
        id: "00000000-0000-4000-8000-000000000090",
        external_key: "integration_pg_authority",
        provider_key: "provider_pg_authority",
        status: "connected",
        config: {
          description: "PostgreSQL LMS integration",
          id: "stale_config_integration",
          name: "Google Classroom",
          status: "connected",
          unexpectedSecret: "should-not-hydrate"
        },
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-02T00:00:00.000Z"
      } as never
    );

    expect(integration).toEqual({
      id: "integration_pg_authority",
      name: "Google Classroom",
      status: "connected",
      description: "PostgreSQL LMS integration"
    });
    expect(JSON.stringify(integration)).not.toContain("stale_config_integration");
    expect(JSON.stringify(integration)).not.toContain("should-not-hydrate");

    expect(() =>
      mapIntegration(
        {
          id: "00000000-0000-4000-8000-000000000091",
          external_key: "integration_status_conflict",
          provider_key: "provider_pg_authority",
          status: "connected",
          config: {
            description: "Status conflict LMS integration",
            name: "Google Classroom",
            status: "needs_attention"
          },
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T00:00:00.000Z"
        } as never
      )
    ).toThrow(
      "PostgreSQL enterprise integration status authority conflicts with config"
    );

    expect(() =>
      mapIntegration(
        {
          id: "00000000-0000-4000-8000-000000000092",
          external_key: "integration_missing_name",
          provider_key: "provider_pg_authority",
          status: "connected",
          config: {
            description: "Missing name LMS integration"
          },
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T00:00:00.000Z"
        } as never
      )
    ).toThrow("PostgreSQL enterprise LMS integration name authority is required");

    expect(() =>
      mapIntegration(
        {
          id: "00000000-0000-4000-8000-000000000093",
          external_key: "integration_missing_description",
          provider_key: "provider_pg_authority",
          status: "connected",
          config: {
            name: "Google Classroom"
          },
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-02T00:00:00.000Z"
        } as never
      )
    ).toThrow(
      "PostgreSQL enterprise integration description authority is required"
    );
  });
});

describe("PostgreSQL governance hydration source authority", () => {
  it("does not use JSON AI-safety/policy fallback payloads in PostgreSQL governance hydration for AI safety evaluations", () => {
    const evaluation = mapAiSafetyEvaluation(
      {
        id: "00000000-0000-4000-8000-000000000100",
        external_key: "ai_eval_pg_authority",
        requested_by_user_id: "00000000-0000-4000-8000-000000000101",
        requested_by_external_key: "teacher_pg_authority",
        requested_by_name: "Teacher PG Authority",
        provider_key: "google",
        model_id: "gemini-3.5-flash",
        external_request_id: "external_request_pg_authority",
        prompt_hash: "prompt_hash_pg_authority",
        input: {
          sourceTopic: "Input source fallback should not win"
        },
        output: {
          flags: [
            {
              code: "privacy",
              message: "Requires teacher review",
              severity: "warning"
            }
          ],
          generatedById: "stale_output_teacher",
          generatedByName: "Stale Output Teacher",
          gradeLevel: "Grade 8",
          inputFingerprint: "output_fingerprint_pg_authority",
          promptPolicyVersion: "policy-v2026.06",
          resourceId: "resource_pg_authority",
          resourceTitle: "PostgreSQL AI Safety Resource",
          resourceType: "lesson",
          riskLevel: "medium",
          subject: "Mathematics",
          sourceTopic: "PostgreSQL output source topic",
          status: "needs_review",
          teacherReviewRequired: true
        },
        metadata: {
          aiSafetyEvaluationId: "stale_metadata_eval",
          resourceId: "stale_metadata_resource",
          resourceTitle: "Stale Metadata Resource"
        },
        created_at: "2026-01-01T00:00:00.000Z",
        completed_at: "2026-01-02T00:00:00.000Z"
      } as never,
      "tenant_pg_authority"
    );

    expect(evaluation).toMatchObject({
      id: "ai_eval_pg_authority",
      tenantId: "tenant_pg_authority",
      resourceId: "resource_pg_authority",
      resourceTitle: "PostgreSQL AI Safety Resource",
      resourceType: "lesson",
      subject: "Mathematics",
      gradeLevel: "Grade 8",
      status: "needs_review",
      riskLevel: "medium",
      teacherReviewRequired: true,
      checkedAt: "2026-01-02T00:00:00.000Z",
      generatedById: "teacher_pg_authority",
      generatedByName: "Teacher PG Authority",
      modelProvider: "google",
      promptPolicyVersion: "policy-v2026.06",
      inputFingerprint: "output_fingerprint_pg_authority",
      sourceTopic: "PostgreSQL output source topic"
    });
    expect(evaluation.flags).toEqual([
      {
        code: "privacy",
        message: "Requires teacher review",
        severity: "warning"
      }
    ]);
    expect(JSON.stringify(evaluation)).not.toContain("stale_output_teacher");
    expect(JSON.stringify(evaluation)).not.toContain("Stale Output Teacher");
    expect(JSON.stringify(evaluation)).not.toContain("stale_metadata_resource");

    expect(() =>
      mapAiSafetyEvaluation(
        {
          id: "00000000-0000-4000-8000-000000000102",
          external_key: "ai_eval_missing_requester_name",
          requested_by_user_id: "00000000-0000-4000-8000-000000000101",
          requested_by_external_key: "teacher_pg_authority",
          requested_by_name: null,
          provider_key: "google",
          model_id: "gemini-3.5-flash",
          external_request_id: "external_request_pg_authority",
          prompt_hash: "prompt_hash_pg_authority",
          input: {
            sourceTopic: "PostgreSQL input topic"
          },
          output: {
            flags: [],
            gradeLevel: "Grade 8",
            promptPolicyVersion: "policy-v2026.06",
            resourceId: "resource_pg_authority",
            resourceTitle: "PostgreSQL AI Safety Resource",
            resourceType: "lesson",
            riskLevel: "medium",
            subject: "Mathematics",
            sourceTopic: "PostgreSQL output source topic",
            status: "needs_review",
            teacherReviewRequired: true
          },
          metadata: {},
          created_at: "2026-01-01T00:00:00.000Z",
          completed_at: "2026-01-02T00:00:00.000Z"
        } as never,
        "tenant_pg_authority"
      )
    ).toThrow("PostgreSQL enterprise AI safety requester name authority is required");

    expect(() =>
      mapAiSafetyEvaluation(
        {
          id: "00000000-0000-4000-8000-000000000103",
          external_key: "ai_eval_missing_resource",
          requested_by_user_id: "00000000-0000-4000-8000-000000000101",
          requested_by_external_key: "teacher_pg_authority",
          requested_by_name: "Teacher PG Authority",
          provider_key: "google",
          model_id: "gemini-3.5-flash",
          external_request_id: "external_request_pg_authority",
          prompt_hash: "prompt_hash_pg_authority",
          input: {
            sourceTopic: "PostgreSQL input topic"
          },
          output: {
            flags: [],
            gradeLevel: "Grade 8",
            promptPolicyVersion: "policy-v2026.06",
            resourceTitle: "PostgreSQL AI Safety Resource",
            resourceType: "lesson",
            riskLevel: "medium",
            subject: "Mathematics",
            sourceTopic: "PostgreSQL output source topic",
            status: "needs_review",
            teacherReviewRequired: true
          },
          metadata: {
            resourceId: "stale_metadata_resource"
          },
          created_at: "2026-01-01T00:00:00.000Z",
          completed_at: "2026-01-02T00:00:00.000Z"
        } as never,
        "tenant_pg_authority"
      )
    ).toThrow("PostgreSQL enterprise AI safety resource authority is required");
  });

  it("hydrates policy decisions from PostgreSQL actor and context authority", () => {
    const decision = mapPolicyDecision(
      {
        id: "00000000-0000-4000-8000-000000000110",
        external_key: "policy_decision_pg_authority",
        actor_user_id: "00000000-0000-4000-8000-000000000111",
        actor_external_key: "actor_pg_authority",
        actor_name: "Actor PG Authority",
        action: "resource.generate",
        effect: "require_approval",
        reasons: ["Teacher review is required"],
        context: {
          allowed: false,
          entityId: "resource_pg_authority",
          entityType: "resource",
          legacyActorId: "stale_legacy_actor",
          legacyDecision: {
            actorId: "stale_nested_actor",
            actorName: "Stale Nested Actor",
            entityType: "workspace",
            id: "stale_nested_decision"
          },
          requestId: "request_pg_authority",
          requiresApproval: true,
          ruleIds: ["rule_pg_authority"]
        },
        created_at: "2026-01-03T00:00:00.000Z"
      } as never,
      "tenant_pg_authority"
    );

    expect(decision).toEqual({
      id: "policy_decision_pg_authority",
      tenantId: "tenant_pg_authority",
      requestId: "request_pg_authority",
      action: "resource.generate",
      effect: "require_approval",
      allowed: false,
      requiresApproval: true,
      actorId: "actor_pg_authority",
      actorName: "Actor PG Authority",
      entityType: "resource",
      entityId: "resource_pg_authority",
      ruleIds: ["rule_pg_authority"],
      reasons: ["Teacher review is required"],
      createdAt: "2026-01-03T00:00:00.000Z"
    });
    expect(JSON.stringify(decision)).not.toContain("stale_legacy_actor");
    expect(JSON.stringify(decision)).not.toContain("stale_nested_actor");
    expect(JSON.stringify(decision)).not.toContain("Stale Nested Actor");

    expect(() =>
      mapPolicyDecision(
        {
          id: "00000000-0000-4000-8000-000000000112",
          external_key: "policy_decision_missing_actor_name",
          actor_user_id: "00000000-0000-4000-8000-000000000111",
          actor_external_key: "actor_pg_authority",
          actor_name: null,
          action: "resource.generate",
          effect: "require_approval",
          reasons: ["Teacher review is required"],
          context: {
            allowed: false,
            entityId: "resource_pg_authority",
            entityType: "resource",
            requestId: "request_pg_authority",
            requiresApproval: true,
            ruleIds: ["rule_pg_authority"]
          },
          created_at: "2026-01-03T00:00:00.000Z"
        } as never,
        "tenant_pg_authority"
      )
    ).toThrow("PostgreSQL enterprise policy decision actor name authority is required");

    expect(() =>
      mapPolicyDecision(
        {
          id: "00000000-0000-4000-8000-000000000113",
          external_key: "policy_decision_conflicting_allowed",
          actor_user_id: "00000000-0000-4000-8000-000000000111",
          actor_external_key: "actor_pg_authority",
          actor_name: "Actor PG Authority",
          action: "resource.generate",
          effect: "allow",
          reasons: ["Generation allowed"],
          context: {
            allowed: false,
            entityId: "resource_pg_authority",
            entityType: "resource",
            requestId: "request_pg_authority",
            requiresApproval: false,
            ruleIds: ["rule_pg_authority"]
          },
          created_at: "2026-01-03T00:00:00.000Z"
        } as never,
        "tenant_pg_authority"
      )
    ).toThrow("PostgreSQL enterprise policy decision allowed authority conflicts");

    expect(() =>
      mapPolicyDecision(
        {
          id: "00000000-0000-4000-8000-000000000114",
          external_key: "policy_decision_missing_reasons",
          actor_user_id: "00000000-0000-4000-8000-000000000111",
          actor_external_key: "actor_pg_authority",
          actor_name: "Actor PG Authority",
          action: "resource.generate",
          effect: "block",
          reasons: [],
          context: {
            allowed: false,
            entityId: "resource_pg_authority",
            entityType: "resource",
            requestId: "request_pg_authority",
            requiresApproval: false,
            ruleIds: ["rule_pg_authority"]
          },
          created_at: "2026-01-03T00:00:00.000Z"
        } as never,
        "tenant_pg_authority"
      )
    ).toThrow("PostgreSQL enterprise policy decision reasons authority is required");
  });

  it("does not use JSON compliance-policy fallback payloads in PostgreSQL governance hydration", () => {
    const policies = [
      {
        id: "policy_pg_authority",
        tenantId: "tenant_pg_authority",
        name: "PostgreSQL AI Review Policy",
        description: "Requires teacher review before sharing high-risk resources.",
        action: "resource.share",
        effect: "require_approval",
        status: "enabled",
        severity: "warning",
        organizationUnitIds: ["ou_pg_authority"],
        version: 3,
        approvalStatus: "approved",
        updatedAt: "2026-01-03T00:00:00.000Z"
      }
    ];

    expect(resolvePostgresCompliancePoliciesAuthority(policies)).toEqual(policies);

    expect(() =>
      resolvePostgresCompliancePoliciesAuthority([])
    ).toThrow("PostgreSQL enterprise compliance policy authority is required");

    expect(() =>
      resolvePostgresCompliancePoliciesAuthority([
        {
          id: "policy_missing_action",
          name: "Missing action policy",
          description: "Should not hydrate from a base snapshot fallback.",
          effect: "require_approval",
          status: "enabled",
          severity: "warning"
        }
      ])
    ).toThrow("PostgreSQL enterprise compliance policy authority is required");

    expect(() =>
      resolvePostgresCompliancePoliciesAuthority([
        {
          id: "policy_invalid_org_scope",
          name: "Invalid organization scope policy",
          description: "Organization scope must remain row-authoritative.",
          action: "resource.share",
          effect: "require_approval",
          status: "enabled",
          severity: "warning",
          organizationUnitIds: ["ou_pg_authority", 42]
        }
      ])
    ).toThrow("PostgreSQL enterprise compliance policy authority is required");
  });

  it("does not use JSON operational singleton fallback payloads in PostgreSQL hydration", () => {
    const singletonPatch = Object.fromEntries(
      OPERATIONAL_SINGLETON_DEFINITIONS.map((definition) => [
        definition.field,
        { id: `${String(definition.field)}_pg_authority` }
      ])
    ) as Partial<typeof enterpriseSnapshot>;

    for (const definition of OPERATIONAL_SINGLETON_DEFINITIONS) {
      const authorityName = String(definition.field);

      expect(
        resolvePostgresOperationalSingletonAuthority<Record<string, unknown>>(
          singletonPatch,
          definition.field,
          authorityName
        )
      ).toEqual({ id: `${authorityName}_pg_authority` });

      expect(() =>
        resolvePostgresOperationalSingletonAuthority(
          {},
          definition.field,
          authorityName
        )
      ).toThrow(
        `PostgreSQL enterprise ${authorityName} operational-record authority is required`
      );

      expect(() =>
        resolvePostgresOperationalSingletonAuthority(
          { [definition.field]: [] } as Partial<typeof enterpriseSnapshot>,
          definition.field,
          authorityName
        )
      ).toThrow(
        `PostgreSQL enterprise ${authorityName} operational-record authority is required`
      );
    }
  });

  it("requires PostgreSQL operational collection authority for every collection read-model field", () => {
    const collectionPatch = Object.fromEntries(
      OPERATIONAL_COLLECTION_DEFINITIONS.map((definition) => [
        definition.field,
        [{ id: `${String(definition.field)}_pg_authority` }]
      ])
    ) as Partial<typeof enterpriseSnapshot>;

    const collections = resolvePostgresOperationalCollectionAuthorities(collectionPatch) as
      Record<string, unknown>;

    for (const definition of OPERATIONAL_COLLECTION_DEFINITIONS) {
      const field = String(definition.field);

      expect(collections[field]).toEqual([{ id: `${field}_pg_authority` }]);

      const missingPatch = { ...collectionPatch } as Record<string, unknown>;
      delete missingPatch[field];
      expect(() =>
        resolvePostgresOperationalCollectionAuthorities(
          missingPatch as Partial<typeof enterpriseSnapshot>
        )
      ).toThrow(
        `PostgreSQL enterprise ${field} operational-record collection authority is required`
      );

      expect(() =>
        resolvePostgresOperationalCollectionAuthorities({
          ...collectionPatch,
          [field]: {}
        } as Partial<typeof enterpriseSnapshot>)
      ).toThrow(
        `PostgreSQL enterprise ${field} operational-record collection authority is required`
      );
    }
  });
});

describe("resolvePostgresConditionalTextAuthority", () => {
  it("uses PostgreSQL submission text authority values", () => {
    expect(
      resolvePostgresConditionalTextAuthority(
        { responseText: " submitted answer " },
        "responseText",
        "submission response text",
        true
      )
    ).toBe("submitted answer");
  });

  it("does not fall back to JSON submission response text when not required", () => {
    expect(
      resolvePostgresConditionalTextAuthority(
        {},
        "responseText",
        "submission response text",
        false
      )
    ).toBeUndefined();
  });

  it("fails closed instead of falling back to JSON submission response text", () => {
    expect(() =>
      resolvePostgresConditionalTextAuthority(
        {},
        "responseText",
        "submission response text",
        true
      )
    ).toThrow("PostgreSQL enterprise submission response text authority is required");
  });

  it("fails closed instead of falling back to JSON returned-submission feedback text", () => {
    expect(() =>
      resolvePostgresConditionalTextAuthority(
        {},
        "feedback",
        "submission feedback text",
        true
      )
    ).toThrow("PostgreSQL enterprise submission feedback text authority is required");
  });

  it("fails closed instead of falling back to placeholder submission student names", () => {
    expect(() =>
      resolvePostgresTextAuthority(null, "submission student name")
    ).toThrow("PostgreSQL enterprise submission student name authority is required");
  });

  it("fails closed instead of falling back to feedback reviewer names", () => {
    expect(() =>
      resolvePostgresConditionalTextAuthority(
        {},
        "reviewedByName",
        "submission reviewer name",
        true
      )
    ).toThrow("PostgreSQL enterprise submission reviewer name authority is required");
  });
});

describe("resolvePostgresConditionalTimestampAuthority", () => {
  it("uses PostgreSQL submission timestamp authority values", () => {
    expect(
      resolvePostgresConditionalTimestampAuthority(
        "2026-06-19T10:15:00.000Z",
        "submission submitted-at",
        true
      )
    ).toBe("2026-06-19T10:15:00.000Z");
  });

  it("does not fall back to JSON submission reviewed-at when not required", () => {
    expect(
      resolvePostgresConditionalTimestampAuthority(
        undefined,
        "submission reviewed-at",
        false
      )
    ).toBeUndefined();
  });

  it("fails closed instead of falling back to JSON submission submitted-at", () => {
    expect(() =>
      resolvePostgresConditionalTimestampAuthority(
        null,
        "submission submitted-at",
        true
      )
    ).toThrow("PostgreSQL enterprise submission submitted-at timestamp authority is required");
  });
});

describe("resolvePostgresConditionalNumberAuthority", () => {
  it("uses PostgreSQL submission numeric authority values", () => {
    expect(
      resolvePostgresConditionalNumberAuthority(
        { score: "8.5" },
        "score",
        "submission score",
        true
      )
    ).toBe(8.5);
  });

  it("does not fall back to JSON submission score when not required", () => {
    expect(
      resolvePostgresConditionalNumberAuthority(
        {},
        "score",
        "submission score",
        false
      )
    ).toBeUndefined();
  });

  it("fails closed instead of falling back to JSON submission score", () => {
    expect(() =>
      resolvePostgresConditionalNumberAuthority(
        {},
        "score",
        "submission score",
        true
      )
    ).toThrow("PostgreSQL enterprise submission score authority is required");
  });

  it("fails closed instead of falling back to JSON submission max score", () => {
    expect(() =>
      resolvePostgresConditionalNumberAuthority(
        { maxScore: 0 },
        "maxScore",
        "submission max score",
        true,
        { positive: true }
      )
    ).toThrow("PostgreSQL enterprise submission max score authority is required");
  });
});

describe("resolvePostgresConditionalReferenceAuthority", () => {
  it("allows optional PostgreSQL references to remain absent when not required", () => {
    expect(
      resolvePostgresConditionalReferenceAuthority(undefined, "submission reviewer", false)
    ).toBeUndefined();
  });

  it("uses PostgreSQL reviewer authority when present", () => {
    expect(
      resolvePostgresConditionalReferenceAuthority(
        " teacher_postgres_reviewer ",
        "submission reviewer",
        true
      )
    ).toBe("teacher_postgres_reviewer");
  });

  it("uses PostgreSQL optional assignment organization-unit authority when present", () => {
    expect(
      resolvePostgresConditionalReferenceAuthority(
        " org_postgres_authority ",
        "assignment organization unit",
        false
      )
    ).toBe("org_postgres_authority");
  });

  it("fails closed instead of falling back to JSON assignment organization-unit identity", () => {
    expect(() =>
      resolvePostgresConditionalReferenceAuthority(undefined, "assignment organization unit", true)
    ).toThrow("PostgreSQL enterprise assignment organization unit authority is required");
  });

  it("fails closed instead of falling back to JSON submission reviewer identity", () => {
    expect(() =>
      resolvePostgresConditionalReferenceAuthority(undefined, "submission reviewer", true)
    ).toThrow("PostgreSQL enterprise submission reviewer authority is required");
  });
});

describe("resolvePostgresEntityAuthority", () => {
  it("uses the PostgreSQL entity authority value", () => {
    const resource = { id: "resource_postgres_authority" };

    expect(resolvePostgresEntityAuthority(resource, "assignment resource")).toBe(resource);
  });

  it("fails closed instead of falling back to JSON assignment resource content", () => {
    expect(() =>
      resolvePostgresEntityAuthority(undefined, "assignment resource")
    ).toThrow("PostgreSQL enterprise assignment resource authority is required");
  });

  it("fails closed instead of falling back to JSON template resource content", () => {
    expect(() =>
      resolvePostgresEntityAuthority(undefined, "template resource")
    ).toThrow("PostgreSQL enterprise template resource authority is required");
  });
});

describe("resolvePostgresTimestampAuthority", () => {
  it("uses PostgreSQL timestamp authority values", () => {
    expect(
      resolvePostgresTimestampAuthority(
        new Date("2026-06-19T09:30:00.000Z"),
        "assignment due date"
      )
    ).toBe("2026-06-19T09:30:00.000Z");
  });

  it("fails closed instead of falling back to JSON assignment due date", () => {
    expect(() =>
      resolvePostgresTimestampAuthority(null, "assignment due date")
    ).toThrow("PostgreSQL enterprise assignment due date authority is required");
  });
});

describe("resolvePostgresAssignmentResourceType", () => {
  it("uses PostgreSQL assignment resource type authority", () => {
    const resource = {
      input: {
        resourceType: "quiz"
      }
    } as Pick<GeneratedResource, "input">;

    expect(resolvePostgresAssignmentResourceType(resource)).toBe("quiz");
  });

  it("fails closed instead of falling back to JSON assignment resource type", () => {
    const resource = {
      input: {
        resourceType: "not_a_real_resource_type"
      }
    } as unknown as Pick<GeneratedResource, "input">;

    expect(() => resolvePostgresAssignmentResourceType(resource)).toThrow(
      "PostgreSQL enterprise assignment resource type authority is required"
    );
  });
});

describe("PostgreSQL generated resource authority helpers", () => {
  it("uses PostgreSQL resource type and subject authority values", () => {
    expect(resolvePostgresResourceTypeAuthority("quiz")).toBe("quiz");
    expect(resolvePostgresResourceSubjectAuthority("science")).toBe("science");
  });

  it("fails closed instead of falling back to JSON resource content type", () => {
    expect(() =>
      resolvePostgresResourceTypeAuthority("legacy_resource_type_from_json")
    ).toThrow("PostgreSQL enterprise resource type authority is required");
  });

  it("fails closed instead of falling back to JSON resource content subject", () => {
    expect(() =>
      resolvePostgresResourceSubjectAuthority("legacy_subject_from_json")
    ).toThrow("PostgreSQL enterprise resource subject authority is required");
  });
});
