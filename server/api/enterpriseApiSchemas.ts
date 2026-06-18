import { z } from "zod";
import { generatedResourceSchema } from "../schemas/generatedResourceSchema";

export const approvalStatusSchema = z.object({
  status: z.enum(["pending", "approved", "changes_requested", "rejected"])
});

export const sessionPolicyExceptionApprovalSchema = z.object({
  reviewerNote: z.string().trim().max(500).optional()
});

export const sessionPolicyExceptionApprovalStatusSchema = z.object({
  status: z.enum(["approved", "rejected"]),
  reviewerNote: z.string().trim().max(500).optional()
});

export const enterpriseRoleSchema = z.enum([
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
]);

export const invitationRoleSchema = z.enum([
  "school_admin",
  "curriculum_lead",
  "teacher",
  "reviewer"
]);

export const enterprisePermissionSchema = z.enum([
  "enterprise.read",
  "workspace.manage",
  "resource.generate",
  "resource.export_pdf",
  "assignment.create",
  "assignment.lms_sync",
  "assignment.review",
  "approval.submit",
  "approval.review",
  "template.publish",
  "curriculum.manage",
  "roster.manage",
  "analytics.read",
  "security.manage",
  "audit.read",
  "data.manage",
  "billing.manage",
  "reports.export",
  "implementation.manage",
  "branding.manage",
  "student.access"
]);

export const workspaceModeSchema = z.object({
  mode: z.enum(["teacher", "student", "school", "creator"])
});

export const updateSsoSchema = z.object({
  provider: z.enum(["Google Workspace", "Microsoft Entra ID", "SAML"]),
  status: z.enum(["not_connected", "connected", "needs_attention"]),
  enforcedForStaff: z.boolean(),
  enforcedForStudents: z.boolean()
});

export const hardenSsoReadinessSchema = z.object({
  provider: z.enum(["Google Workspace", "Microsoft Entra ID", "SAML"]).optional(),
  staffEmailDomain: z.string().trim().min(3).max(120).optional().or(z.literal("")),
  adminGroup: z.string().trim().min(3).max(160).optional().or(z.literal("")),
  organizationUnitId: z.string().trim().min(3).max(120).optional().or(z.literal(""))
});

export const hardenIdpDirectoryReadinessSchema = z.object({
  providerName: z.string().trim().min(3).max(160).optional().or(z.literal("")),
  adapter: z.enum(["generic_scim", "google_workspace", "microsoft_entra", "okta_scim"]).optional(),
  staffEmailDomain: z.string().trim().min(3).max(120).optional().or(z.literal("")),
  adminGroup: z.string().trim().min(3).max(160).optional().or(z.literal("")),
  organizationUnitId: z.string().trim().min(3).max(120).optional().or(z.literal(""))
});

export const ssoClaimValueSchema = z.union([
  z.string().trim().max(500),
  z.array(z.string().trim().max(500)).max(50),
  z.boolean(),
  z.number().finite()
]);

export const upsertSsoClaimMappingSchema = z
  .object({
    id: z.string().trim().min(3).max(120).optional(),
    status: z.enum(["enabled", "disabled"]),
    matchType: z.enum(["email_domain", "group", "claim"]),
    claimKey: z.string().trim().min(1).max(120).optional().or(z.literal("")),
    matchValue: z.string().trim().min(1).max(500),
    assignedRoles: z.array(enterpriseRoleSchema).min(1).max(6),
    organizationUnitId: z.string().trim().min(3).max(120).optional().or(z.literal("")),
    allowStudentAccess: z.boolean().optional()
  })
  .superRefine((input, context) => {
    if (input.matchType === "claim" && !input.claimKey?.trim()) {
      context.addIssue({
        code: "custom",
        message: "Claim key is required for claim mappings.",
        path: ["claimKey"]
      });
    }
  });

export const evaluateSsoClaimsSchema = z.object({
  email: z.string().trim().email(),
  claims: z.record(z.string().trim().min(1).max(120), ssoClaimValueSchema)
});

export const emailDomainSchema = z
  .string()
  .trim()
  .transform((domain) => domain.toLowerCase().replace(/^@/, ""))
  .pipe(
    z
      .string()
      .min(3)
      .max(120)
      .regex(/^(?!-)([a-z0-9-]{1,63}\.)+[a-z]{2,}$/i, "Invalid email domain.")
  );

export const updateTenantSecuritySchema = z
  .object({
    allowedEmailDomains: z.array(emailDomainSchema).min(1).max(12),
    requireApprovalBeforeSharing: z.boolean(),
    allowStudentSelfAccess: z.boolean(),
    defaultTemplateVisibility: z.enum(["private", "school", "district"]),
    dataRetentionDays: z.number().int().min(30).max(2555),
    legalHoldEnabled: z.boolean(),
    legalHoldReason: z.string().trim().max(240).optional().or(z.literal(""))
  })
  .superRefine((input, context) => {
    if (input.legalHoldEnabled && !input.legalHoldReason?.trim()) {
      context.addIssue({
        code: "custom",
        message: "Legal hold reason is required when legal hold is enabled.",
        path: ["legalHoldReason"]
      });
    }
  });

export const updateTenantPlanSchema = z.object({
  plan: z.enum(["pilot", "school", "district", "enterprise"]),
  billingStatus: z.enum(["trialing", "active", "past_due", "paused"]),
  billingEmail: z.string().trim().email().max(160).optional().or(z.literal("")),
  seatLimit: z.number().int().min(1).max(200000),
  studentLimit: z.number().int().min(1).max(5000000),
  renewalAt: z.string().datetime()
});

export const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-f]{6}$/i, "Brand colors must use #RRGGBB hex format.");

export const updateSchoolBrandingSchema = z.object({
  displayName: z.string().trim().min(2).max(120),
  logoUrl: z.string().trim().url().max(500).optional().or(z.literal("")),
  primaryColor: hexColorSchema,
  secondaryColor: hexColorSchema.optional().or(z.literal("")),
  accentColor: hexColorSchema.optional().or(z.literal("")),
  footerNote: z.string().trim().min(4).max(240)
});

export const updateTenantExportPolicySchema = z.object({
  defaultPaperSize: z.enum(["letter", "a4"]),
  defaultPdfTheme: z.enum(["clean", "kid_friendly", "low_ink"]),
  forceSchoolBranding: z.boolean(),
  allowTeacherPdfThemeOverride: z.boolean(),
  includeTeacherReviewNote: z.boolean(),
  includeFooterNote: z.boolean(),
  watermarkLabel: z.string().trim().max(120).optional().or(z.literal(""))
});

export const updateLaunchOperationsPolicySchema = z.object({
  dueSoonHours: z.number().int().min(1).max(168),
  escalateOverdueHours: z.number().int().min(1).max(720),
  autoReviewEnabled: z.boolean(),
  notifyOnDueSoon: z.boolean(),
  notifyOnOverdue: z.boolean()
});

export const reportPeriodSchema = z.object({
  periodStart: z.string().datetime().optional(),
  periodEnd: z.string().datetime().optional()
});

export const createReportExportSchema = reportPeriodSchema.extend({
  reportType: z.enum([
    "usage_summary",
    "audit_activity",
    "capacity_planning",
    "launch_operations",
    "access_review_evidence",
    "launch_evidence",
    "renewal_evidence",
    "trust_evidence",
    "procurement_readiness",
    "enterprise_evidence_bundle"
  ]),
  format: z.enum(["json", "csv"])
});

export const policyRuleStatusSchema = z.enum(["enabled", "disabled"]);
export const policyRuleEffectSchema = z.enum(["allow", "require_approval", "block"]);
export const policySeveritySchema = z.enum(["info", "warning", "critical"]);
export const policyRuleApprovalStatusSchema = z.enum([
  "draft",
  "pending_approval",
  "approved",
  "rejected"
]);

export const updateCompliancePolicyRuleSchema = z.object({
  status: policyRuleStatusSchema,
  effect: policyRuleEffectSchema,
  severity: policySeveritySchema,
  organizationUnitIds: z.array(z.string().trim().min(1).max(120)).max(100).optional(),
  approvalStatus: policyRuleApprovalStatusSchema.optional(),
  effectiveAt: z.string().datetime().optional(),
  changeSummary: z.string().trim().max(500).optional(),
  rollbackVersion: z.number().int().positive().optional()
});

export const updatePolicyViolationStatusSchema = z.object({
  status: z.enum(["acknowledged", "resolved"]),
  resolutionNote: z.string().trim().max(500).optional()
});

export const organizationUnitSchema = z.object({
  name: z.string().trim().min(2).max(120),
  type: z.enum(["district", "school", "department"]),
  status: z.enum(["implementation", "active", "paused", "archived"]).default("implementation"),
  parentId: z.string().trim().min(1).optional(),
  domain: emailDomainSchema.optional(),
  gradeBands: z.array(z.string().trim().min(1).max(40)).min(1).max(12),
  adminUserIds: z.array(z.string().trim().min(1).max(80)).default([]),
  teacherSeatLimit: z.number().int().min(1).max(20000),
  studentLimit: z.number().int().min(1).max(500000)
});

export const updateRolePermissionsSchema = z.object({
  permissions: z.array(enterprisePermissionSchema).min(1).max(20)
});

export const updateUserRolesSchema = z.object({
  roles: z.array(enterpriseRoleSchema).min(1).max(6)
});

export const createAccessReviewSchema = z.object({
  periodStart: z.string().datetime().optional(),
  periodEnd: z.string().datetime().optional()
});

export const completeAccessReviewSchema = z.object({
  completionNote: z.string().trim().min(3).max(800),
  resolvedFindingIds: z.array(z.string().trim().min(1).max(140)).max(200).optional()
});

export const hardenAccessReviewReadinessSchema = createAccessReviewSchema.extend({
  completionNote: z.string().trim().min(3).max(800).optional().or(z.literal(""))
});

export const deprovisionEnterpriseUserSchema = z.object({
  userType: z.enum(["teacher", "student"]),
  reason: z.string().trim().min(3).max(500)
});

export const createInvitationSchema = z.object({
  email: z.string().trim().email().max(160),
  name: z.string().trim().min(1).max(100).optional(),
  roles: z.array(invitationRoleSchema).min(1).max(4).default(["teacher"]),
  organizationUnitId: z.string().trim().min(1).optional(),
  expiresInDays: z.number().int().min(1).max(30).default(7)
});

export const acceptInvitationSchema = z.object({
  invitationId: z.string().trim().min(1),
  acceptanceCode: z.string().trim().min(4).max(40),
  deviceName: z.string().trim().min(1).max(100).default("New staff device")
});

export const createDemoSessionSchema = z.object({
  userId: z.string().trim().min(1),
  deviceName: z.string().trim().min(1).max(100).default("Demo browser")
});

export const createSsoSessionSchema = z.object({
  email: z.string().trim().email().max(160),
  name: z.string().trim().min(1).max(100).optional(),
  claims: z.record(z.string().trim().min(1).max(120), ssoClaimValueSchema),
  deviceName: z.string().trim().min(1).max(100).default("SSO browser")
});

export const runIdentityProviderDirectorySyncSchema = z.object({
  providerName: z.string().trim().min(1).max(120),
  adapter: z.enum(["generic_scim", "google_workspace", "microsoft_entra", "okta_scim"]).optional(),
  mode: z.enum(["dry_run", "apply"]),
  deprovisionMissingUsers: z.boolean().optional(),
  jobId: z.string().trim().min(1).max(160).optional(),
  trigger: z.enum(["manual", "scheduled", "webhook"]).optional(),
  users: z
    .array(
      z.object({
        externalId: z.string().trim().min(1).max(160).optional(),
        email: z.string().trim().email().max(160),
        name: z.string().trim().min(1).max(100).optional(),
        status: z.enum(["active", "suspended", "deleted"]),
        groups: z.array(z.string().trim().min(1).max(160)).max(50).optional(),
        claims: z.record(z.string().trim().min(1).max(120), ssoClaimValueSchema).optional(),
        organizationUnitId: z.string().trim().min(1).max(120).optional()
      })
    )
    .min(1)
    .max(500)
});

export const identityProviderDirectorySyncJobSchema = z.object({
  id: z.string().trim().min(1).max(160).optional(),
  providerName: z.string().trim().min(1).max(120),
  adapter: z.enum(["generic_scim", "google_workspace", "microsoft_entra", "okta_scim"]).optional(),
  enabled: z.boolean(),
  frequency: z.enum(["manual", "hourly", "daily", "weekly"]),
  mode: z.enum(["dry_run", "apply"]),
  nextRunAt: z.string().datetime().optional(),
  deprovisionMissingUsers: z.boolean().optional(),
  webhookEnabled: z.boolean().optional(),
  webhookSecret: z.string().trim().min(12).max(200).optional(),
  sampleUsers: runIdentityProviderDirectorySyncSchema.shape.users
});

export const runIdentityProviderDirectorySyncJobSchema = z.object({
  jobId: z.string().trim().min(1).max(160),
  trigger: z.enum(["manual", "scheduled"]).optional()
});

export const retryIdentityProviderDirectoryEventSchema = z.object({
  eventId: z.string().trim().min(1).max(160)
});

export const identityProviderDirectoryWebhookSchema = z.object({
  deprovisionMissingUsers: z.boolean().optional(),
  users: runIdentityProviderDirectorySyncSchema.shape.users
});

export const createDataExportSchema = z.object({
  scope: z.enum(["tenant", "resources", "students", "audit"]),
  format: z.enum(["json", "csv"]),
  studentId: z.string().trim().min(1).optional(),
  organizationUnitId: z.string().trim().min(1).optional()
});

export const runDataRetentionSchema = z.object({
  mode: z.enum(["dry_run", "apply"])
});

export const createDataSubjectRequestSchema = z.object({
  studentId: z.string().trim().min(1),
  requesterName: z.string().trim().min(1).max(120),
  requestType: z.enum(["access", "export", "correction", "deletion"]),
  reason: z.string().trim().max(500).optional()
});

export const updateDataSubjectRequestSchema = z.object({
  status: z.enum(["open", "in_review", "fulfilled", "rejected"])
});

export const hardenDataGovernanceReadinessSchema = z.object({
  subjectRequestStatus: z.enum(["fulfilled", "rejected"]).optional()
});

export const hardenAiSafetyReadinessSchema = z.object({
  reviewNote: z.string().trim().max(800).optional()
});

export const updateImplementationChecklistItemSchema = z.object({
  status: z.enum(["not_started", "in_progress", "blocked", "completed"]),
  blockerNote: z.string().trim().max(500).optional()
});

export const activateTenantLaunchSchema = z.object({
  acknowledgeWarnings: z.boolean().optional()
});

export const signOffTenantLaunchSchema = z.object({
  acknowledgeWarnings: z.boolean(),
  acknowledgeCriticalRisks: z.boolean().optional(),
  note: z.string().trim().max(500).optional()
});

export const createLaunchApprovalWorkOrdersSchema = z.object({
  note: z.string().trim().max(500).optional()
});

export const hardenLaunchReadinessSchema = z.object({
  note: z.string().trim().max(800).optional(),
  activateBilling: z.boolean().optional()
});

export const hardenLaunchApprovalSchema = hardenLaunchReadinessSchema.extend({
  acknowledgeWarnings: z.boolean().optional(),
  acknowledgeCriticalRisks: z.boolean().optional()
});

export const hardenAdoptionReadinessSchema = hardenLaunchApprovalSchema.extend({
  publishAssignments: z.boolean().optional(),
  completeTeacherEnablement: z.boolean().optional(),
  syncAssignmentsToLms: z.boolean().optional(),
  lmsIntegrationId: z.string().trim().min(1).optional()
});

export const hardenRenewalReadinessSchema = hardenAdoptionReadinessSchema.extend({
  completeOpenWorkOrders: z.boolean().optional(),
  exportFormat: z.enum(["json", "csv"]).optional()
});

export const createPolicyViolationWorkOrdersSchema = z.object({
  violationIds: z.array(z.string().trim().min(1)).max(100).optional(),
  note: z.string().trim().max(500).optional()
});

export const hardenPolicyReadinessSchema = z.object({
  note: z.string().trim().max(500).optional()
});

export const districtLaunchUnitActionSchema = z.object({
  organizationUnitId: z.string().trim().min(1),
  action: z.enum([
    "activate_unit",
    "pause_unit",
    "create_capacity_plan",
    "open_review_triage"
  ]),
  note: z.string().trim().max(500).optional()
});

export const createAssignmentSchema = z.object({
  title: z.string().trim().min(1).max(120),
  classroomId: z.string().trim().min(1),
  resourceType: z.enum([
    "worksheet",
    "quiz",
    "flashcards",
    "vocabulary",
    "exit_ticket",
    "infographic"
  ]),
  dueAt: z.string().datetime(),
  resource: generatedResourceSchema,
  approvalId: z.string().trim().min(1).optional()
});

export const curriculumSubjectSchema = z.enum([
  "science",
  "social_studies",
  "history",
  "geography",
  "english_language_arts",
  "esl",
  "general"
]);

export const curriculumStandardSchema = z.object({
  code: z.string().trim().min(2).max(40),
  subject: curriculumSubjectSchema,
  gradeBand: z.string().trim().min(1).max(80),
  strand: z.string().trim().max(120).optional(),
  description: z.string().trim().min(1).max(500)
});

export const createStudentSubmissionSchema = z.object({
  studentId: z.string().trim().min(1),
  responseText: z.string().trim().min(1).max(4000)
});

export const rubricCriterionInputSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  label: z.string().trim().min(1).max(80),
  description: z.string().trim().min(1).max(300),
  maxScore: z.number().int().min(1).max(20),
  standardIds: z.array(z.string().trim().min(1)).max(8).default([])
});

export const upsertAssignmentRubricSchema = z.object({
  title: z.string().trim().min(1).max(120),
  standardIds: z.array(z.string().trim().min(1)).max(12).default([]),
  criteria: z.array(rubricCriterionInputSchema).min(1).max(8)
});

export const reviewStudentSubmissionSchema = z.object({
  score: z.number().min(0).max(100),
  maxScore: z.number().min(1).max(100),
  feedback: z.string().trim().min(1).max(1200),
  rubricScores: z
    .array(
      z.object({
        criterionId: z.string().trim().min(1),
        score: z.number().min(0).max(100),
        feedback: z.string().trim().max(300).optional()
      })
    )
    .max(8)
    .optional(),
  returnToStudent: z.boolean().optional()
}).refine((input) => input.score <= input.maxScore, {
  message: "score must be less than or equal to maxScore"
});

export const createApprovalSchema = z.object({
  requestType: z.enum(["resource", "template_version"]).optional(),
  title: z.string().trim().min(1).max(120),
  resourceType: z.enum([
    "worksheet",
    "quiz",
    "flashcards",
    "vocabulary",
    "exit_ticket",
    "infographic"
  ]),
  subject: z.enum([
    "science",
    "social_studies",
    "history",
    "geography",
    "english_language_arts",
    "esl",
    "general"
  ]),
  riskFlags: z.array(z.string().trim().min(1).max(120)).default([]),
  resource: generatedResourceSchema,
  organizationUnitId: z.string().trim().min(1).optional(),
  reviewerNote: z.string().trim().max(500).optional(),
  templateId: z.string().trim().min(1).optional(),
  templateTitle: z.string().trim().min(1).max(120).optional(),
  templateVersion: z.number().int().min(1).optional(),
  templateVersionId: z.string().trim().min(1).optional()
});

export const createTeacherSeatSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(160),
  organizationUnitId: z.string().trim().min(1).optional(),
  roles: z
    .array(
      z.enum([
        "owner",
        "school_admin",
        "curriculum_lead",
        "teacher",
        "student",
        "reviewer"
      ])
    )
    .default(["teacher"])
});

export const createClassroomSchema = z.object({
  name: z.string().trim().min(1).max(100),
  gradeLevel: z.string().trim().min(1).max(40),
  organizationUnitId: z.string().trim().min(1).optional(),
  teacherId: z.string().trim().min(1),
  studentCount: z.number().int().min(0).max(500).optional(),
  subjectFocus: z
    .array(
      z.enum([
        "science",
        "social_studies",
        "history",
        "geography",
        "english_language_arts",
        "esl",
        "general"
      ])
    )
    .min(1)
});

export const createStudentSchema = z.object({
  name: z.string().trim().min(1).max(100),
  gradeLevel: z.string().trim().min(1).max(40),
  classroomId: z.string().trim().min(1),
  organizationUnitId: z.string().trim().min(1).optional()
});

export const rosterImportRoleSchema = z.enum([
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "student",
  "reviewer"
]);

export const rosterImportSubjectSchema = z.enum([
  "science",
  "social_studies",
  "history",
  "geography",
  "english_language_arts",
  "esl",
  "general"
]);

export const runRosterImportSchema = z
  .object({
    source: z.enum(["csv", "sis", "manual"]).default("manual"),
    mode: z.enum(["dry_run", "apply"]).default("dry_run"),
    idempotencyKey: z.string().trim().min(8).max(120).optional(),
    teachers: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(100),
          email: z.string().trim().email().max(160),
          organizationUnitId: z.string().trim().min(1).optional(),
          roles: z.array(rosterImportRoleSchema).min(1).max(4).optional()
        })
      )
      .default([]),
    classrooms: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(100),
          gradeLevel: z.string().trim().min(1).max(40),
          organizationUnitId: z.string().trim().min(1).optional(),
          teacherId: z.string().trim().min(1).optional(),
          teacherEmail: z.string().trim().email().max(160).optional(),
          studentCount: z.number().int().min(0).max(500).optional(),
          subjectFocus: z.array(rosterImportSubjectSchema).min(1).max(8)
        })
      )
      .default([]),
    students: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(100),
          gradeLevel: z.string().trim().min(1).max(40),
          classroomId: z.string().trim().min(1).optional(),
          classroomName: z.string().trim().min(1).max(100).optional(),
          organizationUnitId: z.string().trim().min(1).optional()
        })
      )
      .default([])
  })
  .refine(
    (input) => input.teachers.length || input.classrooms.length || input.students.length,
    "Roster import must include at least one row."
  );

export const rosterSyncPayloadSchema = z.object({
  teachers: runRosterImportSchema.shape.teachers.optional(),
  classrooms: runRosterImportSchema.shape.classrooms.optional(),
  students: runRosterImportSchema.shape.students.optional()
});

export const upsertRosterSyncJobSchema = z.object({
  id: z.string().trim().min(1).optional(),
  source: z.enum(["sis", "csv"]),
  providerName: z.string().trim().min(1).max(100),
  enabled: z.boolean(),
  frequency: z.enum(["manual", "hourly", "daily", "weekly"]),
  mode: z.enum(["dry_run", "apply"]),
  nextRunAt: z.string().datetime().optional(),
  samplePayload: rosterSyncPayloadSchema.default({})
});

export const runRosterSyncJobSchema = z.object({
  jobId: z.string().trim().min(1)
});

export const updateRosterImportIssueSchema = z.object({
  status: z.enum(["resolved", "ignored"]),
  resolutionNote: z.string().trim().max(500).optional()
});

export const updateAdminNotificationSchema = z.object({
  status: z.enum(["read", "resolved"])
});

export const updateLaunchWorkOrderSchema = z.object({
  status: z.enum(["open", "in_progress", "blocked", "completed"]).optional(),
  priority: z.enum(["normal", "high", "urgent"]).optional(),
  ownerUserId: z.string().trim().min(1).max(120).optional(),
  ownerName: z.string().trim().min(1).max(120).optional(),
  dueAt: z.string().datetime().optional(),
  note: z.string().trim().max(500).optional()
});

export const createEnterpriseIncidentSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(8).max(1200),
  category: z.enum([
    "availability",
    "security",
    "identity",
    "data_governance",
    "ai_safety",
    "content_delivery",
    "lms_sync",
    "policy",
    "billing"
  ]),
  severity: z.enum(["sev1", "sev2", "sev3", "sev4"]),
  impact: z.string().trim().max(800).optional(),
  ownerRole: z
    .enum(["owner", "school_admin", "curriculum_lead", "teacher", "reviewer", "student"])
    .optional(),
  ownerUserId: z.string().trim().min(1).max(120).optional(),
  sourceEntityType: z.string().trim().max(120).optional(),
  sourceEntityId: z.string().trim().max(160).optional(),
  createWorkOrder: z.boolean().optional(),
  note: z.string().trim().max(500).optional()
});

export const updateEnterpriseIncidentSchema = z.object({
  id: z.string().trim().min(1).max(160),
  status: z.enum(["open", "triaging", "mitigating", "resolved", "postmortem_required"]).optional(),
  severity: z.enum(["sev1", "sev2", "sev3", "sev4"]).optional(),
  ownerUserId: z.string().trim().min(1).max(120).optional(),
  ownerName: z.string().trim().min(1).max(120).optional(),
  runbookStepId: z.string().trim().min(1).max(160).optional(),
  runbookStepStatus: z.enum(["pending", "in_progress", "completed", "blocked"]).optional(),
  evidence: z.string().trim().max(800).optional(),
  note: z.string().trim().max(500).optional()
});

export const reviewLaunchWorkOrderSlaSchema = z.object({
  dueSoonHours: z.number().int().min(1).max(168).optional(),
  escalateOverdueHours: z.number().int().min(1).max(720).optional(),
  note: z.string().trim().max(500).optional()
});

export const runLaunchSlaMonitorSchema = z.object({
  trigger: z.enum(["manual", "scheduled"]).optional(),
  note: z.string().trim().max(500).optional()
});

export const createRiskRemediationPlanSchema = z.object({
  riskIds: z.array(z.string().trim().min(1).max(200)).max(12).optional(),
  includeWatchItems: z.boolean().optional(),
  notifyOwners: z.boolean().optional(),
  note: z.string().trim().max(500).optional()
});

export const updateCustomerSuccessMilestoneSchema = z.object({
  status: z.enum(["not_started", "in_progress", "completed", "blocked"]),
  note: z.string().trim().max(500).optional()
});

export const publishTemplateSchema = z.object({
  approvalId: z.string().trim().min(1),
  title: z.string().trim().min(1).max(120),
  gradeBand: z.string().trim().min(1).max(60),
  visibility: z.enum(["private", "school", "district"]),
  organizationUnitId: z.string().trim().min(1).optional()
});

export const useTemplateSchema = z.object({
  useContext: z.enum(["preview", "resource_creation", "assignment", "export"]).default("preview")
});

export const templateAssignmentSchema = z.object({
  classroomId: z.string().trim().min(1),
  dueAt: z.string().datetime(),
  title: z.string().trim().min(1).max(120).optional(),
  attachRubric: z.boolean().default(true),
  publishImmediately: z.boolean().optional(),
  syncToLms: z.boolean().optional(),
  lmsIntegrationId: z.string().trim().min(1).optional()
});

export const createTemplateVersionSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  governanceNote: z.string().trim().max(500).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  reviewDueAt: z.string().datetime().optional(),
  changeSummary: z.string().trim().min(1).max(500)
});

export const rollbackTemplateVersionSchema = z.object({
  versionId: z.string().trim().min(1),
  rollbackNote: z.string().trim().max(500).optional()
});

export const updateTemplateGovernanceSchema = z.object({
  visibility: z.enum(["private", "school", "district"]).optional(),
  lifecycleStatus: z.enum(["published", "needs_review", "archived"]).optional(),
  governanceStatus: z.enum(["school_safe", "needs_review", "blocked"]).optional(),
  organizationUnitId: z.string().trim().min(1).optional(),
  governanceNote: z.string().trim().max(500).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  reviewDueAt: z.string().datetime().optional()
});

export const syncAssignmentLmsSchema = z.object({
  integrationId: z.string().trim().min(1)
});

export const hardenLmsReadinessSchema = z.object({
  integrationId: z.string().trim().min(1).optional(),
  syncDeliveredAssignments: z.boolean().optional(),
  retryFailedRuns: z.boolean().optional(),
  completeChecklist: z.boolean().optional(),
  note: z.string().trim().max(500).optional()
});

export const updateAssignmentDeliverySchema = z.object({
  action: z.enum(["publish", "close", "remind"]),
  note: z.string().trim().max(500).optional()
});
