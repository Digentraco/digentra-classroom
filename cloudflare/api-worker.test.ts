import { afterEach, describe, expect, it, vi } from "vitest";
import type { QueryResultRow } from "pg";
import { createHash, createHmac } from "crypto";
import apiWorker, {
  createApiWorkerApp,
  createApiWorkerEntrypoint,
  type AiOutboxDispatchQueueMessage,
  type ApiWorkerBindings,
  type PostgresClientLike
} from "./api-worker";
import { legacyIdToUuid } from "../server/db/legacyIds";

const env = {
  ALLOWED_ORIGINS: "https://app.digentra.example,https://admin.digentra.example",
  API_WORKER_ALLOWED_HOSTS: "api.digentra.example",
  API_WORKER_DEPLOYMENT_ID: "api-worker-preview-sha",
  API_WORKER_FRAME_ANCESTORS: "'none'",
  API_WORKER_HSTS_MAX_AGE: "63072000",
  API_WORKER_RELEASE_CHANNEL: "production",
  API_WORKER_SECURITY_POLICY_ID: "digentra-cloudflare-enterprise-security-2026-06-19",
  APP_ENV: "production",
  DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "true",
  ENABLE_WORKER_AUDIT_LOG_READ_MODEL: "false",
  ENABLE_WORKER_AUDIT_LOG_INTEGRITY_READ_MODEL: "false",
  ENABLE_WORKER_ACCESSIBILITY_READ_MODEL: "false",
  ENABLE_WORKER_ANALYTICS_READ_MODEL: "false",
  ENABLE_WORKER_AI_BUDGET_READ_MODEL: "false",
  ENABLE_WORKER_AI_EVALUATION_REGRESSIONS_READ_MODEL: "false",
  ENABLE_WORKER_AI_FAL_WEBHOOK_WRITE_MODEL: "false",
  ENABLE_WORKER_AI_JOB_SUBMISSION_WRITE_MODEL: "false",
  ENABLE_WORKER_AI_JOBS_READ_MODEL: "false",
  ENABLE_WORKER_AI_MEDIA_ASSET_ACCESS_READ_MODEL: "false",
  ENABLE_WORKER_AI_MEDIA_ASSET_LIFECYCLE_WRITE_MODEL: "false",
  ENABLE_WORKER_AI_MEDIA_ASSETS_READ_MODEL: "false",
  ENABLE_WORKER_AI_MODEL_CONFIGS_ROLLBACK_WRITE_MODEL: "false",
  ENABLE_WORKER_AI_MODEL_CONFIGS_WRITE_MODEL: "false",
  ENABLE_WORKER_AI_MODEL_CONFIGS_READ_MODEL: "false",
  ENABLE_WORKER_AI_OPERATIONS_EVIDENCE_READ_MODEL: "false",
  ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE: "false",
  ENABLE_WORKER_AI_OUTBOX_CLAIM_WRITE_MODEL: "false",
  ENABLE_WORKER_AI_OUTBOX_DISPATCH_QUEUE_CONSUMER: "false",
  ENABLE_WORKER_AI_OUTBOX_DISPATCH_WRITE_MODEL: "false",
  ENABLE_WORKER_AI_OUTBOX_DISPATCH_RESULT_WRITE_MODEL: "false",
  ENABLE_WORKER_AI_OUTBOX_EVENTS_READ_MODEL: "false",
  ENABLE_WORKER_AI_OUTBOX_RETRY_WRITE_MODEL: "false",
  ENABLE_WORKER_AI_POLICY_DECISIONS_READ_MODEL: "false",
  ENABLE_WORKER_AI_PROVIDER_DISPATCH_EXECUTION: "false",
  ENABLE_WORKER_AI_PROVIDER_CREDENTIALS_READ_MODEL: "false",
  ENABLE_WORKER_AI_PROVIDER_CREDENTIALS_WRITE_MODEL: "false",
  ENABLE_WORKER_AI_PROVIDER_OBSERVABILITY_READ_MODEL: "false",
  ENABLE_WORKER_AI_SAFETY_EVALUATIONS_READ_MODEL: "false",
  ENABLE_WORKER_CONTINUITY_READ_MODEL: "false",
  ENABLE_WORKER_GENERATED_RESOURCES_READ_MODEL: "false",
  ENABLE_WORKER_INCIDENT_QUEUE_READ_MODEL: "false",
  ENABLE_WORKER_IMPLEMENTATION_READINESS_READ_MODEL: "false",
  ENABLE_WORKER_IMPLEMENTATION_CHECKLIST_WRITE_MODEL: "false",
  ENABLE_WORKER_DATA_SUBJECT_REQUEST_STATUS_WRITE_MODEL: "false",
  ENABLE_WORKER_DISTRICT_LAUNCH_CONSOLE_READ_MODEL: "false",
  ENABLE_WORKER_LAUNCH_EVIDENCE_READ_MODEL: "false",
  ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL: "false",
  ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL: "false",
  ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL: "false",
  ENABLE_WORKER_CURRICULUM_COVERAGE_READ_MODEL: "false",
  ENABLE_WORKER_PROGRESS_ANALYTICS_READ_MODEL: "false",
  ENABLE_WORKER_PROCUREMENT_READINESS_READ_MODEL: "false",
  ENABLE_WORKER_RISK_REGISTER_READ_MODEL: "false",
  ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL: "false",
  ENABLE_WORKER_RENEWAL_EVIDENCE_READ_MODEL: "false",
  ENABLE_WORKER_ROSTER_IMPORT_ISSUE_STATUS_WRITE_MODEL: "false",
  ENABLE_WORKER_ADMIN_NOTIFICATION_STATUS_WRITE_MODEL: "false",
  ENABLE_WORKER_APPROVAL_SUBMISSION_WRITE_MODEL: "false",
  ENABLE_WORKER_SESSION_POLICY_EXCEPTION_APPROVAL_WRITE_MODEL: "false",
  ENABLE_WORKER_SESSION_POLICY_EXCEPTION_STATUS_WRITE_MODEL: "false",
  ENABLE_WORKER_SESSION_REVOKE_WRITE_MODEL: "false",
  ENABLE_WORKER_SNAPSHOT_READ_MODEL: "false",
  ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL: "false",
  ENABLE_WORKER_IDP_DIRECTORY_READINESS_READ_MODEL: "false",
  ENABLE_WORKER_SSO_READINESS_READ_MODEL: "false",
  ENABLE_WORKER_STUDENT_ASSIGNMENTS_READ_MODEL: "false",
  ENABLE_WORKER_SUPPORT_SLA_READ_MODEL: "false",
  ENABLE_WORKER_TEMPLATE_LINEAGE_READ_MODEL: "false",
  ENABLE_WORKER_TRUST_EVIDENCE_READ_MODEL: "false",
  ENABLE_WORKER_USAGE_REPORT_READ_MODEL: "false",
  ENTERPRISE_METRICS_ACCESS_TOKEN: "metrics_token_12345678901234567890",
  ENTERPRISE_SESSION_TOKEN_AUDIENCE: "digentra-classroom-api",
  FAL_WEBHOOK_SECRET: "unit-fal-webhook-secret-2026",
  HYPERDRIVE: {
    connectionString: "postgres://hyperdrive.internal/digentra_classroom"
  },
  REQUIRE_HYPERDRIVE: "true",
  WORKER_AI_OUTBOX_DISPATCH_QUEUE_RETRY_DELAY_SECONDS: "300"
} satisfies ApiWorkerBindings;

type RecordedQuery = {
  text: string;
  values?: readonly unknown[];
};

type WorkerSessionProofFixture = {
  expiresAt: string;
  hash: string;
  payload: {
    audience: string;
    createdAt: string;
    expiresAt: string;
    sessionId: string;
    tenantId: string;
    tokenId: string;
    userId: string;
    version: 1;
  };
  token: string;
};

function base64UrlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function canonicalAiWebhookJsonFixture(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalAiWebhookJsonFixture).join(",")}]`;
  }

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;

    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalAiWebhookJsonFixture(record[key])}`)
      .join(",")}}`;
  }

  return JSON.stringify(value) ?? "null";
}

function falWebhookSignatureFixture(input: {
  payload: Record<string, unknown>;
  secret?: string;
  timestamp: string;
}): string {
  return `sha256=${createHmac("sha256", input.secret ?? "unit-fal-webhook-secret-2026")
    .update(`${input.timestamp}.${canonicalAiWebhookJsonFixture(input.payload)}`, "utf8")
    .digest("hex")}`;
}

function createWorkerSessionProof(
  overrides: Partial<WorkerSessionProofFixture["payload"]> = {}
): WorkerSessionProofFixture {
  const payload = {
    audience: "digentra-classroom-api",
    createdAt: "2026-06-25T09:00:00.000Z",
    expiresAt: "2036-06-25T09:00:00.000Z",
    sessionId: "session_worker_valid",
    tenantId: "tenant_northview",
    tokenId: "a".repeat(43),
    userId: "user_admin",
    version: 1 as const,
    ...overrides
  };
  const token = `dst1.${base64UrlJson(payload)}.${"a".repeat(43)}`;

  return {
    expiresAt: payload.expiresAt,
    hash: `sha256:${createHash("sha256").update(token.trim(), "utf8").digest("hex")}`,
    payload,
    token
  };
}

function sessionAuthorityRow(input: {
  organizationUnitId?: string;
  organizationUnitName?: string;
  proof: WorkerSessionProofFixture;
  roles?: string[];
  status?: string;
  userStatus?: string;
}): QueryResultRow {
  return {
    expires_at: new Date(input.proof.expiresAt),
    external_key: input.proof.payload.sessionId,
    revoked_at: null,
    roles: input.roles ?? ["school_admin"],
    status: input.status ?? "active",
    token_hash: input.proof.hash,
    user_organization_unit_external_key: input.organizationUnitId ?? null,
    user_organization_unit_name: input.organizationUnitName ?? null,
    user_external_key: input.proof.payload.userId,
    user_id: legacyIdToUuid("enterprise_user", input.proof.payload.userId),
    user_name: "Northview Admin",
    user_status: input.userStatus ?? "active"
  };
}

function snapshotTenantCoreRow(overrides: QueryResultRow = {}): QueryResultRow {
  return {
    billing_status: "trialing",
    created_at: new Date("2026-06-01T00:00:00.000Z"),
    external_key: "tenant_northview",
    id: legacyIdToUuid("enterprise_tenant", "tenant_northview"),
    name: "Northview School District",
    plan: "district",
    region: "us",
    settings: {
      branding: {
        displayName: "Northview School District",
        footerNote: "Prepared for Northview classrooms.",
        logoUrl: "https://assets.digentra.example/northview/logo.png",
        primaryColor: "#1d4ed8",
        secondaryColor: "#0f766e"
      },
      contractStartAt: "2026-06-01T00:00:00.000Z",
      exportPolicy: {
        allowTeacherPdfThemeOverride: false,
        defaultPaperSize: "letter",
        defaultPdfTheme: "clean",
        forceSchoolBranding: true,
        includeFooterNote: true,
        includeTeacherReviewNote: true,
        updatedAt: "2026-06-25T09:00:00.000Z",
        watermarkLabel: "Northview District"
      },
      launchOperationsPolicy: {
        autoReviewEnabled: false,
        dueSoonHours: 24,
        escalateOverdueHours: 48,
        notifyOnDueSoon: true,
        notifyOnOverdue: true,
        updatedAt: "2026-06-25T09:00:00.000Z"
      },
      primaryDomain: "northview.edu",
      renewalAt: "2027-06-01T00:00:00.000Z",
      securityPolicy: {
        allowStudentSelfAccess: false,
        allowedEmailDomains: ["northview.edu"],
        dataRetentionDays: 730,
        defaultTemplateVisibility: "school",
        legalHoldEnabled: false,
        requireApprovalBeforeSharing: true,
        updatedAt: "2026-06-25T09:00:00.000Z"
      },
      seatLimit: 120,
      sso: {
        enforcedForStaff: true,
        enforcedForStudents: true,
        provider: "Google Workspace",
        status: "connected"
      },
      studentLimit: 2400
    },
    status: "implementation",
    updated_at: new Date("2026-06-25T09:00:00.000Z"),
    ...overrides
  };
}

function snapshotOrganizationUnitCoreRow(overrides: QueryResultRow = {}): QueryResultRow {
  return {
    created_at: new Date("2026-06-01T00:00:00.000Z"),
    domain: "northview.edu",
    external_key: "org_school_northview_elementary",
    grade_bands: ["Grade 3", "Grade 4", "Grade 5"],
    id: legacyIdToUuid("enterprise_organization_unit", "org_school_northview_elementary"),
    name: "Northview Elementary",
    parent_external_key: "org_district_northview",
    settings: {
      launchOperationsPolicy: {
        rolloutStage: "implementation"
      }
    },
    status: "implementation",
    type: "school",
    updated_at: new Date("2026-06-25T09:00:00.000Z"),
    ...overrides
  };
}

function snapshotRootUserRow(overrides: QueryResultRow = {}): QueryResultRow {
  return {
    created_at: new Date("2026-06-01T00:00:00.000Z"),
    deprovisioned_at: null,
    email: "admin@northview.edu",
    external_key: "user_admin",
    id: legacyIdToUuid("enterprise_user", "user_admin"),
    metadata: {
      mode: "school"
    },
    name: "Northview Admin",
    organization_unit_external_key: "org_school_northview_elementary",
    roles: ["owner", "school_admin"],
    status: "active",
    updated_at: new Date("2026-06-25T09:00:00.000Z"),
    user_type: "staff",
    ...overrides
  };
}

function snapshotTeacherUserRow(overrides: QueryResultRow = {}): QueryResultRow {
  return {
    created_at: new Date("2026-06-01T00:00:00.000Z"),
    deprovisioned_at: null,
    email: "teacher@northview.edu",
    external_key: "teacher_northview_001",
    id: legacyIdToUuid("enterprise_user", "teacher_northview_001"),
    metadata: {
      lastActiveAt: "2026-06-25T08:55:00.000Z",
      resourcesCreated: 18
    },
    name: "Ava Teacher",
    organization_unit_external_key: "org_school_northview_elementary",
    roles: ["teacher"],
    status: "active",
    updated_at: new Date("2026-06-25T08:55:00.000Z"),
    user_type: "staff",
    ...overrides
  };
}

function snapshotStudentUserRow(overrides: QueryResultRow = {}): QueryResultRow {
  return {
    created_at: new Date("2026-06-01T00:00:00.000Z"),
    deprovisioned_at: null,
    email: null,
    external_key: "student_northview_001",
    id: legacyIdToUuid("enterprise_user", "student_northview_001"),
    metadata: {
      activeAssignments: 3,
      classroomId: "classroom_northview_ela_4",
      gradeLevel: "Grade 4"
    },
    name: "Kai Student",
    organization_unit_external_key: "org_school_northview_elementary",
    roles: ["student"],
    status: "active",
    updated_at: new Date("2026-06-25T08:50:00.000Z"),
    user_type: "student",
    ...overrides
  };
}

function snapshotClassroomCoreRow(overrides: QueryResultRow = {}): QueryResultRow {
  return {
    external_key: "classroom_northview_ela_4",
    grade_level: "Grade 4",
    id: legacyIdToUuid("enterprise_classroom", "classroom_northview_ela_4"),
    name: "Grade 4 ELA",
    organization_unit_external_key: "org_school_northview_elementary",
    student_count: 24,
    subject_focus: ["english_language_arts"],
    teacher_external_key: "teacher_northview_001",
    teacher_user_id: legacyIdToUuid("enterprise_user", "teacher_northview_001"),
    ...overrides
  };
}

function snapshotInvitationCoreRow(overrides: QueryResultRow = {}): QueryResultRow {
  return {
    accepted_at: null,
    accepted_by_external_key: null,
    created_at: new Date("2026-06-20T09:00:00.000Z"),
    email: "new.teacher@northview.edu",
    expires_at: new Date("2026-07-04T09:00:00.000Z"),
    external_key: "invitation_teacher_001",
    id: legacyIdToUuid("enterprise_invitation", "invitation_teacher_001"),
    invited_by_external_key: "user_admin",
    invited_by_name: "Northview Admin",
    invited_by_user_id: legacyIdToUuid("enterprise_user", "user_admin"),
    metadata: {},
    name: "New Teacher",
    organization_unit_external_key: "org_school_northview_elementary",
    revoked_at: null,
    roles: ["teacher"],
    status: "pending",
    token_preview: "invite_...c7f2",
    ...overrides
  };
}

function snapshotAccessReviewCoreRow(overrides: QueryResultRow = {}): QueryResultRow {
  return {
    active_sessions: 4,
    completed_at: null,
    completion_note: null,
    created_at: new Date("2026-06-24T09:00:00.000Z"),
    deprovisioned_accounts: 1,
    external_key: "access_review_q2",
    findings: [
      {
        id: "finding_privileged_reviewer",
        issue: "Reviewer role requires quarterly confirmation.",
        recommendedAction: "Confirm reviewer access with the tenant owner.",
        severity: "warning",
        status: "open",
        userId: "reviewer_001",
        userName: "Review Lead",
        userType: "role"
      }
    ],
    id: legacyIdToUuid("enterprise_access_review", "access_review_q2"),
    period_end: new Date("2026-06-30T23:59:59.000Z"),
    period_start: new Date("2026-04-01T00:00:00.000Z"),
    privileged_accounts: 2,
    resolved_finding_count: 0,
    reviewer_external_key: "user_admin",
    reviewer_name: "Northview Admin",
    reviewer_roles: ["owner", "school_admin"],
    reviewer_user_id: legacyIdToUuid("enterprise_user", "user_admin"),
    status: "open",
    total_staff_accounts: 18,
    total_student_accounts: 420,
    ...overrides
  };
}

function snapshotResourceCoreRow(overrides: QueryResultRow = {}): QueryResultRow {
  return {
    content: {
      sections: [
        {
          body: "Read the passage and identify the central idea.",
          heading: "Close Reading"
        }
      ],
      studentInstructions: "Answer each question using evidence from the text.",
      teacherNote: "Use this for small-group instruction."
    },
    created_at: new Date("2026-06-21T10:00:00.000Z"),
    external_key: "resource_ela_central_idea",
    governance: {
      checkedAt: "2026-06-21T10:00:30.000Z",
      copyrightNotice: "Teacher-created classroom use only.",
      evaluationId: "eval_resource_ela_central_idea",
      flags: [],
      modelProvider: "google",
      promptPolicyVersion: "digentra-resource-policy-2026-06",
      provenance: {
        inputFingerprint: "resource-fixture-fingerprint",
        promptPolicyVersion: "digentra-resource-policy-2026-06",
        source: "structured_prompt"
      },
      riskLevel: "low",
      safetyNotice: "Reviewed for classroom suitability.",
      status: "cleared",
      teacherReviewRequired: false
    },
    grade_level: "Grade 4",
    id: legacyIdToUuid("enterprise_resource", "resource_ela_central_idea"),
    input: {
      colorMode: "black_white",
      detailLevel: "standard",
      difficulty: "medium",
      includeAnswerKey: true,
      questionCount: 6,
      topic: "Central idea",
      visualStyle: "clean"
    },
    resource_type: "worksheet",
    subject: "english_language_arts",
    title: "Central Idea Practice",
    updated_at: new Date("2026-06-21T10:05:00.000Z"),
    ...overrides
  };
}

function generatedResourceFixture(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    answerKey: [
      {
        answer: "The central idea is supported by repeated details.",
        explanation: "Students cite evidence from the passage.",
        number: 1
      }
    ],
    createdAt: "2026-06-21T10:00:00.000Z",
    governance: {
      checkedAt: "2026-06-21T10:00:30.000Z",
      copyrightNotice: "Teacher-created classroom use only.",
      evaluationId: "eval_resource_ela_central_idea",
      flags: [],
      modelProvider: "google",
      provenance: {
        inputFingerprint: "resource-fixture-fingerprint",
        promptPolicyVersion: "digentra-resource-policy-2026-06",
        source: "structured_prompt"
      },
      riskLevel: "low",
      safetyNotice: "Reviewed for classroom suitability.",
      status: "cleared",
      teacherReviewRequired: false
    },
    gradeLevel: "Grade 4",
    id: "resource_ela_central_idea",
    input: {
      colorMode: "black_white",
      detailLevel: "standard",
      difficulty: "medium",
      gradeLevel: "Grade 4",
      includeAnswerKey: true,
      questionCount: 6,
      resourceType: "worksheet",
      subject: "english_language_arts",
      topic: "Central idea",
      visualStyle: "clean"
    },
    questions: [
      {
        answer: "Central idea",
        number: 1,
        question: "What is the central idea of the passage?",
        type: "short_answer"
      }
    ],
    resourceType: "worksheet",
    sections: [
      {
        body: "Read the passage and identify the central idea.",
        heading: "Close Reading",
        items: ["Underline two supporting details."]
      }
    ],
    studentInstructions: "Answer each question using evidence from the text.",
    subject: "english_language_arts",
    teacherNote: "Use this for small-group instruction.",
    title: "Central Idea Practice",
    vocabulary: [
      {
        definition: "The most important point in a text.",
        term: "central idea"
      }
    ],
    ...overrides
  };
}

function snapshotTemplateCoreRow(overrides: QueryResultRow = {}): QueryResultRow {
  const resource = {
    createdAt: "2026-06-21T10:00:00.000Z",
    gradeLevel: "Grade 4",
    id: "resource_ela_central_idea",
    input: {
      colorMode: "black_white",
      detailLevel: "standard",
      difficulty: "medium",
      gradeLevel: "Grade 4",
      includeAnswerKey: true,
      questionCount: 6,
      resourceType: "worksheet",
      subject: "english_language_arts",
      topic: "Central idea",
      visualStyle: "clean"
    },
    resourceType: "worksheet",
    sections: [],
    subject: "english_language_arts",
    title: "Central Idea Practice"
  };

  return {
    created_at: new Date("2026-06-22T10:00:00.000Z"),
    current_version: 2,
    external_key: "template_ela_central_idea",
    governance: {
      governanceStatus: "school_safe",
      sourceApprovalId: "approval_template_ela",
      tags: ["ela", "grade-4"]
    },
    id: legacyIdToUuid("enterprise_resource_template", "template_ela_central_idea"),
    lifecycle_status: "published",
    name: "Central Idea Template",
    owner_external_key: "user_admin",
    owner_name: "Northview Admin",
    template: {
      gradeBand: "Grade 4",
      resource,
      resourceType: "worksheet",
      subject: "english_language_arts",
      usageCount: 3
    },
    updated_at: new Date("2026-06-22T10:05:00.000Z"),
    visibility: "school",
    ...overrides
  };
}

function snapshotAssignmentCoreRow(overrides: QueryResultRow = {}): QueryResultRow {
  return {
    created_at: new Date("2026-06-23T10:00:00.000Z"),
    created_by_external_key: "teacher_northview_001",
    created_by_name: "Ava Teacher",
    delivery_status: "ready",
    due_at: new Date("2026-07-01T15:00:00.000Z"),
    external_key: "assignment_ela_central_idea",
    has_created_by_reference: true,
    has_organization_unit_reference: true,
    id: legacyIdToUuid("enterprise_assignment", "assignment_ela_central_idea"),
    organization_unit_external_key: "org_school_northview_elementary",
    resource_external_key: "resource_ela_central_idea",
    resource_id: legacyIdToUuid("enterprise_resource", "resource_ela_central_idea"),
    settings: {
      approvalId: "approval_template_ela",
      approvalStatus: "approved",
      classroomId: "classroom_northview_ela_4",
      deliveryReadiness: {
        approvalReady: true,
        blockers: [],
        dueDateReady: true,
        lmsReady: true,
        recommendedActions: [],
        resourceReady: true,
        status: "ready",
        studentVisible: true,
        warnings: []
      },
      lms: {
        externalUrl: "https://classroom.google.com/c/assignment_ela_central_idea",
        integrationId: "integration_google_classroom",
        name: "Google Classroom",
        status: "synced",
        syncedAt: "2026-06-23T10:05:00.000Z"
      },
      policyDecisionId: "policy_decision_assignment_ela",
      sourceTemplateId: "template_ela_central_idea",
      sourceTemplateTitle: "Central Idea Template",
      sourceTemplateVersion: 2,
      sourceTemplateVersionId: "template_ela_central_idea_v2",
      standardIds: ["std_ela_4_reading_01"],
      studentCompletionRate: 0.25,
      studentVisible: true,
      submittedCount: 6,
      reviewedCount: 2
    },
    status: "assigned",
    title: "Central Idea Assignment",
    updated_at: new Date("2026-06-23T10:05:00.000Z"),
    ...overrides
  };
}

function snapshotStudentSubmissionCoreRow(overrides: QueryResultRow = {}): QueryResultRow {
  return {
    assignment_external_key: "assignment_ela_central_idea",
    assignment_settings: {
      classroomId: "classroom_northview_ela_4"
    },
    created_at: new Date("2026-06-24T10:00:00.000Z"),
    external_key: "submission_ela_central_idea_kai",
    feedback: {
      feedback: "Strong text evidence. Tighten the final explanation.",
      masteryBand: "secure",
      maxScore: 10,
      rubricScores: [
        {
          criterionId: "crit_central_idea",
          feedback: "Clear central idea with relevant evidence.",
          label: "Central idea",
          maxScore: 4,
          score: 4,
          standardIds: ["std_ela_4_reading_01"]
        }
      ],
      score: 8
    },
    has_reviewer_reference: true,
    id: legacyIdToUuid("enterprise_student_submission", "submission_ela_central_idea_kai"),
    response: {
      responseText: "The central idea is that readers should use details as evidence."
    },
    reviewed_at: new Date("2026-06-24T11:00:00.000Z"),
    reviewed_by_external_key: "teacher_northview_001",
    reviewed_by_name: "Ava Teacher",
    status: "returned",
    student_external_key: "student_northview_001",
    student_name: "Kai Student",
    submitted_at: new Date("2026-06-24T10:30:00.000Z"),
    updated_at: new Date("2026-06-24T11:00:00.000Z"),
    ...overrides
  };
}

function snapshotApprovalOperationalRow(input: {
  externalKey?: string;
  integrityVersion?: string | null;
  payload?: Record<string, unknown>;
  payloadSha256?: string | null;
  recordType?: string | null;
  status?: string;
  tamperDigest?: boolean;
  title?: string;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "approval_template_ela";
  const payload = input.payload ?? {
    id: externalKey,
    organizationUnitId: "org_school_northview_elementary",
    organizationUnitName: "Northview Elementary",
    requestType: "resource",
    requesterId: "teacher_northview_001",
    requesterName: "Ava Teacher",
    resourceType: "worksheet",
    riskFlags: ["Template lineage approval"],
    status: "approved",
    subject: "english_language_arts",
    submittedAt: "2026-06-22T09:00:00.000Z",
    tenantId: "tenant_northview",
    title: "Central Idea Template"
  };

  return {
    external_key: externalKey,
    payload,
    payload_integrity_version: input.integrityVersion ?? "canonical-json-sha256-v1",
    payload_sha256: input.payloadSha256 === undefined
      ? input.tamperDigest
        ? "0".repeat(64)
        : operationalRecordPayloadDigest(payload)
      : input.payloadSha256,
    record_type: input.recordType ?? "approval_request",
    status: input.status ?? String(payload.status ?? "pending"),
    title: input.title ?? String(payload.title ?? externalKey),
    updated_at: new Date("2026-06-25T09:00:00.000Z")
  };
}

function snapshotRolePermissionOperationalRow(input: {
  description?: string;
  externalKey?: string;
  label?: string;
  locked?: boolean;
  permissions?: string[];
  role: string;
  tamperDigest?: boolean;
}): QueryResultRow {
  const externalKey = input.externalKey ?? input.role;
  const payload: Record<string, unknown> = {
    description: input.description ?? `${input.role} permissions`,
    label: input.label ?? input.role.replace(/_/g, " "),
    permissions: input.permissions ?? ["enterprise.read"],
    role: input.role
  };

  if (input.locked !== undefined) {
    payload.locked = input.locked;
  }

  return {
    external_key: externalKey,
    payload,
    payload_integrity_version: "canonical-json-sha256-v1",
    payload_sha256: input.tamperDigest ? "0".repeat(64) : operationalRecordPayloadDigest(payload),
    record_type: "role_permission"
  };
}

function snapshotRolePermissionOperationalRows(
  overrides: QueryResultRow[] = []
): QueryResultRow[] {
  return [
    snapshotRolePermissionOperationalRow({
      description: "Tenant owner permissions",
      label: "Owner",
      locked: true,
      permissions: ["enterprise.read", "security.manage", "audit.read"],
      role: "owner"
    }),
    snapshotRolePermissionOperationalRow({
      description: "School admin permissions",
      label: "School Admin",
      permissions: ["enterprise.read", "workspace.manage", "analytics.read"],
      role: "school_admin"
    }),
    snapshotRolePermissionOperationalRow({
      description: "Curriculum lead permissions",
      label: "Curriculum Lead",
      permissions: ["enterprise.read", "template.publish", "curriculum.manage"],
      role: "curriculum_lead"
    }),
    snapshotRolePermissionOperationalRow({
      description: "Teacher permissions",
      label: "Teacher",
      permissions: ["enterprise.read", "resource.generate", "assignment.create"],
      role: "teacher"
    }),
    snapshotRolePermissionOperationalRow({
      description: "Student permissions",
      label: "Student",
      permissions: ["student.access"],
      role: "student"
    }),
    snapshotRolePermissionOperationalRow({
      description: "Reviewer permissions",
      label: "Reviewer",
      permissions: ["enterprise.read", "approval.review", "assignment.review"],
      role: "reviewer"
    }),
    ...overrides
  ];
}

function snapshotIntegrationCoreRow(overrides: QueryResultRow = {}): QueryResultRow {
  return {
    config: {
      description: "Connected district Google Classroom roster and assignment sync.",
      name: "Google Classroom",
      status: "connected"
    },
    created_at: new Date("2026-06-20T08:00:00.000Z"),
    external_key: "integration_google_classroom",
    id: legacyIdToUuid("enterprise_integration", "integration_google_classroom"),
    provider_key: "google_classroom",
    status: "connected",
    updated_at: new Date("2026-06-25T08:00:00.000Z"),
    ...overrides
  };
}

function snapshotAiSafetyEvaluationCoreRow(overrides: QueryResultRow = {}): QueryResultRow {
  return {
    completed_at: new Date("2026-06-21T10:00:30.000Z"),
    created_at: new Date("2026-06-21T10:00:00.000Z"),
    external_key: "eval_resource_ela_central_idea",
    id: legacyIdToUuid("enterprise_ai_generation_job", "eval_resource_ela_central_idea"),
    input: {
      sourceTopic: "Central idea"
    },
    output: {
      flags: [],
      gradeLevel: "Grade 4",
      inputFingerprint: "resource-fixture-fingerprint",
      promptPolicyVersion: "digentra-resource-policy-2026-06",
      resourceId: "resource_ela_central_idea",
      resourceTitle: "Central Idea Practice",
      resourceType: "worksheet",
      riskLevel: "low",
      sourceTopic: "Central idea",
      status: "cleared",
      subject: "english_language_arts",
      teacherReviewRequired: false
    },
    prompt_hash: "resource-fixture-fingerprint",
    provider_key: "google",
    requested_by_external_key: "teacher_northview_001",
    requested_by_name: "Ava Teacher",
    requested_by_user_id: legacyIdToUuid("enterprise_user", "teacher_northview_001"),
    ...overrides
  };
}

function snapshotPolicyDecisionCoreRow(overrides: QueryResultRow = {}): QueryResultRow {
  return {
    action: "resource.generate",
    actor_external_key: "teacher_northview_001",
    actor_name: "Ava Teacher",
    actor_user_id: legacyIdToUuid("enterprise_user", "teacher_northview_001"),
    context: {
      allowed: false,
      entityId: "resource_ela_central_idea",
      entityType: "resource",
      requestId: "request_policy_resource_001",
      requiresApproval: true,
      ruleIds: ["policy_rule_resource_review"]
    },
    created_at: new Date("2026-06-21T10:00:45.000Z"),
    effect: "require_approval",
    external_key: "policy_decision_resource_ela",
    id: legacyIdToUuid("enterprise_policy_decision", "policy_decision_resource_ela"),
    reasons: ["Generated resource requires curriculum lead review."],
    ...overrides
  };
}

function snapshotPolicyViolationOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "policy_violation_resource_ela";
  const payload = input.payload ?? {
    action: "resource.generate",
    actorId: "teacher_northview_001",
    actorName: "Ava Teacher",
    createdAt: "2026-06-21T10:00:45.000Z",
    decisionId: "policy_decision_resource_ela",
    entityId: "resource_ela_central_idea",
    entityType: "resource",
    id: externalKey,
    reasons: ["Generated resource requires curriculum lead review."],
    severity: "warning",
    status: "open",
    tenantId: "tenant_northview"
  };

  return {
    external_key: externalKey,
    payload,
    payload_integrity_version: "canonical-json-sha256-v1",
    payload_sha256: input.tamperDigest ? "0".repeat(64) : operationalRecordPayloadDigest(payload),
    record_type: "policy_violation",
    severity: payload.severity ?? "warning",
    status: payload.status ?? "open",
    title: "Generated resource requires review",
    updated_at: new Date("2026-06-25T09:00:00.000Z")
  };
}

function snapshotCompliancePolicyOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "policy_resource_generation_review";
  const payload = input.payload ?? {
    action: "resource.generate",
    approvalStatus: "approved",
    approvedAt: "2026-06-20T09:00:00.000Z",
    approvedByName: "Northview Admin",
    changeSummary: "Require curriculum review for generated resources.",
    description: "Generated classroom resources require curriculum lead review.",
    effect: "require_approval",
    effectiveAt: "2026-06-20T09:00:00.000Z",
    id: externalKey,
    name: "Generated Resource Review",
    organizationUnitIds: ["org_school_northview_elementary"],
    previousVersion: 1,
    severity: "warning",
    status: "enabled",
    tenantId: "tenant_northview",
    updatedAt: "2026-06-21T09:00:00.000Z",
    version: 2,
    versionHistory: [
      {
        approvalStatus: "approved",
        approvedAt: "2026-06-01T09:00:00.000Z",
        approvedByName: "Northview Admin",
        changeSummary: "Initial policy rule.",
        createdAt: "2026-06-01T09:00:00.000Z",
        effect: "require_approval",
        effectiveAt: "2026-06-01T09:00:00.000Z",
        organizationUnitIds: ["org_school_northview_elementary"],
        severity: "warning",
        status: "enabled",
        version: 1
      }
    ]
  };

  return {
    external_key: externalKey,
    payload,
    payload_integrity_version: "canonical-json-sha256-v1",
    payload_sha256: input.tamperDigest ? "0".repeat(64) : operationalRecordPayloadDigest(payload),
    record_type: "compliance_policy"
  };
}

function snapshotSessionRow(
  proof: WorkerSessionProofFixture,
  overrides: QueryResultRow = {}
): QueryResultRow {
  return {
    created_at: new Date("2026-06-25T09:00:00.000Z"),
    device_name: "Managed MacBook",
    expires_at: new Date(proof.expiresAt),
    external_key: proof.payload.sessionId,
    id: legacyIdToUuid("enterprise_session", proof.payload.sessionId),
    ip_address: "203.0.113.10",
    last_seen_at: new Date("2026-06-25T09:10:00.000Z"),
    metadata: {
      deviceTrustAttestedAt: "2026-06-25T09:00:30.000Z",
      deviceTrustLevel: "managed"
    },
    revoked_at: null,
    roles: ["school_admin"],
    status: "active",
    token_hash: proof.hash,
    user_email: "admin@northview.edu",
    user_external_key: proof.payload.userId,
    user_id: legacyIdToUuid("enterprise_user", proof.payload.userId),
    user_name: "Northview Admin",
    ...overrides
  };
}

function serviceHealthPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL: "true",
    ...overrides
  };
}

function auditLogIntegrityPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AUDIT_LOG_INTEGRITY_READ_MODEL: "true",
    ...overrides
  };
}

function auditLogPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AUDIT_LOG_READ_MODEL: "true",
    ...overrides
  };
}

function continuityPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_CONTINUITY_READ_MODEL: "true",
    ...overrides
  };
}

function supportSlaPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_SUPPORT_SLA_READ_MODEL: "true",
    ...overrides
  };
}

function accessibilityPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_ACCESSIBILITY_READ_MODEL: "true",
    ...overrides
  };
}

function analyticsPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_ANALYTICS_READ_MODEL: "true",
    ...overrides
  };
}

function usageReportPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_USAGE_REPORT_READ_MODEL: "true",
    ...overrides
  };
}

function generatedResourcesPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_GENERATED_RESOURCES_READ_MODEL: "true",
    ...overrides
  };
}

function templateLineagePreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_TEMPLATE_LINEAGE_READ_MODEL: "true",
    ...overrides
  };
}

function studentAssignmentsPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_STUDENT_ASSIGNMENTS_READ_MODEL: "true",
    ...overrides
  };
}

function progressAnalyticsPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_PROGRESS_ANALYTICS_READ_MODEL: "true",
    ...overrides
  };
}

function curriculumCoveragePreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_CURRICULUM_COVERAGE_READ_MODEL: "true",
    ...overrides
  };
}

function aiBudgetPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_BUDGET_READ_MODEL: "true",
    ...overrides
  };
}

function aiEvaluationRegressionsPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_EVALUATION_REGRESSIONS_READ_MODEL: "true",
    ...overrides
  };
}

function aiModelConfigsPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_MODEL_CONFIGS_READ_MODEL: "true",
    ...overrides
  };
}

function aiModelConfigsWritePreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...aiModelConfigsPreviewEnv(),
    ENABLE_WORKER_AI_MODEL_CONFIGS_WRITE_MODEL: "true",
    ...overrides
  };
}

function aiModelConfigPolicyRollbackPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_MODEL_CONFIGS_ROLLBACK_WRITE_MODEL: "true",
    ...overrides
  };
}

function aiPolicyDecisionsPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_POLICY_DECISIONS_READ_MODEL: "true",
    ...overrides
  };
}

function aiProviderCredentialsPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_PROVIDER_CREDENTIALS_READ_MODEL: "true",
    ...overrides
  };
}

function aiProviderCredentialsWritePreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_PROVIDER_CREDENTIALS_WRITE_MODEL: "true",
    ...overrides
  };
}

function aiSafetyEvaluationsPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_SAFETY_EVALUATIONS_READ_MODEL: "true",
    ...overrides
  };
}

function legalPrivacyPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_LEGAL_PRIVACY_READ_MODEL: "true",
    ...overrides
  };
}

function lmsSyncQueuePreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_LMS_SYNC_QUEUE_READ_MODEL: "true",
    ...overrides
  };
}

function procurementReadinessPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_PROCUREMENT_READINESS_READ_MODEL: "true",
    ...overrides
  };
}

function riskRegisterPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_RISK_REGISTER_READ_MODEL: "true",
    ...overrides
  };
}

function implementationReadinessPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_IMPLEMENTATION_READINESS_READ_MODEL: "true",
    ...overrides
  };
}

function implementationChecklistWritePreviewEnv(
  overrides: Partial<ApiWorkerBindings> & {
    ENABLE_WORKER_IMPLEMENTATION_CHECKLIST_WRITE_MODEL?: string;
  } = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_IMPLEMENTATION_CHECKLIST_WRITE_MODEL: "true",
    ...overrides
  } as ApiWorkerBindings;
}

function dataSubjectRequestStatusPreviewEnv(
  overrides: Partial<ApiWorkerBindings> & {
    ENABLE_WORKER_DATA_SUBJECT_REQUEST_STATUS_WRITE_MODEL?: string;
  } = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_DATA_SUBJECT_REQUEST_STATUS_WRITE_MODEL: "true",
    ...overrides
  } as ApiWorkerBindings;
}

function policyViolationStatusPreviewEnv(
  overrides: Partial<ApiWorkerBindings> & {
    ENABLE_WORKER_POLICY_VIOLATION_STATUS_WRITE_MODEL?: string;
  } = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_POLICY_VIOLATION_STATUS_WRITE_MODEL: "true",
    ...overrides
  } as ApiWorkerBindings;
}

function launchEvidencePreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_LAUNCH_EVIDENCE_READ_MODEL: "true",
    ...overrides
  };
}

function districtLaunchConsolePreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_DISTRICT_LAUNCH_CONSOLE_READ_MODEL: "true",
    ...overrides
  };
}

function renewalEvidencePreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_RENEWAL_EVIDENCE_READ_MODEL: "true",
    ...overrides
  };
}

function snapshotPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_SNAPSHOT_READ_MODEL: "true",
    ...overrides
  };
}

function trustEvidencePreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_TRUST_EVIDENCE_READ_MODEL: "true",
    ...overrides
  };
}

function ssoReadinessPreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_SSO_READINESS_READ_MODEL: "true",
    ...overrides
  };
}

function idpDirectoryReadinessPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_IDP_DIRECTORY_READINESS_READ_MODEL: "true",
    ...overrides
  };
}

function incidentQueuePreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_INCIDENT_QUEUE_READ_MODEL: "true",
    ...overrides
  };
}

function launchWorkOrderQueuePreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_LAUNCH_WORK_ORDER_QUEUE_READ_MODEL: "true",
    ...overrides
  };
}

function reviewTaskQueuePreviewEnv(overrides: Partial<ApiWorkerBindings> = {}): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_REVIEW_TASK_QUEUE_READ_MODEL: "true",
    ...overrides
  };
}

function aiOperationsEvidencePreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_OPERATIONS_EVIDENCE_READ_MODEL: "true",
    ...overrides
  };
}

function aiOutboxEventsPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_OUTBOX_EVENTS_READ_MODEL: "true",
    ...overrides
  };
}

function aiOutboxClaimPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...aiOutboxEventsPreviewEnv(),
    ENABLE_WORKER_AI_OUTBOX_CLAIM_WRITE_MODEL: "true",
    ...overrides
  };
}

function aiOutboxDispatchPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...aiOutboxEventsPreviewEnv(),
    ENABLE_WORKER_AI_OUTBOX_DISPATCH_WRITE_MODEL: "true",
    ...overrides
  };
}

function aiOutboxDispatchResultPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...aiOutboxEventsPreviewEnv(),
    ENABLE_WORKER_AI_OUTBOX_DISPATCH_RESULT_WRITE_MODEL: "true",
    ...overrides
  };
}

function aiOutboxRetryPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...aiOutboxEventsPreviewEnv(),
    ENABLE_WORKER_AI_OUTBOX_RETRY_WRITE_MODEL: "true",
    ...overrides
  };
}

function aiOutboxDispatchQueuePreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...aiOutboxEventsPreviewEnv(),
    ENABLE_WORKER_AI_OUTBOX_DISPATCH_QUEUE_CONSUMER: "true",
    ENABLE_WORKER_AI_PROVIDER_DISPATCH_EXECUTION: "false",
    WORKER_AI_OUTBOX_DISPATCH_QUEUE_RETRY_DELAY_SECONDS: "180",
    ...overrides
  };
}

function aiJobsPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_JOBS_READ_MODEL: "true",
    ...overrides
  };
}

function aiJobSubmissionPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...aiJobsPreviewEnv(),
    ENABLE_WORKER_AI_JOB_SUBMISSION_WRITE_MODEL: "true",
    ...overrides
  };
}

function aiFalWebhookPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_FAL_WEBHOOK_WRITE_MODEL: "true",
    FAL_WEBHOOK_SECRET: "unit-fal-webhook-secret-2026",
    ...overrides
  };
}

function sessionRevokePreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_SESSION_REVOKE_WRITE_MODEL: "true",
    ...overrides
  };
}

function sessionPolicyExceptionApprovalPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_SESSION_POLICY_EXCEPTION_APPROVAL_WRITE_MODEL: "true",
    ...overrides
  };
}

function sessionPolicyExceptionStatusPreviewEnv(
  overrides: Partial<ApiWorkerBindings> & {
    ENABLE_WORKER_SESSION_POLICY_EXCEPTION_STATUS_WRITE_MODEL?: string;
  } = {}
): ApiWorkerBindings {
  return {
    ...sessionPolicyExceptionApprovalPreviewEnv(),
    ENABLE_WORKER_SESSION_POLICY_EXCEPTION_STATUS_WRITE_MODEL: "true",
    ...overrides
  } as ApiWorkerBindings;
}

function approvalStatusPreviewEnv(
  overrides: Partial<ApiWorkerBindings> & {
    ENABLE_WORKER_APPROVAL_STATUS_WRITE_MODEL?: string;
  } = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_APPROVAL_STATUS_WRITE_MODEL: "true",
    ...overrides
  } as ApiWorkerBindings;
}

function adminNotificationStatusPreviewEnv(
  overrides: Partial<ApiWorkerBindings> & {
    ENABLE_WORKER_ADMIN_NOTIFICATION_STATUS_WRITE_MODEL?: string;
  } = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_ADMIN_NOTIFICATION_STATUS_WRITE_MODEL: "true",
    ...overrides
  } as ApiWorkerBindings;
}

function rosterImportIssueStatusPreviewEnv(
  overrides: Partial<ApiWorkerBindings> & {
    ENABLE_WORKER_ROSTER_IMPORT_ISSUE_STATUS_WRITE_MODEL?: string;
  } = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_ROSTER_IMPORT_ISSUE_STATUS_WRITE_MODEL: "true",
    ...overrides
  } as ApiWorkerBindings;
}

function approvalSubmissionPreviewEnv(
  overrides: Partial<ApiWorkerBindings> & {
    ENABLE_WORKER_APPROVAL_SUBMISSION_WRITE_MODEL?: string;
  } = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_APPROVAL_SUBMISSION_WRITE_MODEL: "true",
    ...overrides
  } as ApiWorkerBindings;
}

function aiMediaAssetsPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_MEDIA_ASSET_ACCESS_READ_MODEL: "true",
    ENABLE_WORKER_AI_MEDIA_ASSET_LIFECYCLE_WRITE_MODEL: "true",
    ENABLE_WORKER_AI_MEDIA_ASSETS_READ_MODEL: "true",
    ...overrides
  };
}

function aiProviderObservabilityPreviewEnv(
  overrides: Partial<ApiWorkerBindings> = {}
): ApiWorkerBindings {
  return {
    ...env,
    APP_ENV: "staging",
    API_WORKER_RELEASE_CHANNEL: "staging",
    ENABLE_WORKER_AI_PROVIDER_OBSERVABILITY_READ_MODEL: "true",
    ...overrides
  };
}

function canonicalOperationalRecordPayload(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalOperationalRecordPayload).join(",")}]`;
  }

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;

    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalOperationalRecordPayload(record[key])}`)
      .join(",")}}`;
  }

  return value === undefined ? "null" : JSON.stringify(value);
}

function operationalRecordPayloadDigest(value: unknown): string {
  return createHash("sha256")
    .update(canonicalOperationalRecordPayload(value), "utf8")
    .digest("hex");
}

function sortedAuditMetadata(
  metadata?: Record<string, string | number | boolean | null>
): Record<string, string | number | boolean | null> | undefined {
  if (!metadata) {
    return undefined;
  }

  return Object.fromEntries(
    Object.entries(metadata).sort(([left], [right]) => left.localeCompare(right))
  );
}

function auditEntryHashFixture(input: {
  action: string;
  actorId: string;
  actorName: string;
  actorRoles: string[];
  createdAt: string;
  entityId?: string;
  entityType: string;
  id: string;
  ipAddress?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
  previousHash: string;
  requestId?: string;
  tenantId: string;
  userAgent?: string;
}): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        id: input.id,
        tenantId: input.tenantId,
        requestId: input.requestId,
        actorId: input.actorId,
        actorName: input.actorName,
        actorRoles: input.actorRoles,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        createdAt: input.createdAt,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        metadata: sortedAuditMetadata(input.metadata),
        previousHash: input.previousHash
      }),
      "utf8"
    )
    .digest("hex");
}

function sealedAuditRow(input: {
  action: string;
  actorExternalKey?: string;
  actorName?: string;
  actorRoles?: string[];
  createdAt: string;
  entityId?: string;
  entityType: string;
  externalKey: string;
  hash?: string;
  ipAddress?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
  previousHash: string;
  requestId?: string;
  tenantExternalKey?: string;
}): QueryResultRow {
  const actorExternalKey = input.actorExternalKey ?? "user_admin";
  const actorName = input.actorName ?? "Admin User";
  const actorRoles = input.actorRoles ?? ["owner"];
  const tenantExternalKey = input.tenantExternalKey ?? "tenant_northview";
  const hash =
    input.hash ??
    auditEntryHashFixture({
      action: input.action,
      actorId: actorExternalKey,
      actorName,
      actorRoles,
      createdAt: input.createdAt,
      entityId: input.entityId,
      entityType: input.entityType,
      id: input.externalKey,
      ipAddress: input.ipAddress,
      metadata: input.metadata,
      previousHash: input.previousHash,
      requestId: input.requestId,
      tenantId: tenantExternalKey
    });

  return {
    action: input.action,
    actor_external_key: actorExternalKey,
    actor_name: actorName,
    actor_roles: actorRoles,
    created_at: new Date(input.createdAt),
    entity_id: input.entityId ?? null,
    entity_type: input.entityType,
    external_key: input.externalKey,
    hash,
    ip_address: input.ipAddress ?? null,
    metadata: input.metadata ?? {},
    previous_hash: input.previousHash,
    request_id: input.requestId ?? null,
    tenant_external_key: tenantExternalKey,
    user_agent: null
  };
}

function sealedAiOperationsEvidenceRow(input: {
  externalKey: string;
  payload: Record<string, unknown>;
  recordType: string;
  tamperDigest?: boolean;
}): QueryResultRow {
  return {
    external_key: input.externalKey,
    payload: input.payload,
    payload_integrity_version: "canonical-json-sha256-v1",
    payload_sha256: input.tamperDigest
      ? "0".repeat(64)
      : operationalRecordPayloadDigest(input.payload),
    record_type: input.recordType
  };
}

function sealedAnalyticsRow(input: {
  payload: Record<string, unknown>;
  tamperDigest?: boolean;
}): QueryResultRow {
  return {
    ...sealedAiOperationsEvidenceRow({
      externalKey: "analytics_snapshot",
      payload: input.payload,
      recordType: "analytics_snapshot",
      tamperDigest: input.tamperDigest
    }),
    updated_at: new Date("2026-06-25T09:00:00.000Z")
  };
}

function snapshotAnalyticsPayload(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    activeStudents: 360,
    activeTeachers: 18,
    approvalQueueCount: 7,
    averageGenerationSeconds: 11.5,
    byResourceType: [
      { count: 90, resourceType: "worksheet" },
      { count: 54, resourceType: "quiz" }
    ],
    pdfExportsThisMonth: 42,
    resourcesGeneratedThisMonth: 144,
    tenantId: "tenant_northview",
    ...overrides
  };
}

function sealedCurriculumStandardRow(input: {
  externalKey: string;
  payload: Record<string, unknown>;
  tamperDigest?: boolean;
}): QueryResultRow {
  return sealedAiOperationsEvidenceRow({
    externalKey: input.externalKey,
    payload: input.payload,
    recordType: "curriculum_standard",
    tamperDigest: input.tamperDigest
  });
}

function snapshotCurriculumStandardOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "std_ela_4_reading_01";
  const payload = input.payload ?? {
    code: "ELA.4.R.1",
    description: "Determine central idea and cite supporting details.",
    gradeBand: "Grade 4",
    id: externalKey,
    strand: "Reading",
    subject: "english_language_arts",
    tenantId: "tenant_northview"
  };

  return sealedCurriculumStandardRow({
    externalKey,
    payload,
    tamperDigest: input.tamperDigest
  });
}

function snapshotLmsSyncRunOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
  title?: string;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "lms_run_assignment_ela_synced";
  const payload = input.payload ?? {
    assignmentId: "assignment_ela_central_idea",
    assignmentTitle: "Central Idea Assignment",
    attempt: 1,
    classroomId: "classroom_northview_ela_4",
    classroomName: "ELA Grade 4",
    completedAt: "2026-06-24T10:10:00.000Z",
    externalUrl: "https://classroom.google.example/coursework/central-idea",
    id: externalKey,
    integrationId: "integration_google_classroom",
    integrationName: "Google Classroom",
    maxAttempts: 3,
    queuedAt: "2026-06-24T10:00:00.000Z",
    startedAt: "2026-06-24T10:05:00.000Z",
    status: "synced",
    tenantId: "tenant_northview",
    triggeredById: "teacher_northview_001",
    triggeredByName: "Ava Teacher"
  };

  return {
    ...sealedAiOperationsEvidenceRow({
      externalKey,
      payload,
      recordType: "lms_sync_run",
      tamperDigest: input.tamperDigest
    }),
    status: input.status ?? payload.status,
    title: input.title ?? payload.assignmentTitle,
    updated_at: new Date("2026-06-24T10:10:00.000Z")
  };
}

function snapshotSsoClaimMappingOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "claim_mapping_staff_domain";
  const payload = input.payload ?? {
    allowStudentAccess: false,
    assignedRoles: ["teacher", "curriculum_lead"],
    createdAt: "2026-06-23T09:00:00.000Z",
    id: externalKey,
    matchType: "email_domain",
    matchValue: "northview.edu",
    organizationUnitId: "org_school_northview_elementary",
    organizationUnitName: "Northview Elementary",
    status: "enabled",
    tenantId: "tenant_northview",
    updatedAt: "2026-06-24T09:00:00.000Z",
    updatedByName: "Northview Admin"
  };

  return {
    ...sealedAiOperationsEvidenceRow({
      externalKey,
      payload,
      recordType: "sso_claim_mapping",
      tamperDigest: input.tamperDigest
    }),
    status: input.status ?? payload.status,
    updated_at: new Date("2026-06-24T09:00:00.000Z")
  };
}

function snapshotIdpDirectorySampleUser(): Record<string, unknown> {
  return {
    claims: {
      department: "Science",
      groups: ["Teachers"]
    },
    email: "ava.teacher@northview.edu",
    externalId: "okta_ava_teacher",
    groups: ["Teachers"],
    name: "Ava Teacher",
    organizationUnitId: "org_school_northview_elementary",
    status: "active"
  };
}

function snapshotIdpDirectorySyncJobOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "idp_job_okta_daily";
  const payload = input.payload ?? {
    adapter: "okta_scim",
    deprovisionMissingUsers: true,
    enabled: true,
    frequency: "daily",
    id: externalKey,
    lastRunAt: "2026-06-24T09:00:00.000Z",
    lastRunStatus: "completed",
    mode: "apply",
    nextRunAt: "2026-06-25T09:00:00.000Z",
    providerName: "Okta SCIM",
    sampleUsers: [snapshotIdpDirectorySampleUser()],
    status: "scheduled",
    tenantId: "tenant_northview",
    updatedAt: "2026-06-24T09:05:00.000Z",
    webhookEnabled: true,
    webhookSecretConfigured: true
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "idp_directory_sync_job",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: "Okta SCIM",
    updatedAt: "2026-06-24T09:05:00.000Z"
  });
}

function snapshotIdpDirectorySyncRunOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "idp_run_okta_completed";
  const payload = input.payload ?? {
    appliedAt: "2026-06-24T09:10:00.000Z",
    createdAt: "2026-06-24T09:00:00.000Z",
    id: externalKey,
    issues: [],
    jobId: "idp_job_okta_daily",
    mode: "apply",
    providerName: "Okta SCIM",
    requestedById: "user_admin",
    requestedByName: "Northview Admin",
    status: "completed",
    summary: {
      errors: 0,
      sessionsToRevoke: 1,
      skipped: 0,
      staffToCreate: 1,
      staffToDeprovision: 0,
      staffToUpdate: 2,
      usersSeen: 3,
      warnings: 0
    },
    tenantId: "tenant_northview",
    trigger: "manual"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "idp_directory_sync_run",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: "Okta SCIM",
    updatedAt: "2026-06-24T09:10:00.000Z"
  });
}

function snapshotIdpDirectoryEventOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "idp_event_okta_queued";
  const users = [snapshotIdpDirectorySampleUser()];
  const payload = input.payload ?? {
    adapter: "okta_scim",
    attempts: 0,
    createdAt: "2026-06-24T09:15:00.000Z",
    deprovisionMissingUsers: true,
    id: externalKey,
    jobId: "idp_job_okta_daily",
    maxAttempts: 3,
    mode: "apply",
    payloadHash: "sha256:idp-event-okta-queued",
    providerName: "Okta SCIM",
    status: "queued",
    tenantId: "tenant_northview",
    trigger: "scheduled",
    updatedAt: "2026-06-24T09:15:00.000Z",
    userCount: users.length,
    users
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "idp_directory_event",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: "Okta SCIM",
    updatedAt: "2026-06-24T09:15:00.000Z"
  });
}

function snapshotIdpDirectoryOperationalRows(): QueryResultRow[] {
  return [
    snapshotIdpDirectorySyncRunOperationalRow(),
    snapshotIdpDirectorySyncJobOperationalRow(),
    snapshotIdpDirectoryEventOperationalRow()
  ];
}

function snapshotRosterImportSummaryPayload(input: {
  errors?: number;
  warnings?: number;
} = {}): Record<string, unknown> {
  return {
    classroomsSkipped: 0,
    classroomsToCreate: 1,
    conflicts: 0,
    errors: input.errors ?? 0,
    studentsSkipped: 0,
    studentsToCreate: 1,
    teachersSkipped: 0,
    teachersToCreate: 1,
    warnings: input.warnings ?? 0
  };
}

function snapshotRosterImportIssuePayload(input: {
  level?: string;
  message?: string;
  rowIndex?: number;
  rowType?: string;
} = {}): Record<string, unknown> {
  return {
    field: "email",
    level: input.level ?? "warning",
    message: input.message ?? "Teacher already exists and will be skipped.",
    rowIndex: input.rowIndex ?? 0,
    rowType: input.rowType ?? "teacher"
  };
}

function snapshotRosterSamplePayload(): Record<string, unknown> {
  return {
    classrooms: [
      {
        gradeLevel: "Grade 6",
        name: "Grade 6 Geography Lab",
        studentCount: 1,
        subjectFocus: ["geography"],
        teacherEmail: "ava.teacher@northview.edu"
      }
    ],
    students: [
      {
        classroomName: "Grade 6 Geography Lab",
        gradeLevel: "Grade 6",
        name: "Iris M."
      }
    ],
    teachers: [
      {
        email: "ava.teacher@northview.edu",
        name: "Ava Teacher",
        organizationUnitId: "org_school_northview_elementary",
        roles: ["teacher"]
      }
    ]
  };
}

function snapshotRosterImportRunOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "roster_import_run_apply_completed";
  const payload = input.payload ?? {
    appliedAt: "2026-06-24T10:05:00.000Z",
    createdAt: "2026-06-24T10:00:00.000Z",
    id: externalKey,
    idempotencyKey: "roster-import-2026-06-24",
    issues: [],
    mode: "apply",
    payloadHash: "sha256:roster-import-20260624",
    requestedById: "user_admin",
    requestedByName: "Northview Admin",
    source: "sis",
    status: "applied",
    summary: snapshotRosterImportSummaryPayload(),
    tenantId: "tenant_northview"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "roster_import_run",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: "Roster import",
    updatedAt: "2026-06-24T10:05:00.000Z"
  });
}

function snapshotRosterSyncJobOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "roster_sync_job_sis_daily";
  const payload = input.payload ?? {
    enabled: true,
    frequency: "daily",
    id: externalKey,
    lastRunAt: "2026-06-24T10:05:00.000Z",
    lastRunStatus: "completed",
    mode: "apply",
    nextRunAt: "2026-06-25T10:00:00.000Z",
    providerName: "Northview SIS",
    samplePayload: snapshotRosterSamplePayload(),
    source: "sis",
    status: "scheduled",
    tenantId: "tenant_northview",
    updatedAt: "2026-06-24T10:05:00.000Z"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "roster_sync_job",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: "Northview SIS",
    updatedAt: "2026-06-24T10:05:00.000Z"
  });
}

function snapshotRosterSyncRunOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "roster_sync_run_sis_completed";
  const payload = input.payload ?? {
    completedAt: "2026-06-24T10:05:00.000Z",
    id: externalKey,
    importRunId: "roster_import_run_apply_completed",
    issueCount: 0,
    jobId: "roster_sync_job_sis_daily",
    mode: "apply",
    providerName: "Northview SIS",
    source: "sis",
    startedAt: "2026-06-24T10:00:00.000Z",
    status: "completed",
    summary: snapshotRosterImportSummaryPayload(),
    tenantId: "tenant_northview"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "roster_sync_run",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: "Northview SIS",
    updatedAt: "2026-06-24T10:05:00.000Z"
  });
}

function snapshotRosterImportIssueOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "roster_import_issue_resolved";
  const payload = input.payload ?? {
    createdAt: "2026-06-24T10:00:00.000Z",
    id: externalKey,
    importRunId: "roster_import_run_apply_completed",
    issue: snapshotRosterImportIssuePayload(),
    resolvedAt: "2026-06-24T10:20:00.000Z",
    resolvedByName: "Northview Admin",
    resolutionNote: "Verified existing teacher mapping.",
    status: "resolved",
    tenantId: "tenant_northview",
    updatedAt: "2026-06-24T10:20:00.000Z"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "roster_import_issue",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: "Roster issue",
    updatedAt: "2026-06-24T10:20:00.000Z"
  });
}

function snapshotRosterOperationalRows(): QueryResultRow[] {
  return [
    snapshotRosterImportRunOperationalRow(),
    snapshotRosterSyncJobOperationalRow(),
    snapshotRosterSyncRunOperationalRow(),
    snapshotRosterImportIssueOperationalRow()
  ];
}

function snapshotServiceHealthOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "svc_core_api";
  const payload = input.payload ?? {
    category: "core_api",
    checkedAt: "2026-06-25T08:00:00.000Z",
    evidence: ["Core API health probe passed.", "No open incident."],
    id: externalKey,
    latencyMs: 118,
    name: "Core API",
    ownerRole: "owner",
    status: "operational",
    tenantId: "tenant_northview",
    uptimePercent: 99.98
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "service_health_check",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: String(payload.name),
    updatedAt: "2026-06-25T08:00:00.000Z"
  });
}

function snapshotContinuityBackupOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "backup_tenant_state_daily";
  const payload = input.payload ?? {
    checksum: "sha256:tenant-state-20260625",
    completedAt: "2026-06-25T08:20:00.000Z",
    encrypted: true,
    evidence: ["Encrypted backup manifest verified.", "Checksum sealed."],
    id: externalKey,
    recordCount: 1200,
    retentionUntil: "2026-09-25T08:20:00.000Z",
    rpoMinutes: 30,
    scope: "tenant_state",
    startedAt: "2026-06-25T08:00:00.000Z",
    status: "completed",
    storageRegion: "nyc3",
    tenantId: "tenant_northview"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "continuity_backup",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: "Tenant State Backup",
    updatedAt: "2026-06-25T08:20:00.000Z"
  });
}

function snapshotRestoreDrillOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "restore_tenant_state_daily";
  const payload = input.payload ?? {
    backupRunId: "backup_tenant_state_daily",
    evidence: ["Restore drill evidence archived.", "Recovered record count matched."],
    id: externalKey,
    recoveredRecords: 1200,
    rtoMinutes: 25,
    status: "passed",
    tenantId: "tenant_northview",
    testedAt: "2026-06-25T09:00:00.000Z",
    testedByName: "Northview Admin",
    validationSummary: "Restore validation passed."
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "restore_drill",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: "Tenant State Restore Drill",
    updatedAt: "2026-06-25T09:00:00.000Z"
  });
}

function snapshotOperationsEvidenceOperationalRows(): QueryResultRow[] {
  return [
    snapshotServiceHealthOperationalRow(),
    snapshotContinuityBackupOperationalRow(),
    snapshotRestoreDrillOperationalRow()
  ];
}

function snapshotLegalDocumentOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "legal_dpa_current";
  const payload = input.payload ?? {
    acceptedAt: "2026-06-20T10:30:00.000Z",
    category: "dpa",
    effectiveAt: "2026-06-20T10:00:00.000Z",
    evidence: ["DPA accepted by tenant owner.", "Version archived for procurement review."],
    expiresAt: "2027-06-20T10:00:00.000Z",
    id: externalKey,
    ownerRole: "owner",
    reviewedAt: "2026-06-20T10:15:00.000Z",
    status: "accepted",
    tenantId: "tenant_northview",
    title: "Data Processing Addendum",
    version: "2026.1"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "legal_document",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: String(payload.title),
    updatedAt: "2026-06-20T10:30:00.000Z"
  });
}

function snapshotSupportCaseOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "support_case_resolved";
  const payload = input.payload ?? {
    category: "training",
    channel: "email",
    createdAt: "2026-06-21T09:00:00.000Z",
    description: "Curriculum lead requested launch enablement follow-up.",
    escalationLevel: 0,
    evidence: ["First response in 30 minutes.", "Enablement checklist linked."],
    firstRespondedAt: "2026-06-21T09:30:00.000Z",
    firstResponseDueAt: "2026-06-21T10:00:00.000Z",
    id: externalKey,
    ownerName: "Northview Success",
    ownerRole: "school_admin",
    priority: "p3",
    requesterName: "Ava Teacher",
    requesterRole: "teacher",
    resolvedAt: "2026-06-21T11:00:00.000Z",
    resolutionDueAt: "2026-06-24T10:00:00.000Z",
    slaStatus: "resolved",
    status: "resolved",
    tenantId: "tenant_northview",
    title: "Teacher onboarding follow-up"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "support_case",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: String(payload.title),
    updatedAt: "2026-06-21T11:00:00.000Z"
  });
}

function snapshotAccessibilityArtifactOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "access_wcag_ui_current";
  const payload = input.payload ?? {
    category: "wcag_ui",
    evidence: ["Primary admin flows passed keyboard and semantic label review."],
    id: externalKey,
    ownerRole: "owner",
    reviewedAt: "2026-06-22T12:00:00.000Z",
    standard: "WCAG 2.2 AA",
    status: "ready",
    tenantId: "tenant_northview",
    title: "WCAG UI Checklist"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "accessibility_artifact",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: String(payload.title),
    updatedAt: "2026-06-22T12:00:00.000Z"
  });
}

function snapshotComplianceEvidenceOperationalRows(): QueryResultRow[] {
  return [
    snapshotLegalDocumentOperationalRow(),
    snapshotSupportCaseOperationalRow(),
    snapshotAccessibilityArtifactOperationalRow()
  ];
}

function snapshotPlanUsageOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "plan_usage_snapshot";
  const payload = input.payload ?? {
    activeTeacherSeats: 18,
    billingStatus: "active",
    invitedTeacherSeats: 2,
    organizationUsage: [
      {
        organizationUnitId: "org_northview_high",
        organizationUnitName: "Northview High",
        studentLimit: 800,
        studentsUsed: 420,
        teacherSeatLimit: 40,
        teacherSeatsUsed: 20
      }
    ],
    plan: "district",
    studentLimit: 1200,
    studentsUsed: 420,
    teacherSeatLimit: 60,
    teacherSeatsUsed: 20,
    tenantId: "tenant_northview",
    updatedAt: "2026-06-25T08:30:00.000Z"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "plan_usage_snapshot",
    status: input.status ?? "active",
    tamperDigest: input.tamperDigest,
    title: "Plan Usage Snapshot",
    updatedAt: "2026-06-25T08:30:00.000Z"
  });
}

function snapshotPlanLimitEventOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "limit_teacher_seats_warning";
  const payload = input.payload ?? {
    createdAt: "2026-06-25T08:40:00.000Z",
    currentValue: 62,
    id: externalKey,
    limitValue: 60,
    message: "Teacher seat usage exceeded the contracted limit.",
    metric: "teacher_seats",
    status: "warning",
    tenantId: "tenant_northview"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "plan_limit_event",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: String(payload.message),
    updatedAt: "2026-06-25T08:40:00.000Z"
  });
}

function snapshotDataExportOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "export_audit_completed";
  const payload = input.payload ?? {
    completedAt: "2026-06-25T09:05:00.000Z",
    createdAt: "2026-06-25T09:00:00.000Z",
    downloadUrl: "https://exports.digentra.example/audit/export_audit_completed.json",
    format: "json",
    id: externalKey,
    recordCount: 128,
    requestedById: "user_001",
    requestedByName: "Northview Admin",
    scope: "audit",
    status: "completed",
    tenantId: "tenant_northview"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "data_export",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: "Audit export",
    updatedAt: "2026-06-25T09:05:00.000Z"
  });
}

function snapshotReportExportOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "report_usage_completed";
  const payload = input.payload ?? {
    completedAt: "2026-06-25T09:15:00.000Z",
    createdAt: "2026-06-25T09:10:00.000Z",
    downloadUrl: "https://reports.digentra.example/usage/report_usage_completed.csv",
    format: "csv",
    id: externalKey,
    periodEnd: "2026-06-25T00:00:00.000Z",
    periodStart: "2026-06-01T00:00:00.000Z",
    recordCount: 88,
    remediationActionCount: 3,
    reportType: "usage_summary",
    requestedById: "user_001",
    requestedByName: "Northview Admin",
    riskCount: 2,
    status: "completed",
    tenantId: "tenant_northview"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "report_export",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: "Usage summary export",
    updatedAt: "2026-06-25T09:15:00.000Z"
  });
}

function snapshotRetentionRunOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "retention_run_apply_completed";
  const summary = {
    auditLog: 120,
    expiredInvitations: 2,
    expiredSessions: 14,
    policyDecisions: 20,
    policyViolations: 1
  };
  const payload = input.payload ?? {
    completedAt: "2026-06-25T09:25:00.000Z",
    createdAt: "2026-06-25T09:20:00.000Z",
    cutoffDate: "2026-03-25T09:20:00.000Z",
    id: externalKey,
    legalHoldEnabled: false,
    mode: "apply",
    removed: {
      auditLog: 10,
      expiredInvitations: 2,
      expiredSessions: 14,
      policyDecisions: 0,
      policyViolations: 0
    },
    retentionDays: 90,
    startedById: "user_001",
    startedByName: "Northview Admin",
    status: "completed",
    summary,
    tenantId: "tenant_northview"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "data_retention_run",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: "Retention run",
    updatedAt: "2026-06-25T09:25:00.000Z"
  });
}

function snapshotDataSubjectRequestOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "dsr_export_fulfilled";
  const payload = input.payload ?? {
    createdAt: "2026-06-22T10:00:00.000Z",
    id: externalKey,
    requestType: "export",
    requesterName: "Parent Guardian",
    resolvedAt: "2026-06-23T10:00:00.000Z",
    resolvedByName: "Northview Admin",
    status: "fulfilled",
    studentId: "student_001",
    studentName: "Jordan Lee",
    tenantId: "tenant_northview",
    updatedAt: "2026-06-23T10:00:00.000Z"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "data_subject_request",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: "Student data export request",
    updatedAt: "2026-06-23T10:00:00.000Z"
  });
}

function snapshotDataGovernanceBillingOperationalRows(): QueryResultRow[] {
  return [
    snapshotPlanUsageOperationalRow(),
    snapshotPlanLimitEventOperationalRow(),
    snapshotDataExportOperationalRow(),
    snapshotReportExportOperationalRow(),
    snapshotRetentionRunOperationalRow(),
    snapshotDataSubjectRequestOperationalRow()
  ];
}

function snapshotAdminNotificationOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "admin_notification_incident_open";
  const payload = input.payload ?? {
    category: "incident_response",
    createdAt: "2026-06-25T10:00:00.000Z",
    entityId: "incident_identity_triage",
    entityType: "enterprise_incident",
    id: externalKey,
    message: "Identity incident requires owner acknowledgement.",
    severity: "critical",
    status: "unread",
    tenantId: "tenant_northview",
    title: "Identity incident opened"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "admin_notification",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: String(payload.title),
    updatedAt: "2026-06-25T10:00:00.000Z"
  });
}

function snapshotEnterpriseIncidentOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "incident_identity_triage";
  const payload = input.payload ?? {
    acknowledgedAt: "2026-06-25T10:05:00.000Z",
    category: "identity",
    createdAt: "2026-06-25T10:00:00.000Z",
    description: "Suspicious privileged session activity detected.",
    dueAt: "2026-06-25T14:00:00.000Z",
    id: externalKey,
    impact: "Privileged session exception requires security review.",
    notificationId: "admin_notification_incident_open",
    ownerName: "Northview Admin",
    ownerRole: "owner",
    ownerUserId: "user_001",
    runbookSteps: [
      {
        dueAt: "2026-06-25T11:00:00.000Z",
        evidence: "Session proof hash attached.",
        id: "step_review_session",
        ownerRole: "owner",
        status: "completed",
        title: "Review privileged session",
        completedAt: "2026-06-25T10:30:00.000Z"
      }
    ],
    severity: "sev2",
    slaStatus: "due_soon",
    sourceEntityId: "session_exception_pending",
    sourceEntityType: "session",
    status: "triaging",
    tenantId: "tenant_northview",
    timeline: [
      {
        actorId: "system",
        actorName: "Security Monitor",
        createdAt: "2026-06-25T10:00:00.000Z",
        id: "event_created",
        message: "Incident created from risky session exception.",
        type: "created"
      },
      {
        actorId: "user_001",
        actorName: "Northview Admin",
        createdAt: "2026-06-25T10:05:00.000Z",
        id: "event_acknowledged",
        message: "Owner acknowledged incident.",
        type: "owner_changed"
      }
    ],
    title: "Privileged session triage",
    updatedAt: "2026-06-25T10:30:00.000Z",
    workOrderId: "launch_work_order_incident_response"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "enterprise_incident",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: String(payload.title),
    updatedAt: "2026-06-25T10:30:00.000Z"
  });
}

function snapshotLaunchWorkOrderOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "launch_work_order_incident_response";
  const payload = input.payload ?? {
    assignmentHistory: [
      {
        actorId: "user_001",
        actorName: "Northview Admin",
        createdAt: "2026-06-25T10:10:00.000Z",
        id: "assignment_initial",
        nextOwnerName: "Northview Admin",
        nextOwnerUserId: "user_001",
        note: "Assigned to launch owner."
      }
    ],
    category: "incident_response",
    createdAt: "2026-06-25T10:05:00.000Z",
    description: "Coordinate launch response for privileged session incident.",
    dueAt: "2026-06-25T16:00:00.000Z",
    id: externalKey,
    organizationUnitId: "org_northview_high",
    organizationUnitName: "Northview High",
    ownerName: "Northview Admin",
    ownerUserId: "user_001",
    priority: "urgent",
    slaStatus: "due_soon",
    sourceAction: "open_review_triage",
    sourceNotificationId: "admin_notification_incident_open",
    status: "in_progress",
    tenantId: "tenant_northview",
    title: "Incident response launch work order",
    updatedAt: "2026-06-25T10:10:00.000Z"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "launch_work_order",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: String(payload.title),
    updatedAt: "2026-06-25T10:10:00.000Z"
  });
}

function snapshotReviewTaskOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "review_task_session_exception";
  const payload = input.payload ?? {
    approvalId: "session_exception_pending",
    approvalRequestType: "session_policy_exception",
    assignedRole: "owner",
    assignedToName: "Northview Admin",
    assignedToUserId: "user_001",
    createdAt: "2026-06-25T10:00:00.000Z",
    dueAt: "2026-06-25T12:00:00.000Z",
    id: externalKey,
    notificationId: "admin_notification_incident_open",
    organizationUnitId: "org_northview_high",
    organizationUnitName: "Northview High",
    priority: "urgent",
    slaHours: 2,
    status: "in_progress",
    taskType: "session_policy_exception_approval",
    tenantId: "tenant_northview",
    title: "Review privileged session exception"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "review_task",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: String(payload.title),
    updatedAt: "2026-06-25T10:00:00.000Z"
  });
}

function snapshotSessionPolicyExceptionApprovalOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "session_exception_pending";
  const payload = input.payload ?? {
    createdAt: "2026-06-25T10:00:00.000Z",
    deviceName: "Admin MacBook",
    exceptionTtlHours: 8,
    id: externalKey,
    ipAddress: "203.0.113.10",
    mobileRecoveryRequired: true,
    privilegedSession: true,
    reasonCodes: ["new_device", "high_risk_ip"],
    recommendedAction: "Require owner approval before privileged access continues.",
    requestedById: "user_001",
    requestedByName: "Northview Admin",
    reviewDueAt: "2026-06-25T12:00:00.000Z",
    riskLevel: "high",
    riskScore: 86,
    sessionId: "session_001",
    status: "pending",
    tenantId: "tenant_northview",
    userId: "user_001",
    userName: "Northview Admin"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "session_policy_exception_approval",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: "Privileged session exception",
    updatedAt: "2026-06-25T10:00:00.000Z"
  });
}

function snapshotOperationalWorkflowRows(): QueryResultRow[] {
  return [
    snapshotAdminNotificationOperationalRow(),
    snapshotEnterpriseIncidentOperationalRow(),
    snapshotLaunchWorkOrderOperationalRow(),
    snapshotReviewTaskOperationalRow(),
    snapshotSessionPolicyExceptionApprovalOperationalRow()
  ];
}

function snapshotImplementationChecklistOperationalRow(input: {
  externalKey?: string;
  payload?: Record<string, unknown>;
  status?: string;
  tamperDigest?: boolean;
} = {}): QueryResultRow {
  const externalKey = input.externalKey ?? "impl_identity_security";
  const payload = input.payload ?? {
    category: "identity_security",
    completedAt: "2026-06-25T09:00:00.000Z",
    description: "Staff SSO, session proofs, and tenant-scoped auth checks are configured.",
    dueAt: "2026-06-30T00:00:00.000Z",
    id: externalKey,
    ownerRole: "owner",
    required: true,
    status: "completed",
    tenantId: "tenant_northview",
    title: "Identity security",
    updatedAt: "2026-06-25T09:30:00.000Z"
  };

  return sealedIdpDirectoryOperationalRow({
    externalKey,
    payload,
    recordType: "implementation_checklist_item",
    status: input.status ?? String(payload.status),
    tamperDigest: input.tamperDigest,
    title: String(payload.title),
    updatedAt: "2026-06-25T09:30:00.000Z"
  });
}

function snapshotImplementationLifecycleRows(input: {
  malformedLaunchReadiness?: boolean;
} = {}): QueryResultRow[] {
  const checklistRows = [
    snapshotImplementationChecklistOperationalRow(),
    snapshotImplementationChecklistOperationalRow({
      externalKey: "impl_roster",
      payload: {
        category: "roster",
        completedAt: "2026-06-25T09:10:00.000Z",
        description: "Roster sync and import evidence are configured.",
        dueAt: "2026-06-30T00:00:00.000Z",
        id: "impl_roster",
        ownerRole: "school_admin",
        required: true,
        status: "completed",
        tenantId: "tenant_northview",
        title: "Roster operations",
        updatedAt: "2026-06-25T09:40:00.000Z"
      },
      status: "completed"
    }),
    snapshotImplementationChecklistOperationalRow({
      externalKey: "impl_lms",
      payload: {
        blockerNote: "LMS production handoff is still waiting on district admin approval.",
        category: "lms",
        description: "Production LMS handoff must be completed before full launch.",
        dueAt: "2026-06-30T00:00:00.000Z",
        id: "impl_lms",
        ownerRole: "school_admin",
        required: true,
        status: "blocked",
        tenantId: "tenant_northview",
        title: "LMS handoff",
        updatedAt: "2026-06-25T09:50:00.000Z"
      },
      status: "blocked"
    })
  ];
  const launchReadinessPayload = {
    blockers: input.malformedLaunchReadiness ? 0 : 1,
    checks: [
      {
        blocking: true,
        category: "identity_security",
        evidence: "SSO authority, session proof validation, and RLS context are configured.",
        id: "identity_security",
        message: "Identity security is ready.",
        status: "passed",
        title: "Identity security"
      },
      {
        blocking: true,
        category: "roster",
        evidence: "Roster sync and issue queue checks are green.",
        id: "roster",
        message: "Roster operations are ready.",
        status: "passed",
        title: "Roster operations"
      },
      {
        blocking: true,
        category: "lms",
        evidence: "District LMS production approval is still pending.",
        id: "lms",
        message: "LMS production handoff must be completed before launch.",
        status: "blocked",
        title: "LMS handoff"
      }
    ],
    completedRequiredSteps: 2,
    generatedAt: "2026-06-25T10:00:00.000Z",
    ready: false,
    requiredSteps: 3,
    tenantId: "tenant_northview",
    warnings: 0
  };

  return [
    ...checklistRows,
    sealedIdpDirectoryOperationalRow({
      externalKey: "implementation_summary",
      payload: {
        blocked: 1,
        completed: 2,
        nextMilestone: "Complete LMS handoff",
        percentComplete: 67,
        requiredRemaining: 1,
        tenantId: "tenant_northview",
        total: 3
      },
      recordType: "implementation_summary",
      status: "active",
      title: "Implementation summary",
      updatedAt: "2026-06-25T10:00:00.000Z"
    }),
    sealedIdpDirectoryOperationalRow({
      externalKey: "launch_readiness",
      payload: launchReadinessPayload,
      recordType: "launch_readiness",
      status: "blocked",
      title: "Launch readiness",
      updatedAt: "2026-06-25T10:00:00.000Z"
    }),
    sealedIdpDirectoryOperationalRow({
      externalKey: "launch_sla_digest_current",
      payload: {
        actorId: "system",
        actorName: "Launch SLA Monitor",
        breached: 0,
        createdAt: "2026-06-25T10:05:00.000Z",
        dueSoon: 1,
        escalated: 0,
        eventsCreated: 1,
        id: "launch_sla_digest_current",
        notificationsCreated: 1,
        overdue: 0,
        policy: {
          autoReviewEnabled: true,
          dueSoonHours: 24,
          escalateOverdueHours: 24,
          notifyOnDueSoon: true,
          notifyOnOverdue: true,
          updatedAt: "2026-06-25T10:00:00.000Z"
        },
        recommendedActions: ["Complete LMS handoff before launch."],
        runtimeMs: 120,
        status: "completed",
        tenantId: "tenant_northview",
        timeoutMs: 5000,
        trigger: "scheduled",
        workOrderIds: ["launch_work_order_incident_response"]
      },
      recordType: "launch_sla_digest",
      status: "completed",
      title: "Launch SLA monitor digest",
      updatedAt: "2026-06-25T10:05:00.000Z"
    }),
    sealedIdpDirectoryOperationalRow({
      externalKey: "tenant_health",
      payload: {
        daysToRenewal: 37,
        generatedAt: "2026-06-25T10:00:00.000Z",
        recommendedActions: ["Complete LMS handoff before renewal evidence review."],
        renewalAt: "2026-08-01T00:00:00.000Z",
        score: 82,
        signals: [
          {
            evidence: "2/3 required launch steps are complete.",
            id: "launch_readiness",
            label: "Launch readiness",
            message: "One launch blocker remains.",
            scoreImpact: -8,
            status: "watch"
          },
          {
            evidence: "Roster and identity authority are configured.",
            id: "enterprise_foundation",
            label: "Enterprise foundation",
            message: "Core enterprise controls are ready.",
            scoreImpact: 6,
            status: "positive"
          }
        ],
        status: "watch",
        tenantId: "tenant_northview"
      },
      recordType: "tenant_health",
      status: "watch",
      title: "Tenant health",
      updatedAt: "2026-06-25T10:00:00.000Z"
    }),
    sealedIdpDirectoryOperationalRow({
      externalKey: "customer_success_plan",
      payload: {
        goals: ["Launch safely", "Prepare renewal evidence"],
        lifecycleStage: "launch",
        milestones: [
          {
            completedAt: "2026-06-25T09:45:00.000Z",
            dueAt: "2026-06-26T00:00:00.000Z",
            id: "success_identity_review",
            ownerRole: "owner",
            status: "completed",
            title: "Identity review",
            updatedAt: "2026-06-25T10:00:00.000Z"
          },
          {
            dueAt: "2026-06-30T00:00:00.000Z",
            id: "success_lms_handoff",
            note: "Waiting for district admin approval.",
            ownerRole: "school_admin",
            status: "blocked",
            title: "LMS production handoff",
            updatedAt: "2026-06-25T10:00:00.000Z"
          }
        ],
        ownerName: "Northview Success",
        tenantId: "tenant_northview",
        updatedAt: "2026-06-25T10:00:00.000Z"
      },
      recordType: "customer_success_plan",
      status: "active",
      title: "Customer success plan",
      updatedAt: "2026-06-25T10:00:00.000Z"
    })
  ];
}

function sealedUsageOperationalRow(input: {
  externalKey: string;
  payload: Record<string, unknown>;
  recordType: string;
  severity?: string;
  status?: string;
  tamperDigest?: boolean;
  title?: string;
}): QueryResultRow {
  return {
    ...sealedAiOperationsEvidenceRow({
      externalKey: input.externalKey,
      payload: input.payload,
      recordType: input.recordType,
      tamperDigest: input.tamperDigest
    }),
    severity: input.severity ?? null,
    status: input.status ?? null,
    title: input.title ?? null,
    updated_at: new Date("2026-06-25T09:00:00.000Z")
  };
}

function fakePostgresClient(input: {
  accessibilityRows?: QueryResultRow[];
  aiBudgetCostPolicyRows?: QueryResultRow[];
  aiBudgetUsageRows?: QueryResultRow[];
  aiFalWebhookBudgetCommitRows?: QueryResultRow[];
  aiFalWebhookBudgetReleaseRows?: QueryResultRow[];
  aiFalWebhookEventInsertRows?: QueryResultRow[];
  aiFalWebhookEventReplayRows?: QueryResultRow[];
  aiFalWebhookEventResetRows?: QueryResultRow[];
  aiFalWebhookEventStatusRows?: QueryResultRow[];
  aiFalWebhookJobReadbackRows?: QueryResultRow[];
  aiFalWebhookJobRows?: QueryResultRow[];
  aiFalWebhookJobUpdateRows?: QueryResultRow[];
  aiFalWebhookMediaAssetRows?: QueryResultRow[];
  aiFalWebhookOutboxRows?: QueryResultRow[];
  aiJobDetailRows?: QueryResultRow[];
  aiJobRows?: QueryResultRow[];
  aiJobSubmissionCredentialRows?: QueryResultRow[];
  aiJobSubmissionIdempotencyCompleteRows?: QueryResultRow[];
  aiJobSubmissionIdempotencyInsertRows?: QueryResultRow[];
  aiJobSubmissionIdempotencyRestartRows?: QueryResultRow[];
  aiJobSubmissionIdempotencySelectRows?: QueryResultRow[];
  aiJobSubmissionInsertRows?: QueryResultRow[];
  aiJobSubmissionModelConfigRows?: QueryResultRow[];
  aiJobSubmissionOutboxRows?: QueryResultRow[];
  aiJobSubmissionReadbackRows?: QueryResultRow[];
  aiMediaAssetLifecycleMutationRows?: QueryResultRow[];
  aiMediaAssetRows?: QueryResultRow[];
  aiModelConfigPolicyRollbackCurrentRows?: QueryResultRow[];
  aiModelConfigPolicyRollbackReadbackRows?: QueryResultRow[];
  aiModelConfigRows?: QueryResultRow[];
  aiModelConfigWriteReadbackRows?: QueryResultRow[];
  aiPolicyDecisionRows?: QueryResultRow[];
  aiProviderCredentialPreviousRows?: QueryResultRow[];
  aiProviderCredentialRows?: QueryResultRow[];
  aiProviderCredentialWriteRows?: QueryResultRow[];
  aiProviderObservabilityJobRows?: QueryResultRow[];
  aiOutboxClaimRows?: QueryResultRow[];
  aiOutboxDispatchResultRows?: QueryResultRow[];
  aiOutboxEventRows?: QueryResultRow[];
  aiOutboxRetryRows?: QueryResultRow[];
  auditLogRows?: QueryResultRow[];
  auditLogIntegrityRows?: QueryResultRow[];
  analyticsRows?: QueryResultRow[];
  aiOperationsEvidenceRows?: QueryResultRow[];
  aiSafetyEvaluationRows?: QueryResultRow[];
  approvalStatusApprovalRows?: QueryResultRow[];
  approvalStatusReviewTaskRows?: QueryResultRow[];
  approvalStatusTemplateRows?: QueryResultRow[];
  continuityRows?: QueryResultRow[];
  failUsageReportPlanLimitSelect?: boolean;
  failUsageReportPlanUsageSelect?: boolean;
  failUsageReportPolicyViolationSelect?: boolean;
  failWorkerDatabaseReadinessSelect?: boolean;
  failAiBudgetCostPolicySelect?: boolean;
  failAiBudgetUsageSelect?: boolean;
  failAiFalWebhookEventInsert?: boolean;
  failAiFalWebhookJobUpdate?: boolean;
  failAiFalWebhookMediaAssetUpsert?: boolean;
  failAiFalWebhookOutboxInsert?: boolean;
  failAiJobDetailSelect?: boolean;
  failAiJobsSelect?: boolean;
  failAiJobSubmissionBudgetReserve?: boolean;
  failAiJobSubmissionCredentialUpdate?: boolean;
  failAiJobSubmissionInsert?: boolean;
  failAiJobSubmissionOutboxInsert?: boolean;
  failAiMediaAssetLifecycleMutation?: boolean;
  failAiMediaAssetLifecycleOutboxInsert?: boolean;
  failAiMediaAssetsSelect?: boolean;
  failAiModelConfigPolicyRollbackUpdate?: boolean;
  failAiModelConfigsSelect?: boolean;
  failAiModelConfigWrite?: boolean;
  failAiOperationsEvidenceSelect?: boolean;
  failAiOutboxClaim?: boolean;
  failAiOutboxDispatchResult?: boolean;
  failAiOutboxEventsSelect?: boolean;
  failAiOutboxRetry?: boolean;
  failAiPolicyDecisionsSelect?: boolean;
  failAiProviderCredentialsSelect?: boolean;
  failAiProviderCredentialWrite?: boolean;
  failAiProviderObservabilityJobsSelect?: boolean;
  failAiSafetyEvaluationsSelect?: boolean;
  failAuditLogSelect?: boolean;
  failAuditLogIntegritySelect?: boolean;
  failAccessibilitySelect?: boolean;
  failAnalyticsSelect?: boolean;
  failDataSubjectRequestStatusOperationalUpdate?: boolean;
  failPolicyViolationStatusOperationalUpdate?: boolean;
  failImplementationChecklistOperationalUpdate?: boolean;
  failRosterImportIssueStatusOperationalUpdate?: boolean;
  failAdminNotificationStatusOperationalUpdate?: boolean;
  failApprovalSubmissionAuditInsert?: boolean;
  failApprovalSubmissionOperationalInsert?: boolean;
  failApprovalSubmissionPolicyDecisionInsert?: boolean;
  failApprovalStatusApprovalSelect?: boolean;
  failApprovalStatusAuditInsert?: boolean;
  failApprovalStatusOperationalUpdate?: boolean;
  failApprovalStatusReviewTaskSelect?: boolean;
  failApprovalStatusTemplateSelect?: boolean;
  failApprovalStatusTemplateUpdate?: boolean;
  failContinuitySelect?: boolean;
  failGeneratedResourcesSelect?: boolean;
  failIdpDirectoryReadinessSelect?: boolean;
  failIncidentQueueSelect?: boolean;
  failImplementationReadinessSelect?: boolean;
  failDistrictLaunchClassroomsSelect?: boolean;
  failDistrictLaunchOrganizationUnitsSelect?: boolean;
  failLaunchEvidenceOperationalSelect?: boolean;
  failLaunchEvidenceTenantProfileSelect?: boolean;
  failLaunchOperationsPolicySelect?: boolean;
  failLaunchWorkOrderOrganizationUnitsSelect?: boolean;
  failLaunchWorkOrderQueueSelect?: boolean;
  failLegalPrivacySelect?: boolean;
  failLmsSyncQueueSelect?: boolean;
  failProcurementAuditSelect?: boolean;
  failProcurementIdentityCountsSelect?: boolean;
  failProcurementOperationalSelect?: boolean;
  failProcurementTenantProfileSelect?: boolean;
  failRiskRegisterAiSafetySelect?: boolean;
  failRiskRegisterOperationalSelect?: boolean;
  failRiskRegisterTenantProfileSelect?: boolean;
  failRenewalEvidenceCustomerSuccessPlanSelect?: boolean;
  failRenewalEvidenceOperationalSelect?: boolean;
  failSnapshotAccessReviewsCoreSelect?: boolean;
  failSnapshotAiSafetyEvaluationsCoreSelect?: boolean;
  failSnapshotAnalyticsOperationalSelect?: boolean;
  failSnapshotApprovalsOperationalSelect?: boolean;
  failSnapshotAssignmentsCoreSelect?: boolean;
  failSnapshotIntegrationsCoreSelect?: boolean;
  failSnapshotInvitationsCoreSelect?: boolean;
  failSnapshotOrganizationUnitsCoreSelect?: boolean;
  failSnapshotCompliancePoliciesOperationalSelect?: boolean;
  failSnapshotCurriculumStandardsOperationalSelect?: boolean;
  failSnapshotLmsSyncRunsOperationalSelect?: boolean;
  failSnapshotSsoClaimMappingsOperationalSelect?: boolean;
  failSnapshotIdpDirectoryOperationalSelect?: boolean;
  failSnapshotRosterOperationalSelect?: boolean;
  failSnapshotOperationsEvidenceOperationalSelect?: boolean;
  failSnapshotComplianceEvidenceOperationalSelect?: boolean;
  failSnapshotDataGovernanceBillingOperationalSelect?: boolean;
  failSnapshotOperationalWorkflowSelect?: boolean;
  failSnapshotImplementationLifecycleSelect?: boolean;
  failSnapshotPolicyDecisionsCoreSelect?: boolean;
  failSnapshotPolicyViolationsOperationalSelect?: boolean;
  failSnapshotRolePermissionsOperationalSelect?: boolean;
  failSnapshotClassroomsCoreSelect?: boolean;
  failSnapshotResourcesCoreSelect?: boolean;
  failSnapshotSessionsCoreSelect?: boolean;
  failSnapshotStudentSubmissionsCoreSelect?: boolean;
  failSnapshotTemplatesCoreSelect?: boolean;
  failSnapshotTenantCoreSelect?: boolean;
  failSnapshotUsersCoreSelect?: boolean;
  failCurriculumCoverageAssignmentsSelect?: boolean;
  failCurriculumCoverageStandardsSelect?: boolean;
  failCurriculumCoverageSubmissionsSelect?: boolean;
  failProgressAnalyticsAssignmentsSelect?: boolean;
  failProgressAnalyticsClassroomsSelect?: boolean;
  failProgressAnalyticsStandardsSelect?: boolean;
  failProgressAnalyticsStudentsSelect?: boolean;
  failProgressAnalyticsSubmissionsSelect?: boolean;
  failReviewTaskQueueSelect?: boolean;
  failServiceHealthSelect?: boolean;
  failSessionPolicyExceptionApprovalAuditInsert?: boolean;
  failSessionPolicyExceptionApprovalDuplicateSelect?: boolean;
  failSessionPolicyExceptionApprovalOperationalInsert?: boolean;
  failSessionPolicyExceptionApprovalSessionSelect?: boolean;
  failSessionPolicyExceptionStatusApprovalSelect?: boolean;
  failSessionPolicyExceptionStatusAuditInsert?: boolean;
  failSessionPolicyExceptionStatusOperationalUpdate?: boolean;
  failSessionRevokeAuditInsert?: boolean;
  failSessionRevokeSelect?: boolean;
  failSessionRevokeUpdate?: boolean;
  failSsoReadinessAuditSignalsSelect?: boolean;
  failSsoReadinessClaimMappingsSelect?: boolean;
  failSsoReadinessStaffSessionsSelect?: boolean;
  failStudentAssignmentsAuditHashSelect?: boolean;
  failStudentAssignmentsAuditInsert?: boolean;
  failStudentAssignmentsSelect?: boolean;
  failStudentAssignmentsStudentSelect?: boolean;
  failSupportSlaSelect?: boolean;
  failTemplateLineageAssignmentsSelect?: boolean;
  failTemplateLineageAuditSelect?: boolean;
  failTemplateLineageTemplateSelect?: boolean;
  dataSubjectRequestStatusRows?: QueryResultRow[];
  policyViolationStatusRows?: QueryResultRow[];
  implementationChecklistStatusRows?: QueryResultRow[];
  rosterImportIssueStatusRows?: QueryResultRow[];
  adminNotificationStatusRows?: QueryResultRow[];
  legalPrivacyRows?: QueryResultRow[];
  idpDirectoryReadinessRows?: QueryResultRow[];
  incidentRows?: QueryResultRow[];
  implementationReadinessRows?: QueryResultRow[];
  districtLaunchClassroomRows?: QueryResultRow[];
  districtLaunchOrganizationUnitRows?: QueryResultRow[];
  launchEvidenceOperationalRows?: QueryResultRow[];
  launchEvidenceTenantProfileRows?: QueryResultRow[];
  launchOperationsPolicyRows?: QueryResultRow[];
  launchWorkOrderOrganizationUnitRows?: QueryResultRow[];
  launchWorkOrderRows?: QueryResultRow[];
  latestAuditHashRows?: QueryResultRow[];
  lmsSyncRows?: QueryResultRow[];
  permissionAllowed?: boolean;
  procurementAuditRows?: QueryResultRow[];
  procurementIdentityCountRows?: QueryResultRow[];
  procurementOperationalRows?: QueryResultRow[];
  procurementTenantProfileRows?: QueryResultRow[];
  curriculumCoverageAssignmentRows?: QueryResultRow[];
  curriculumCoverageStandardRows?: QueryResultRow[];
  curriculumCoverageSubmissionRows?: QueryResultRow[];
  progressAnalyticsAssignmentRows?: QueryResultRow[];
  progressAnalyticsClassroomRows?: QueryResultRow[];
  progressAnalyticsStandardRows?: QueryResultRow[];
  progressAnalyticsStudentRows?: QueryResultRow[];
  progressAnalyticsSubmissionRows?: QueryResultRow[];
  resourceRows?: QueryResultRow[];
  reviewTaskRows?: QueryResultRow[];
  renewalEvidenceCustomerSuccessPlanRows?: QueryResultRow[];
  renewalEvidenceOperationalRows?: QueryResultRow[];
  riskRegisterOperationalRows?: QueryResultRow[];
  riskRegisterTenantProfileRows?: QueryResultRow[];
  rows?: QueryResultRow[];
  sessionPolicyExceptionApprovalDuplicateRows?: QueryResultRow[];
  sessionPolicyExceptionApprovalSessionRows?: QueryResultRow[];
  sessionPolicyExceptionStatusApprovalRows?: QueryResultRow[];
  sessionRevokeSelectRows?: QueryResultRow[];
  sessionRevokeUpdateRows?: QueryResultRow[];
  sessionRows?: QueryResultRow[];
  snapshotAccessReviewRows?: QueryResultRow[];
  snapshotAiSafetyEvaluationRows?: QueryResultRow[];
  snapshotAnalyticsRows?: QueryResultRow[];
  snapshotApprovalRows?: QueryResultRow[];
  snapshotAssignmentRows?: QueryResultRow[];
  snapshotIntegrationRows?: QueryResultRow[];
  snapshotInvitationRows?: QueryResultRow[];
  snapshotOrganizationUnitRows?: QueryResultRow[];
  snapshotCompliancePolicyRows?: QueryResultRow[];
  snapshotCurriculumStandardRows?: QueryResultRow[];
  snapshotLmsSyncRunRows?: QueryResultRow[];
  snapshotSsoClaimMappingRows?: QueryResultRow[];
  snapshotIdpDirectoryRows?: QueryResultRow[];
  snapshotRosterRows?: QueryResultRow[];
  snapshotOperationsEvidenceRows?: QueryResultRow[];
  snapshotComplianceEvidenceRows?: QueryResultRow[];
  snapshotDataGovernanceBillingRows?: QueryResultRow[];
  snapshotOperationalWorkflowRows?: QueryResultRow[];
  snapshotImplementationLifecycleRows?: QueryResultRow[];
  snapshotPolicyDecisionRows?: QueryResultRow[];
  snapshotPolicyViolationRows?: QueryResultRow[];
  snapshotRolePermissionRows?: QueryResultRow[];
  snapshotClassroomRows?: QueryResultRow[];
  snapshotResourceRows?: QueryResultRow[];
  snapshotSessionRows?: QueryResultRow[];
  snapshotStudentSubmissionRows?: QueryResultRow[];
  snapshotTemplateRows?: QueryResultRow[];
  snapshotTenantCoreRows?: QueryResultRow[];
  snapshotUserRows?: QueryResultRow[];
  ssoReadinessAuditSignalsRows?: QueryResultRow[];
  ssoReadinessClaimMappingRows?: QueryResultRow[];
  ssoReadinessStaffSessionRows?: QueryResultRow[];
  studentAssignmentRows?: QueryResultRow[];
  studentAssignmentStudentRows?: QueryResultRow[];
  supportRows?: QueryResultRow[];
  templateLineageAssignmentRows?: QueryResultRow[];
  templateLineageAuditRows?: QueryResultRow[];
  templateLineageTemplateRows?: QueryResultRow[];
  usageReportAuditActionActivityRows?: QueryResultRow[];
  usageReportBlockedPlanEventsCountRows?: QueryResultRow[];
  usageReportAuditCountRows?: QueryResultRow[];
  usageReportAuditRoleActivityRows?: QueryResultRow[];
  usageReportPlanLimitRows?: QueryResultRow[];
  usageReportPlanUsageRows?: QueryResultRow[];
  usageReportPolicyViolationCountRows?: QueryResultRow[];
  usageReportPolicyViolationRows?: QueryResultRow[];
  usageReportRecentAuditRows?: QueryResultRow[];
  workerDatabaseReadinessRows?: QueryResultRow[];
} = {}) {
  const calls: RecordedQuery[] = [];
  const connect = vi.fn(async () => {});
  const end = vi.fn(async () => {});
  const aiFalWebhookEventStatusRows = [...(input.aiFalWebhookEventStatusRows ?? [])];
  const aiFalWebhookMediaAssetRows = [...(input.aiFalWebhookMediaAssetRows ?? [])];
  const aiFalWebhookOutboxRows = [...(input.aiFalWebhookOutboxRows ?? [])];
  const query = vi.fn(
    async (text: string, values?: readonly unknown[]) => {
      calls.push({ text, values });
      const recordTypes = Array.isArray(values?.[1]) ? values[1] as unknown[] : [];

      if (
        input.failServiceHealthSelect &&
        text.includes("record_type = 'service_health_check'")
      ) {
        throw new Error("simulated service-health read-model failure");
      }

      if (
        input.failWorkerDatabaseReadinessSelect &&
        text.includes("SELECT 1::int AS ok")
      ) {
        throw new Error("simulated worker database readiness failure");
      }

      if (text.includes("SELECT 1::int AS ok")) {
        return {
          rows: input.workerDatabaseReadinessRows ?? [{ ok: 1 }]
        };
      }

      if (
        input.failContinuitySelect &&
        text.includes("record_type = ANY($2::text[])") &&
        recordTypes.includes("continuity_backup")
      ) {
        throw new Error("simulated continuity read-model failure");
      }

      if (
        input.failAiOperationsEvidenceSelect &&
        text.includes("record_type = ANY($2::text[])") &&
        recordTypes.includes("ai_provider_failover_evidence")
      ) {
        throw new Error("simulated AI operations evidence read-model failure");
      }

      if (
        input.failAiOutboxClaim &&
        text.includes("WITH claimable") &&
        text.includes("UPDATE enterprise_outbox_events events")
      ) {
        throw new Error("simulated AI outbox claim failure");
      }

      if (
        input.failAiOutboxDispatchResult &&
        text.includes("UPDATE enterprise_outbox_events events") &&
        text.includes("events.id::text = $2") &&
        text.includes("events.status = 'processing'")
      ) {
        throw new Error("simulated AI outbox dispatch result failure");
      }

      if (
        input.failAiOutboxRetry &&
        text.includes("UPDATE enterprise_outbox_events events") &&
        text.includes("events.status IN ('failed', 'processing')")
      ) {
        throw new Error("simulated AI outbox retry failure");
      }

      if (
        input.failAiOutboxEventsSelect &&
        text.includes("FROM enterprise_outbox_events events")
      ) {
        throw new Error("simulated AI outbox events read-model failure");
      }

      if (
        input.failAiBudgetUsageSelect &&
        text.includes("FROM enterprise_ai_budget_ledger")
      ) {
        throw new Error("simulated AI budget usage failure");
      }

      if (
        input.failAiFalWebhookEventInsert &&
        text.includes("INSERT INTO enterprise_webhook_events")
      ) {
        throw new Error("simulated FAL webhook event insert failure");
      }

      if (
        input.failAiFalWebhookJobUpdate &&
        text.includes("UPDATE enterprise_ai_generation_jobs") &&
        text.includes("metadata = metadata || $7::jsonb")
      ) {
        throw new Error("simulated FAL webhook job update failure");
      }

      if (
        input.failAiFalWebhookMediaAssetUpsert &&
        text.includes("INSERT INTO enterprise_media_assets")
      ) {
        throw new Error("simulated FAL webhook media asset upsert failure");
      }

      if (
        input.failAiFalWebhookOutboxInsert &&
        text.includes("INSERT INTO enterprise_outbox_events") &&
        text.includes("RETURNING id::text AS id, $6::text AS tenant_external_key")
      ) {
        throw new Error("simulated FAL webhook outbox insert failure");
      }

      if (
        input.failAiJobDetailSelect &&
        text.includes("FROM enterprise_ai_generation_jobs jobs") &&
        text.includes("AND jobs.id::text = $2")
      ) {
        throw new Error("simulated AI job detail read-model failure");
      }

      if (
        input.failAiJobsSelect &&
        text.includes("FROM enterprise_ai_generation_jobs jobs") &&
        text.includes("ORDER BY jobs.created_at DESC, jobs.id DESC")
      ) {
        throw new Error("simulated AI jobs read-model failure");
      }

      if (
        input.failAiJobSubmissionInsert &&
        text.includes("INSERT INTO enterprise_ai_generation_jobs")
      ) {
        throw new Error("simulated AI job submission insert failure");
      }

      if (
        input.failAiJobSubmissionBudgetReserve &&
        text.includes("INSERT INTO enterprise_ai_budget_ledger")
      ) {
        throw new Error("simulated AI job budget reservation failure");
      }

      if (
        input.failAiJobSubmissionCredentialUpdate &&
        text.includes("UPDATE enterprise_ai_provider_credentials")
      ) {
        throw new Error("simulated AI credential update failure");
      }

      if (
        input.failAiJobSubmissionOutboxInsert &&
        text.includes("INSERT INTO enterprise_outbox_events") &&
        text.includes("'ai.generation.queued'")
      ) {
        throw new Error("simulated AI job outbox failure");
      }

      if (
        input.failAiMediaAssetsSelect &&
        text.includes("FROM enterprise_media_assets assets") &&
        !text.includes("INSERT INTO enterprise_outbox_events")
      ) {
        throw new Error("simulated AI media assets read-model failure");
      }

      if (
        input.failAiMediaAssetLifecycleMutation &&
        text.includes("UPDATE enterprise_media_assets assets")
      ) {
        throw new Error("simulated AI media asset lifecycle mutation failure");
      }

      if (
        input.failAiMediaAssetLifecycleOutboxInsert &&
        text.includes("INSERT INTO enterprise_outbox_events")
      ) {
        throw new Error("simulated AI media asset lifecycle outbox failure");
      }

      if (
        input.failAiProviderObservabilityJobsSelect &&
        text.includes("FROM enterprise_ai_generation_jobs") &&
        text.includes("jobs.created_at >= now() - ($2::int * interval '1 hour')")
      ) {
        throw new Error("simulated AI provider observability read-model failure");
      }

      if (
        input.failAiModelConfigsSelect &&
        text.includes("FROM enterprise_ai_model_configs") &&
        text.includes("configs.provider_key")
      ) {
        throw new Error("simulated AI model configs read-model failure");
      }

      if (
        input.failAiModelConfigWrite &&
        text.includes("INSERT INTO enterprise_ai_model_configs")
      ) {
        throw new Error("simulated AI model config write failure");
      }

      if (
        input.failAiModelConfigPolicyRollbackUpdate &&
        text.includes("UPDATE enterprise_ai_model_configs") &&
        text.includes("cost_policy = $6::jsonb")
      ) {
        throw new Error("simulated AI model config policy rollback failure");
      }

      if (
        input.failAiProviderCredentialWrite &&
        text.includes("INSERT INTO enterprise_ai_provider_credentials")
      ) {
        throw new Error("simulated AI provider credential write failure");
      }

      if (
        input.failAiPolicyDecisionsSelect &&
        text.includes("FROM enterprise_policy_decisions")
      ) {
        throw new Error("simulated AI policy decisions read-model failure");
      }

      if (
        input.failAiProviderCredentialsSelect &&
        text.includes("FROM enterprise_ai_provider_credentials")
      ) {
        throw new Error("simulated AI provider credentials read-model failure");
      }

      if (
        input.failAuditLogSelect &&
        text.includes("FROM enterprise_audit_log audit")
      ) {
        throw new Error("simulated audit log read-model failure");
      }

      if (
        input.failAuditLogIntegritySelect &&
        text.includes("FROM enterprise_audit_log audit")
      ) {
        throw new Error("simulated audit log integrity read-model failure");
      }

      if (
        input.failAiBudgetCostPolicySelect &&
        text.includes("FROM enterprise_ai_model_configs") &&
        text.includes("cost_policy")
      ) {
        throw new Error("simulated AI budget cost policy failure");
      }

      if (
        input.failAiSafetyEvaluationsSelect &&
        text.includes("FROM enterprise_ai_generation_jobs") &&
        text.includes("aiSafetyEvaluationId")
      ) {
        throw new Error("simulated AI safety evaluations read-model failure");
      }

      if (
        input.failRiskRegisterAiSafetySelect &&
        text.includes("FROM enterprise_ai_generation_jobs") &&
        text.includes("aiSafetyEvaluationId")
      ) {
        throw new Error("simulated risk register AI safety read-model failure");
      }

      if (
        input.failSupportSlaSelect &&
        text.includes("record_type = 'support_case'")
      ) {
        throw new Error("simulated support-sla read-model failure");
      }

      if (
        input.failAccessibilitySelect &&
        text.includes("record_type = 'accessibility_artifact'")
      ) {
        throw new Error("simulated accessibility read-model failure");
      }

      if (
        input.failAnalyticsSelect &&
        text.includes("record_type = 'analytics_snapshot'")
      ) {
        throw new Error("simulated analytics read-model failure");
      }

      if (
        input.failGeneratedResourcesSelect &&
        text.includes("FROM enterprise_resources resources")
      ) {
        throw new Error("simulated generated resources read-model failure");
      }

      if (
        input.failImplementationReadinessSelect &&
        text.includes("record_type = 'launch_readiness'")
      ) {
        throw new Error("simulated implementation readiness read-model failure");
      }

      if (
        input.failDistrictLaunchOrganizationUnitsSelect &&
        text.includes("unit.settings") &&
        text.includes("FROM enterprise_organization_units unit")
      ) {
        throw new Error("simulated district launch organization-unit read-model failure");
      }

      if (
        input.failDistrictLaunchClassroomsSelect &&
        text.includes("FROM enterprise_classrooms classrooms") &&
        text.includes("organization_unit_external_key")
      ) {
        throw new Error("simulated district launch classroom read-model failure");
      }

      if (
        input.failLaunchEvidenceTenantProfileSelect &&
        text.includes("SELECT external_key, name, status, billing_status, settings") &&
        text.includes("FROM enterprise_tenants")
      ) {
        throw new Error("simulated launch evidence tenant profile failure");
      }

      if (
        input.failLaunchEvidenceOperationalSelect &&
        text.includes("record_type = ANY($2::text[])") &&
        text.includes("payload_sha256") &&
        recordTypes.includes("report_export")
      ) {
        throw new Error("simulated launch evidence operational read-model failure");
      }

      if (
        input.failRenewalEvidenceOperationalSelect &&
        text.includes("record_type = ANY($2::text[])") &&
        text.includes("payload_sha256") &&
        recordTypes.includes("customer_success_plan")
      ) {
        throw new Error("simulated renewal evidence operational read-model failure");
      }

      if (
        input.failRenewalEvidenceCustomerSuccessPlanSelect &&
        text.includes("record_type = 'customer_success_plan'")
      ) {
        throw new Error("simulated renewal evidence customer-success read-model failure");
      }

      if (
        input.failTemplateLineageTemplateSelect &&
        text.includes("FROM enterprise_resource_templates templates")
      ) {
        throw new Error("simulated template lineage template read-model failure");
      }

      if (
        input.failTemplateLineageAuditSelect &&
        text.includes("template.assignment.created") &&
        text.includes("SELECT audit.entity_id") &&
        text.includes("FROM enterprise_audit_log audit")
      ) {
        throw new Error("simulated template lineage audit read-model failure");
      }

      if (
        input.failTemplateLineageAssignmentsSelect &&
        text.includes("FROM enterprise_assignments assignments") &&
        text.includes("template.assignment.created")
      ) {
        throw new Error("simulated template lineage assignment read-model failure");
      }

      if (
        input.failCurriculumCoverageAssignmentsSelect &&
        text.includes("SELECT assignments.external_key, assignments.settings") &&
        text.includes("FROM enterprise_assignments assignments")
      ) {
        throw new Error("simulated curriculum coverage assignment read-model failure");
      }

      if (
        input.failCurriculumCoverageSubmissionsSelect &&
        text.includes("assignments.external_key AS assignment_external_key,\n  submissions.feedback") &&
        text.includes("FROM enterprise_student_submissions submissions")
      ) {
        throw new Error("simulated curriculum coverage submission read-model failure");
      }

      if (
        input.failCurriculumCoverageStandardsSelect &&
        text.includes("record_type = 'curriculum_standard'")
      ) {
        throw new Error("simulated curriculum coverage standards read-model failure");
      }

      if (
        input.failProgressAnalyticsClassroomsSelect &&
        text.includes("FROM enterprise_classrooms classrooms") &&
        text.includes("classrooms.status = 'active'")
      ) {
        throw new Error("simulated progress analytics classroom read-model failure");
      }

      if (
        input.failProgressAnalyticsStudentsSelect &&
        text.includes("FROM enterprise_users students") &&
        text.includes("students.metadata->>'gradeLevel'")
      ) {
        throw new Error("simulated progress analytics student read-model failure");
      }

      if (
        input.failProgressAnalyticsAssignmentsSelect &&
        text.includes("FROM enterprise_assignments assignments") &&
        text.includes("AS classroom_external_key")
      ) {
        throw new Error("simulated progress analytics assignment read-model failure");
      }

      if (
        input.failProgressAnalyticsSubmissionsSelect &&
        text.includes("FROM enterprise_student_submissions submissions")
      ) {
        throw new Error("simulated progress analytics submission read-model failure");
      }

      if (
        input.failProgressAnalyticsStandardsSelect &&
        text.includes("record_type = 'curriculum_standard'")
      ) {
        throw new Error("simulated progress analytics standards read-model failure");
      }

      if (
        input.failStudentAssignmentsStudentSelect &&
        text.includes("FROM enterprise_users students")
      ) {
        throw new Error("simulated student assignments student read-model failure");
      }

      if (
        input.failStudentAssignmentsSelect &&
        text.includes("FROM enterprise_assignments assignments") &&
        text.includes("assignments.settings->>'classroomId' = $2")
      ) {
        throw new Error("simulated student assignments read-model failure");
      }

      if (
        input.failStudentAssignmentsAuditHashSelect &&
        text.includes("SELECT hash") &&
        text.includes("FROM enterprise_audit_log")
      ) {
        throw new Error("simulated student assignments audit hash failure");
      }

      if (
        input.failStudentAssignmentsAuditInsert &&
        text.includes("INSERT INTO enterprise_audit_log")
      ) {
        throw new Error("simulated student assignments audit insert failure");
      }

      if (
        input.failApprovalSubmissionPolicyDecisionInsert &&
        text.includes("INSERT INTO enterprise_policy_decisions")
      ) {
        throw new Error("simulated approval submission policy decision insert failure");
      }

      if (
        input.failApprovalSubmissionOperationalInsert &&
        text.includes("INSERT INTO enterprise_operational_records")
      ) {
        throw new Error("simulated approval submission operational insert failure");
      }

      if (
        input.failApprovalSubmissionAuditInsert &&
        text.includes("INSERT INTO enterprise_audit_log")
      ) {
        throw new Error("simulated approval submission audit insert failure");
      }

      if (
        input.failDataSubjectRequestStatusOperationalUpdate &&
        text.includes("INSERT INTO enterprise_operational_records")
      ) {
        throw new Error("simulated data subject request status operational update failure");
      }

      if (
        input.failPolicyViolationStatusOperationalUpdate &&
        text.includes("INSERT INTO enterprise_operational_records")
      ) {
        throw new Error("simulated policy violation status operational update failure");
      }

      if (
        input.failImplementationChecklistOperationalUpdate &&
        text.includes("INSERT INTO enterprise_operational_records")
      ) {
        throw new Error("simulated implementation checklist operational update failure");
      }

      if (
        input.failRosterImportIssueStatusOperationalUpdate &&
        text.includes("INSERT INTO enterprise_operational_records")
      ) {
        throw new Error("simulated roster import issue status operational update failure");
      }

      if (
        input.failAdminNotificationStatusOperationalUpdate &&
        text.includes("INSERT INTO enterprise_operational_records")
      ) {
        throw new Error("simulated admin notification status operational update failure");
      }

      if (
        input.failApprovalStatusApprovalSelect &&
        text.includes("record_type = 'approval_request'") &&
        text.includes("records.external_key = $2") &&
        text.includes("FOR UPDATE")
      ) {
        throw new Error("simulated approval status approval select failure");
      }

      if (
        input.failApprovalStatusReviewTaskSelect &&
        text.includes("record_type = 'review_task'") &&
        text.includes("payload->>'approvalId' = $2") &&
        text.includes("FOR UPDATE")
      ) {
        throw new Error("simulated approval status review task select failure");
      }

      if (
        input.failApprovalStatusTemplateSelect &&
        text.includes("FROM enterprise_resource_templates templates") &&
        text.includes("FOR UPDATE")
      ) {
        throw new Error("simulated approval status template select failure");
      }

      if (
        input.failApprovalStatusTemplateUpdate &&
        text.includes("UPDATE enterprise_resource_templates templates")
      ) {
        throw new Error("simulated approval status template update failure");
      }

      if (
        input.failApprovalStatusOperationalUpdate &&
        text.includes("INSERT INTO enterprise_operational_records")
      ) {
        throw new Error("simulated approval status operational update failure");
      }

      if (
        input.failApprovalStatusAuditInsert &&
        text.includes("INSERT INTO enterprise_audit_log")
      ) {
        throw new Error("simulated approval status audit insert failure");
      }

      if (
        input.failSessionPolicyExceptionApprovalSessionSelect &&
        text.includes("FROM enterprise_sessions sessions") &&
        text.includes("sessions.external_key = $2") &&
        text.includes("FOR UPDATE")
      ) {
        throw new Error("simulated session policy exception session failure");
      }

      if (
        input.failSessionPolicyExceptionApprovalDuplicateSelect &&
        text.includes("record_type = 'session_policy_exception_approval'") &&
        text.includes("payload->>'sessionId' = $2")
      ) {
        throw new Error("simulated session policy exception duplicate failure");
      }

      if (
        input.failSessionPolicyExceptionApprovalOperationalInsert &&
        text.includes("INSERT INTO enterprise_operational_records")
      ) {
        throw new Error("simulated session policy exception operational insert failure");
      }

      if (
        input.failSessionPolicyExceptionApprovalAuditInsert &&
        text.includes("INSERT INTO enterprise_audit_log")
      ) {
        throw new Error("simulated session policy exception audit insert failure");
      }

      if (
        input.failSessionPolicyExceptionStatusApprovalSelect &&
        text.includes("record_type = 'session_policy_exception_approval'") &&
        text.includes("records.external_key = $2") &&
        text.includes("FOR UPDATE")
      ) {
        throw new Error("simulated session policy exception status select failure");
      }

      if (
        input.failSessionPolicyExceptionStatusOperationalUpdate &&
        text.includes("INSERT INTO enterprise_operational_records")
      ) {
        throw new Error("simulated session policy exception status operational update failure");
      }

      if (
        input.failSessionPolicyExceptionStatusAuditInsert &&
        text.includes("INSERT INTO enterprise_audit_log")
      ) {
        throw new Error("simulated session policy exception status audit insert failure");
      }

      if (
        input.failSessionRevokeSelect &&
        text.includes("FROM enterprise_sessions sessions") &&
        text.includes("sessions.external_key = $2") &&
        text.includes("FOR UPDATE")
      ) {
        throw new Error("simulated session revoke select failure");
      }

      if (
        input.failSessionRevokeUpdate &&
        text.includes("UPDATE enterprise_sessions sessions")
      ) {
        throw new Error("simulated session revoke update failure");
      }

      if (
        input.failSessionRevokeAuditInsert &&
        text.includes("INSERT INTO enterprise_audit_log")
      ) {
        throw new Error("simulated session revoke audit insert failure");
      }

      if (
        input.failUsageReportPlanUsageSelect &&
        text.includes("record_type = 'plan_usage_snapshot'")
      ) {
        throw new Error("simulated usage report plan usage failure");
      }

      if (
        input.failUsageReportPlanLimitSelect &&
        text.includes("record_type = 'plan_limit_event'")
      ) {
        throw new Error("simulated usage report plan-limit failure");
      }

      if (
        input.failUsageReportPolicyViolationSelect &&
        text.includes("record_type = 'policy_violation'")
      ) {
        throw new Error("simulated usage report policy violation failure");
      }

      if (
        input.failLegalPrivacySelect &&
        text.includes("record_type = 'legal_document'")
      ) {
        throw new Error("simulated legal-privacy read-model failure");
      }

      if (
        input.failLmsSyncQueueSelect &&
        text.includes("record_type = 'lms_sync_run'")
      ) {
        throw new Error("simulated LMS sync queue read-model failure");
      }

      if (
        input.failIncidentQueueSelect &&
        text.includes("record_type = 'enterprise_incident'")
      ) {
        throw new Error("simulated incident queue read-model failure");
      }

      if (
        input.failLaunchWorkOrderOrganizationUnitsSelect &&
        text.includes("FROM enterprise_organization_units unit")
      ) {
        throw new Error("simulated launch work-order organization-unit read-model failure");
      }

      if (
        input.failLaunchOperationsPolicySelect &&
        text.includes("FROM enterprise_tenants") &&
        text.includes("settings")
      ) {
        throw new Error("simulated launch operations policy read-model failure");
      }

      if (
        input.failRiskRegisterTenantProfileSelect &&
        text.includes("SELECT external_key, name, billing_status, settings") &&
        text.includes("FROM enterprise_tenants")
      ) {
        throw new Error("simulated risk register tenant profile failure");
      }

      if (
        input.failRiskRegisterOperationalSelect &&
        text.includes("record_type = ANY($2::text[])") &&
        text.includes("payload_sha256") &&
        recordTypes.includes("tenant_health")
      ) {
        throw new Error("simulated risk register operational read-model failure");
      }

      if (
        input.failLaunchWorkOrderQueueSelect &&
        text.includes("record_type = 'launch_work_order'")
      ) {
        throw new Error("simulated launch work-order queue read-model failure");
      }

      if (
        input.failReviewTaskQueueSelect &&
        text.includes("record_type = 'review_task'")
      ) {
        throw new Error("simulated review task queue read-model failure");
      }

      if (
        input.failProcurementTenantProfileSelect &&
        text.includes("SELECT external_key, name, settings") &&
        text.includes("FROM enterprise_tenants")
      ) {
        throw new Error("simulated procurement tenant profile failure");
      }

      if (
        input.failSnapshotTenantCoreSelect &&
        text.includes("SELECT id::text AS id, external_key, name, status, plan") &&
        text.includes("FROM enterprise_tenants")
      ) {
        throw new Error("simulated snapshot tenant core failure");
      }

      if (
        input.failSnapshotOrganizationUnitsCoreSelect &&
        text.includes("unit.grade_bands") &&
        text.includes("FROM enterprise_organization_units unit")
      ) {
        throw new Error("simulated snapshot organization-unit core failure");
      }

      if (
        input.failSnapshotUsersCoreSelect &&
        text.includes("users.metadata") &&
        text.includes("FROM enterprise_users users")
      ) {
        throw new Error("simulated snapshot users core failure");
      }

      if (
        input.failSnapshotSessionsCoreSelect &&
        text.includes("sessions.device_name") &&
        text.includes("FROM enterprise_sessions sessions") &&
        !text.includes("FOR UPDATE")
      ) {
        throw new Error("simulated snapshot sessions core failure");
      }

      if (
        input.failSnapshotClassroomsCoreSelect &&
        text.includes("FROM enterprise_classrooms classrooms") &&
        text.includes("teachers.id::text AS teacher_user_id") &&
        text.includes("classrooms.subject_focus")
      ) {
        throw new Error("simulated snapshot classrooms core failure");
      }

      if (
        input.failSnapshotInvitationsCoreSelect &&
        text.includes("FROM enterprise_invitations invitations") &&
        text.includes("invited_by.id::text AS invited_by_user_id")
      ) {
        throw new Error("simulated snapshot invitations core failure");
      }

      if (
        input.failSnapshotAccessReviewsCoreSelect &&
        text.includes("FROM enterprise_access_reviews reviews") &&
        text.includes("reviews.total_staff_accounts")
      ) {
        throw new Error("simulated snapshot access reviews core failure");
      }

      if (
        input.failSnapshotResourcesCoreSelect &&
        text.includes("FROM enterprise_resources resources") &&
        !text.includes("JOIN enterprise_tenants tenants") &&
        text.includes("resources.governance")
      ) {
        throw new Error("simulated snapshot resources core failure");
      }

      if (
        input.failSnapshotTemplatesCoreSelect &&
        text.includes("FROM enterprise_resource_templates templates") &&
        text.includes("owners.external_key AS owner_external_key") &&
        !text.includes("AND templates.external_key = $2")
      ) {
        throw new Error("simulated snapshot templates core failure");
      }

      if (
        input.failSnapshotAssignmentsCoreSelect &&
        text.includes("FROM enterprise_assignments assignments") &&
        text.includes("resources.external_key AS resource_external_key") &&
        text.includes("has_created_by_reference")
      ) {
        throw new Error("simulated snapshot assignments core failure");
      }

      if (
        input.failSnapshotStudentSubmissionsCoreSelect &&
        text.includes("FROM enterprise_student_submissions submissions") &&
        text.includes("assignments.external_key AS assignment_external_key") &&
        text.includes("has_reviewer_reference")
      ) {
        throw new Error("simulated snapshot student submissions core failure");
      }

      if (
        input.failSnapshotIntegrationsCoreSelect &&
        text.includes("FROM enterprise_integrations") &&
        text.includes("integration_type = 'lms'")
      ) {
        throw new Error("simulated snapshot integrations core failure");
      }

      if (
        input.failSnapshotAiSafetyEvaluationsCoreSelect &&
        text.includes("FROM enterprise_ai_generation_jobs jobs") &&
        text.includes("requesters.external_key AS requested_by_external_key") &&
        text.includes("metadata ? 'aiSafetyEvaluationId'")
      ) {
        throw new Error("simulated snapshot AI safety evaluations core failure");
      }

      if (
        input.failSnapshotPolicyDecisionsCoreSelect &&
        text.includes("FROM enterprise_policy_decisions decisions") &&
        text.includes("actors.external_key AS actor_external_key") &&
        text.includes("decisions.context") &&
        !text.includes("LIMIT $2")
      ) {
        throw new Error("simulated snapshot policy decisions core failure");
      }

      if (
        input.failSnapshotApprovalsOperationalSelect &&
        text.includes("FROM enterprise_operational_records") &&
        text.includes("record_type = 'approval_request'") &&
        text.includes("payload_sha256")
      ) {
        throw new Error("simulated snapshot approvals operational failure");
      }

      if (
        input.failSnapshotAnalyticsOperationalSelect &&
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = 'analytics_snapshot'") &&
        text.includes("payload_sha256") &&
        text.includes("LIMIT 1")
      ) {
        throw new Error("simulated snapshot analytics operational failure");
      }

      if (
        input.failSnapshotCurriculumStandardsOperationalSelect &&
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = 'curriculum_standard'") &&
        text.includes("payload_sha256")
      ) {
        throw new Error("simulated snapshot curriculum standards operational failure");
      }

      if (
        input.failSnapshotLmsSyncRunsOperationalSelect &&
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = 'lms_sync_run'") &&
        text.includes("payload_sha256")
      ) {
        throw new Error("simulated snapshot LMS sync runs operational failure");
      }

      if (
        input.failSnapshotSsoClaimMappingsOperationalSelect &&
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = 'sso_claim_mapping'") &&
        text.includes("payload_sha256")
      ) {
        throw new Error("simulated snapshot SSO claim mappings operational failure");
      }

      if (
        input.failSnapshotIdpDirectoryOperationalSelect &&
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = ANY($2::text[])") &&
        text.includes("payload_sha256") &&
        recordTypes.includes("idp_directory_sync_job")
      ) {
        throw new Error("simulated snapshot IdP directory operational failure");
      }

      if (
        input.failSnapshotRosterOperationalSelect &&
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = ANY($2::text[])") &&
        text.includes("payload_sha256") &&
        recordTypes.includes("roster_sync_job")
      ) {
        throw new Error("simulated snapshot roster operational failure");
      }

      if (
        input.failSnapshotOperationsEvidenceOperationalSelect &&
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = ANY($2::text[])") &&
        text.includes("payload_sha256") &&
        recordTypes.includes("service_health_check")
      ) {
        throw new Error("simulated snapshot operations evidence operational failure");
      }

      if (
        input.failSnapshotComplianceEvidenceOperationalSelect &&
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = ANY($2::text[])") &&
        text.includes("payload_sha256") &&
        recordTypes.includes("legal_document")
      ) {
        throw new Error("simulated snapshot compliance evidence operational failure");
      }

      if (
        input.failSnapshotDataGovernanceBillingOperationalSelect &&
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = ANY($2::text[])") &&
        text.includes("payload_sha256") &&
        recordTypes.includes("plan_usage_snapshot")
      ) {
        throw new Error("simulated snapshot data governance billing operational failure");
      }

      if (
        input.failSnapshotOperationalWorkflowSelect &&
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = ANY($2::text[])") &&
        text.includes("payload_sha256") &&
        recordTypes.includes("launch_work_order")
      ) {
        throw new Error("simulated snapshot operational workflow failure");
      }

      if (
        input.failSnapshotImplementationLifecycleSelect &&
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = ANY($2::text[])") &&
        text.includes("payload_sha256") &&
        recordTypes.includes("launch_readiness")
      ) {
        throw new Error("simulated snapshot implementation lifecycle failure");
      }

      if (
        input.failSnapshotRolePermissionsOperationalSelect &&
        text.includes("FROM enterprise_operational_records") &&
        text.includes("record_type = 'role_permission'") &&
        text.includes("payload_sha256")
      ) {
        throw new Error("simulated snapshot role permissions operational failure");
      }

      if (
        input.failSnapshotPolicyViolationsOperationalSelect &&
        text.includes("FROM enterprise_operational_records") &&
        text.includes("record_type = 'policy_violation'") &&
        text.includes("payload_sha256") &&
        text.includes("ORDER BY order_index ASC NULLS LAST")
      ) {
        throw new Error("simulated snapshot policy violations operational failure");
      }

      if (
        input.failSnapshotCompliancePoliciesOperationalSelect &&
        text.includes("FROM enterprise_operational_records") &&
        text.includes("record_type = 'compliance_policy'") &&
        text.includes("payload_sha256") &&
        text.includes("ORDER BY order_index ASC NULLS LAST")
      ) {
        throw new Error("simulated snapshot compliance policies operational failure");
      }

      if (
        input.failProcurementIdentityCountsSelect &&
        text.includes("FROM enterprise_users users") &&
        text.includes("completed_access_reviews")
      ) {
        throw new Error("simulated procurement identity counts failure");
      }

      if (
        input.failProcurementOperationalSelect &&
        text.includes("record_type = ANY($2::text[])") &&
        recordTypes.includes("service_health_check")
      ) {
        throw new Error("simulated procurement operational read-model failure");
      }

      if (
        input.failProcurementAuditSelect &&
        text.includes("FROM enterprise_audit_log audit")
      ) {
        throw new Error("simulated procurement audit read-model failure");
      }

      if (
        input.failSsoReadinessClaimMappingsSelect &&
        text.includes("record_type = 'sso_claim_mapping'")
      ) {
        throw new Error("simulated SSO readiness claim mapping failure");
      }

      if (
        input.failSsoReadinessStaffSessionsSelect &&
        text.includes("COUNT(DISTINCT staff_sessions.id)::int AS active_staff_sessions")
      ) {
        throw new Error("simulated SSO readiness staff-session failure");
      }

      if (
        input.failSsoReadinessAuditSignalsSelect &&
        text.includes("blocked_session_attempts") &&
        text.includes("FROM enterprise_audit_log audit")
      ) {
        throw new Error("simulated SSO readiness audit-signal failure");
      }

      if (
        input.failIdpDirectoryReadinessSelect &&
        text.includes("record_type = ANY($2::text[])") &&
        recordTypes.includes("idp_directory_sync_job")
      ) {
        throw new Error("simulated IdP directory readiness failure");
      }

      if (
        text.includes("SELECT external_key, name, settings") &&
        text.includes("FROM enterprise_tenants")
      ) {
        return {
          rows: input.procurementTenantProfileRows ?? []
        };
      }

      if (
        text.includes("SELECT id::text AS id, external_key, name, status, plan") &&
        text.includes("FROM enterprise_tenants")
      ) {
        return {
          rows: input.snapshotTenantCoreRows ?? []
        };
      }

      if (
        text.includes("unit.grade_bands") &&
        text.includes("FROM enterprise_organization_units unit")
      ) {
        return {
          rows: input.snapshotOrganizationUnitRows ?? []
        };
      }

      if (
        text.includes("users.metadata") &&
        text.includes("FROM enterprise_users users")
      ) {
        return {
          rows: input.snapshotUserRows ?? []
        };
      }

      if (
        text.includes("sessions.device_name") &&
        text.includes("FROM enterprise_sessions sessions") &&
        !text.includes("FOR UPDATE")
      ) {
        return {
          rows: input.snapshotSessionRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_classrooms classrooms") &&
        text.includes("teachers.id::text AS teacher_user_id") &&
        text.includes("classrooms.subject_focus")
      ) {
        return {
          rows: input.snapshotClassroomRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_invitations invitations") &&
        text.includes("invited_by.id::text AS invited_by_user_id")
      ) {
        return {
          rows: input.snapshotInvitationRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_access_reviews reviews") &&
        text.includes("reviews.total_staff_accounts")
      ) {
        return {
          rows: input.snapshotAccessReviewRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_resources resources") &&
        !text.includes("JOIN enterprise_tenants tenants") &&
        text.includes("resources.governance")
      ) {
        return {
          rows: input.snapshotResourceRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_resource_templates templates") &&
        text.includes("owners.external_key AS owner_external_key") &&
        !text.includes("AND templates.external_key = $2")
      ) {
        return {
          rows: input.snapshotTemplateRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_assignments assignments") &&
        text.includes("resources.external_key AS resource_external_key") &&
        text.includes("has_created_by_reference")
      ) {
        return {
          rows: input.snapshotAssignmentRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_student_submissions submissions") &&
        text.includes("assignments.external_key AS assignment_external_key") &&
        text.includes("has_reviewer_reference")
      ) {
        return {
          rows: input.snapshotStudentSubmissionRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_integrations") &&
        text.includes("integration_type = 'lms'")
      ) {
        return {
          rows: input.snapshotIntegrationRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_ai_generation_jobs jobs") &&
        text.includes("requesters.external_key AS requested_by_external_key") &&
        text.includes("metadata ? 'aiSafetyEvaluationId'")
      ) {
        return {
          rows: input.snapshotAiSafetyEvaluationRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_policy_decisions decisions") &&
        text.includes("actors.external_key AS actor_external_key") &&
        text.includes("decisions.context") &&
        !text.includes("LIMIT $2")
      ) {
        return {
          rows: input.snapshotPolicyDecisionRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_operational_records") &&
        text.includes("record_type = 'role_permission'") &&
        text.includes("payload_sha256")
      ) {
        return {
          rows: input.snapshotRolePermissionRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_operational_records") &&
        text.includes("record_type = 'policy_violation'") &&
        text.includes("payload_sha256") &&
        text.includes("ORDER BY order_index ASC NULLS LAST")
      ) {
        return {
          rows: input.snapshotPolicyViolationRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_operational_records") &&
        text.includes("record_type = 'compliance_policy'") &&
        text.includes("payload_sha256") &&
        text.includes("ORDER BY order_index ASC NULLS LAST")
      ) {
        return {
          rows: input.snapshotCompliancePolicyRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_operational_records") &&
        text.includes("record_type = 'approval_request'") &&
        text.includes("payload_sha256") &&
        !text.includes("FOR UPDATE")
      ) {
        return {
          rows: input.snapshotApprovalRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = 'analytics_snapshot'") &&
        text.includes("payload_sha256") &&
        text.includes("LIMIT 1")
      ) {
        return {
          rows: input.snapshotAnalyticsRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = 'curriculum_standard'") &&
        text.includes("payload_sha256")
      ) {
        return {
          rows: input.snapshotCurriculumStandardRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = 'lms_sync_run'") &&
        text.includes("payload_sha256")
      ) {
        return {
          rows: input.snapshotLmsSyncRunRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = 'sso_claim_mapping'") &&
        text.includes("payload_sha256")
      ) {
        return {
          rows: input.snapshotSsoClaimMappingRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = ANY($2::text[])") &&
        text.includes("payload_sha256") &&
        recordTypes.includes("idp_directory_sync_job")
      ) {
        return {
          rows: input.snapshotIdpDirectoryRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = ANY($2::text[])") &&
        text.includes("payload_sha256") &&
        recordTypes.includes("roster_sync_job")
      ) {
        return {
          rows: input.snapshotRosterRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = ANY($2::text[])") &&
        text.includes("payload_sha256") &&
        recordTypes.includes("service_health_check")
      ) {
        return {
          rows: input.snapshotOperationsEvidenceRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = ANY($2::text[])") &&
        text.includes("payload_sha256") &&
        recordTypes.includes("legal_document")
      ) {
        return {
          rows: input.snapshotComplianceEvidenceRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = ANY($2::text[])") &&
        text.includes("payload_sha256") &&
        recordTypes.includes("plan_usage_snapshot")
      ) {
        return {
          rows: input.snapshotDataGovernanceBillingRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = ANY($2::text[])") &&
        text.includes("payload_sha256") &&
        recordTypes.includes("launch_work_order")
      ) {
        return {
          rows: input.snapshotOperationalWorkflowRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_operational_records") &&
        text.includes("AND deleted_at IS NULL\n  AND record_type = ANY($2::text[])") &&
        text.includes("payload_sha256") &&
        recordTypes.includes("launch_readiness")
      ) {
        return {
          rows: input.snapshotImplementationLifecycleRows ?? []
        };
      }

      if (
        text.includes("SELECT external_key, name, billing_status, settings") &&
        text.includes("FROM enterprise_tenants")
      ) {
        return {
          rows: input.riskRegisterTenantProfileRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_users users") &&
        text.includes("completed_access_reviews")
      ) {
        return {
          rows: input.procurementIdentityCountRows ?? []
        };
      }

      if (text.includes("COUNT(DISTINCT staff_sessions.id)::int AS active_staff_sessions")) {
        return {
          rows: input.ssoReadinessStaffSessionRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_operational_records records") &&
        text.includes("record_type = 'approval_request'") &&
        text.includes("records.external_key = $2") &&
        text.includes("FOR UPDATE")
      ) {
        return {
          rows: input.approvalStatusApprovalRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_operational_records records") &&
        text.includes("record_type = 'review_task'") &&
        text.includes("payload->>'approvalId' = $2") &&
        text.includes("FOR UPDATE")
      ) {
        return {
          rows: input.approvalStatusReviewTaskRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_resource_templates templates") &&
        text.includes("FOR UPDATE")
      ) {
        return {
          rows: input.approvalStatusTemplateRows ?? []
        };
      }

      if (text.includes("UPDATE enterprise_resource_templates templates")) {
        return {
          rows: [{ external_key: values?.[1] }]
        };
      }

      if (
        text.includes("FROM enterprise_operational_records records") &&
        text.includes("record_type = 'session_policy_exception_approval'") &&
        text.includes("records.external_key = $2") &&
        text.includes("FOR UPDATE")
      ) {
        return {
          rows: input.sessionPolicyExceptionStatusApprovalRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_operational_records records") &&
        text.includes("record_type = 'session_policy_exception_approval'") &&
        text.includes("payload->>'sessionId' = $2")
      ) {
        return {
          rows: input.sessionPolicyExceptionApprovalDuplicateRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_sessions sessions") &&
        text.includes("sessions.external_key = $2") &&
        text.includes("FOR UPDATE")
      ) {
        return {
          rows: input.sessionPolicyExceptionApprovalSessionRows ??
            input.sessionRevokeSelectRows ??
            []
        };
      }

      if (
        text.includes("record_type = 'data_subject_request'") &&
        text.includes("records.external_key = $2") &&
        text.includes("FOR UPDATE")
      ) {
        return {
          rows: input.dataSubjectRequestStatusRows ?? []
        };
      }

      if (
        text.includes("record_type = 'policy_violation'") &&
        text.includes("records.external_key = $2") &&
        text.includes("FOR UPDATE")
      ) {
        return {
          rows: input.policyViolationStatusRows ?? []
        };
      }

      if (
        text.includes("record_type = 'implementation_checklist_item'") &&
        text.includes("records.external_key = $2") &&
        text.includes("FOR UPDATE")
      ) {
        return {
          rows: input.implementationChecklistStatusRows ?? []
        };
      }

      if (
        text.includes("record_type = 'roster_import_issue'") &&
        text.includes("records.external_key = $2") &&
        text.includes("FOR UPDATE")
      ) {
        return {
          rows: input.rosterImportIssueStatusRows ?? []
        };
      }

      if (
        text.includes("record_type = 'admin_notification'") &&
        text.includes("records.external_key = $2") &&
        text.includes("FOR UPDATE")
      ) {
        return {
          rows: input.adminNotificationStatusRows ?? []
        };
      }

      if (text.includes("INSERT INTO enterprise_operational_records")) {
        return {
          rows: []
        };
      }

      if (text.includes("UPDATE enterprise_sessions sessions")) {
        return {
          rows: input.sessionRevokeUpdateRows ?? []
        };
      }

      if (text.includes("FROM enterprise_sessions")) {
        return {
          rows: input.sessionRows ?? []
        };
      }

      if (text.includes("FROM enterprise_resource_templates templates")) {
        return {
          rows: input.templateLineageTemplateRows ?? []
        };
      }

      if (
        text.includes("template.assignment.created") &&
        text.includes("SELECT audit.entity_id") &&
        text.includes("FROM enterprise_audit_log audit")
      ) {
        return {
          rows: input.templateLineageAuditRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_assignments assignments") &&
        text.includes("template.assignment.created")
      ) {
        return {
          rows: input.templateLineageAssignmentRows ?? []
        };
      }

      if (text.includes("record_type = 'role_permission'")) {
        return {
          rows: [
            {
              allowed: input.permissionAllowed ?? true
            }
          ]
        };
      }

      if (
        text.includes("SELECT assignments.external_key, assignments.settings") &&
        text.includes("FROM enterprise_assignments assignments")
      ) {
        return {
          rows: input.curriculumCoverageAssignmentRows ?? []
        };
      }

      if (
        text.includes("assignments.external_key AS assignment_external_key,\n  submissions.feedback") &&
        text.includes("FROM enterprise_student_submissions submissions")
      ) {
        return {
          rows: input.curriculumCoverageSubmissionRows ?? []
        };
      }

      if (text.includes("record_type = 'curriculum_standard'")) {
        return {
          rows: input.curriculumCoverageStandardRows ?? input.progressAnalyticsStandardRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_classrooms classrooms") &&
        text.includes("classrooms.status = 'active'")
      ) {
        return {
          rows: input.progressAnalyticsClassroomRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_users students") &&
        text.includes("students.metadata->>'gradeLevel'")
      ) {
        return {
          rows: input.progressAnalyticsStudentRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_assignments assignments") &&
        text.includes("AS classroom_external_key")
      ) {
        return {
          rows: input.progressAnalyticsAssignmentRows ?? []
        };
      }

      if (text.includes("FROM enterprise_student_submissions submissions")) {
        return {
          rows: input.progressAnalyticsSubmissionRows ?? []
        };
      }

      if (text.includes("FROM enterprise_users students")) {
        return {
          rows: input.studentAssignmentStudentRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_assignments assignments") &&
        text.includes("assignments.settings->>'classroomId' = $2")
      ) {
        return {
          rows: input.studentAssignmentRows ?? []
        };
      }

      if (
        text.includes("SELECT hash") &&
        text.includes("FROM enterprise_audit_log")
      ) {
        return {
          rows: input.latestAuditHashRows ?? []
        };
      }

      if (
        text.includes("record_type = ANY($2::text[])") &&
        recordTypes.includes("ai_provider_failover_evidence")
      ) {
        return {
          rows: input.aiOperationsEvidenceRows ?? []
        };
      }

      if (
        text.includes("WITH claimable") &&
        text.includes("UPDATE enterprise_outbox_events events")
      ) {
        return {
          rows: input.aiOutboxClaimRows ?? []
        };
      }

      if (
        text.includes("UPDATE enterprise_outbox_events events") &&
        text.includes("events.status IN ('failed', 'processing')")
      ) {
        return {
          rows: input.aiOutboxRetryRows ?? []
        };
      }

      if (
        text.includes("UPDATE enterprise_outbox_events events") &&
        text.includes("events.id::text = $2") &&
        text.includes("events.status = 'processing'")
      ) {
        return {
          rows: input.aiOutboxDispatchResultRows ?? []
        };
      }

      if (text.includes("FROM enterprise_outbox_events events")) {
        return {
          rows: input.aiOutboxEventRows ?? []
        };
      }

      if (
        text.includes("record_type = ANY($2::text[])") &&
        text.includes("payload_sha256") &&
        recordTypes.includes("customer_success_plan")
      ) {
        return {
          rows: input.renewalEvidenceOperationalRows ?? []
        };
      }

      if (
        text.includes("record_type = ANY($2::text[])") &&
        text.includes("payload_sha256") &&
        recordTypes.includes("report_export")
      ) {
        return {
          rows: input.launchEvidenceOperationalRows ?? []
        };
      }

      if (text.includes("record_type = 'customer_success_plan'")) {
        return {
          rows: input.renewalEvidenceCustomerSuccessPlanRows ?? []
        };
      }

      if (
        text.includes("record_type = ANY($2::text[])") &&
        text.includes("payload_sha256") &&
        recordTypes.includes("tenant_health")
      ) {
        return {
          rows: input.riskRegisterOperationalRows ?? []
        };
      }

      if (
        text.includes("record_type = ANY($2::text[])") &&
        recordTypes.includes("service_health_check")
      ) {
        return {
          rows: input.procurementOperationalRows ?? []
        };
      }

      if (
        text.includes("record_type = ANY($2::text[])") &&
        recordTypes.includes("idp_directory_sync_job")
      ) {
        return {
          rows: input.idpDirectoryReadinessRows ?? []
        };
      }

      if (text.includes("record_type = 'sso_claim_mapping'")) {
        return {
          rows: input.ssoReadinessClaimMappingRows ?? []
        };
      }

      if (text.includes("INSERT INTO enterprise_webhook_events")) {
        return {
          rows: input.aiFalWebhookEventInsertRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_webhook_events events") &&
        text.includes("FOR UPDATE")
      ) {
        return {
          rows: input.aiFalWebhookEventReplayRows ?? []
        };
      }

      if (
        text.includes("UPDATE enterprise_webhook_events events") &&
        text.includes("status = 'received'")
      ) {
        return {
          rows: input.aiFalWebhookEventResetRows ?? []
        };
      }

      if (text.includes("UPDATE enterprise_webhook_events events")) {
        return {
          rows: aiFalWebhookEventStatusRows.length > 0
            ? [aiFalWebhookEventStatusRows.shift() as QueryResultRow]
            : []
        };
      }

      if (
        text.includes("FROM enterprise_ai_generation_jobs jobs") &&
        text.includes("jobs.external_request_id = $2") &&
        text.includes("FOR UPDATE OF jobs")
      ) {
        return {
          rows: input.aiFalWebhookJobRows ?? []
        };
      }

      if (
        text.includes("UPDATE enterprise_ai_generation_jobs") &&
        text.includes("metadata = metadata || $7::jsonb")
      ) {
        return {
          rows: input.aiFalWebhookJobUpdateRows ?? [
            {
              id: values?.[0] ?? "job_ai_generation_001"
            }
          ]
        };
      }

      if (
        text.includes("UPDATE enterprise_ai_budget_ledger") &&
        text.includes("status = 'committed'")
      ) {
        return {
          rows: input.aiFalWebhookBudgetCommitRows ?? [
            {
              id: "budget_worker_fal_commit_001"
            }
          ]
        };
      }

      if (
        text.includes("UPDATE enterprise_ai_budget_ledger") &&
        text.includes("status = 'released'")
      ) {
        return {
          rows: input.aiFalWebhookBudgetReleaseRows ?? [
            {
              id: "budget_worker_fal_release_001"
            }
          ]
        };
      }

      if (text.includes("FROM enterprise_ai_budget_ledger")) {
        return {
          rows: input.aiBudgetUsageRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_ai_generation_jobs jobs") &&
        text.includes("AND jobs.id::text = $2")
      ) {
        return {
          rows: input.aiFalWebhookJobReadbackRows ??
            input.aiJobSubmissionReadbackRows ??
            input.aiJobDetailRows ??
            []
        };
      }

      if (
        text.includes("FROM enterprise_ai_generation_jobs jobs") &&
        text.includes("ORDER BY jobs.created_at DESC, jobs.id DESC")
      ) {
        return {
          rows: input.aiJobRows ?? []
        };
      }

      if (text.includes("INSERT INTO enterprise_ai_providers")) {
        return {
          rows: []
        };
      }

      if (text.includes("INSERT INTO enterprise_ai_model_configs")) {
        return {
          rows: []
        };
      }

      if (
        text.includes("FROM enterprise_ai_provider_credentials credentials") &&
        text.includes("FOR UPDATE")
      ) {
        return {
          rows: input.aiProviderCredentialPreviousRows ?? []
        };
      }

      if (text.includes("INSERT INTO enterprise_ai_provider_credentials")) {
        return {
          rows: input.aiProviderCredentialWriteRows ?? input.aiProviderCredentialRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_ai_model_configs configs") &&
        text.includes("JOIN enterprise_tenants tenants") &&
        text.includes("configs.provider_key = $2") &&
        text.includes("configs.model_id = $3")
      ) {
        return {
          rows: input.aiModelConfigWriteReadbackRows ?? input.aiModelConfigRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_ai_model_configs configs") &&
        text.includes("configs.id::text = $2") &&
        text.includes("FOR UPDATE")
      ) {
        return {
          rows: input.aiModelConfigPolicyRollbackCurrentRows ?? input.aiModelConfigRows ?? []
        };
      }

      if (
        text.includes("UPDATE enterprise_ai_model_configs") &&
        text.includes("cost_policy = $6::jsonb")
      ) {
        return {
          rows: []
        };
      }

      if (
        text.includes("FROM enterprise_ai_model_configs configs") &&
        text.includes("configs.id::text = $2") &&
        !text.includes("FOR UPDATE")
      ) {
        return {
          rows: input.aiModelConfigPolicyRollbackReadbackRows ?? input.aiModelConfigRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_media_assets assets") &&
        !text.includes("INSERT INTO enterprise_outbox_events")
      ) {
        return {
          rows: input.aiMediaAssetRows ?? []
        };
      }

      if (text.includes("INSERT INTO enterprise_media_assets")) {
        return {
          rows: [
            aiFalWebhookMediaAssetRows.shift() ??
              aiMediaAssetRow({
                generationJobId: typeof values?.[1] === "string"
                  ? values[1]
                  : "job_ai_generation_001",
                id: "media_asset_fal_webhook_001",
                storageKey: typeof values?.[3] === "string"
                  ? values[3]
                  : "ai/fal/fal_req_worker_001/1-image.png"
              })
          ]
        };
      }

      if (text.includes("UPDATE enterprise_media_assets assets")) {
        return {
          rows: input.aiMediaAssetLifecycleMutationRows ?? input.aiMediaAssetRows ?? []
        };
      }

      if (
        text.includes("INSERT INTO enterprise_outbox_events") &&
        text.includes("RETURNING id::text AS id, $6::text AS tenant_external_key")
      ) {
        return {
          rows: [
            aiFalWebhookOutboxRows.shift() ??
              aiOutboxEventRow({
                aggregateId: typeof values?.[2] === "string" ? values[2] : undefined,
                aggregateType: typeof values?.[1] === "string"
                  ? values[1]
                  : "ai_generation_job",
                eventType: typeof values?.[3] === "string"
                  ? values[3]
                  : "ai.generation.succeeded",
                id: "outbox_event_fal_webhook_001",
                payload: typeof values?.[4] === "object" && values?.[4] !== null
                  ? values[4] as Record<string, unknown>
                  : undefined
              })
          ]
        };
      }

      if (
        text.includes("INSERT INTO enterprise_outbox_events") &&
        !text.includes("'ai.generation.queued'")
      ) {
        return {
          rows: [
            {
              id: "outbox_event_media_asset_lifecycle_001"
            }
          ]
        };
      }

      if (
        text.includes("INSERT INTO enterprise_api_idempotency_keys")
      ) {
        return {
          rows: input.aiJobSubmissionIdempotencyInsertRows ?? [
            {
              id: "idem_worker_ai_job_001"
            }
          ]
        };
      }

      if (
        text.includes("FROM enterprise_api_idempotency_keys") &&
        text.includes("FOR UPDATE")
      ) {
        return {
          rows: input.aiJobSubmissionIdempotencySelectRows ?? []
        };
      }

      if (
        text.includes("UPDATE enterprise_api_idempotency_keys") &&
        text.includes("status = 'processing'")
      ) {
        return {
          rows: input.aiJobSubmissionIdempotencyRestartRows ?? [
            {
              id: "idem_worker_ai_job_001"
            }
          ]
        };
      }

      if (
        text.includes("UPDATE enterprise_api_idempotency_keys") &&
        text.includes("status = 'completed'")
      ) {
        return {
          rows: input.aiJobSubmissionIdempotencyCompleteRows ?? [
            {
              id: "idem_worker_ai_job_001"
            }
          ]
        };
      }

      if (
        text.includes("FROM enterprise_ai_model_configs configs") &&
        text.includes("configs.status = 'approved'")
      ) {
        return {
          rows: input.aiJobSubmissionModelConfigRows ?? [
            {
              cost_policy: {
                estimatedCostCents: "12.5000",
                tenantMonthlyBudgetCents: "100000.0000"
              },
              id: "model_config_worker_ai_job_001"
            }
          ]
        };
      }

      if (
        text.includes("FROM enterprise_ai_provider_credentials credentials") &&
        text.includes("jsonb_array_length")
      ) {
        return {
          rows: input.aiJobSubmissionCredentialRows ?? [
            {
              id: "credential_worker_ai_job_001"
            }
          ]
        };
      }

      if (text.includes("INSERT INTO enterprise_ai_generation_jobs")) {
        return {
          rows: input.aiJobSubmissionInsertRows ?? [
            {
              id: "job_worker_ai_generation_001"
            }
          ]
        };
      }

      if (text.includes("INSERT INTO enterprise_ai_budget_ledger")) {
        return {
          rows: []
        };
      }

      if (
        text.includes("UPDATE enterprise_ai_provider_credentials") &&
        text.includes("SET status = 'disabled'")
      ) {
        return {
          rows: []
        };
      }

      if (
        text.includes("UPDATE enterprise_ai_provider_credentials") &&
        text.includes("SET last_used_at = now()")
      ) {
        return {
          rows: input.aiJobSubmissionCredentialRows ?? [
            {
              id: "credential_worker_ai_job_001"
            }
          ]
        };
      }

      if (
        text.includes("INSERT INTO enterprise_outbox_events") &&
        text.includes("'ai.generation.queued'")
      ) {
        return {
          rows: input.aiJobSubmissionOutboxRows ?? [
            {
              id: "outbox_event_worker_ai_job_001"
            }
          ]
        };
      }

      if (
        text.includes("FROM enterprise_ai_generation_jobs") &&
        text.includes("jobs.created_at >= now() - ($2::int * interval '1 hour')")
      ) {
        return {
          rows: input.aiProviderObservabilityJobRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_ai_model_configs") &&
        text.includes("configs.provider_key")
      ) {
        return {
          rows: input.aiModelConfigRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_ai_model_configs") &&
        text.includes("cost_policy")
      ) {
        return {
          rows: input.aiBudgetCostPolicyRows ?? []
        };
      }

      if (text.includes("FROM enterprise_policy_decisions")) {
        return {
          rows: input.aiPolicyDecisionRows ?? []
        };
      }

      if (text.includes("FROM enterprise_ai_provider_credentials")) {
        return {
          rows: input.aiProviderCredentialRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_ai_generation_jobs") &&
        text.includes("aiSafetyEvaluationId")
      ) {
        return {
          rows: input.aiSafetyEvaluationRows ?? []
        };
      }

      if (text.includes("record_type = ANY($2::text[])")) {
        return {
          rows: input.continuityRows ?? []
        };
      }

      if (text.includes("record_type = 'support_case'")) {
        return {
          rows: input.supportRows ?? []
        };
      }

      if (text.includes("record_type = 'accessibility_artifact'")) {
        return {
          rows: input.accessibilityRows ?? []
        };
      }

      if (text.includes("record_type = 'analytics_snapshot'")) {
        return {
          rows: input.analyticsRows ?? []
        };
      }

      if (text.includes("record_type = 'launch_readiness'")) {
        return {
          rows: input.implementationReadinessRows ?? []
        };
      }

      if (text.includes("FROM enterprise_resources resources")) {
        return {
          rows: input.resourceRows ?? []
        };
      }

      if (text.includes("record_type = 'plan_usage_snapshot'")) {
        return {
          rows: input.usageReportPlanUsageRows ?? []
        };
      }

      if (text.includes("COUNT(*)::int AS audit_events")) {
        return {
          rows: input.usageReportAuditCountRows ?? [{ audit_events: 0 }]
        };
      }

      if (text.includes("GROUP BY audit.action")) {
        return {
          rows: input.usageReportAuditActionActivityRows ?? []
        };
      }

      if (text.includes("WITH audit_roles AS")) {
        return {
          rows: input.usageReportAuditRoleActivityRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_audit_log audit") &&
        text.includes("LIMIT 10")
      ) {
        return {
          rows: input.usageReportRecentAuditRows ?? []
        };
      }

      if (text.includes("COUNT(*)::int AS blocked_plan_events")) {
        return {
          rows: input.usageReportBlockedPlanEventsCountRows ?? [{ blocked_plan_events: 0 }]
        };
      }

      if (text.includes("record_type = 'plan_limit_event'")) {
        return {
          rows: input.usageReportPlanLimitRows ?? []
        };
      }

      if (text.includes("COUNT(*)::int AS open_policy_violations")) {
        return {
          rows: input.usageReportPolicyViolationCountRows ?? [{ open_policy_violations: 0 }]
        };
      }

      if (text.includes("record_type = 'policy_violation'")) {
        return {
          rows: input.usageReportPolicyViolationRows ?? []
        };
      }

      if (text.includes("record_type = 'legal_document'")) {
        return {
          rows: input.legalPrivacyRows ?? []
        };
      }

      if (text.includes("record_type = 'lms_sync_run'")) {
        return {
          rows: input.lmsSyncRows ?? []
        };
      }

      if (text.includes("record_type = 'enterprise_incident'")) {
        return {
          rows: input.incidentRows ?? []
        };
      }

      if (
        text.includes("SELECT external_key, name, status, billing_status, settings") &&
        text.includes("FROM enterprise_tenants")
      ) {
        return {
          rows: input.launchEvidenceTenantProfileRows ?? []
        };
      }

      if (
        text.includes("unit.settings") &&
        text.includes("FROM enterprise_organization_units unit")
      ) {
        return {
          rows: input.districtLaunchOrganizationUnitRows ?? []
        };
      }

      if (
        text.includes("FROM enterprise_classrooms classrooms") &&
        text.includes("organization_unit_external_key")
      ) {
        return {
          rows: input.districtLaunchClassroomRows ?? []
        };
      }

      if (text.includes("FROM enterprise_organization_units unit")) {
        return {
          rows: input.launchWorkOrderOrganizationUnitRows ?? []
        };
      }

      if (text.includes("FROM enterprise_tenants") && text.includes("settings")) {
        return {
          rows: input.launchOperationsPolicyRows ?? []
        };
      }

      if (text.includes("record_type = 'launch_work_order'")) {
        return {
          rows: input.launchWorkOrderRows ?? []
        };
      }

      if (text.includes("record_type = 'review_task'")) {
        return {
          rows: input.reviewTaskRows ?? []
        };
      }

      if (text.includes("FROM enterprise_audit_log audit")) {
        if (
          text.includes("blocked_session_attempts") &&
          text.includes("latest_evaluation_at")
        ) {
          return {
            rows: input.ssoReadinessAuditSignalsRows ?? []
          };
        }

        return {
          rows: input.auditLogRows ?? input.auditLogIntegrityRows ?? input.procurementAuditRows ?? []
        };
      }

      return {
        rows: text.includes("record_type = 'service_health_check'")
          ? input.rows ?? []
          : []
      };
    }
  );
  const client: PostgresClientLike = {
    connect,
    end,
    query
  };

  return {
    calls,
    client,
    connect,
    end,
    query
  };
}

function operationalRow(input: {
  externalKey: string;
  payload?: Record<string, unknown>;
  recordType: string;
  status?: string;
  title?: string;
  updatedAt?: string;
}): QueryResultRow {
  return {
    external_key: input.externalKey,
    payload: input.payload ?? {},
    record_type: input.recordType,
    status: input.status ?? null,
    title: input.title ?? null,
    updated_at: input.updatedAt ? new Date(input.updatedAt) : new Date("2026-06-25T09:00:00.000Z")
  };
}

function sealedIdpDirectoryOperationalRow(input: {
  externalKey: string;
  payload: Record<string, unknown>;
  recordType: string;
  status?: string;
  tamperDigest?: boolean;
  title?: string;
  updatedAt?: string;
}): QueryResultRow {
  return {
    ...operationalRow({
      externalKey: input.externalKey,
      payload: input.payload,
      recordType: input.recordType,
      status: input.status,
      title: input.title,
      updatedAt: input.updatedAt
    }),
    payload_integrity_version: "canonical-json-sha256-v1",
    payload_sha256: input.tamperDigest
      ? "0".repeat(64)
      : operationalRecordPayloadDigest(input.payload)
  };
}

function generatedResourceRow(input: {
  content?: Record<string, unknown>;
  externalKey?: string;
  governance?: Record<string, unknown>;
  gradeLevel?: string;
  id?: string;
  input?: Record<string, unknown>;
  resourceType?: string;
  subject?: string;
  tenantExternalKey?: string;
  title?: string;
} = {}): QueryResultRow {
  return {
    content: input.content ?? {
      sections: [
        {
          body: "Explain evaporation, condensation, and precipitation.",
          title: "Water cycle mini lesson"
        }
      ],
      source: "runtime:generation"
    },
    created_at: new Date("2026-06-25T10:30:00.000Z"),
    external_key: input.externalKey ?? "resource_runtime_generation_001",
    governance: input.governance ?? {
      riskLevel: "low",
      status: "cleared"
    },
    grade_level: input.gradeLevel ?? "Grade 5",
    id: input.id ?? "resource_uuid_001",
    input: input.input ?? {
      includeAnswerKey: true,
      questionCount: 8
    },
    resource_type: input.resourceType ?? "worksheet",
    subject: input.subject ?? "science",
    tenant_external_key: input.tenantExternalKey ?? "tenant_northview",
    title: input.title ?? "Water cycle worksheet",
    updated_at: new Date("2026-06-25T10:31:00.000Z")
  };
}

function aiGenerationJobRow(input: {
  completedAt?: string | null;
  costCents?: number | string | null;
  createdAt?: string;
  errorMessage?: string | null;
  externalGatewayRequestId?: string | null;
  externalRequestId?: string | null;
  id: string;
  input?: Record<string, unknown>;
  latencyMs?: number | string | null;
  metadata?: Record<string, unknown>;
  modelId?: string;
  output?: unknown;
  promptHash?: string | null;
  providerKey?: string;
  requestedByUserId?: string | null;
  status?: string;
  tenantId?: string;
  updatedAt?: string;
}): QueryResultRow {
  return {
    completed_at: input.completedAt === undefined
      ? new Date("2026-06-25T09:04:00.000Z")
      : input.completedAt === null
        ? null
        : new Date(input.completedAt),
    cost_cents: input.costCents ?? "12.5000",
    created_at: new Date(input.createdAt ?? "2026-06-25T09:00:00.000Z"),
    error_message: input.errorMessage ?? null,
    external_gateway_request_id: input.externalGatewayRequestId ?? null,
    external_request_id: input.externalRequestId ?? "fal_req_001",
    id: input.id,
    input: input.input ?? {
      gradeLevel: "Grade 5",
      resourceType: "worksheet",
      subject: "Mathematics"
    },
    latency_ms: input.latencyMs ?? 2400,
    metadata: input.metadata ?? {
      modality: "text",
      requestClass: "interactive"
    },
    model_id: input.modelId ?? "gemini-3.5-flash",
    output: input.output === undefined
      ? {
          resourceId: "resource_fraction_intervention",
          title: "Fractions intervention worksheet"
        }
      : input.output,
    prompt_hash: input.promptHash ?? "prompt_hash_001",
    provider_key: input.providerKey ?? "google",
    requested_by_external_key: input.requestedByUserId ?? "user_teacher",
    status: input.status ?? "succeeded",
    tenant_external_key: input.tenantId ?? "tenant_northview",
    updated_at: new Date(input.updatedAt ?? "2026-06-25T09:05:00.000Z")
  };
}

function aiMediaAssetRow(input: {
  byteSize?: number | string | null;
  checksum?: string | null;
  contentType?: string;
  createdAt?: string;
  createdByUserId?: string | null;
  deletedAt?: string | null;
  generationJobId?: string | null;
  id: string;
  metadata?: Record<string, unknown>;
  status?: string;
  storageKey?: string;
  storageProvider?: string;
  tenantId?: string;
}): QueryResultRow {
  return {
    byte_size: input.byteSize ?? "2048",
    checksum: input.checksum ?? "a".repeat(64),
    content_type: input.contentType ?? "image/png",
    created_at: new Date(input.createdAt ?? "2026-06-25T09:06:00.000Z"),
    created_by_external_key: input.createdByUserId ?? "user_teacher",
    deleted_at: input.deletedAt === undefined
      ? null
      : input.deletedAt === null
        ? null
        : new Date(input.deletedAt),
    generation_job_id: input.generationJobId ?? "job_ai_generation_001",
    id: input.id,
    metadata: input.metadata ?? {
      modality: "image",
      providerKey: "fal",
      source: "provider_result"
    },
    status: input.status ?? "available",
    storage_key: input.storageKey ?? "tenant_northview/ai/job_ai_generation_001/image.png",
    storage_provider: input.storageProvider ?? "r2",
    tenant_external_key: input.tenantId ?? "tenant_northview"
  };
}

function aiOutboxEventRow(input: {
  aggregateId?: string;
  aggregateType?: string;
  attempts?: number;
  availableAt?: string;
  createdAt?: string;
  eventType?: string;
  id: string;
  lastAttemptedAt?: string | null;
  lastError?: string | null;
  payload?: Record<string, unknown>;
  processedAt?: string | null;
  status?: string;
  tenantId?: string;
}): QueryResultRow {
  return {
    aggregate_id: input.aggregateId ?? "job_ai_generation_001",
    aggregate_type: input.aggregateType ?? "enterprise_ai_generation_job",
    attempts: input.attempts ?? 0,
    available_at: new Date(input.availableAt ?? "2026-06-25T09:05:00.000Z"),
    created_at: new Date(input.createdAt ?? "2026-06-25T09:00:00.000Z"),
    event_type: input.eventType ?? "enterprise.ai.job.completed",
    id: input.id,
    last_attempted_at: input.lastAttemptedAt === undefined
      ? null
      : input.lastAttemptedAt === null
        ? null
        : new Date(input.lastAttemptedAt),
    last_error: input.lastError ?? null,
    payload: input.payload ?? {
      jobId: "job_ai_generation_001",
      providerKey: "fal",
      status: "succeeded"
    },
    processed_at: input.processedAt === undefined
      ? null
      : input.processedAt === null
        ? null
        : new Date(input.processedAt),
    status: input.status ?? "pending",
    tenant_external_key: input.tenantId ?? "tenant_northview"
  };
}

function aiWebhookEventRow(input: {
  errorMessage?: string | null;
  eventType?: string;
  externalEventId?: string;
  headers?: Record<string, unknown>;
  id?: string;
  payload?: Record<string, unknown>;
  processedAt?: string | null;
  receivedAt?: string;
  status?: string;
  tenantId?: string;
} = {}): QueryResultRow {
  const status = input.status ?? "received";

  return {
    error_message: input.errorMessage ?? null,
    event_type: input.eventType ?? "fal.queue.result",
    external_event_id: input.externalEventId ?? "evt_fal_webhook_001",
    headers: input.headers ?? {
      redacted: true,
      "x-digentra-ai-timestamp": "2026-06-25T09:30:00.000Z"
    },
    id: input.id ?? "webhook_event_fal_001",
    payload: input.payload ?? {
      redacted: true,
      requestId: "fal_req_worker_001",
      status: "completed"
    },
    processed_at: input.processedAt === undefined
      ? status === "received"
        ? null
        : new Date("2026-06-25T09:31:00.000Z")
      : input.processedAt === null
        ? null
        : new Date(input.processedAt),
    provider_key: "fal",
    received_at: new Date(input.receivedAt ?? "2026-06-25T09:30:00.000Z"),
    status,
    tenant_external_key: input.tenantId ?? "tenant_northview"
  };
}

function workerEnterpriseSessionRow(input: {
  createdAt?: string;
  deviceName?: string;
  deviceTrustAttestedAt?: string | null;
  deviceTrustLevel?: string | null;
  expiresAt?: string;
  id?: string;
  ipAddress?: string | null;
  lastSeenAt?: string;
  metadata?: Record<string, unknown>;
  revokedAt?: string | null;
  roles?: string[];
  status?: string;
  tenantId?: string;
  userEmail?: string | null;
  userId?: string;
  userName?: string;
} = {}): QueryResultRow {
  return {
    created_at: new Date(input.createdAt ?? "2026-06-25T08:00:00.000Z"),
    device_name: input.deviceName ?? "Managed MacBook",
    device_trust_attested_at: input.deviceTrustAttestedAt === undefined
      ? new Date("2026-06-25T08:05:00.000Z")
      : input.deviceTrustAttestedAt === null
        ? null
        : new Date(input.deviceTrustAttestedAt),
    device_trust_level: input.deviceTrustLevel ?? "managed",
    expires_at: new Date(input.expiresAt ?? "2036-06-25T08:00:00.000Z"),
    external_key: input.id ?? "session_security_target",
    ip_address: input.ipAddress === undefined ? "203.0.113.10" : input.ipAddress,
    last_seen_at: new Date(input.lastSeenAt ?? "2026-06-25T08:30:00.000Z"),
    metadata: input.metadata ?? {},
    revoked_at: input.revokedAt === undefined
      ? null
      : input.revokedAt === null
        ? null
        : new Date(input.revokedAt),
    roles: input.roles ?? ["teacher"],
    status: input.status ?? "active",
    tenant_external_key: input.tenantId ?? "tenant_northview",
    user_email: input.userEmail ?? "teacher@northview.example",
    user_external_key: input.userId ?? "user_teacher",
    user_name: input.userName ?? "Teacher User"
  };
}

function aiModelConfigRow(input: {
  capabilities?: Record<string, unknown>;
  costPolicy?: Record<string, unknown>;
  createdAt?: string;
  displayName?: string;
  id?: string;
  modality?: string;
  modelId?: string;
  providerKey?: string;
  safetyPolicy?: Record<string, unknown>;
  status?: string;
  tenantId?: string;
  updatedAt?: string;
} = {}): QueryResultRow {
  return {
    capabilities: input.capabilities ?? {},
    cost_policy: input.costPolicy ?? {},
    created_at: input.createdAt ?? "2026-06-25T08:00:00.000Z",
    display_name: input.displayName ?? "Gemini Classroom Text",
    id: input.id ?? "model_config_gemini_text_001",
    modality: input.modality ?? "text",
    model_id: input.modelId ?? "gemini-3.5-flash",
    provider_key: input.providerKey ?? "google",
    safety_policy: input.safetyPolicy ?? {},
    status: input.status ?? "approved",
    tenant_external_key: input.tenantId ?? "tenant_northview",
    updated_at: input.updatedAt ?? "2026-06-25T09:00:00.000Z"
  };
}

function aiProviderCredentialRow(input: {
  allowedModalities?: string[];
  createdAt?: string;
  credentialType?: string;
  disabledAt?: string | null;
  displayName?: string;
  externalKey?: string | null;
  id?: string;
  lastUsedAt?: string | null;
  metadata?: Record<string, unknown>;
  providerKey?: string;
  rotatedAt?: string | null;
  rotatedFromCredentialId?: string | null;
  rotationDueAt?: string | null;
  rotationReason?: string | null;
  secretRef?: string;
  status?: string;
  tenantId?: string;
  updatedAt?: string;
} = {}): QueryResultRow {
  const status = input.status ?? "active";
  const rotatedFromCredentialId = input.rotatedFromCredentialId ?? null;
  const rotationReason = input.rotationReason ?? (rotatedFromCredentialId ? "scheduled_rotation" : null);
  const rotatedAt = input.rotatedAt ?? (rotatedFromCredentialId ? "2026-06-25T09:30:00.000Z" : null);

  return {
    allowed_modalities: input.allowedModalities ?? ["text"],
    created_at: new Date(input.createdAt ?? "2026-06-25T08:00:00.000Z"),
    credential_type: input.credentialType ?? "external_vault",
    disabled_at: input.disabledAt === undefined
      ? status === "disabled"
        ? new Date("2026-06-25T09:45:00.000Z")
        : null
      : input.disabledAt === null
        ? null
        : new Date(input.disabledAt),
    display_name: input.displayName ?? "OpenAI Production Vault",
    external_key: input.externalKey === undefined ? "openai-prod" : input.externalKey,
    id: input.id ?? "11111111-1111-4111-8111-111111111111",
    last_used_at: input.lastUsedAt === undefined
      ? null
      : input.lastUsedAt === null
        ? null
        : new Date(input.lastUsedAt),
    metadata: input.metadata ?? {},
    provider_key: input.providerKey ?? "openai",
    rotated_at: rotatedAt === null ? null : new Date(rotatedAt),
    rotated_from_credential_id: rotatedFromCredentialId,
    rotation_due_at: input.rotationDueAt === undefined || input.rotationDueAt === null
      ? null
      : new Date(input.rotationDueAt),
    rotation_reason: rotationReason,
    secret_ref: input.secretRef ?? "vault://openai/raw-provider-secret-ref",
    status,
    tenant_external_key: input.tenantId ?? "tenant_northview",
    updated_at: new Date(input.updatedAt ?? "2026-06-25T09:00:00.000Z")
  };
}

function procurementTenantProfileRow(): QueryResultRow {
  return {
    external_key: "tenant_northview",
    name: "Northview Learning Group",
    settings: {
      securityPolicy: {
        allowedEmailDomains: ["northview.edu", "secure.edu"],
        dataRetentionDays: 730,
        legalHoldEnabled: false
      },
      sso: {
        enforcedForStaff: true,
        provider: "SAML",
        status: "connected"
      }
    }
  };
}

function context() {
  return {
    passThroughOnException: vi.fn(),
    props: {},
    waitUntil: vi.fn()
  };
}

type TestQueueMessage<T = AiOutboxDispatchQueueMessage> = {
  attempts: number;
  body: T;
  ack: () => void;
  retry: (options?: { delaySeconds?: number }) => void;
};

function queueMessage<T = AiOutboxDispatchQueueMessage>(
  body: T,
  attempts = 1
): TestQueueMessage<T> {
  return {
    attempts,
    body,
    ack: vi.fn() as () => void,
    retry: vi.fn() as (options?: { delaySeconds?: number }) => void
  };
}

function aiOutboxDispatchQueueBatch<T = AiOutboxDispatchQueueMessage>(
  messages: TestQueueMessage<T>[]
) {
  return {
    messages,
    queue: "digentra-classroom-ai-outbox-dispatch"
  };
}

function aiOutboxDispatchQueueBinding(input: {
  failSendBatch?: boolean;
  onSendBatch?(messages: { body: AiOutboxDispatchQueueMessage }[]): void;
} = {}): NonNullable<ApiWorkerBindings["AI_OUTBOX_DISPATCH_QUEUE"]> {
  return {
    send: vi.fn(async () => undefined),
    sendBatch: vi.fn(async (messages: Iterable<{ body: AiOutboxDispatchQueueMessage }>) => {
      const batch = [...messages];
      input.onSendBatch?.(batch);

      if (input.failSendBatch) {
        throw new Error("simulated Cloudflare Queue sendBatch failure");
      }

      return undefined;
    })
  };
}

describe("Cloudflare API Worker", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("serves the first migrated read-only health endpoint with enterprise headers", async () => {
    const executionContext = context();
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/health", {
        headers: {
          Origin: "https://app.digentra.example"
        }
      }),
      env,
      executionContext
    );

    await expect(response.json()).resolves.toEqual({
      edge: "cloudflare-workers",
      hyperdriveConfigured: true,
      ok: true,
      releaseChannel: "production",
      runtime: "cloudflare-workers",
      service: "digentra-classroom-api",
      tenantDataQueryCache: "disabled"
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(
      "https://app.digentra.example"
    );
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(response.headers.get("Content-Security-Policy")).toContain("object-src 'none'");
    expect(response.headers.get("Strict-Transport-Security")).toContain("includeSubDomains");
    expect(response.headers.get("X-Digentra-Edge")).toBe("cloudflare-workers");
    expect(response.headers.get("X-Digentra-Edge-Deployment")).toBe("api-worker-preview-sha");
    expect(response.headers.get("X-Digentra-Request-Id")).toBeTruthy();
    expect(executionContext.waitUntil).toHaveBeenCalledOnce();
  });

  it("rejects hosts outside the API Worker allowlist", async () => {
    const response = await apiWorker.fetch(
      new Request("https://evil.digentra.example/api/enterprise/health"),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "host_not_allowed",
      success: false
    });
    expect(response.status).toBe(421);
  });

  it("fails closed when a raw database URL is accidentally bound to the Worker", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/health"),
      ({
        ...env,
        DATABASE_URL: "postgres://must-not-be-in-worker-env"
      } as ApiWorkerBindings),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "forbidden_worker_secret_binding",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("requires Hyperdrive for production readiness without exposing the connection string", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/readyz"),
      {
        ...env,
        HYPERDRIVE: undefined
      },
      context()
    );
    const body = await response.json();

    expect(body).toMatchObject({
      error: "hyperdrive_binding_required",
      ok: false,
      service: "digentra-classroom-api"
    });
    expect(body.checks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "hyperdrive-binding",
          status: "fail"
        })
      ])
    );
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(response.status).toBe(503);
  });

  it("keeps tenant-scoped Hyperdrive query caching fail-closed", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/readyz"),
      {
        ...env,
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      },
      context()
    );

    const body = await response.json();

    expect(body).toMatchObject({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      ok: false,
      service: "digentra-classroom-api"
    });
    expect(body.checks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "tenant-data-hyperdrive-cache",
          status: "fail"
        })
      ])
    );
    expect(response.status).toBe(503);
  });

  it("serves root health for production platform probes", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/health"),
      env,
      context()
    );

    await expect(response.json()).resolves.toMatchObject({
      edge: "cloudflare-workers",
      hyperdriveConfigured: true,
      ok: true,
      releaseChannel: "production",
      service: "digentra-classroom-api"
    });
    expect(response.status).toBe(200);
  });

  it("serves root readiness with live Hyperdrive database proof", async () => {
    const fakeClient = fakePostgresClient();
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/ready", {
        headers: {
          "X-Digentra-Request-Id": "req_worker_ready"
        }
      }),
      env,
      context()
    );
    const body = await response.json() as {
      checks: { details?: { latencyMs?: number }; name: string; status: string }[];
      ok: boolean;
      service: string;
    };

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.service).toBe("digentra-classroom-api");
    expect(body.checks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "database",
          status: "pass"
        })
      ])
    );
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "SELECT 1::int AS ok", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("fails root readiness closed when live Hyperdrive database proof fails", async () => {
    const fakeClient = fakePostgresClient({
      failWorkerDatabaseReadinessSelect: true
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/ready", {
        headers: {
          "X-Digentra-Request-Id": "req_worker_ready_failure"
        }
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toMatchObject({
      error: "worker_database_readiness_unavailable",
      ok: false,
      requestId: "req_worker_ready_failure",
      service: "digentra-classroom-api"
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("requires the metrics token before opening a database client in production", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/metrics"),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "Metrics access token is required.",
      ok: false
    });
    expect(response.headers.get("WWW-Authenticate")).toBe('Bearer realm="digentra-metrics"');
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("fails metrics closed when the production metrics secret is not bound", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/metrics", {
        headers: {
          Authorization: "Bearer metrics_token_12345678901234567890"
        }
      }),
      {
        ...env,
        ENTERPRISE_METRICS_ACCESS_TOKEN: undefined
      },
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "metrics_access_token_not_configured",
      ok: false,
      service: "digentra-classroom-api"
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("serves root metrics with token auth and live database readiness evidence", async () => {
    const fakeClient = fakePostgresClient();
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/metrics", {
        headers: {
          Authorization: "Bearer metrics_token_12345678901234567890",
          "X-Digentra-Request-Id": "req_worker_metrics"
        }
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      database: {
        configured: true,
        required: true,
        status: "pass"
      },
      edge: "cloudflare-workers",
      ok: true,
      requestId: "req_worker_metrics",
      service: "digentra-classroom-api"
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls[0]).toEqual({ text: "SELECT 1::int AS ok", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rejects launch work-order tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/launch-work-orders", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      launchWorkOrderQueuePreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects procurement readiness tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/procurement-readiness", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      procurementReadinessPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects trust evidence tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/reports/trust-evidence", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      trustEvidencePreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects SSO readiness tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/security/sso-readiness", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      ssoReadinessPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects AI evaluation regression tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/evaluation-regressions", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiEvaluationRegressionsPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects AI policy decision tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/policy-decisions", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiPolicyDecisionsPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects AI provider credential tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-credentials", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiProviderCredentialsPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects audit-log integrity tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log/integrity", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      auditLogIntegrityPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects audit-log tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      auditLogPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects AI outbox event tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiOutboxEventsPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects AI job tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects AI media asset tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects AI media asset signed access when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/access", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects AI media asset lifecycle writes when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/quarantine", {
        body: JSON.stringify({ reason: "Moderation hold." }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiMediaAssetsPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects usage report tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/reports/usage", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      usageReportPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid usage report periods before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request(
        "https://api.digentra.example/api/enterprise/reports/usage?periodStart=2026-07-01T00:00:00.000Z&periodEnd=2026-06-01T00:00:00.000Z",
        {
          headers: {
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      ),
      usageReportPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_query_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("keeps the service-health read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the continuity read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/continuity", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_continuity_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the support SLA read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/support-sla", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_support_sla_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the accessibility read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/accessibility", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_accessibility_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the analytics read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/analytics", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_analytics_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the generated resources read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/resources/generated", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_generated_resources_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the usage report read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/reports/usage", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_usage_report_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the audit-log integrity read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log/integrity", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_audit_log_integrity_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the audit-log read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_audit_log_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the legal privacy read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/legal-privacy", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_legal_privacy_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the procurement readiness read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/procurement-readiness", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_procurement_readiness_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the trust evidence read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/reports/trust-evidence", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_trust_evidence_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the SSO readiness read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/security/sso-readiness", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_sso_readiness_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the LMS sync queue read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/lms-sync-queue", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_lms_sync_queue_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the incident queue read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/incidents", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_incident_queue_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the launch work-order queue read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/launch-work-orders", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_launch_work_order_queue_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the review task queue read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/review-tasks", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_review_task_queue_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the enterprise snapshot read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("fails closed for enterprise snapshot when tenant-data Hyperdrive caching is enabled", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("requires Hyperdrive before enterprise snapshot reads can run", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv({
        HYPERDRIVE: undefined
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "hyperdrive_binding_required",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("requires a tenant header before enterprise snapshot reads can run", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot"),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(response.status).toBe(400);
  });

  it("requires a session proof before enterprise snapshot reads can run", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires enterprise.read permission before enterprise snapshot hydration can proceed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      permissionAllowed: false,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(response.status).toBe(403);
    expect(fakeClient.calls.some((call) => call.text.includes("FROM enterprise_sessions"))).toBe(true);
    expect(
      fakeClient.calls.some(
        (call) =>
          call.text.includes("record_type = 'role_permission'") &&
          call.values?.[2] === "enterprise.read"
      )
    ).toBe(true);
  });

  it("returns the enterprise snapshot from the PostgreSQL hydrator without leaking internal authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotAiSafetyEvaluationRows: [snapshotAiSafetyEvaluationCoreRow()],
      snapshotAnalyticsRows: [
        sealedAnalyticsRow({
          payload: snapshotAnalyticsPayload()
        })
      ],
      snapshotApprovalRows: [snapshotApprovalOperationalRow()],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotCompliancePolicyRows: [snapshotCompliancePolicyOperationalRow()],
      snapshotCurriculumStandardRows: [snapshotCurriculumStandardOperationalRow()],
      snapshotIntegrationRows: [snapshotIntegrationCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotLmsSyncRunRows: [snapshotLmsSyncRunOperationalRow()],
      snapshotSsoClaimMappingRows: [snapshotSsoClaimMappingOperationalRow()],
      snapshotIdpDirectoryRows: snapshotIdpDirectoryOperationalRows(),
      snapshotRosterRows: snapshotRosterOperationalRows(),
      snapshotOperationsEvidenceRows: snapshotOperationsEvidenceOperationalRows(),
      snapshotComplianceEvidenceRows: snapshotComplianceEvidenceOperationalRows(),
      snapshotDataGovernanceBillingRows: snapshotDataGovernanceBillingOperationalRows(),
      snapshotOperationalWorkflowRows: snapshotOperationalWorkflowRows(),
      snapshotImplementationLifecycleRows: snapshotImplementationLifecycleRows(),
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotPolicyDecisionRows: [snapshotPolicyDecisionCoreRow()],
      snapshotPolicyViolationRows: [snapshotPolicyViolationOperationalRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotRolePermissionRows: snapshotRolePermissionOperationalRows(),
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [snapshotStudentSubmissionCoreRow()],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    const body = await response.json();
    const snapshot = (body as { snapshot: Record<string, unknown> }).snapshot;
    const expectedSnapshotKeys = [
      "accessReviews",
      "accessibilityArtifacts",
      "adminNotifications",
      "aiSafetyEvaluations",
      "analytics",
      "approvals",
      "assignments",
      "branding",
      "classrooms",
      "compliancePolicies",
      "continuityBackups",
      "curriculumStandards",
      "customerSuccessPlan",
      "dataExports",
      "dataSubjectRequests",
      "enterpriseIncidents",
      "exportPolicy",
      "idpDirectoryEventQueue",
      "idpDirectorySyncJobs",
      "idpDirectorySyncRuns",
      "implementationChecklist",
      "implementationSummary",
      "integrations",
      "invitations",
      "launchOperationsPolicy",
      "launchReadiness",
      "launchSlaDigests",
      "launchWorkOrders",
      "legalDocuments",
      "lmsSyncRuns",
      "organizationUnits",
      "planLimitEvents",
      "planUsage",
      "policyDecisions",
      "policyViolations",
      "reportExports",
      "restoreDrills",
      "retentionRuns",
      "reviewTasks",
      "rolePermissions",
      "rosterImportIssueQueue",
      "rosterImportRuns",
      "rosterSyncJobs",
      "rosterSyncRuns",
      "securityPolicy",
      "serviceHealthChecks",
      "sessionPolicyExceptionApprovals",
      "sessions",
      "sso",
      "ssoClaimMappings",
      "studentSubmissions",
      "students",
      "supportCases",
      "teachers",
      "templates",
      "tenant",
      "tenantHealth",
      "user"
    ].sort();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      snapshot: expect.any(Object),
      success: true
    });
    expect(Object.keys(snapshot).sort()).toEqual(expectedSnapshotKeys);
    expect(snapshot).not.toHaveProperty("actor");
    expect(snapshot).not.toHaveProperty("rootUser");
    expect(snapshot).not.toHaveProperty("resources");
    expect(snapshot.user).toMatchObject({
      id: "user_admin",
      roles: ["owner", "school_admin"],
      tenantId: "tenant_northview"
    });
    expect(snapshot.tenant).toMatchObject({
      id: "tenant_northview",
      name: "Northview School District"
    });
    expect(snapshot.adminNotifications).toHaveLength(1);
    expect(snapshot.implementationChecklist).toHaveLength(3);
    expect(snapshot.sessions).toHaveLength(1);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "enterprise.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_tenants");
    expect(fakeClient.calls[4]?.text).toContain("external_key, name, status, plan");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]?.text).toContain("FROM enterprise_organization_units unit");
    expect(fakeClient.calls[5]?.text).toContain("unit.grade_bands");
    expect(fakeClient.calls[5]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[6]?.text).toContain("FROM enterprise_users users");
    expect(fakeClient.calls[6]?.text).toContain("users.metadata");
    expect(fakeClient.calls[6]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[7]?.text).toContain("FROM enterprise_sessions sessions");
    expect(fakeClient.calls[7]?.text).toContain("sessions.device_name");
    expect(fakeClient.calls[7]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[8]?.text).toContain("FROM enterprise_classrooms classrooms");
    expect(fakeClient.calls[8]?.text).toContain("classrooms.subject_focus");
    expect(fakeClient.calls[8]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[9]?.text).toContain("FROM enterprise_invitations invitations");
    expect(fakeClient.calls[9]?.text).toContain("invited_by.id::text AS invited_by_user_id");
    expect(fakeClient.calls[9]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[10]?.text).toContain("FROM enterprise_access_reviews reviews");
    expect(fakeClient.calls[10]?.text).toContain("reviews.total_staff_accounts");
    expect(fakeClient.calls[10]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[11]?.text).toContain("FROM enterprise_resources resources");
    expect(fakeClient.calls[11]?.text).toContain("resources.governance");
    expect(fakeClient.calls[11]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[12]?.text).toContain("FROM enterprise_resource_templates templates");
    expect(fakeClient.calls[12]?.text).toContain("owners.external_key AS owner_external_key");
    expect(fakeClient.calls[12]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[13]?.text).toContain("FROM enterprise_assignments assignments");
    expect(fakeClient.calls[13]?.text).toContain("resources.external_key AS resource_external_key");
    expect(fakeClient.calls[13]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[14]?.text).toContain("FROM enterprise_student_submissions submissions");
    expect(fakeClient.calls[14]?.text).toContain("assignments.external_key AS assignment_external_key");
    expect(fakeClient.calls[14]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[15]?.text).toContain("FROM enterprise_integrations");
    expect(fakeClient.calls[15]?.text).toContain("integration_type = 'lms'");
    expect(fakeClient.calls[15]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[16]?.text).toContain("FROM enterprise_ai_generation_jobs jobs");
    expect(fakeClient.calls[16]?.text).toContain("requesters.external_key AS requested_by_external_key");
    expect(fakeClient.calls[16]?.text).toContain("metadata ? 'aiSafetyEvaluationId'");
    expect(fakeClient.calls[16]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[17]?.text).toContain("FROM enterprise_policy_decisions decisions");
    expect(fakeClient.calls[17]?.text).toContain("actors.external_key AS actor_external_key");
    expect(fakeClient.calls[17]?.text).toContain("decisions.context");
    expect(fakeClient.calls[17]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[18]?.text).toContain("FROM enterprise_operational_records");
    expect(fakeClient.calls[18]?.text).toContain("record_type = 'policy_violation'");
    expect(fakeClient.calls[18]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[18]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[19]?.text).toContain("FROM enterprise_operational_records");
    expect(fakeClient.calls[19]?.text).toContain("record_type = 'compliance_policy'");
    expect(fakeClient.calls[19]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[19]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[20]?.text).toContain("FROM enterprise_operational_records");
    expect(fakeClient.calls[20]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[20]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[20]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[21]?.text).toContain("FROM enterprise_operational_records");
    expect(fakeClient.calls[21]?.text).toContain("record_type = 'approval_request'");
    expect(fakeClient.calls[21]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[21]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[22]?.text).toContain("FROM enterprise_operational_records");
    expect(fakeClient.calls[22]?.text).toContain("record_type = 'analytics_snapshot'");
    expect(fakeClient.calls[22]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[22]?.text).toContain("LIMIT 1");
    expect(fakeClient.calls[22]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[23]?.text).toContain("FROM enterprise_operational_records");
    expect(fakeClient.calls[23]?.text).toContain("record_type = 'curriculum_standard'");
    expect(fakeClient.calls[23]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[23]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[24]?.text).toContain("FROM enterprise_operational_records");
    expect(fakeClient.calls[24]?.text).toContain("record_type = 'lms_sync_run'");
    expect(fakeClient.calls[24]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[24]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[25]?.text).toContain("FROM enterprise_operational_records");
    expect(fakeClient.calls[25]?.text).toContain("record_type = 'sso_claim_mapping'");
    expect(fakeClient.calls[25]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[25]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[26]?.text).toContain("FROM enterprise_operational_records");
    expect(fakeClient.calls[26]?.text).toContain("record_type = ANY($2::text[])");
    expect(fakeClient.calls[26]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[26]?.values).toEqual([
      expectedTenantUuid,
      ["idp_directory_sync_run", "idp_directory_sync_job", "idp_directory_event"]
    ]);
    expect(fakeClient.calls[27]?.text).toContain("FROM enterprise_operational_records");
    expect(fakeClient.calls[27]?.text).toContain("record_type = ANY($2::text[])");
    expect(fakeClient.calls[27]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[27]?.values).toEqual([
      expectedTenantUuid,
      ["roster_import_run", "roster_sync_job", "roster_sync_run", "roster_import_issue"]
    ]);
    expect(fakeClient.calls[28]?.text).toContain("FROM enterprise_operational_records");
    expect(fakeClient.calls[28]?.text).toContain("record_type = ANY($2::text[])");
    expect(fakeClient.calls[28]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[28]?.values).toEqual([
      expectedTenantUuid,
      ["service_health_check", "continuity_backup", "restore_drill"]
    ]);
    expect(fakeClient.calls[29]?.text).toContain("FROM enterprise_operational_records");
    expect(fakeClient.calls[29]?.text).toContain("record_type = ANY($2::text[])");
    expect(fakeClient.calls[29]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[29]?.values).toEqual([
      expectedTenantUuid,
      ["legal_document", "support_case", "accessibility_artifact"]
    ]);
    expect(fakeClient.calls[30]?.text).toContain("FROM enterprise_operational_records");
    expect(fakeClient.calls[30]?.text).toContain("record_type = ANY($2::text[])");
    expect(fakeClient.calls[30]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[30]?.values).toEqual([
      expectedTenantUuid,
      [
        "plan_usage_snapshot",
        "plan_limit_event",
        "data_export",
        "report_export",
        "data_retention_run",
        "data_subject_request"
      ]
    ]);
    expect(fakeClient.calls[31]?.text).toContain("FROM enterprise_operational_records");
    expect(fakeClient.calls[31]?.text).toContain("record_type = ANY($2::text[])");
    expect(fakeClient.calls[31]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[31]?.values).toEqual([
      expectedTenantUuid,
      [
        "admin_notification",
        "enterprise_incident",
        "launch_work_order",
        "review_task",
        "session_policy_exception_approval"
      ]
    ]);
    expect(fakeClient.calls[32]?.text).toContain("FROM enterprise_operational_records");
    expect(fakeClient.calls[32]?.text).toContain("record_type = ANY($2::text[])");
    expect(fakeClient.calls[32]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[32]?.values).toEqual([
      expectedTenantUuid,
      [
        "implementation_checklist_item",
        "implementation_summary",
        "launch_readiness",
        "launch_sla_digest",
        "tenant_health",
        "customer_success_plan"
      ]
    ]);
    expect(fakeClient.calls[33]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot core hydration when PostgreSQL tenant authority is missing", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotTenantCoreRows: [],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot tenant settings hydration when PostgreSQL SSO authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotTenantCoreRows: [
        snapshotTenantCoreRow({
          settings: {
            ...(snapshotTenantCoreRow().settings as Record<string, unknown>),
            sso: {
              enforcedForStaff: true,
              enforcedForStudents: true,
              provider: "Untrusted IdP",
              status: "connected"
            }
          }
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(fakeClient.calls.some((call) => call.text.includes("FROM enterprise_tenants"))).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot core hydration when PostgreSQL root user authority is missing", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot current-user hydration when PostgreSQL user authority is missing", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow({
          external_key: "user_owner_other",
          id: legacyIdToUuid("enterprise_user", "user_owner_other")
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some((call) => call.text.includes("FROM enterprise_users users"))
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot roster hydration when PostgreSQL classroom authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotClassroomRows: [
        snapshotClassroomCoreRow({
          teacher_external_key: null,
          teacher_user_id: null
        })
      ],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(fakeClient.calls.some((call) => call.text.includes("FROM enterprise_classrooms classrooms"))).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot access hydration when PostgreSQL reviewer authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [
        snapshotAccessReviewCoreRow({
          reviewer_external_key: null,
          reviewer_user_id: null
        })
      ],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(fakeClient.calls.some((call) => call.text.includes("FROM enterprise_access_reviews reviews"))).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot resource hydration when PostgreSQL resource authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotResourceRows: [
        snapshotResourceCoreRow({
          subject: "untrusted_subject"
        })
      ],
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(fakeClient.calls.some((call) => call.text.includes("FROM enterprise_resources resources"))).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot template hydration when PostgreSQL template owner authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotTemplateRows: [
        snapshotTemplateCoreRow({
          owner_external_key: null,
          owner_name: null
        })
      ],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some(
        (call) =>
          call.text.includes("FROM enterprise_resource_templates templates") &&
          call.text.includes("owners.external_key AS owner_external_key")
      )
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot assignment hydration when PostgreSQL resource authority is missing", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotAssignmentRows: [
        snapshotAssignmentCoreRow({
          resource_external_key: null
        })
      ],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some(
        (call) =>
          call.text.includes("FROM enterprise_assignments assignments") &&
          call.text.includes("resources.external_key AS resource_external_key")
      )
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot assignment hydration when PostgreSQL readiness authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotAssignmentRows: [
        snapshotAssignmentCoreRow({
          settings: {
            classroomId: "classroom_northview_ela_4",
            deliveryReadiness: {
              approvalReady: true,
              blockers: [],
              dueDateReady: true,
              lmsReady: true,
              recommendedActions: [],
              resourceReady: true,
              status: "unsafe_status",
              studentVisible: true,
              warnings: []
            },
            studentCompletionRate: 0.25,
            studentVisible: true
          }
        })
      ],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot submission hydration when PostgreSQL student authority is missing", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [
        snapshotStudentSubmissionCoreRow({
          student_external_key: null,
          student_name: null
        })
      ],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some(
        (call) =>
          call.text.includes("FROM enterprise_student_submissions submissions") &&
          call.text.includes("assignments.external_key AS assignment_external_key")
      )
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot submission hydration when PostgreSQL score authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [
        snapshotStudentSubmissionCoreRow({
          feedback: {
            feedback: "Score cannot exceed max score.",
            maxScore: 10,
            score: 11
          }
        })
      ],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot integration hydration when PostgreSQL status authority conflicts with config", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotApprovalRows: [snapshotApprovalOperationalRow()],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotIntegrationRows: [
        snapshotIntegrationCoreRow({
          config: {
            description: "Connected district Google Classroom roster and assignment sync.",
            name: "Google Classroom",
            status: "needs_attention"
          },
          status: "connected"
        })
      ],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotRolePermissionRows: snapshotRolePermissionOperationalRows(),
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [snapshotStudentSubmissionCoreRow()],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some(
        (call) =>
          call.text.includes("FROM enterprise_integrations") &&
          call.text.includes("integration_type = 'lms'")
      )
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot AI safety hydration when PostgreSQL evaluation authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotAiSafetyEvaluationRows: [
        snapshotAiSafetyEvaluationCoreRow({
          output: {
            flags: [
              {
                code: "ai_safety.invalid",
                message: "Invalid status should fail closed.",
                severity: "warning"
              }
            ],
            gradeLevel: "Grade 4",
            inputFingerprint: "resource-fixture-fingerprint",
            promptPolicyVersion: "digentra-resource-policy-2026-06",
            resourceId: "resource_ela_central_idea",
            resourceTitle: "Central Idea Practice",
            resourceType: "worksheet",
            riskLevel: "low",
            sourceTopic: "Central idea",
            status: "unsafe_status",
            subject: "english_language_arts",
            teacherReviewRequired: false
          }
        })
      ],
      snapshotApprovalRows: [snapshotApprovalOperationalRow()],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotIntegrationRows: [snapshotIntegrationCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [snapshotStudentSubmissionCoreRow()],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some(
        (call) =>
          call.text.includes("FROM enterprise_ai_generation_jobs jobs") &&
          call.text.includes("requesters.external_key AS requested_by_external_key") &&
          call.text.includes("metadata ? 'aiSafetyEvaluationId'")
      )
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot policy decision hydration when PostgreSQL effect authority conflicts", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotAiSafetyEvaluationRows: [snapshotAiSafetyEvaluationCoreRow()],
      snapshotApprovalRows: [snapshotApprovalOperationalRow()],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotIntegrationRows: [snapshotIntegrationCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotPolicyDecisionRows: [
        snapshotPolicyDecisionCoreRow({
          context: {
            allowed: false,
            entityId: "resource_ela_central_idea",
            entityType: "resource",
            requiresApproval: false,
            ruleIds: ["policy_rule_resource_review"]
          },
          effect: "allow"
        })
      ],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [snapshotStudentSubmissionCoreRow()],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some(
        (call) =>
          call.text.includes("FROM enterprise_policy_decisions decisions") &&
          call.text.includes("actors.external_key AS actor_external_key") &&
          call.text.includes("decisions.context")
      )
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot approval hydration when PostgreSQL payload digest is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotApprovalRows: [snapshotApprovalOperationalRow({ tamperDigest: true })],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotCompliancePolicyRows: [snapshotCompliancePolicyOperationalRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotRolePermissionRows: snapshotRolePermissionOperationalRows(),
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [snapshotStudentSubmissionCoreRow()],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some(
        (call) =>
          call.text.includes("FROM enterprise_operational_records") &&
          call.text.includes("record_type = 'approval_request'") &&
          call.text.includes("payload_sha256")
      )
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot compliance-policy hydration when PostgreSQL version authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotApprovalRows: [snapshotApprovalOperationalRow()],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotCompliancePolicyRows: [
        snapshotCompliancePolicyOperationalRow({
          payload: {
            action: "resource.generate",
            approvalStatus: "approved",
            description: "Generated classroom resources require curriculum lead review.",
            effect: "require_approval",
            id: "policy_resource_generation_review",
            name: "Generated Resource Review",
            previousVersion: 3,
            severity: "warning",
            status: "enabled",
            tenantId: "tenant_northview",
            updatedAt: "2026-06-21T09:00:00.000Z",
            version: 2
          }
        })
      ],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotPolicyDecisionRows: [snapshotPolicyDecisionCoreRow()],
      snapshotPolicyViolationRows: [snapshotPolicyViolationOperationalRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotRolePermissionRows: snapshotRolePermissionOperationalRows(),
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [snapshotStudentSubmissionCoreRow()],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some(
        (call) =>
          call.text.includes("FROM enterprise_operational_records") &&
          call.text.includes("record_type = 'compliance_policy'") &&
          call.text.includes("payload_sha256")
      )
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot policy-violation hydration when PostgreSQL decision authority conflicts", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotApprovalRows: [snapshotApprovalOperationalRow()],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotCompliancePolicyRows: [snapshotCompliancePolicyOperationalRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotPolicyDecisionRows: [snapshotPolicyDecisionCoreRow()],
      snapshotPolicyViolationRows: [
        snapshotPolicyViolationOperationalRow({
          payload: {
            action: "template.publish",
            actorId: "teacher_northview_001",
            actorName: "Ava Teacher",
            createdAt: "2026-06-21T10:00:45.000Z",
            decisionId: "policy_decision_resource_ela",
            entityId: "resource_ela_central_idea",
            entityType: "resource",
            id: "policy_violation_resource_ela",
            reasons: ["Generated resource requires curriculum lead review."],
            severity: "warning",
            status: "open",
            tenantId: "tenant_northview"
          }
        })
      ],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotRolePermissionRows: snapshotRolePermissionOperationalRows(),
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [snapshotStudentSubmissionCoreRow()],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some(
        (call) =>
          call.text.includes("FROM enterprise_operational_records") &&
          call.text.includes("record_type = 'policy_violation'") &&
          call.text.includes("payload_sha256")
      )
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot role-permission hydration when PostgreSQL matrix authority is incomplete", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotApprovalRows: [snapshotApprovalOperationalRow()],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotCompliancePolicyRows: [snapshotCompliancePolicyOperationalRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotRolePermissionRows: snapshotRolePermissionOperationalRows().filter(
        (row) => row.external_key !== "owner"
      ),
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [snapshotStudentSubmissionCoreRow()],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some(
        (call) =>
          call.text.includes("FROM enterprise_operational_records") &&
          call.text.includes("record_type = 'role_permission'") &&
          call.text.includes("payload_sha256")
      )
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot approval hydration when PostgreSQL approval payload authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotApprovalRows: [
        snapshotApprovalOperationalRow({
          payload: {
            id: "approval_template_ela",
            organizationUnitId: "org_school_northview_elementary",
            requesterName: "Ava Teacher",
            resourceType: "unsafe_resource_type",
            riskFlags: ["Template lineage approval"],
            status: "approved",
            subject: "english_language_arts",
            submittedAt: "2026-06-22T09:00:00.000Z",
            tenantId: "tenant_northview",
            title: "Central Idea Template"
          }
        })
      ],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotCompliancePolicyRows: [snapshotCompliancePolicyOperationalRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotRolePermissionRows: snapshotRolePermissionOperationalRows(),
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [snapshotStudentSubmissionCoreRow()],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot analytics hydration when PostgreSQL payload authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotAiSafetyEvaluationRows: [snapshotAiSafetyEvaluationCoreRow()],
      snapshotAnalyticsRows: [
        sealedAnalyticsRow({
          payload: snapshotAnalyticsPayload({
            resourcesGeneratedThisMonth: -1
          })
        })
      ],
      snapshotApprovalRows: [snapshotApprovalOperationalRow()],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotCompliancePolicyRows: [snapshotCompliancePolicyOperationalRow()],
      snapshotIntegrationRows: [snapshotIntegrationCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotPolicyDecisionRows: [snapshotPolicyDecisionCoreRow()],
      snapshotPolicyViolationRows: [snapshotPolicyViolationOperationalRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotRolePermissionRows: snapshotRolePermissionOperationalRows(),
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [snapshotStudentSubmissionCoreRow()],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some(
        (call) =>
          call.text.includes("FROM enterprise_operational_records") &&
          call.text.includes("record_type = 'analytics_snapshot'") &&
          call.text.includes("payload_sha256") &&
          call.text.includes("LIMIT 1")
      )
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot curriculum standard hydration when PostgreSQL payload authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotAiSafetyEvaluationRows: [snapshotAiSafetyEvaluationCoreRow()],
      snapshotAnalyticsRows: [
        sealedAnalyticsRow({
          payload: snapshotAnalyticsPayload()
        })
      ],
      snapshotApprovalRows: [snapshotApprovalOperationalRow()],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotCompliancePolicyRows: [snapshotCompliancePolicyOperationalRow()],
      snapshotCurriculumStandardRows: [
        snapshotCurriculumStandardOperationalRow({
          payload: {
            code: "ELA.4.R.1",
            description: "Determine central idea and cite supporting details.",
            gradeBand: "Grade 4",
            id: "std_ela_4_reading_01",
            subject: "unsafe_subject",
            tenantId: "tenant_northview"
          }
        })
      ],
      snapshotIntegrationRows: [snapshotIntegrationCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotPolicyDecisionRows: [snapshotPolicyDecisionCoreRow()],
      snapshotPolicyViolationRows: [snapshotPolicyViolationOperationalRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotRolePermissionRows: snapshotRolePermissionOperationalRows(),
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [snapshotStudentSubmissionCoreRow()],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some(
        (call) =>
          call.text.includes("FROM enterprise_operational_records") &&
          call.text.includes("record_type = 'curriculum_standard'") &&
          call.text.includes("payload_sha256")
      )
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot LMS sync hydration when PostgreSQL payload authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotAiSafetyEvaluationRows: [snapshotAiSafetyEvaluationCoreRow()],
      snapshotAnalyticsRows: [
        sealedAnalyticsRow({
          payload: snapshotAnalyticsPayload()
        })
      ],
      snapshotApprovalRows: [snapshotApprovalOperationalRow()],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotCompliancePolicyRows: [snapshotCompliancePolicyOperationalRow()],
      snapshotCurriculumStandardRows: [snapshotCurriculumStandardOperationalRow()],
      snapshotIntegrationRows: [snapshotIntegrationCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotLmsSyncRunRows: [
        snapshotLmsSyncRunOperationalRow({
          payload: {
            assignmentId: "assignment_ela_central_idea",
            assignmentTitle: "Central Idea Assignment",
            attempt: 4,
            completedAt: "2026-06-24T10:10:00.000Z",
            id: "lms_run_assignment_ela_synced",
            integrationId: "integration_google_classroom",
            integrationName: "Google Classroom",
            maxAttempts: 3,
            queuedAt: "2026-06-24T10:00:00.000Z",
            startedAt: "2026-06-24T10:05:00.000Z",
            status: "synced",
            tenantId: "tenant_northview"
          }
        })
      ],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotPolicyDecisionRows: [snapshotPolicyDecisionCoreRow()],
      snapshotPolicyViolationRows: [snapshotPolicyViolationOperationalRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotRolePermissionRows: snapshotRolePermissionOperationalRows(),
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [snapshotStudentSubmissionCoreRow()],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some(
        (call) =>
          call.text.includes("FROM enterprise_operational_records") &&
          call.text.includes("record_type = 'lms_sync_run'") &&
          call.text.includes("payload_sha256")
      )
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot SSO claim mapping hydration when PostgreSQL payload authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotAiSafetyEvaluationRows: [snapshotAiSafetyEvaluationCoreRow()],
      snapshotAnalyticsRows: [
        sealedAnalyticsRow({
          payload: snapshotAnalyticsPayload()
        })
      ],
      snapshotApprovalRows: [snapshotApprovalOperationalRow()],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotCompliancePolicyRows: [snapshotCompliancePolicyOperationalRow()],
      snapshotCurriculumStandardRows: [snapshotCurriculumStandardOperationalRow()],
      snapshotIntegrationRows: [snapshotIntegrationCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotLmsSyncRunRows: [snapshotLmsSyncRunOperationalRow()],
      snapshotSsoClaimMappingRows: [
        snapshotSsoClaimMappingOperationalRow({
          payload: {
            allowStudentAccess: false,
            assignedRoles: ["teacher"],
            createdAt: "2026-06-23T09:00:00.000Z",
            id: "claim_mapping_staff_domain",
            matchType: "claim",
            matchValue: "Science",
            status: "enabled",
            tenantId: "tenant_northview",
            updatedAt: "2026-06-24T09:00:00.000Z",
            updatedByName: "Northview Admin"
          }
        })
      ],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotPolicyDecisionRows: [snapshotPolicyDecisionCoreRow()],
      snapshotPolicyViolationRows: [snapshotPolicyViolationOperationalRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotRolePermissionRows: snapshotRolePermissionOperationalRows(),
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [snapshotStudentSubmissionCoreRow()],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some(
        (call) =>
          call.text.includes("FROM enterprise_operational_records") &&
          call.text.includes("record_type = 'sso_claim_mapping'") &&
          call.text.includes("payload_sha256")
      )
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot IdP directory hydration when PostgreSQL payload authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotAiSafetyEvaluationRows: [snapshotAiSafetyEvaluationCoreRow()],
      snapshotAnalyticsRows: [
        sealedAnalyticsRow({
          payload: snapshotAnalyticsPayload()
        })
      ],
      snapshotApprovalRows: [snapshotApprovalOperationalRow()],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotCompliancePolicyRows: [snapshotCompliancePolicyOperationalRow()],
      snapshotCurriculumStandardRows: [snapshotCurriculumStandardOperationalRow()],
      snapshotIdpDirectoryRows: [
        snapshotIdpDirectorySyncRunOperationalRow(),
        snapshotIdpDirectorySyncJobOperationalRow(),
        snapshotIdpDirectoryEventOperationalRow({
          payload: {
            adapter: "okta_scim",
            attempts: 4,
            createdAt: "2026-06-24T09:15:00.000Z",
            deprovisionMissingUsers: true,
            id: "idp_event_okta_queued",
            jobId: "idp_job_okta_daily",
            maxAttempts: 3,
            mode: "apply",
            payloadHash: "sha256:idp-event-okta-queued",
            providerName: "Okta SCIM",
            status: "queued",
            tenantId: "tenant_northview",
            trigger: "scheduled",
            updatedAt: "2026-06-24T09:15:00.000Z",
            userCount: 1,
            users: [snapshotIdpDirectorySampleUser()]
          }
        })
      ],
      snapshotIntegrationRows: [snapshotIntegrationCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotLmsSyncRunRows: [snapshotLmsSyncRunOperationalRow()],
      snapshotSsoClaimMappingRows: [snapshotSsoClaimMappingOperationalRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotPolicyDecisionRows: [snapshotPolicyDecisionCoreRow()],
      snapshotPolicyViolationRows: [snapshotPolicyViolationOperationalRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotRolePermissionRows: snapshotRolePermissionOperationalRows(),
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [snapshotStudentSubmissionCoreRow()],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some(
        (call) =>
          call.text.includes("FROM enterprise_operational_records") &&
          call.text.includes("record_type = ANY($2::text[])") &&
          call.text.includes("payload_sha256")
      )
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot roster hydration when PostgreSQL payload authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotAiSafetyEvaluationRows: [snapshotAiSafetyEvaluationCoreRow()],
      snapshotAnalyticsRows: [
        sealedAnalyticsRow({
          payload: snapshotAnalyticsPayload()
        })
      ],
      snapshotApprovalRows: [snapshotApprovalOperationalRow()],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotCompliancePolicyRows: [snapshotCompliancePolicyOperationalRow()],
      snapshotCurriculumStandardRows: [snapshotCurriculumStandardOperationalRow()],
      snapshotIdpDirectoryRows: snapshotIdpDirectoryOperationalRows(),
      snapshotIntegrationRows: [snapshotIntegrationCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotLmsSyncRunRows: [snapshotLmsSyncRunOperationalRow()],
      snapshotRosterRows: [
        snapshotRosterImportRunOperationalRow(),
        snapshotRosterSyncJobOperationalRow(),
        snapshotRosterSyncRunOperationalRow(),
        snapshotRosterImportIssueOperationalRow({
          payload: {
            createdAt: "2026-06-24T10:00:00.000Z",
            id: "roster_import_issue_resolved",
            importRunId: "roster_import_run_apply_completed",
            issue: snapshotRosterImportIssuePayload({
              level: "error",
              message: "Student classroom was not found.",
              rowIndex: 1,
              rowType: "student"
            }),
            status: "resolved",
            tenantId: "tenant_northview"
          },
          status: "resolved"
        })
      ],
      snapshotSsoClaimMappingRows: [snapshotSsoClaimMappingOperationalRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotPolicyDecisionRows: [snapshotPolicyDecisionCoreRow()],
      snapshotPolicyViolationRows: [snapshotPolicyViolationOperationalRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotRolePermissionRows: snapshotRolePermissionOperationalRows(),
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [snapshotStudentSubmissionCoreRow()],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some((call) => {
        const recordTypes = Array.isArray(call.values?.[1]) ? call.values[1] : [];

        return (
          call.text.includes("FROM enterprise_operational_records") &&
          call.text.includes("record_type = ANY($2::text[])") &&
          call.text.includes("payload_sha256") &&
          recordTypes.includes("roster_sync_job")
        );
      })
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot operations evidence hydration when PostgreSQL payload authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotAiSafetyEvaluationRows: [snapshotAiSafetyEvaluationCoreRow()],
      snapshotAnalyticsRows: [
        sealedAnalyticsRow({
          payload: snapshotAnalyticsPayload()
        })
      ],
      snapshotApprovalRows: [snapshotApprovalOperationalRow()],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotCompliancePolicyRows: [snapshotCompliancePolicyOperationalRow()],
      snapshotCurriculumStandardRows: [snapshotCurriculumStandardOperationalRow()],
      snapshotIdpDirectoryRows: snapshotIdpDirectoryOperationalRows(),
      snapshotIntegrationRows: [snapshotIntegrationCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotLmsSyncRunRows: [snapshotLmsSyncRunOperationalRow()],
      snapshotOperationsEvidenceRows: [
        snapshotServiceHealthOperationalRow({
          payload: {
            category: "core_api",
            checkedAt: "2026-06-25T08:00:00.000Z",
            evidence: ["Core API latency degradation detected."],
            id: "svc_core_api",
            latencyMs: 2100,
            name: "Core API",
            ownerRole: "owner",
            status: "degraded",
            tenantId: "tenant_northview",
            uptimePercent: 97.5
          },
          status: "degraded"
        }),
        snapshotContinuityBackupOperationalRow(),
        snapshotRestoreDrillOperationalRow()
      ],
      snapshotSsoClaimMappingRows: [snapshotSsoClaimMappingOperationalRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotPolicyDecisionRows: [snapshotPolicyDecisionCoreRow()],
      snapshotPolicyViolationRows: [snapshotPolicyViolationOperationalRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotRolePermissionRows: snapshotRolePermissionOperationalRows(),
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [snapshotStudentSubmissionCoreRow()],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some(
        (call) => {
          const recordTypes = Array.isArray(call.values?.[1]) ? call.values[1] : [];

          return (
            call.text.includes("FROM enterprise_operational_records") &&
            call.text.includes("record_type = ANY($2::text[])") &&
            call.text.includes("payload_sha256") &&
            recordTypes.includes("service_health_check")
          );
        }
      )
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot compliance evidence hydration when PostgreSQL payload authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotAiSafetyEvaluationRows: [snapshotAiSafetyEvaluationCoreRow()],
      snapshotAnalyticsRows: [
        sealedAnalyticsRow({
          payload: snapshotAnalyticsPayload()
        })
      ],
      snapshotApprovalRows: [snapshotApprovalOperationalRow()],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotComplianceEvidenceRows: [
        snapshotLegalDocumentOperationalRow(),
        snapshotSupportCaseOperationalRow({
          payload: {
            category: "technical",
            channel: "chat",
            createdAt: "2026-06-21T09:00:00.000Z",
            description: "Critical support case breached the first response SLA.",
            escalationLevel: 1,
            evidence: ["SLA breach detected by support monitor."],
            firstRespondedAt: "2026-06-21T12:30:00.000Z",
            firstResponseDueAt: "2026-06-21T10:00:00.000Z",
            id: "support_case_breached",
            ownerRole: "school_admin",
            priority: "p2",
            requesterName: "Northview Admin",
            requesterRole: "school_admin",
            resolutionDueAt: "2026-06-22T10:00:00.000Z",
            slaStatus: "breached",
            status: "in_progress",
            tenantId: "tenant_northview",
            title: "Support SLA breach"
          },
          status: "in_progress"
        }),
        snapshotAccessibilityArtifactOperationalRow()
      ],
      snapshotCompliancePolicyRows: [snapshotCompliancePolicyOperationalRow()],
      snapshotCurriculumStandardRows: [snapshotCurriculumStandardOperationalRow()],
      snapshotIdpDirectoryRows: snapshotIdpDirectoryOperationalRows(),
      snapshotIntegrationRows: [snapshotIntegrationCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotLmsSyncRunRows: [snapshotLmsSyncRunOperationalRow()],
      snapshotOperationsEvidenceRows: snapshotOperationsEvidenceOperationalRows(),
      snapshotSsoClaimMappingRows: [snapshotSsoClaimMappingOperationalRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotPolicyDecisionRows: [snapshotPolicyDecisionCoreRow()],
      snapshotPolicyViolationRows: [snapshotPolicyViolationOperationalRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotRolePermissionRows: snapshotRolePermissionOperationalRows(),
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [snapshotStudentSubmissionCoreRow()],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some(
        (call) => {
          const recordTypes = Array.isArray(call.values?.[1]) ? call.values[1] : [];

          return (
            call.text.includes("FROM enterprise_operational_records") &&
            call.text.includes("record_type = ANY($2::text[])") &&
            call.text.includes("payload_sha256") &&
            recordTypes.includes("legal_document")
          );
        }
      )
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot data governance billing hydration when PostgreSQL payload authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotAiSafetyEvaluationRows: [snapshotAiSafetyEvaluationCoreRow()],
      snapshotAnalyticsRows: [
        sealedAnalyticsRow({
          payload: snapshotAnalyticsPayload()
        })
      ],
      snapshotApprovalRows: [snapshotApprovalOperationalRow()],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotComplianceEvidenceRows: snapshotComplianceEvidenceOperationalRows(),
      snapshotCompliancePolicyRows: [snapshotCompliancePolicyOperationalRow()],
      snapshotCurriculumStandardRows: [snapshotCurriculumStandardOperationalRow()],
      snapshotDataGovernanceBillingRows: [
        snapshotPlanUsageOperationalRow(),
        snapshotPlanLimitEventOperationalRow({
          payload: {
            createdAt: "2026-06-25T08:40:00.000Z",
            currentValue: 58,
            id: "limit_teacher_seats_blocked",
            limitValue: 60,
            message: "Teacher seat usage incorrectly blocked below limit.",
            metric: "teacher_seats",
            status: "blocked",
            tenantId: "tenant_northview"
          },
          status: "blocked"
        }),
        snapshotDataExportOperationalRow(),
        snapshotReportExportOperationalRow(),
        snapshotRetentionRunOperationalRow(),
        snapshotDataSubjectRequestOperationalRow()
      ],
      snapshotIdpDirectoryRows: snapshotIdpDirectoryOperationalRows(),
      snapshotIntegrationRows: [snapshotIntegrationCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotLmsSyncRunRows: [snapshotLmsSyncRunOperationalRow()],
      snapshotOperationsEvidenceRows: snapshotOperationsEvidenceOperationalRows(),
      snapshotSsoClaimMappingRows: [snapshotSsoClaimMappingOperationalRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotPolicyDecisionRows: [snapshotPolicyDecisionCoreRow()],
      snapshotPolicyViolationRows: [snapshotPolicyViolationOperationalRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotRolePermissionRows: snapshotRolePermissionOperationalRows(),
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [snapshotStudentSubmissionCoreRow()],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some((call) => {
        const recordTypes = Array.isArray(call.values?.[1]) ? call.values[1] : [];

        return (
          call.text.includes("FROM enterprise_operational_records") &&
          call.text.includes("record_type = ANY($2::text[])") &&
          call.text.includes("payload_sha256") &&
          recordTypes.includes("plan_usage_snapshot")
        );
      })
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot operational workflow hydration when PostgreSQL payload authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotAiSafetyEvaluationRows: [snapshotAiSafetyEvaluationCoreRow()],
      snapshotAnalyticsRows: [
        sealedAnalyticsRow({
          payload: snapshotAnalyticsPayload()
        })
      ],
      snapshotApprovalRows: [snapshotApprovalOperationalRow()],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotComplianceEvidenceRows: snapshotComplianceEvidenceOperationalRows(),
      snapshotCompliancePolicyRows: [snapshotCompliancePolicyOperationalRow()],
      snapshotCurriculumStandardRows: [snapshotCurriculumStandardOperationalRow()],
      snapshotDataGovernanceBillingRows: snapshotDataGovernanceBillingOperationalRows(),
      snapshotIdpDirectoryRows: snapshotIdpDirectoryOperationalRows(),
      snapshotIntegrationRows: [snapshotIntegrationCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotLmsSyncRunRows: [snapshotLmsSyncRunOperationalRow()],
      snapshotOperationalWorkflowRows: [
        snapshotAdminNotificationOperationalRow(),
        snapshotEnterpriseIncidentOperationalRow(),
        snapshotLaunchWorkOrderOperationalRow(),
        snapshotReviewTaskOperationalRow(),
        snapshotSessionPolicyExceptionApprovalOperationalRow({
          payload: {
            createdAt: "2026-06-25T10:00:00.000Z",
            deviceName: "Admin MacBook",
            exceptionTtlHours: 8,
            id: "session_exception_approved_missing_review",
            ipAddress: "203.0.113.10",
            mobileRecoveryRequired: true,
            privilegedSession: true,
            reasonCodes: ["new_device", "high_risk_ip"],
            recommendedAction: "Require owner approval before privileged access continues.",
            requestedById: "user_001",
            requestedByName: "Northview Admin",
            reviewDueAt: "2026-06-25T12:00:00.000Z",
            riskLevel: "high",
            riskScore: 86,
            sessionId: "session_001",
            status: "approved",
            tenantId: "tenant_northview",
            userId: "user_001",
            userName: "Northview Admin"
          },
          status: "approved"
        })
      ],
      snapshotOperationsEvidenceRows: snapshotOperationsEvidenceOperationalRows(),
      snapshotSsoClaimMappingRows: [snapshotSsoClaimMappingOperationalRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotPolicyDecisionRows: [snapshotPolicyDecisionCoreRow()],
      snapshotPolicyViolationRows: [snapshotPolicyViolationOperationalRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotRolePermissionRows: snapshotRolePermissionOperationalRows(),
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [snapshotStudentSubmissionCoreRow()],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some((call) => {
        const recordTypes = Array.isArray(call.values?.[1]) ? call.values[1] : [];

        return (
          call.text.includes("FROM enterprise_operational_records") &&
          call.text.includes("record_type = ANY($2::text[])") &&
          call.text.includes("payload_sha256") &&
          recordTypes.includes("session_policy_exception_approval")
        );
      })
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back enterprise snapshot implementation lifecycle hydration when PostgreSQL payload authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      snapshotAccessReviewRows: [snapshotAccessReviewCoreRow()],
      snapshotAiSafetyEvaluationRows: [snapshotAiSafetyEvaluationCoreRow()],
      snapshotAnalyticsRows: [
        sealedAnalyticsRow({
          payload: snapshotAnalyticsPayload()
        })
      ],
      snapshotApprovalRows: [snapshotApprovalOperationalRow()],
      snapshotAssignmentRows: [snapshotAssignmentCoreRow()],
      snapshotClassroomRows: [snapshotClassroomCoreRow()],
      snapshotComplianceEvidenceRows: snapshotComplianceEvidenceOperationalRows(),
      snapshotCompliancePolicyRows: [snapshotCompliancePolicyOperationalRow()],
      snapshotCurriculumStandardRows: [snapshotCurriculumStandardOperationalRow()],
      snapshotDataGovernanceBillingRows: snapshotDataGovernanceBillingOperationalRows(),
      snapshotIdpDirectoryRows: snapshotIdpDirectoryOperationalRows(),
      snapshotImplementationLifecycleRows: snapshotImplementationLifecycleRows({
        malformedLaunchReadiness: true
      }),
      snapshotIntegrationRows: [snapshotIntegrationCoreRow()],
      snapshotInvitationRows: [snapshotInvitationCoreRow()],
      snapshotLmsSyncRunRows: [snapshotLmsSyncRunOperationalRow()],
      snapshotOperationalWorkflowRows: snapshotOperationalWorkflowRows(),
      snapshotOperationsEvidenceRows: snapshotOperationsEvidenceOperationalRows(),
      snapshotSsoClaimMappingRows: [snapshotSsoClaimMappingOperationalRow()],
      snapshotOrganizationUnitRows: [snapshotOrganizationUnitCoreRow()],
      snapshotPolicyDecisionRows: [snapshotPolicyDecisionCoreRow()],
      snapshotPolicyViolationRows: [snapshotPolicyViolationOperationalRow()],
      snapshotResourceRows: [snapshotResourceCoreRow()],
      snapshotRolePermissionRows: snapshotRolePermissionOperationalRows(),
      snapshotSessionRows: [snapshotSessionRow(sessionProof)],
      snapshotStudentSubmissionRows: [snapshotStudentSubmissionCoreRow()],
      snapshotTemplateRows: [snapshotTemplateCoreRow()],
      snapshotTenantCoreRows: [snapshotTenantCoreRow()],
      snapshotUserRows: [
        snapshotRootUserRow(),
        snapshotTeacherUserRow(),
        snapshotStudentUserRow()
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/snapshot", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      snapshotPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_snapshot_read_model_unavailable",
      success: false
    });
    expect(response.status).toBe(503);
    expect(
      fakeClient.calls.some((call) => {
        const recordTypes = Array.isArray(call.values?.[1]) ? call.values[1] : [];

        return (
          call.text.includes("FROM enterprise_operational_records") &&
          call.text.includes("record_type = ANY($2::text[])") &&
          call.text.includes("payload_sha256") &&
          recordTypes.includes("launch_readiness")
        );
      })
    ).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps the AI operations evidence read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/operations-evidence", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_operations_evidence_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI budget read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/budget", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_budget_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI evaluation regression read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/evaluation-regressions", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_evaluation_regressions_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI policy decisions read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/policy-decisions", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_policy_decisions_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI provider credentials read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-credentials", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_provider_credentials_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI outbox events read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_outbox_events_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI jobs read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_jobs_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI job detail read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs/job_ai_generation_001", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_jobs_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI media assets read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_media_assets_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps AI media asset signed access disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/access", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_media_asset_access_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps AI media asset lifecycle writes disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/quarantine", {
        body: JSON.stringify({ reason: "Moderation hold." }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_media_asset_lifecycle_write_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI model configs read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/model-configs", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_model_configs_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI provider observability read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-observability", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_provider_observability_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("keeps the AI safety evaluations read model disabled in production by default", async () => {
    const response = await apiWorker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai-safety/evaluations", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "worker_ai_safety_evaluations_read_model_route_disabled",
      success: false
    });
    expect(response.status).toBe(503);
  });

  it("requires a session proof before production service-health reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      {
        ...env,
        ENABLE_WORKER_SERVICE_HEALTH_READ_MODEL: "true"
      },
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before continuity reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/continuity", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      continuityPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before support SLA reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/support-sla", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      supportSlaPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before accessibility reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/accessibility", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      accessibilityPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before analytics reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/analytics", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      analyticsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before generated resource reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/resources/generated", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      generatedResourcesPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before usage report reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/reports/usage", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      usageReportPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before trust evidence reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/reports/trust-evidence", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      trustEvidencePreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before audit-log integrity can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log/integrity", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      auditLogIntegrityPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before audit-log reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      auditLogPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI budget reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/budget", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiBudgetPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI model configs can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/model-configs", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiModelConfigsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI provider observability can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-observability", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiProviderObservabilityPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI evaluation regressions can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/evaluation-regressions", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiEvaluationRegressionsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI policy decisions can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/policy-decisions", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiPolicyDecisionsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI provider credentials can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-credentials", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiProviderCredentialsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI outbox events can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiOutboxEventsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI jobs can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI job detail can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs/job_ai_generation_001", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI media assets can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI media asset signed access can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/access", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI media asset lifecycle writes can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/quarantine", {
        body: JSON.stringify({ reason: "Moderation hold." }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects repeated AI policy decision limit parameters before opening PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/policy-decisions?limit=2&limit=3", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiPolicyDecisionsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_query_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI jobs limit parameters before opening PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs?limit=0", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_query_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI media asset limit parameters before opening PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets?limit=0", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_query_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI media asset signed access query parameters before opening PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/access?expiresInSeconds=59", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_query_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI media asset signed access path parameters before opening PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media*asset/access", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI media asset lifecycle path parameters before opening PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media*asset/quarantine", {
        body: JSON.stringify({ reason: "Moderation hold." }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI media asset lifecycle bodies before opening PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/quarantine", {
        body: JSON.stringify({ reason: "", secret: "should-not-pass" }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI job detail path parameters before opening PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs/bad,secret", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI outbox event status filters before opening PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events?status=deadletter", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiOutboxEventsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_query_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI safety evaluations can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai-safety/evaluations", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiSafetyEvaluationsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before legal privacy reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/legal-privacy", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      legalPrivacyPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before LMS sync queue reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/lms-sync-queue", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      lmsSyncQueuePreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before incident queue reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/incidents", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      incidentQueuePreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before launch work-order queue reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/launch-work-orders", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      launchWorkOrderQueuePreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before review task queue reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/review-tasks", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      reviewTaskQueuePreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before AI operations evidence reads can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/operations-evidence", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiOperationsEvidencePreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI operations evidence filters before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const sessionProof = createWorkerSessionProof();
    const response = await worker.fetch(
      new Request(
        "https://api.digentra.example/api/enterprise/ai/operations-evidence?category=bad&limit=101",
        {
          headers: {
            "X-Digentra-Session-Token": sessionProof.token,
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      ),
      aiOperationsEvidencePreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_query_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI model config filters before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const sessionProof = createWorkerSessionProof();
    const response = await worker.fetch(
      new Request(
        "https://api.digentra.example/api/enterprise/ai/model-configs?providerKey=bad&modality=bad",
        {
          headers: {
            "X-Digentra-Session-Token": sessionProof.token,
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      ),
      aiModelConfigsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_query_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid AI provider observability windows before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const sessionProof = createWorkerSessionProof();
    const response = await worker.fetch(
      new Request(
        "https://api.digentra.example/api/enterprise/ai/provider-observability?windowHours=721",
        {
          headers: {
            "X-Digentra-Session-Token": sessionProof.token,
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      ),
      aiProviderObservabilityPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_query_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires an explicit tenant header before issuing service-health SQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health"),
      serviceHealthPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_header_required",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("reads service-health through Hyperdrive with tenant RLS context and no tenant cache headers", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })],
      rows: [
        {
          external_key: "svc_resources",
          payload: {
            category: "learning",
            checkedAt: "2026-06-25T09:00:00.000Z",
            evidence: ["Resource read model is within latency budget."],
            id: "svc_resources",
            latencyMs: 40,
            name: "Resource Read Model",
            ownerRole: "platform_ops",
            status: "operational",
            uptimePercent: 100
          },
          status: "operational",
          title: "Resource Read Model",
          updated_at: new Date("2026-06-25T09:00:00.000Z")
        },
        {
          external_key: "svc_ai_gateway",
          payload: {
            action: "Review provider failover queue before promotion.",
            category: "ai",
            checkedAt: "2026-06-25T09:05:00.000Z",
            evidence: ["Gemini latency is elevated in the last probe."],
            id: "svc_ai_gateway",
            latencyMs: 220,
            name: "AI Provider Gateway",
            ownerRole: "ai_ops",
            status: "degraded",
            uptimePercent: 98
          },
          status: "operational",
          title: "AI Provider Gateway",
          updated_at: new Date("2026-06-25T09:05:00.000Z")
        }
      ]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      serviceHealthPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      success: boolean;
      summary: {
        averageUptimePercent: number;
        checks: { id: string; status: string; tenantId: string }[];
        degraded: number;
        operational: number;
        p95LatencyMs: number;
        recommendedActions: string[];
        servicesTotal: number;
        status: string;
        tenantId: string;
      };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.summary).toMatchObject({
      averageUptimePercent: 99,
      degraded: 1,
      operational: 1,
      p95LatencyMs: 220,
      servicesTotal: 2,
      status: "degraded",
      tenantId: "tenant_northview"
    });
    expect(body.summary.checks.map((check) => check.id)).toEqual([
      "svc_ai_gateway",
      "svc_resources"
    ]);
    expect(body.summary.checks.every((check) => check.tenantId === "tenant_northview")).toBe(true);
    expect(body.summary.recommendedActions).toEqual([
      "Review provider failover queue before promotion."
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "enterprise.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_operational_records");
    expect(fakeClient.calls[4]?.text).toContain("record_type = 'service_health_check'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("requires PostgreSQL session authority before serving SSO readiness", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/security/sso-readiness", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      ssoReadinessPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("reads SSO readiness through Hyperdrive with tenant RLS context and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      procurementTenantProfileRows: [procurementTenantProfileRow()],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["school_admin"] })],
      ssoReadinessAuditSignalsRows: [
        {
          blocked_session_attempts: 1,
          latest_evaluation_at: new Date("2026-06-25T10:05:00.000Z"),
          latest_sso_session_at: new Date("2026-06-25T10:10:00.000Z")
        }
      ],
      ssoReadinessClaimMappingRows: [
        operationalRow({
          externalKey: "claim_mapping_staff",
          payload: {
            assignedRoles: ["teacher"],
            id: "claim_mapping_staff",
            matchType: "email_domain",
            matchValue: "northview.edu",
            status: "enabled"
          },
          recordType: "sso_claim_mapping",
          status: "enabled"
        }),
        operationalRow({
          externalKey: "claim_mapping_admin",
          payload: {
            assignedRoles: ["school_admin", "curriculum_lead"],
            id: "claim_mapping_admin",
            matchType: "group",
            matchValue: "Classroom Admins",
            status: "enabled"
          },
          recordType: "sso_claim_mapping",
          status: "enabled"
        }),
        operationalRow({
          externalKey: "claim_mapping_disabled",
          payload: {
            assignedRoles: ["student"],
            id: "claim_mapping_disabled",
            status: "disabled"
          },
          recordType: "sso_claim_mapping",
          status: "disabled"
        })
      ],
      ssoReadinessStaffSessionRows: [
        {
          active_staff_sessions: 4
        }
      ]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/security/sso-readiness", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      ssoReadinessPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      success: boolean;
      summary: {
        activeStaffSessions: number;
        adminMappings: number;
        blockedSessionAttempts: number;
        enabledMappings: number;
        enforcedForStaff: boolean;
        evidence: string[];
        latestEvaluationAt?: string;
        latestSsoSessionAt?: string;
        provider: string;
        providerStatus: string;
        recommendedActions: string[];
        staffMappings: number;
        status: string;
        tenantId: string;
      };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.summary).toMatchObject({
      activeStaffSessions: 4,
      adminMappings: 1,
      blockedSessionAttempts: 1,
      enabledMappings: 2,
      enforcedForStaff: true,
      latestEvaluationAt: "2026-06-25T10:05:00.000Z",
      latestSsoSessionAt: "2026-06-25T10:10:00.000Z",
      provider: "SAML",
      providerStatus: "connected",
      staffMappings: 2,
      status: "ready",
      tenantId: "tenant_northview"
    });
    expect(body.summary.evidence).toEqual([
      "SAML is connected",
      "Staff SSO enforced",
      "2 enabled staff mapping(s)",
      "1 privileged admin mapping(s)",
      "4 active staff session(s)"
    ]);
    expect(body.summary.recommendedActions).toEqual([
      "Review blocked SSO/session attempts in the audit log."
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "enterprise.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("SELECT external_key, name, settings");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]?.text).toContain("record_type = 'sso_claim_mapping'");
    expect(fakeClient.calls[5]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[6]?.text).toContain(
      "COUNT(DISTINCT staff_sessions.id)::int AS active_staff_sessions"
    );
    expect(fakeClient.calls[6]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[7]?.text).toContain("blocked_session_attempts");
    expect(fakeClient.calls[7]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[8]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back SSO readiness read-model database failures", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failSsoReadinessClaimMappingsSelect: true,
      procurementTenantProfileRows: [procurementTenantProfileRow()],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/security/sso-readiness", {
        headers: {
          "X-Digentra-Request-Id": "req_sso_readiness_failure",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      ssoReadinessPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      error: string;
      requestId: string;
      success: boolean;
    };

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "sso_readiness_unavailable",
      requestId: "req_sso_readiness_failure",
      success: false
    });
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rejects IdP directory readiness tenant reads when Hyperdrive tenant-data cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/security/idp-directory-readiness", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      idpDirectoryReadinessPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(response.status).toBe(503);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires PostgreSQL session authority before serving IdP directory readiness", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/security/idp-directory-readiness", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      idpDirectoryReadinessPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(response.status).toBe(401);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("reads IdP directory readiness through Hyperdrive with tenant RLS context and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      idpDirectoryReadinessRows: [
        sealedIdpDirectoryOperationalRow({
          externalKey: "idp_job_worker",
          payload: {
            enabled: true,
            id: "idp_job_worker",
            providerName: "Okta SCIM",
            status: "scheduled",
            webhookEnabled: true,
            webhookSecretConfigured: true
          },
          recordType: "idp_directory_sync_job",
          status: "scheduled"
        }),
        sealedIdpDirectoryOperationalRow({
          externalKey: "idp_run_worker",
          payload: {
            appliedAt: "2026-06-25T10:05:00.000Z",
            createdAt: "2026-06-25T10:00:00.000Z",
            id: "idp_run_worker",
            mode: "apply",
            providerName: "Okta SCIM",
            status: "completed",
            summary: {
              errors: 0,
              staffToCreate: 1,
              staffToDeprovision: 0,
              staffToUpdate: 2,
              warnings: 1
            }
          },
          recordType: "idp_directory_sync_run",
          status: "completed",
          updatedAt: "2026-06-25T10:05:00.000Z"
        }),
        sealedIdpDirectoryOperationalRow({
          externalKey: "idp_event_queued_worker",
          payload: {
            id: "idp_event_queued_worker",
            status: "queued"
          },
          recordType: "idp_directory_event",
          status: "queued"
        }),
        sealedIdpDirectoryOperationalRow({
          externalKey: "idp_event_retry_worker",
          payload: {
            id: "idp_event_retry_worker",
            status: "retrying"
          },
          recordType: "idp_directory_event",
          status: "retrying"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["school_admin"] })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/security/idp-directory-readiness", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      idpDirectoryReadinessPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      success: boolean;
      summary: {
        completedRuns: number;
        deadLetterEvents: number;
        enabledJobs: number;
        evidence: string[];
        jobsTotal: number;
        latestRunAt?: string;
        latestRunStatus?: string;
        queuedEvents: number;
        recommendedActions: string[];
        retryingEvents: number;
        status: string;
        syncRunsTotal: number;
        tenantId: string;
        webhookConfigured: boolean;
      };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.summary).toMatchObject({
      completedRuns: 1,
      deadLetterEvents: 0,
      enabledJobs: 1,
      jobsTotal: 1,
      latestRunAt: "2026-06-25T10:05:00.000Z",
      latestRunStatus: "completed",
      queuedEvents: 1,
      retryingEvents: 1,
      status: "ready",
      syncRunsTotal: 1,
      tenantId: "tenant_northview",
      webhookConfigured: true
    });
    expect(body.summary.evidence).toEqual([
      "Okta SCIM apply run completed",
      "1 create, 2 update, 0 deprovision",
      "0 error(s), 1 warning(s)",
      "1 queued, 1 retrying, 0 dead-lettered event(s)"
    ]);
    expect(body.summary.recommendedActions).toEqual([]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "enterprise.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = ANY($2::text[])");
    expect(fakeClient.calls[4]?.values).toEqual([
      expectedTenantUuid,
      ["idp_directory_sync_job", "idp_directory_sync_run", "idp_directory_event"]
    ]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back IdP directory readiness read-model database failures", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failIdpDirectoryReadinessSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/security/idp-directory-readiness", {
        headers: {
          "X-Digentra-Request-Id": "req_idp_directory_readiness_failure",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      idpDirectoryReadinessPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      error: string;
      requestId: string;
      success: boolean;
    };

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "idp_directory_readiness_unavailable",
      requestId: "req_idp_directory_readiness_failure",
      success: false
    });
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads continuity through Hyperdrive with tenant RLS context and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      continuityRows: [
        {
          external_key: "backup_daily",
          payload: {
            completedAt: "2026-06-25T08:20:00.000Z",
            encrypted: true,
            evidence: ["Encrypted backup manifest verified."],
            id: "backup_daily",
            recordCount: 1200,
            retentionUntil: "2026-09-25T08:20:00.000Z",
            rpoMinutes: 30,
            scope: "tenant_state",
            startedAt: "2026-06-25T08:00:00.000Z",
            status: "completed",
            storageRegion: "nyc3"
          },
          record_type: "continuity_backup",
          status: "completed",
          title: "Daily Backup",
          updated_at: new Date("2026-06-25T08:20:00.000Z")
        },
        {
          external_key: "restore_daily",
          payload: {
            backupRunId: "backup_daily",
            evidence: ["Restore drill evidence archived."],
            id: "restore_daily",
            recoveredRecords: 1200,
            rtoMinutes: 25,
            status: "passed",
            testedAt: "2026-06-25T09:00:00.000Z",
            validationSummary: "Restore validation passed."
          },
          record_type: "restore_drill",
          status: "passed",
          title: "Daily Restore Drill",
          updated_at: new Date("2026-06-25T09:00:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/continuity", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      continuityPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      success: boolean;
      summary: {
        backupRuns: number;
        completedBackups: number;
        encryptedBackups: number;
        failedBackups: number;
        latestBackupAt?: string;
        latestRestoreDrillAt?: string;
        latestRestoreDrillStatus?: string;
        recommendedActions: string[];
        retainedBackups: number;
        rpoMinutes?: number;
        rtoMinutes?: number;
        status: string;
        tenantId: string;
      };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.summary).toMatchObject({
      backupRuns: 1,
      completedBackups: 1,
      encryptedBackups: 1,
      failedBackups: 0,
      latestBackupAt: "2026-06-25T08:20:00.000Z",
      latestRestoreDrillAt: "2026-06-25T09:00:00.000Z",
      latestRestoreDrillStatus: "passed",
      retainedBackups: 1,
      rpoMinutes: 30,
      rtoMinutes: 25,
      status: "ready",
      tenantId: "tenant_northview"
    });
    expect(body.summary.recommendedActions).toEqual([]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "enterprise.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = ANY($2::text[])");
    expect(fakeClient.calls[4]?.values).toEqual([
      expectedTenantUuid,
      ["continuity_backup", "restore_drill"]
    ]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads support SLA through Hyperdrive with tenant RLS context and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })],
      supportRows: [
        {
          external_key: "support_case_p2",
          payload: {
            action: "Confirm owner response before SLA expiry.",
            category: "technical",
            channel: "chat",
            createdAt: "2026-06-25T08:00:00.000Z",
            description: "LMS roster sync assistance requested.",
            evidence: ["Support case was assigned to launch support."],
            firstRespondedAt: "2026-06-25T08:15:00.000Z",
            firstResponseDueAt: "2026-06-25T12:00:00.000Z",
            id: "support_case_p2",
            ownerName: "Launch Support",
            ownerRole: "support_ops",
            priority: "p2",
            requesterName: "Northview Admin",
            requesterRole: "school_admin",
            resolutionDueAt: "2036-06-26T08:00:00.000Z",
            slaStatus: "due_soon",
            status: "open",
            title: "Roster sync support"
          },
          status: "open",
          title: "Roster sync support",
          updated_at: new Date("2026-06-25T08:15:00.000Z")
        },
        {
          external_key: "support_case_p3",
          payload: {
            category: "training",
            channel: "email",
            createdAt: "2026-06-25T07:00:00.000Z",
            description: "Teacher onboarding question.",
            evidence: ["Training response queued."],
            firstResponseDueAt: "2036-06-25T12:00:00.000Z",
            id: "support_case_p3",
            ownerRole: "customer_success",
            priority: "p3",
            requesterName: "Teacher Lead",
            requesterRole: "teacher",
            resolutionDueAt: "2036-06-26T12:00:00.000Z",
            slaStatus: "on_track",
            status: "open",
            title: "Teacher onboarding support"
          },
          status: "open",
          title: "Teacher onboarding support",
          updated_at: new Date("2026-06-25T07:00:00.000Z")
        },
        {
          external_key: "support_case_resolved",
          payload: {
            category: "content_quality",
            channel: "admin_portal",
            createdAt: "2026-06-25T06:00:00.000Z",
            description: "Worksheet quality fix completed.",
            evidence: ["Resolution evidence archived."],
            firstResponseDueAt: "2026-06-25T10:00:00.000Z",
            id: "support_case_resolved",
            ownerRole: "content_ops",
            priority: "p3",
            requesterName: "Curriculum Director",
            requesterRole: "school_admin",
            resolvedAt: "2026-06-25T09:30:00.000Z",
            resolutionDueAt: "2026-06-26T10:00:00.000Z",
            status: "resolved",
            title: "Worksheet issue"
          },
          status: "resolved",
          title: "Worksheet issue",
          updated_at: new Date("2026-06-25T09:30:00.000Z")
        }
      ]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/support-sla", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      supportSlaPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      success: boolean;
      summary: {
        active: number;
        averageFirstResponseMinutes?: number;
        breached: number;
        cases: { id: string; slaStatus?: string; tenantId: string }[];
        casesTotal: number;
        dueSoon: number;
        latestCaseAt?: string;
        p1: number;
        p2: number;
        recommendedActions: string[];
        resolved: number;
        status: string;
        tenantId: string;
      };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.summary).toMatchObject({
      active: 2,
      averageFirstResponseMinutes: 15,
      breached: 0,
      casesTotal: 3,
      dueSoon: 1,
      latestCaseAt: "2026-06-25T08:00:00.000Z",
      p1: 0,
      p2: 1,
      resolved: 1,
      status: "needs_attention",
      tenantId: "tenant_northview"
    });
    expect(body.summary.cases.map((caseItem) => caseItem.id)).toEqual([
      "support_case_p2",
      "support_case_p3",
      "support_case_resolved"
    ]);
    expect(body.summary.cases.every((caseItem) => caseItem.tenantId === "tenant_northview")).toBe(true);
    expect(body.summary.cases.find((caseItem) => caseItem.id === "support_case_resolved")?.slaStatus)
      .toBe("resolved");
    expect(body.summary.recommendedActions).toEqual([
      "Confirm owners for support cases due within 24 hours.",
      "Review active P2 support cases during launch standup."
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "enterprise.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = 'support_case'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads accessibility through Hyperdrive with tenant RLS context and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      accessibilityRows: [
        {
          external_key: "a11y_pdf",
          payload: {
            action: "Remediate PDF export tags before procurement review.",
            category: "pdf_accessibility",
            dueAt: "2026-06-30T00:00:00.000Z",
            evidence: ["PDF audit found missing structure tags."],
            id: "a11y_pdf",
            ownerRole: "content_ops",
            reviewedAt: "2026-06-25T09:00:00.000Z",
            standard: "WCAG 2.2 AA",
            status: "blocked",
            title: "PDF accessibility review"
          },
          status: "blocked",
          title: "PDF accessibility review",
          updated_at: new Date("2026-06-25T09:00:00.000Z")
        },
        {
          external_key: "a11y_keyboard",
          payload: {
            category: "keyboard_navigation",
            evidence: ["Keyboard walkthrough is scheduled."],
            id: "a11y_keyboard",
            ownerRole: "qa_ops",
            standard: "WCAG 2.2 AA",
            status: "needs_review",
            title: "Keyboard navigation"
          },
          status: "needs_review",
          title: "Keyboard navigation",
          updated_at: new Date("2026-06-25T08:30:00.000Z")
        },
        {
          external_key: "a11y_wcag",
          payload: {
            category: "wcag_ui",
            evidence: ["WCAG UI review passed."],
            id: "a11y_wcag",
            ownerRole: "design_ops",
            reviewedAt: "2026-06-25T08:00:00.000Z",
            standard: "WCAG 2.2 AA",
            status: "ready",
            title: "WCAG UI review"
          },
          status: "ready",
          title: "WCAG UI review",
          updated_at: new Date("2026-06-25T08:00:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/accessibility", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      accessibilityPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      success: boolean;
      summary: {
        artifacts: { id: string; status: string; tenantId: string }[];
        artifactsTotal: number;
        blocked: number;
        latestReviewAt?: string;
        needsReview: number;
        ready: number;
        recommendedActions: string[];
        status: string;
        tenantId: string;
      };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.summary).toMatchObject({
      artifactsTotal: 3,
      blocked: 1,
      latestReviewAt: "2026-06-25T09:00:00.000Z",
      needsReview: 1,
      ready: 1,
      status: "blocked",
      tenantId: "tenant_northview"
    });
    expect(body.summary.artifacts.map((artifact) => artifact.id)).toEqual([
      "a11y_pdf",
      "a11y_keyboard",
      "a11y_wcag"
    ]);
    expect(body.summary.artifacts.every((artifact) => artifact.tenantId === "tenant_northview")).toBe(true);
    expect(body.summary.recommendedActions).toEqual([
      "Resolve blocked accessibility artifacts before procurement review.",
      "Complete required accessibility evidence: keyboard_navigation, screen_reader, pdf_accessibility, print_accessibility.",
      "Complete pending accessibility reviews and attach evidence."
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "enterprise.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = 'accessibility_artifact'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads analytics through Hyperdrive with digest verification and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const analyticsPayload = {
      activeStudents: 360,
      activeTeachers: 18,
      approvalQueueCount: 7,
      averageGenerationSeconds: 11.5,
      byResourceType: [
        { count: 90, resourceType: "worksheet" },
        { count: 54, resourceType: "quiz" }
      ],
      pdfExportsThisMonth: 42,
      resourcesGeneratedThisMonth: 144
    };
    const fakeClient = fakePostgresClient({
      analyticsRows: [
        sealedAnalyticsRow({
          payload: analyticsPayload
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/analytics", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      analyticsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      analytics: {
        activeStudents: number;
        activeTeachers: number;
        approvalQueueCount: number;
        averageGenerationSeconds: number;
        byResourceType: { count: number; resourceType: string }[];
        pdfExportsThisMonth: number;
        resourcesGeneratedThisMonth: number;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      analytics: analyticsPayload,
      success: true
    });
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "analytics.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = 'analytics_snapshot'");
    expect(fakeClient.calls[4]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads generated resources through Hyperdrive with tenant RLS and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      resourceRows: [
        generatedResourceRow({
          content: {
            questions: [
              {
                answer: "Condensation",
                prompt: "Which process forms clouds?"
              }
            ],
            sections: [
              {
                body: "Students trace water as it changes state.",
                title: "Water cycle lab"
              }
            ],
            source: "runtime:generation"
          }
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/resources/generated?limit=1", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      generatedResourcesPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      resources: {
        createdAt: string;
        governance?: Record<string, unknown>;
        id: string;
        input: Record<string, unknown>;
        questions?: Record<string, unknown>[];
        sections: Record<string, unknown>[];
        title: string;
      }[];
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      resources: [
        {
          createdAt: "2026-06-25T10:30:00.000Z",
          governance: {
            riskLevel: "low",
            status: "cleared"
          },
          gradeLevel: "Grade 5",
          id: "resource_runtime_generation_001",
          input: {
            gradeLevel: "Grade 5",
            includeAnswerKey: true,
            questionCount: 8,
            resourceType: "worksheet",
            subject: "science",
            topic: "Water cycle worksheet"
          },
          questions: [
            {
              answer: "Condensation",
              prompt: "Which process forms clouds?"
            }
          ],
          resourceType: "worksheet",
          sections: [
            {
              body: "Students trace water as it changes state.",
              title: "Water cycle lab"
            }
          ],
          subject: "science",
          title: "Water cycle worksheet"
        }
      ],
      success: true
    });
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "resource.generate"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_resources resources");
    expect(fakeClient.calls[4]?.text).toContain("content->>'source' = 'runtime:generation'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, 1]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads usage reports through Hyperdrive with tenant RLS, period filters, digest verification, and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const periodStart = "2026-06-01T00:00:00.000Z";
    const periodEnd = "2026-06-25T00:00:00.000Z";
    const periodValues = [expectedTenantUuid, periodStart, periodEnd];
    const sessionProof = createWorkerSessionProof();
    const analyticsPayload = {
      activeStudents: 360,
      activeTeachers: 18,
      approvalQueueCount: 7,
      averageGenerationSeconds: 11.5,
      byResourceType: [
        { count: 90, resourceType: "worksheet" },
        { count: 54, resourceType: "quiz" }
      ],
      pdfExportsThisMonth: 42,
      resourcesGeneratedThisMonth: 144
    };
    const planUsagePayload = {
      activeTeacherSeats: 18,
      billingStatus: "active",
      invitedTeacherSeats: 2,
      organizationUsage: [
        {
          organizationUnitId: "org_northview_high",
          organizationUnitName: "Northview High",
          studentLimit: 1000,
          studentsUsed: 240,
          teacherSeatLimit: 40,
          teacherSeatsUsed: 12
        }
      ],
      plan: "district",
      studentLimit: 2500,
      studentsUsed: 360,
      teacherSeatLimit: 120,
      teacherSeatsUsed: 20,
      tenantId: "tenant_northview",
      updatedAt: "2026-06-25T09:00:00.000Z"
    };
    const planLimitPayload = {
      createdAt: "2026-06-24T10:00:00.000Z",
      currentValue: 2501,
      id: "plan_limit_001",
      limitValue: 2500,
      message: "Student limit reached.",
      metric: "students",
      status: "blocked",
      tenantId: "tenant_northview"
    };
    const policyViolationPayload = {
      action: "resource.generate",
      actorId: "user_admin",
      actorName: "Admin User",
      createdAt: "2026-06-24T11:00:00.000Z",
      decisionId: "decision_001",
      entityId: "resource_001",
      entityType: "resource",
      id: "policy_violation_001",
      reasons: ["PII policy violation."],
      severity: "critical",
      status: "open",
      tenantId: "tenant_northview"
    };
    const fakeClient = fakePostgresClient({
      analyticsRows: [
        sealedAnalyticsRow({
          payload: analyticsPayload
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })],
      usageReportAuditActionActivityRows: [
        { count: 2, label: "report.export.completed" },
        { count: 1, label: "resource.generated" }
      ],
      usageReportAuditCountRows: [{ audit_events: 3 }],
      usageReportAuditRoleActivityRows: [{ count: 3, label: "owner" }],
      usageReportBlockedPlanEventsCountRows: [{ blocked_plan_events: 1 }],
      usageReportPlanLimitRows: [
        sealedUsageOperationalRow({
          externalKey: "plan_limit_001",
          payload: planLimitPayload,
          recordType: "plan_limit_event",
          status: "blocked"
        })
      ],
      usageReportPlanUsageRows: [
        sealedUsageOperationalRow({
          externalKey: "plan_usage_snapshot",
          payload: planUsagePayload,
          recordType: "plan_usage_snapshot"
        })
      ],
      usageReportPolicyViolationCountRows: [{ open_policy_violations: 1 }],
      usageReportPolicyViolationRows: [
        sealedUsageOperationalRow({
          externalKey: "policy_violation_001",
          payload: policyViolationPayload,
          recordType: "policy_violation",
          severity: "critical",
          status: "open"
        })
      ],
      usageReportRecentAuditRows: [
        sealedAuditRow({
          action: "report.export.completed",
          createdAt: "2026-06-24T12:00:00.000Z",
          entityType: "report_export",
          externalKey: "audit_usage_001",
          previousHash: "GENESIS"
        })
      ]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request(
        `https://api.digentra.example/api/enterprise/reports/usage?periodStart=${encodeURIComponent(periodStart)}&periodEnd=${encodeURIComponent(periodEnd)}`,
        {
          headers: {
            "X-Digentra-Session-Token": sessionProof.token,
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      ),
      usageReportPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      report: {
        actionActivity: { count: number; label: string }[];
        capacity: typeof planUsagePayload;
        periodEnd: string;
        periodStart: string;
        recentAudit: { id: string; tenantId: string }[];
        recentLimitEvents: { id: string; status: string; tenantId: string }[];
        recentPolicyViolations: { id: string; severity: string; status: string; tenantId: string }[];
        resourceMix: { count: number; resourceType: string }[];
        roleActivity: { count: number; label: string }[];
        summary: {
          activeStudents: number;
          activeTeachers: number;
          approvalQueueCount: number;
          auditEvents: number;
          averageGenerationSeconds: number;
          blockedPlanEvents: number;
          openPolicyViolations: number;
          pdfExports: number;
          resourcesGenerated: number;
        };
        tenantId: string;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.report).toMatchObject({
      actionActivity: [
        { count: 2, label: "report.export.completed" },
        { count: 1, label: "resource.generated" }
      ],
      capacity: {
        ...planUsagePayload,
        tenantId: "tenant_northview"
      },
      periodEnd,
      periodStart,
      resourceMix: analyticsPayload.byResourceType,
      roleActivity: [{ count: 3, label: "owner" }],
      summary: {
        activeStudents: 360,
        activeTeachers: 18,
        approvalQueueCount: 7,
        auditEvents: 3,
        averageGenerationSeconds: 11.5,
        blockedPlanEvents: 1,
        openPolicyViolations: 1,
        pdfExports: 42,
        resourcesGenerated: 144
      },
      tenantId: "tenant_northview"
    });
    expect(body.report.recentAudit).toEqual([
      expect.objectContaining({
        id: "audit_usage_001",
        tenantId: "tenant_northview"
      })
    ]);
    expect(body.report.recentLimitEvents).toEqual([
      expect.objectContaining({
        id: "plan_limit_001",
        status: "blocked",
        tenantId: "tenant_northview"
      })
    ]);
    expect(body.report.recentPolicyViolations).toEqual([
      expect.objectContaining({
        id: "policy_violation_001",
        severity: "critical",
        status: "open",
        tenantId: "tenant_northview"
      })
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "analytics.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = 'analytics_snapshot'");
    expect(fakeClient.calls[5]?.text).toContain("record_type = 'plan_usage_snapshot'");
    expect(fakeClient.calls[6]?.text).toContain("COUNT(*)::int AS audit_events");
    expect(fakeClient.calls[6]?.values).toEqual(periodValues);
    expect(fakeClient.calls[7]?.text).toContain("GROUP BY audit.action");
    expect(fakeClient.calls[7]?.values).toEqual(periodValues);
    expect(fakeClient.calls[8]?.text).toContain("WITH audit_roles AS");
    expect(fakeClient.calls[8]?.values).toEqual(periodValues);
    expect(fakeClient.calls[9]?.text).toContain("FROM enterprise_audit_log audit");
    expect(fakeClient.calls[9]?.values).toEqual(periodValues);
    expect(fakeClient.calls[10]?.text).toContain("COUNT(*)::int AS blocked_plan_events");
    expect(fakeClient.calls[10]?.values).toEqual(periodValues);
    expect(fakeClient.calls[11]?.text).toContain("record_type = 'plan_limit_event'");
    expect(fakeClient.calls[11]?.values).toEqual(periodValues);
    expect(fakeClient.calls[12]?.text).toContain("COUNT(*)::int AS open_policy_violations");
    expect(fakeClient.calls[12]?.values).toEqual(periodValues);
    expect(fakeClient.calls[13]?.text).toContain("record_type = 'policy_violation'");
    expect(fakeClient.calls[13]?.values).toEqual(periodValues);
    expect(fakeClient.calls[14]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads audit-log integrity through Hyperdrive with tenant RLS context and audit permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const firstAudit = sealedAuditRow({
      action: "tenant.created",
      createdAt: "2026-06-25T08:00:00.000Z",
      entityId: "tenant_northview",
      entityType: "enterprise_tenant",
      externalKey: "audit_001",
      metadata: { sequence: 1 },
      previousHash: "GENESIS",
      requestId: "request_001"
    });
    const secondAudit = sealedAuditRow({
      action: "policy.updated",
      createdAt: "2026-06-25T09:00:00.000Z",
      entityId: "policy_ai",
      entityType: "enterprise_policy",
      externalKey: "audit_002",
      metadata: { sequence: 2 },
      previousHash: String(firstAudit.hash),
      requestId: "request_002"
    });
    const fakeClient = fakePostgresClient({
      auditLogIntegrityRows: [secondAudit, firstAudit],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log/integrity", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      auditLogIntegrityPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      integrity: {
        latestHash?: string;
        sealedEntries: number;
        totalEntries: number;
        valid: boolean;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.integrity).toMatchObject({
      latestHash: secondAudit.hash,
      sealedEntries: 2,
      totalEntries: 2,
      valid: true
    });
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([expectedTenantUuid, ["owner"], "audit.read"]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_audit_log audit");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads audit-log entries through Hyperdrive with tenant RLS context and audit permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const firstAudit = sealedAuditRow({
      action: "tenant.created",
      createdAt: "2026-06-25T08:00:00.000Z",
      entityId: "tenant_northview",
      entityType: "enterprise_tenant",
      externalKey: "audit_001",
      metadata: { sequence: 1 },
      previousHash: "GENESIS",
      requestId: "request_001"
    });
    const secondAudit = sealedAuditRow({
      action: "policy.updated",
      createdAt: "2026-06-25T09:00:00.000Z",
      entityId: "policy_ai",
      entityType: "enterprise_policy",
      externalKey: "audit_002",
      metadata: { sequence: 2 },
      previousHash: String(firstAudit.hash),
      requestId: "request_002"
    });
    const fakeClient = fakePostgresClient({
      auditLogRows: [secondAudit, firstAudit],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      auditLogPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      auditLog: {
        action: string;
        actorId: string;
        createdAt: string;
        hash?: string;
        id: string;
        metadata?: Record<string, unknown>;
        previousHash?: string;
        tenantId: string;
      }[];
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.auditLog).toHaveLength(2);
    expect(body.auditLog[0]).toMatchObject({
      action: "policy.updated",
      actorId: "user_admin",
      id: "audit_002",
      metadata: { sequence: 2 },
      previousHash: firstAudit.hash,
      tenantId: "tenant_northview"
    });
    expect(body.auditLog[1]).toMatchObject({
      action: "tenant.created",
      id: "audit_001",
      previousHash: "GENESIS",
      tenantId: "tenant_northview"
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([expectedTenantUuid, ["owner"], "audit.read"]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_audit_log audit");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI budget through Hyperdrive with tenant RLS context and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const now = new Date();
    const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
      .toISOString()
      .slice(0, 10);
    const periodEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
      .toISOString()
      .slice(0, 10);
    const fakeClient = fakePostgresClient({
      aiBudgetCostPolicyRows: [
        {
          cost_policy: {
            monthlyBudgetCents: "2500.0000"
          }
        },
        {
          cost_policy: {
            tenantMonthlyBudgetCents: 3000
          }
        }
      ],
      aiBudgetUsageRows: [
        {
          reserved_cents: "300.25",
          used_cents: "1250.5"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/budget", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiBudgetPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      budget: {
        budgetAvailableCents: number;
        budgetLimitCents: number;
        budgetReservedCents: number;
        budgetUsedCents: number;
        periodEnd: string;
        periodStart: string;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      budget: {
        budgetAvailableCents: 1449.25,
        budgetLimitCents: 3000,
        budgetReservedCents: 300.25,
        budgetUsedCents: 1250.5,
        periodEnd,
        periodStart
      },
      success: true
    });
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_ai_budget_ledger");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, periodStart, periodEnd]);
    expect(fakeClient.calls[5]?.text).toContain("FROM enterprise_ai_model_configs");
    expect(fakeClient.calls[5]?.text).toContain("cost_policy");
    expect(fakeClient.calls[5]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[6]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI model configs through Hyperdrive with tenant RLS context and enterprise read permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiModelConfigRows: [
        {
          capabilities: {
            maxOutputTokens: 8192,
            textGeneration: true
          },
          cost_policy: {
            estimatedCostCents: "2.5000",
            monthlyBudgetCents: 250000
          },
          created_at: new Date("2026-06-25T08:00:00.000Z"),
          display_name: "Gemini 3.5 Flash",
          id: "model_config_google_gemini_35_flash",
          modality: "text",
          model_id: "gemini-3.5-flash",
          provider_key: "google",
          safety_policy: {
            providerLatencySlaMs: 60000,
            requireHumanReviewForHighRisk: true
          },
          status: "approved",
          tenant_external_key: "tenant_northview",
          updated_at: "2026-06-25T09:00:00.000Z"
        },
        {
          capabilities: {
            fallbackOnly: true
          },
          cost_policy: {},
          created_at: "2026-06-25T08:30:00.000Z",
          display_name: "Global Gemini Text Fallback",
          id: "model_config_global_google_text",
          modality: "text",
          model_id: "gemini-3.5-flash-lite",
          provider_key: "google",
          safety_policy: {},
          status: "sandbox",
          tenant_external_key: null,
          updated_at: "2026-06-25T09:30:00.000Z"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request(
        "https://api.digentra.example/api/enterprise/ai/model-configs?providerKey=google&modality=text",
        {
          headers: {
            "X-Digentra-Session-Token": sessionProof.token,
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      ),
      aiModelConfigsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      modelConfigs: {
        costPolicy: Record<string, unknown>;
        id: string;
        modality: string;
        providerKey: string;
        safetyPolicy: Record<string, unknown>;
        status: string;
        tenantId?: string;
      }[];
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.modelConfigs.map((config) => config.id)).toEqual([
      "model_config_google_gemini_35_flash",
      "model_config_global_google_text"
    ]);
    expect(body.modelConfigs[0]).toMatchObject({
      costPolicy: {
        estimatedCostCents: "2.5000",
        monthlyBudgetCents: 250000
      },
      modality: "text",
      providerKey: "google",
      safetyPolicy: {
        providerLatencySlaMs: 60000,
        requireHumanReviewForHighRisk: true
      },
      status: "approved",
      tenantId: "tenant_northview"
    });
    expect(body.modelConfigs[1]?.tenantId).toBeUndefined();
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "enterprise.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_ai_model_configs");
    expect(fakeClient.calls[4]?.text).toContain("configs.provider_key");
    expect(fakeClient.calls[4]?.text).toContain("configs.modality");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, "google", "text"]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI provider observability through Hyperdrive with tenant RLS context and security permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiModelConfigRows: [
        {
          capabilities: {
            maxTokens: 8192
          },
          cost_policy: {
            costAnomalyMultiplier: 2,
            estimatedCostCents: 3
          },
          created_at: new Date("2026-06-25T08:00:00.000Z"),
          display_name: "Gemini 3.5 Flash",
          id: "model_config_google_gemini_35_flash",
          modality: "text",
          model_id: "gemini-3.5-flash",
          provider_key: "google",
          safety_policy: {
            providerFailureRateThreshold: 0.2,
            providerLatencySlaMs: 1000,
            providerMinimumSampleSize: 2
          },
          status: "approved",
          tenant_external_key: "tenant_northview",
          updated_at: "2026-06-25T09:00:00.000Z"
        }
      ],
      aiProviderObservabilityJobRows: [
        {
          completed_at: new Date("2026-06-25T11:00:00.000Z"),
          cost_cents: "12.0000",
          created_at: new Date("2026-06-25T10:59:00.000Z"),
          error_message: null,
          external_gateway_request_id: "gw_req_1",
          external_request_id: "provider_req_1",
          id: "job_cost_anomaly",
          input: {
            prompt: "Create a fractions worksheet."
          },
          latency_ms: 1500,
          metadata: {
            aiBudget: {
              estimatedCostCents: 3
            },
            modality: "text"
          },
          model_id: "gemini-3.5-flash",
          output: {
            resourceId: "resource_001"
          },
          prompt_hash: "prompt_hash_1",
          provider_key: "google",
          requested_by_external_key: "user_teacher",
          status: "succeeded",
          tenant_external_key: "tenant_northview",
          updated_at: new Date("2026-06-25T11:00:01.000Z")
        },
        {
          completed_at: new Date("2026-06-25T10:58:00.000Z"),
          cost_cents: 2,
          created_at: new Date("2026-06-25T10:57:00.000Z"),
          error_message: "Provider returned a retryable 500.",
          external_gateway_request_id: null,
          external_request_id: null,
          id: "job_failed",
          input: {},
          latency_ms: 900,
          metadata: {
            modality: "text"
          },
          model_id: "gemini-3.5-flash",
          output: null,
          prompt_hash: "prompt_hash_2",
          provider_key: "google",
          requested_by_external_key: "user_teacher",
          status: "failed",
          tenant_external_key: "tenant_northview",
          updated_at: new Date("2026-06-25T10:58:01.000Z")
        },
        {
          completed_at: new Date("2026-06-25T10:56:00.000Z"),
          cost_cents: 2,
          created_at: new Date("2026-06-25T10:55:00.000Z"),
          error_message: null,
          external_gateway_request_id: null,
          external_request_id: null,
          id: "job_success_two",
          input: {},
          latency_ms: 800,
          metadata: {
            modality: "text"
          },
          model_id: "gemini-3.5-flash",
          output: {},
          prompt_hash: null,
          provider_key: "google",
          requested_by_external_key: null,
          status: "succeeded",
          tenant_external_key: "tenant_northview",
          updated_at: new Date("2026-06-25T10:56:01.000Z")
        },
        {
          completed_at: new Date("2026-06-25T10:54:00.000Z"),
          cost_cents: 1,
          created_at: new Date("2026-06-25T10:53:00.000Z"),
          error_message: null,
          external_gateway_request_id: null,
          external_request_id: null,
          id: "job_success_three",
          input: {},
          latency_ms: 700,
          metadata: {
            modality: "text"
          },
          model_id: "gemini-3.5-flash",
          output: {},
          prompt_hash: null,
          provider_key: "google",
          requested_by_external_key: null,
          status: "succeeded",
          tenant_external_key: "tenant_northview",
          updated_at: new Date("2026-06-25T10:54:01.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request(
        "https://api.digentra.example/api/enterprise/ai/provider-observability?windowHours=48",
        {
          headers: {
            "X-Digentra-Session-Token": sessionProof.token,
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      ),
      aiProviderObservabilityPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      observability: {
        costAnomalies: {
          jobId: string;
          ratio: number;
          severity: string;
        }[];
        recommendations: string[];
        slaMetrics: {
          completedJobs: number;
          failedJobs: number;
          failureRate: number;
          latencySlaMs: number;
          modelId: string;
          p95LatencyMs: number;
          providerKey: string;
          status: string;
          succeededJobs: number;
          totalCostCents: number;
          windowHours: number;
        }[];
        windowHours: number;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.observability.windowHours).toBe(48);
    expect(body.observability.slaMetrics).toEqual([
      expect.objectContaining({
        completedJobs: 4,
        failedJobs: 1,
        failureRate: 0.25,
        latencySlaMs: 1000,
        modelId: "gemini-3.5-flash",
        p95LatencyMs: 1500,
        providerKey: "google",
        status: "breached",
        succeededJobs: 3,
        totalCostCents: 17,
        windowHours: 48
      })
    ]);
    expect(body.observability.costAnomalies).toEqual([
      expect.objectContaining({
        jobId: "job_cost_anomaly",
        ratio: 4,
        severity: "critical"
      })
    ]);
    expect(body.observability.recommendations).toEqual([
      "Review google/gemini-3.5-flash SLA breach before approving additional production traffic.",
      "Investigate google/gemini-3.5-flash job job_cost_anomaly cost variance (4x expected)."
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_ai_generation_jobs");
    expect(fakeClient.calls[4]?.text).toContain(
      "jobs.created_at >= now() - ($2::int * interval '1 hour')"
    );
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, 48]);
    expect(fakeClient.calls[5]?.text).toContain("FROM enterprise_ai_model_configs");
    expect(fakeClient.calls[5]?.values).toEqual([expectedTenantUuid, null, null]);
    expect(fakeClient.calls[6]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI evaluation regressions through Hyperdrive with tenant RLS context and security permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiSafetyEvaluationRows: [
        {
          completed_at: new Date("2026-06-25T11:00:00.000Z"),
          created_at: new Date("2026-06-25T10:59:00.000Z"),
          external_key: "eval_blocked",
          id: "job_blocked",
          input: {
            sourceTopic: "Fractions"
          },
          output: {
            flags: [
              {
                code: "ai_safety.high_risk",
                message: "The generated resource requires human review before release.",
                severity: "critical"
              }
            ],
            gradeLevel: "Grade 5",
            inputFingerprint: "fingerprint_blocked",
            promptPolicyVersion: "digentra-resource-policy-2026-06",
            resourceId: "resource_blocked",
            resourceTitle: "Fractions intervention",
            resourceType: "worksheet",
            riskLevel: "high",
            sourceTopic: "Fractions",
            status: "blocked",
            subject: "Mathematics",
            teacherReviewRequired: true
          },
          prompt_hash: "fingerprint_blocked",
          provider_key: "openai",
          requester_external_key: "user_reviewer",
          requester_name: "Curriculum Reviewer",
          requested_by_user_id: "uuid_user_reviewer"
        },
        {
          completed_at: new Date("2026-06-25T10:30:00.000Z"),
          created_at: new Date("2026-06-25T10:29:00.000Z"),
          external_key: "eval_review_demo",
          id: "job_review_demo",
          input: {
            sourceTopic: "Textbook excerpt"
          },
          output: {
            flags: [
              {
                code: "copyright.permission_review",
                message: "Confirm permission before classroom distribution.",
                severity: "warning"
              }
            ],
            gradeLevel: "Grade 6",
            inputFingerprint: "fingerprint_review",
            promptPolicyVersion: "digentra-resource-policy-2026-06",
            resourceId: "resource_review",
            resourceTitle: "Source text practice",
            resourceType: "quiz",
            riskLevel: "medium",
            sourceTopic: "Textbook excerpt",
            status: "needs_review",
            subject: "English / Language Arts",
            teacherReviewRequired: false
          },
          prompt_hash: "unused_review_hash",
          provider_key: "demo",
          requester_external_key: "user_teacher",
          requester_name: "Teacher Lead",
          requested_by_user_id: "uuid_user_teacher"
        },
        {
          completed_at: new Date("2026-06-25T10:00:00.000Z"),
          created_at: new Date("2026-06-25T09:59:00.000Z"),
          external_key: "eval_cleared",
          id: "job_cleared",
          input: {
            sourceTopic: "The water cycle"
          },
          output: {
            flags: [],
            gradeLevel: "Grade 4",
            inputFingerprint: "fingerprint_cleared",
            promptPolicyVersion: "digentra-resource-policy-2026-06",
            resourceId: "resource_cleared",
            resourceTitle: "The Water Cycle",
            resourceType: "worksheet",
            riskLevel: "low",
            sourceTopic: "The water cycle",
            status: "cleared",
            subject: "Science",
            teacherReviewRequired: false
          },
          prompt_hash: "unused_cleared_hash",
          provider_key: "google",
          requester_external_key: null,
          requester_name: null,
          requested_by_user_id: null
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/evaluation-regressions", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiEvaluationRegressionsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      report: {
        cases: { actualValue: number | string; id: string; status: string }[];
        failed: number;
        passed: number;
        recommendations: string[];
        status: string;
        tenantId: string;
        total: number;
        warnings: number;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.report).toMatchObject({
      failed: 3,
      passed: 3,
      status: "failed",
      tenantId: "tenant_northview",
      total: 7,
      warnings: 1
    });
    expect(body.report.cases).toEqual([
      expect.objectContaining({ actualValue: 3, id: "ai-eval-ledger-present", status: "passed" }),
      expect.objectContaining({ actualValue: 0, id: "ai-eval-policy-metadata", status: "passed" }),
      expect.objectContaining({ actualValue: 1, id: "ai-eval-no-blocked-high-risk", status: "failed" }),
      expect.objectContaining({ actualValue: 1, id: "ai-eval-review-queue-empty", status: "warning" }),
      expect.objectContaining({ actualValue: 1, id: "ai-eval-teacher-review-boundary", status: "failed" }),
      expect.objectContaining({ actualValue: 1, id: "ai-eval-no-demo-provider", status: "failed" }),
      expect.objectContaining({
        actualValue: 1,
        id: "ai-eval-policy-version-consistency",
        status: "passed"
      })
    ]);
    expect(body.report.recommendations).toEqual([
      "Run AI safety hardening and curriculum review before approving production generation traffic.",
      "Keep launch blocked until teacher or curriculum review clears the evaluation queue.",
      "Restore teacher review requirements for every non-cleared generated resource.",
      "Regenerate production regression evidence through governed OpenAI or fal.ai provider paths."
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_ai_generation_jobs");
    expect(fakeClient.calls[4]?.text).toContain("metadata ? 'aiSafetyEvaluationId'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI policy decisions through Hyperdrive with tenant RLS context and security permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiPolicyDecisionRows: [
        {
          actor_external_key: "user_admin",
          actor_name: "Admin Lead",
          actor_user_id: "uuid_user_admin",
          action: "resource.generate",
          context: {
            allowed: true,
            entityId: "resource_fraction_intervention",
            entityType: "resource",
            requestId: "req_policy_allow",
            requiresApproval: false,
            ruleIds: ["rule_ai_budget"]
          },
          created_at: new Date("2026-06-25T12:00:00.000Z"),
          effect: "allow",
          external_key: "policy_decision_allow",
          id: "uuid_policy_decision_allow",
          reasons: ["Approved model and budget controls passed."]
        },
        {
          actor_external_key: null,
          actor_name: null,
          actor_user_id: null,
          action: "resource.generate",
          context: {
            allowed: false,
            entityId: "resource_review_needed",
            entityType: "resource",
            legacyActorId: "user_curriculum_lead",
            legacyDecision: {
              actorName: "Curriculum Lead"
            },
            requestId: "req_policy_review",
            requiresApproval: true,
            ruleIds: ["rule_ai_review"]
          },
          created_at: new Date("2026-06-25T11:30:00.000Z"),
          effect: "require_approval",
          external_key: "policy_decision_review",
          id: "uuid_policy_decision_review",
          reasons: ["Generated resource requires curriculum review."]
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/policy-decisions?limit=2", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiPolicyDecisionsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      policyDecisions: {
        actorId: string;
        actorName: string;
        allowed: boolean;
        effect: string;
        id: string;
        reasons: string[];
        requiresApproval: boolean;
        tenantId: string;
      }[];
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      policyDecisions: [
        expect.objectContaining({
          actorId: "user_admin",
          actorName: "Admin Lead",
          allowed: true,
          effect: "allow",
          id: "policy_decision_allow",
          reasons: ["Approved model and budget controls passed."],
          requiresApproval: false,
          tenantId: "tenant_northview"
        }),
        expect.objectContaining({
          actorId: "user_curriculum_lead",
          actorName: "Curriculum Lead",
          allowed: false,
          effect: "require_approval",
          id: "policy_decision_review",
          reasons: ["Generated resource requires curriculum review."],
          requiresApproval: true,
          tenantId: "tenant_northview"
        })
      ],
      success: true
    });
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_policy_decisions");
    expect(fakeClient.calls[4]?.text).toContain("decisions.action = 'resource.generate'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, 2]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI provider credentials through Hyperdrive with tenant RLS context and redacted secret refs", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const rawSecretRef = "vault://openai/raw-provider-secret-ref";
    const expectedSecretPreview = `vault:configured:${createHash("sha256")
      .update(rawSecretRef, "utf8")
      .digest("hex")
      .slice(0, 12)}`;
    const fakeClient = fakePostgresClient({
      aiProviderCredentialRows: [
        {
          allowed_modalities: ["text", "image"],
          created_at: new Date("2026-06-25T09:00:00.000Z"),
          credential_type: "external_vault",
          disabled_at: null,
          display_name: "OpenAI Production Vault",
          external_key: "openai-prod",
          id: "uuid_credential_openai",
          last_used_at: new Date("2026-06-25T10:00:00.000Z"),
          metadata: {
            credentialRotation: {
              rotatedAt: "2026-06-24T10:00:00.000Z",
              rotatedFromCredentialId: "uuid_credential_old",
              rotationDueAt: "2026-09-24T10:00:00.000Z",
              rotationReason: "scheduled_rotation"
            },
            operatorSecretNote: "raw-secret-note-must-not-leak"
          },
          provider_key: "openai",
          rotated_at: new Date("2026-06-24T10:00:00.000Z"),
          rotated_from_credential_id: "uuid_credential_old",
          rotation_due_at: new Date("2026-09-24T10:00:00.000Z"),
          rotation_reason: "scheduled_rotation",
          secret_ref: rawSecretRef,
          status: "active",
          tenant_external_key: "tenant_northview",
          updated_at: new Date("2026-06-25T10:15:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-credentials", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiProviderCredentialsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      providerCredentials: Record<string, unknown>[];
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.providerCredentials).toEqual([
      expect.objectContaining({
        allowedModalities: ["text", "image"],
        credentialType: "external_vault",
        displayName: "OpenAI Production Vault",
        externalKey: "openai-prod",
        id: "uuid_credential_openai",
        providerKey: "openai",
        rotatedFromCredentialId: "uuid_credential_old",
        rotationReason: "scheduled_rotation",
        secretRef: expectedSecretPreview,
        status: "active",
        tenantId: "tenant_northview"
      })
    ]);
    expect(body.providerCredentials[0]?.metadata).toEqual({
      credentialRotation: expect.objectContaining({
        rotatedAt: "2026-06-24T10:00:00.000Z",
        rotatedFromCredentialId: "uuid_credential_old",
        rotationDueAt: "2026-09-24T10:00:00.000Z",
        rotationReason: "scheduled_rotation"
      })
    });
    expect(JSON.stringify(body)).not.toContain(rawSecretRef);
    expect(JSON.stringify(body)).not.toContain("raw-provider-secret-ref");
    expect(JSON.stringify(body)).not.toContain("raw-secret-note-must-not-leak");
    expect(JSON.stringify(body)).not.toContain("secretHash");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_ai_provider_credentials");
    expect(fakeClient.calls[4]?.text).not.toContain("secret_hash");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker AI provider credential writes disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-credentials", {
        body: JSON.stringify({
          displayName: "OpenAI Production Vault",
          providerKey: "openai",
          secretRef: "vault://openai/raw-provider-secret-ref"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PUT"
      }),
      env,
      context()
    );
    const body = await response.json() as { error: string; success: boolean };

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_provider_credentials_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects raw secret-shaped Worker AI provider credential payloads before PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-credentials", {
        body: JSON.stringify({
          apiKey: "sk-raw-secret-must-not-pass",
          displayName: "OpenAI Production Vault",
          providerKey: "openai",
          secretRef: "vault://openai/raw-provider-secret-ref"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PUT"
      }),
      aiProviderCredentialsWritePreviewEnv(),
      context()
    );
    const body = await response.json() as { error: string; success: boolean };

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("upserts Worker AI provider credentials through Hyperdrive without leaking raw secrets", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const rawSecretRef = "vault://openai/raw-provider-secret-ref";
    const rawSecretHash = "sha256:raw-secret-hash-must-not-leak";
    const expectedSecretPreview = `vault:configured:${createHash("sha256")
      .update(rawSecretRef, "utf8")
      .digest("hex")
      .slice(0, 12)}`;
    const fakeClient = fakePostgresClient({
      aiProviderCredentialWriteRows: [
        aiProviderCredentialRow({
          allowedModalities: ["text", "image"],
          externalKey: "openai-prod-v2",
          secretRef: rawSecretRef
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-credentials", {
        body: JSON.stringify({
          allowedModalities: ["text", "image", "text"],
          credentialType: "external_vault",
          displayName: "OpenAI Production Vault",
          externalKey: "openai-prod-v2",
          metadata: {
            ticket: "SEC-2048"
          },
          providerKey: "openai",
          secretHash: rawSecretHash,
          secretRef: rawSecretRef,
          status: "active"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PUT"
      }),
      aiProviderCredentialsWritePreviewEnv(),
      context()
    );
    const body = await response.json() as {
      providerCredential: Record<string, unknown>;
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      providerCredential: expect.objectContaining({
        allowedModalities: ["text", "image"],
        credentialType: "external_vault",
        displayName: "OpenAI Production Vault",
        externalKey: "openai-prod-v2",
        id: "11111111-1111-4111-8111-111111111111",
        metadata: {},
        providerKey: "openai",
        secretRef: expectedSecretPreview,
        status: "active",
        tenantId: "tenant_northview"
      }),
      success: true
    });
    expect(JSON.stringify(body)).not.toContain(rawSecretRef);
    expect(JSON.stringify(body)).not.toContain(rawSecretHash);
    expect(JSON.stringify(body)).not.toContain("secretHash");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("INSERT INTO enterprise_ai_providers");
    expect(fakeClient.calls[4]?.values).toEqual([
      "openai",
      "OpenAI",
      "https://api.openai.com",
      {
        secretEnv: "OPENAI_API_KEY"
      }
    ]);
    expect(fakeClient.calls[5]?.text).toContain("INSERT INTO enterprise_ai_provider_credentials");
    expect(fakeClient.calls[5]?.text).not.toContain("RETURNING secret_hash");
    expect(fakeClient.calls[5]?.values).toEqual([
      expectedTenantUuid,
      "openai",
      "openai-prod-v2",
      "OpenAI Production Vault",
      "active",
      "external_vault",
      rawSecretRef,
      rawSecretHash,
      JSON.stringify(["text", "image"]),
      JSON.stringify({
        ticket: "SEC-2048"
      }),
      null,
      null,
      null,
      null,
      "tenant_northview"
    ]);
    expect(fakeClient.calls[6]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rotates Worker AI provider credentials atomically inside one PostgreSQL transaction", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const previousCredentialId = "22222222-2222-4222-8222-222222222222";
    const newCredentialId = "33333333-3333-4333-8333-333333333333";
    const dueAt = "2026-09-25T09:30:00.000Z";
    const fakeClient = fakePostgresClient({
      aiProviderCredentialPreviousRows: [
        aiProviderCredentialRow({
          externalKey: "openai-prod-v2",
          id: previousCredentialId
        })
      ],
      aiProviderCredentialWriteRows: [
        aiProviderCredentialRow({
          externalKey: "openai-prod-v3",
          id: newCredentialId,
          metadata: {
            credentialRotation: {
              rotatedAt: "2026-06-25T09:30:00.000Z",
              rotatedFromCredentialId: previousCredentialId,
              rotationDueAt: dueAt,
              rotationReason: "scheduled_rotation"
            }
          },
          rotatedAt: "2026-06-25T09:30:00.000Z",
          rotatedFromCredentialId: previousCredentialId,
          rotationDueAt: dueAt,
          rotationReason: "scheduled_rotation"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-credentials", {
        body: JSON.stringify({
          credentialType: "external_vault",
          displayName: "OpenAI Production Vault",
          externalKey: "openai-prod-v3",
          providerKey: "openai",
          rotateFromCredentialId: previousCredentialId,
          rotationDueAt: dueAt,
          rotationReason: "scheduled_rotation",
          secretRef: "vault://openai/rotated-provider-secret-ref",
          status: "active"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PUT"
      }),
      aiProviderCredentialsWritePreviewEnv(),
      context()
    );
    const body = await response.json() as {
      providerCredential: Record<string, unknown>;
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(body.providerCredential).toEqual(expect.objectContaining({
      externalKey: "openai-prod-v3",
      id: newCredentialId,
      metadata: {
        credentialRotation: expect.objectContaining({
          rotatedFromCredentialId: previousCredentialId,
          rotationDueAt: dueAt,
          rotationReason: "scheduled_rotation"
        })
      },
      rotatedFromCredentialId: previousCredentialId,
      rotationDueAt: dueAt,
      rotationReason: "scheduled_rotation",
      status: "active"
    }));
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[5]?.text).toContain("FOR UPDATE");
    expect(fakeClient.calls[5]?.values).toEqual([
      expectedTenantUuid,
      previousCredentialId,
      "openai"
    ]);
    expect(fakeClient.calls[6]?.text).toContain("INSERT INTO enterprise_ai_provider_credentials");
    expect(fakeClient.calls[6]?.values).toEqual([
      expectedTenantUuid,
      "openai",
      "openai-prod-v3",
      "OpenAI Production Vault",
      "active",
      "external_vault",
      "vault://openai/rotated-provider-secret-ref",
      null,
      JSON.stringify([]),
      expect.stringContaining("rotatedFromCredentialId"),
      previousCredentialId,
      "scheduled_rotation",
      dueAt,
      expect.any(String),
      "tenant_northview"
    ]);
    expect(fakeClient.calls[7]?.text).toContain("SET status = 'disabled'");
    expect(fakeClient.calls[7]?.values).toEqual([
      expectedTenantUuid,
      previousCredentialId,
      expect.stringContaining("rotatedToCredentialId"),
      newCredentialId
    ]);
    expect(fakeClient.calls[8]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker AI provider credential write failures without leaking raw secrets", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const sessionProof = createWorkerSessionProof();
    const rawSecretRef = "vault://openai/raw-provider-secret-ref";
    const fakeClient = fakePostgresClient({
      failAiProviderCredentialWrite: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-credentials", {
        body: JSON.stringify({
          displayName: "OpenAI Production Vault",
          externalKey: "openai-prod-v2",
          providerKey: "openai",
          secretRef: rawSecretRef
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PUT"
      }),
      aiProviderCredentialsWritePreviewEnv(),
      context()
    );
    const body = await response.json() as Record<string, unknown>;

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_provider_credentials_write_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(JSON.stringify(body)).not.toContain(rawSecretRef);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI outbox events through Hyperdrive with tenant RLS context and security permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiOutboxEventRows: [
        aiOutboxEventRow({
          attempts: 3,
          id: "outbox_failed_001",
          lastAttemptedAt: "2026-06-25T09:10:00.000Z",
          lastError: "Webhook destination returned 503.",
          payload: {
            jobId: "job_ai_generation_001",
            providerKey: "fal",
            status: "failed"
          },
          status: "failed"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events?status=failed&limit=1", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiOutboxEventsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      outboxEvents: Record<string, unknown>[];
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      outboxEvents: [
        expect.objectContaining({
          aggregateId: "job_ai_generation_001",
          aggregateType: "enterprise_ai_generation_job",
          attempts: 3,
          eventType: "enterprise.ai.job.completed",
          id: "outbox_failed_001",
          lastAttemptedAt: "2026-06-25T09:10:00.000Z",
          lastError: "Webhook destination returned 503.",
          payload: {
            jobId: "job_ai_generation_001",
            providerKey: "fal",
            status: "failed"
          },
          status: "failed",
          tenantId: "tenant_northview"
        })
      ],
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_outbox_events events");
    expect(fakeClient.calls[4]?.text).toContain("events.status = $2");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, "failed", 1]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker AI outbox claim disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
        body: JSON.stringify({ limit: 1 }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      env,
      context()
    );
    const body = await response.json() as { error: string; success: boolean };

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_outbox_claim_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker AI outbox claim bodies before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
        body: JSON.stringify({
          limit: 500,
          unsafe: true
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxClaimPreviewEnv(),
      context()
    );
    const body = await response.json() as { error: string; success: boolean };

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("claims AI outbox events through Hyperdrive with tenant RLS context and security permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiOutboxClaimRows: [
        aiOutboxEventRow({
          attempts: 1,
          eventType: "ai.generation.queued",
          id: "outbox_ai_generation_queued_001",
          lastAttemptedAt: "2026-06-25T09:12:00.000Z",
          payload: {
            jobId: "job_ai_generation_001",
            providerKey: "fal",
            status: "queued"
          },
          status: "processing"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
        body: JSON.stringify({
          limit: 2,
          staleProcessingSeconds: 60
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxClaimPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      outboxEvents: Record<string, unknown>[];
      success: boolean;
    };

    expect(response.status).toBe(202);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      outboxEvents: [
        expect.objectContaining({
          attempts: 1,
          eventType: "ai.generation.queued",
          id: "outbox_ai_generation_queued_001",
          lastAttemptedAt: "2026-06-25T09:12:00.000Z",
          payload: {
            jobId: "job_ai_generation_001",
            providerKey: "fal",
            status: "queued"
          },
          status: "processing",
          tenantId: "tenant_northview"
        })
      ],
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("WITH claimable");
    expect(fakeClient.calls[4]?.text).toContain("FOR UPDATE SKIP LOCKED");
    expect(fakeClient.calls[4]?.text).toContain("events.event_type LIKE 'ai.%'");
    expect(fakeClient.calls[4]?.text).toContain("SET status = 'processing'");
    expect(fakeClient.calls[4]?.values).toEqual([
      expectedTenantUuid,
      2,
      60,
      "tenant_northview"
    ]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("requires the Cloudflare Queue binding before claim mutation when claim enqueue is enabled", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
        body: JSON.stringify({
          limit: 1,
          staleProcessingSeconds: 60
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxClaimPreviewEnv({
        AI_OUTBOX_DISPATCH_QUEUE: undefined,
        ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE: "true"
      }),
      context()
    );
    const body = await response.json() as { error: string; success: boolean };

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_outbox_claim_queue_enqueue_binding_required",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("enqueues claimed AI outbox events into the Cloudflare Queue producer binding", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiOutboxClaimRows: [
        aiOutboxEventRow({
          attempts: 2,
          eventType: "ai.generation.queued",
          id: "outbox_ai_generation_queued_001",
          lastAttemptedAt: "2026-06-25T09:15:00.000Z",
          payload: {
            jobId: "job_ai_generation_001",
            providerKey: "fal",
            status: "queued"
          },
          status: "processing"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const queue = aiOutboxDispatchQueueBinding({
      onSendBatch: () => {
        expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(true);
      }
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
        body: JSON.stringify({
          limit: 1,
          staleProcessingSeconds: 60
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxClaimPreviewEnv({
        AI_OUTBOX_DISPATCH_QUEUE: queue,
        ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE: "true"
      }),
      context()
    );
    const body = await response.json() as {
      outboxEvents: Record<string, unknown>[];
      queuedDispatchMessages: number;
      success: boolean;
    };

    expect(response.status).toBe(202);
    expect(body).toEqual({
      outboxEvents: [
        expect.objectContaining({
          attempts: 2,
          eventType: "ai.generation.queued",
          id: "outbox_ai_generation_queued_001",
          lastAttemptedAt: "2026-06-25T09:15:00.000Z",
          status: "processing",
          tenantId: "tenant_northview"
        })
      ],
      queuedDispatchMessages: 1,
      success: true
    });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(queue.sendBatch).toHaveBeenCalledOnce();
    expect(queue.sendBatch).toHaveBeenCalledWith([
      {
        body: {
          attempt: 2,
          claimedAt: "2026-06-25T09:15:00.000Z",
          eventId: "outbox_ai_generation_queued_001",
          eventType: "ai.generation.queued",
          tenantId: "tenant_northview"
        }
      }
    ]);
  });

  it("returns Queue unavailable when enqueue fails after a successful claim commit", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiOutboxClaimRows: [
        aiOutboxEventRow({
          attempts: 1,
          eventType: "ai.generation.queued",
          id: "outbox_ai_generation_queued_001",
          lastAttemptedAt: "2026-06-25T09:15:00.000Z",
          status: "processing"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const queue = aiOutboxDispatchQueueBinding({ failSendBatch: true });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
        body: JSON.stringify({
          limit: 1,
          staleProcessingSeconds: 60
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxClaimPreviewEnv({
        AI_OUTBOX_DISPATCH_QUEUE: queue,
        ENABLE_WORKER_AI_OUTBOX_CLAIM_QUEUE_ENQUEUE: "true"
      }),
      context()
    );
    const body = await response.json() as Record<string, unknown>;

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_outbox_dispatch_queue_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(false);
    expect(queue.sendBatch).toHaveBeenCalledOnce();
  });

  it("keeps Worker AI outbox dispatch disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/dispatch", {
        body: JSON.stringify({ limit: 1 }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      env,
      context()
    );
    const body = await response.json() as { error: string; success: boolean };

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_outbox_dispatch_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires the Cloudflare Queue binding before Worker AI outbox dispatch claims events", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/dispatch", {
        body: JSON.stringify({
          limit: 1,
          staleProcessingSeconds: 60
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxDispatchPreviewEnv({
        AI_OUTBOX_DISPATCH_QUEUE: undefined
      }),
      context()
    );
    const body = await response.json() as { error: string; success: boolean };

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_outbox_dispatch_queue_binding_required",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects unsupported Worker AI outbox dispatch retry policy fields before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const queue = aiOutboxDispatchQueueBinding();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/dispatch", {
        body: JSON.stringify({
          limit: 1,
          maxAttempts: 5
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxDispatchPreviewEnv({
        AI_OUTBOX_DISPATCH_QUEUE: queue
      }),
      context()
    );
    const body = await response.json() as { error: string; success: boolean };

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
    expect(queue.sendBatch).not.toHaveBeenCalled();
  });

  it("claims and enqueues Worker AI outbox dispatch batches through Hyperdrive", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiOutboxClaimRows: [
        aiOutboxEventRow({
          attempts: 2,
          eventType: "ai.generation.queued",
          id: "outbox_ai_generation_queued_001",
          lastAttemptedAt: "2026-06-25T09:15:00.000Z",
          payload: {
            jobId: "job_ai_generation_001",
            providerKey: "fal",
            status: "queued"
          },
          status: "processing"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const queue = aiOutboxDispatchQueueBinding({
      onSendBatch: () => {
        expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(true);
      }
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/dispatch", {
        body: JSON.stringify({
          limit: 1,
          staleProcessingSeconds: 60
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxDispatchPreviewEnv({
        AI_OUTBOX_DISPATCH_QUEUE: queue
      }),
      context()
    );
    const body = await response.json() as {
      result: {
        attempts: unknown[];
        claimed: number;
        failed: number;
        queued: number;
        retrying: number;
        sent: number;
      };
      success: boolean;
    };

    expect(response.status).toBe(202);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      result: {
        attempts: [],
        claimed: 1,
        failed: 0,
        queued: 1,
        retrying: 0,
        sent: 0
      },
      success: true
    });
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("WITH claimable");
    expect(fakeClient.calls[4]?.text).toContain("FOR UPDATE SKIP LOCKED");
    expect(fakeClient.calls[4]?.values).toEqual([
      expectedTenantUuid,
      1,
      60,
      "tenant_northview"
    ]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(queue.sendBatch).toHaveBeenCalledWith([
      {
        body: {
          attempt: 2,
          claimedAt: "2026-06-25T09:15:00.000Z",
          eventId: "outbox_ai_generation_queued_001",
          eventType: "ai.generation.queued",
          tenantId: "tenant_northview"
        }
      }
    ]);
  });

  it("returns Queue unavailable when Worker AI outbox dispatch enqueue fails after claim commit", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiOutboxClaimRows: [
        aiOutboxEventRow({
          attempts: 1,
          eventType: "ai.generation.queued",
          id: "outbox_ai_generation_queued_001",
          lastAttemptedAt: "2026-06-25T09:15:00.000Z",
          status: "processing"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const queue = aiOutboxDispatchQueueBinding({ failSendBatch: true });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/dispatch", {
        body: JSON.stringify({
          limit: 1,
          staleProcessingSeconds: 60
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxDispatchPreviewEnv({
        AI_OUTBOX_DISPATCH_QUEUE: queue
      }),
      context()
    );
    const body = await response.json() as Record<string, unknown>;

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_outbox_dispatch_queue_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(false);
    expect(queue.sendBatch).toHaveBeenCalledOnce();
  });

  it("rolls back Worker AI outbox claim failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiOutboxClaim: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/claim", {
        body: JSON.stringify({
          limit: 1,
          staleProcessingSeconds: 60
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxClaimPreviewEnv(),
      context()
    );
    const body = await response.json() as Record<string, unknown>;

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_outbox_claim_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("exposes the Cloudflare Queue consumer and keeps AI outbox dispatch disabled by default", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerEntrypoint({
      createPostgresClient: createPostgresClient as never
    });
    const message = queueMessage({
      eventId: "outbox_ai_generation_queued_001",
      eventType: "ai.generation.queued",
      tenantId: "tenant_northview"
    });

    expect(typeof apiWorker.fetch).toBe("function");
    expect(typeof apiWorker.queue).toBe("function");

    await worker.queue(aiOutboxDispatchQueueBatch([message]), env, context());

    expect(message.retry).toHaveBeenCalledWith({ delaySeconds: 300 });
    expect(message.ack).not.toHaveBeenCalled();
    expect(createPostgresClient).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining("ai_outbox_dispatch_queue_consumer_disabled")
    );
  });

  it("rejects invalid AI outbox dispatch queue messages before opening PostgreSQL", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerEntrypoint({
      createPostgresClient: createPostgresClient as never
    });
    const message = queueMessage({
      apiKey: "sk-this-must-never-reach-postgres",
      eventId: "outbox_ai_generation_queued_001",
      eventType: "ai.generation.queued",
      tenantId: "tenant_northview"
    });

    await worker.queue(
      aiOutboxDispatchQueueBatch([message]) as never,
      aiOutboxDispatchQueuePreviewEnv(),
      context()
    );

    expect(message.ack).toHaveBeenCalledOnce();
    expect(message.retry).not.toHaveBeenCalled();
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("records AI outbox dispatch queue provider gaps as PostgreSQL retry transitions", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const fakeClient = fakePostgresClient({
      aiOutboxDispatchResultRows: [
        aiOutboxEventRow({
          attempts: 2,
          availableAt: "2026-06-25T09:18:00.000Z",
          eventType: "ai.generation.queued",
          id: "outbox_ai_generation_queued_001",
          lastError: "worker_ai_provider_dispatch_executor_not_configured",
          payload: {
            jobId: "job_ai_generation_001",
            providerKey: "fal",
            status: "queued"
          },
          status: "pending"
        })
      ]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerEntrypoint({ createPostgresClient });
    const message = queueMessage({
      attempt: 2,
      claimedAt: "2026-06-25T09:15:00.000Z",
      eventId: "outbox_ai_generation_queued_001",
      eventType: "ai.generation.queued",
      tenantId: "tenant_northview"
    });

    await worker.queue(
      aiOutboxDispatchQueueBatch([message]),
      aiOutboxDispatchQueuePreviewEnv(),
      context()
    );

    expect(message.ack).toHaveBeenCalledOnce();
    expect(message.retry).not.toHaveBeenCalled();
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("UPDATE enterprise_outbox_events events");
    expect(fakeClient.calls[2]?.text).toContain("events.status = 'processing'");
    expect(fakeClient.calls[2]?.values).toEqual([
      expectedTenantUuid,
      "outbox_ai_generation_queued_001",
      "retrying",
      180,
      "worker_ai_provider_dispatch_executor_not_configured",
      "tenant_northview"
    ]);
    expect(fakeClient.calls[3]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.calls.map((call) => call.text).join("\n")).not.toContain(
      "FROM enterprise_sessions"
    );
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI outbox dispatch queue database failures and retries the Queue message", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fakeClient = fakePostgresClient({
      failAiOutboxDispatchResult: true
    });
    const worker = createApiWorkerEntrypoint({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const message = queueMessage({
      eventId: "outbox_ai_generation_queued_001",
      eventType: "ai.generation.queued",
      tenantId: "tenant_northview"
    });

    await worker.queue(
      aiOutboxDispatchQueueBatch([message]),
      aiOutboxDispatchQueuePreviewEnv(),
      context()
    );

    expect(message.retry).toHaveBeenCalledWith({ delaySeconds: 180 });
    expect(message.ack).not.toHaveBeenCalled();
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker AI outbox retry disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/outbox_001/retry", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      env,
      context()
    );
    const body = await response.json() as { error: string; success: boolean };

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_outbox_retry_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("retries AI outbox events through Hyperdrive with tenant RLS context", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiOutboxRetryRows: [
        aiOutboxEventRow({
          attempts: 0,
          availableAt: "2026-06-25T09:20:00.000Z",
          eventType: "ai.generation.queued",
          id: "outbox_ai_generation_queued_001",
          lastAttemptedAt: "2026-06-25T09:12:00.000Z",
          lastError: "Webhook destination returned 503.",
          payload: {
            jobId: "job_ai_generation_001",
            providerKey: "fal",
            status: "queued"
          },
          status: "pending"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request(
        "https://api.digentra.example/api/enterprise/ai/outbox-events/outbox_ai_generation_queued_001/retry",
        {
          headers: {
            "X-Digentra-Session-Token": sessionProof.token,
            "X-Digentra-Tenant-Id": "tenant_northview"
          },
          method: "POST"
        }
      ),
      aiOutboxRetryPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      outboxEvent: Record<string, unknown>;
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      outboxEvent: expect.objectContaining({
        attempts: 0,
        eventType: "ai.generation.queued",
        id: "outbox_ai_generation_queued_001",
        lastAttemptedAt: "2026-06-25T09:12:00.000Z",
        lastError: "Webhook destination returned 503.",
        status: "pending",
        tenantId: "tenant_northview"
      }),
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("UPDATE enterprise_outbox_events events");
    expect(fakeClient.calls[4]?.text).toContain("events.status IN ('failed', 'processing')");
    expect(fakeClient.calls[4]?.text).toContain("events.event_type LIKE 'ai.%'");
    expect(fakeClient.calls[4]?.values).toEqual([
      expectedTenantUuid,
      "outbox_ai_generation_queued_001",
      "tenant_northview"
    ]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker AI outbox retry failures without leaking the Hyperdrive connection string", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiOutboxRetry: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request(
        "https://api.digentra.example/api/enterprise/ai/outbox-events/outbox_ai_generation_queued_001/retry",
        {
          headers: {
            "X-Digentra-Session-Token": sessionProof.token,
            "X-Digentra-Tenant-Id": "tenant_northview"
          },
          method: "POST"
        }
      ),
      aiOutboxRetryPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      error: string;
      requestId: string;
      success: boolean;
    };

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_outbox_retry_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker AI outbox dispatch-result disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/outbox_001/dispatch-result", {
        body: JSON.stringify({ outcome: "sent" }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      env,
      context()
    );
    const body = await response.json() as { error: string; success: boolean };

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_outbox_dispatch_result_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker AI outbox dispatch-result bodies before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/outbox_001/dispatch-result", {
        body: JSON.stringify({
          errorMessage: "provider failed with postgres://user:pass@example.internal/db",
          outcome: "retrying",
          retryAfterSeconds: 60
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxDispatchResultPreviewEnv(),
      context()
    );
    const body = await response.json() as { error: string; success: boolean };

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("records sent AI outbox dispatch results through Hyperdrive with tenant RLS context", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiOutboxDispatchResultRows: [
        aiOutboxEventRow({
          attempts: 1,
          eventType: "ai.generation.queued",
          id: "outbox_ai_generation_queued_001",
          payload: {
            jobId: "job_ai_generation_001",
            providerKey: "fal",
            status: "queued"
          },
          processedAt: "2026-06-25T09:14:00.000Z",
          status: "sent"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/outbox_ai_generation_queued_001/dispatch-result", {
        body: JSON.stringify({ outcome: "sent" }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxDispatchResultPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      outboxEvent: Record<string, unknown>;
      success: boolean;
    };

    expect(response.status).toBe(202);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      outboxEvent: expect.objectContaining({
        eventType: "ai.generation.queued",
        id: "outbox_ai_generation_queued_001",
        processedAt: "2026-06-25T09:14:00.000Z",
        status: "sent",
        tenantId: "tenant_northview"
      }),
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("UPDATE enterprise_outbox_events events");
    expect(fakeClient.calls[4]?.text).toContain("SET status = 'sent'");
    expect(fakeClient.calls[4]?.text).toContain("events.status = 'processing'");
    expect(fakeClient.calls[4]?.text).toContain("events.event_type LIKE 'ai.%'");
    expect(fakeClient.calls[4]?.values).toEqual([
      expectedTenantUuid,
      "outbox_ai_generation_queued_001",
      "tenant_northview"
    ]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("records retrying AI outbox dispatch failures without leaking provider errors", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiOutboxDispatchResultRows: [
        aiOutboxEventRow({
          attempts: 2,
          availableAt: "2026-06-25T09:16:00.000Z",
          eventType: "ai.generation.queued",
          id: "outbox_ai_generation_queued_001",
          lastError: "provider temporarily unavailable",
          payload: {
            jobId: "job_ai_generation_001",
            providerKey: "fal",
            status: "queued"
          },
          status: "pending"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/outbox_ai_generation_queued_001/dispatch-result", {
        body: JSON.stringify({
          errorMessage: "provider temporarily unavailable",
          outcome: "retrying",
          retryAfterSeconds: 120
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxDispatchResultPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      outboxEvent: Record<string, unknown>;
      success: boolean;
    };

    expect(response.status).toBe(202);
    expect(body).toEqual({
      outboxEvent: expect.objectContaining({
        eventType: "ai.generation.queued",
        id: "outbox_ai_generation_queued_001",
        lastError: "provider temporarily unavailable",
        status: "pending",
        tenantId: "tenant_northview"
      }),
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls[4]?.text).toContain("CASE WHEN $3::text = 'failed'");
    expect(fakeClient.calls[4]?.text).toContain("events.status = 'processing'");
    expect(fakeClient.calls[4]?.values).toEqual([
      expectedTenantUuid,
      "outbox_ai_generation_queued_001",
      "retrying",
      120,
      "provider temporarily unavailable",
      "tenant_northview"
    ]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker AI outbox dispatch-result failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiOutboxDispatchResult: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events/outbox_ai_generation_queued_001/dispatch-result", {
        body: JSON.stringify({
          errorMessage: "provider temporarily unavailable",
          outcome: "failed"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiOutboxDispatchResultPreviewEnv(),
      context()
    );
    const body = await response.json() as Record<string, unknown>;

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_outbox_dispatch_result_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker AI job submission disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
        body: JSON.stringify({
          input: { topic: "Fractions" },
          modality: "text",
          modelId: "gemini-3.5-flash"
        }),
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "ai-job-unit-0001",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_job_submission_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker AI job submission payloads before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
        body: JSON.stringify({
          input: {
            apiKey: "sk-should-never-enter-db",
            topic: "Fractions"
          },
          modality: "text",
          modelId: "gemini-3.5-flash"
        }),
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "ai-job-unit-0002",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiJobSubmissionPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("sk-should-never-enter-db");
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("submits AI jobs through a single Hyperdrive transaction with idempotency, budget, and outbox authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const expectedUserUuid = legacyIdToUuid("enterprise_user", "user_admin");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiJobSubmissionReadbackRows: [
        aiGenerationJobRow({
          completedAt: null,
          costCents: null,
          externalRequestId: null,
          id: "job_worker_ai_generation_001",
          input: {
            topic: "Fractions"
          },
          latencyMs: null,
          metadata: {
            aiBudget: {
              estimatedCostCents: 12.5,
              limitCents: 100000,
              periodEnd: "2026-07-01",
              periodStart: "2026-06-01"
            },
            aiModelConfigId: "model_config_worker_ai_job_001",
            aiProviderAuthRecordId: "credential_worker_ai_job_001",
            modality: "text",
            providerMode: "queue",
            queuedBy: "cloudflare-worker"
          },
          modelId: "gemini-3.5-flash",
          output: null,
          promptHash: "prompt_hash_worker_queued",
          providerKey: "google",
          requestedByUserId: "user_admin",
          status: "queued"
        })
      ],
      aiBudgetUsageRows: [
        {
          reserved_cents: "25.0000",
          used_cents: "100.0000"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
        body: JSON.stringify({
          input: {
            topic: "Fractions"
          },
          modality: "text",
          modelId: "gemini-3.5-flash"
        }),
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "ai-job-unit-0003",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiJobSubmissionPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      result: {
        job: {
          id: string;
          metadata: Record<string, unknown>;
          providerKey: string;
          requestedByUserId: string;
          status: string;
        };
        submitted: boolean;
      };
      success: boolean;
    };
    const calls = fakeClient.calls;

    expect(response.status).toBe(202);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      result: {
        job: expect.objectContaining({
          id: "job_worker_ai_generation_001",
          metadata: expect.objectContaining({
            aiModelConfigId: "model_config_worker_ai_job_001",
            aiProviderAuthRecordId: "credential_worker_ai_job_001",
            modality: "text",
            providerMode: "queue",
            queuedBy: "cloudflare-worker"
          }),
          providerKey: "google",
          requestedByUserId: "user_admin",
          status: "queued"
        }),
        submitted: false
      },
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(JSON.stringify(body)).not.toContain("credential_worker_ai_job_secret");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "resource.generate"
    ]);
    expect(calls[4]?.text).toContain("INSERT INTO enterprise_api_idempotency_keys");
    expect(calls[4]?.values?.slice(0, 4)).toEqual([
      expectedTenantUuid,
      expectedUserUuid,
      "enterprise.ai.jobs.submit",
      "ai-job-unit-0003"
    ]);
    expect(calls[5]?.text).toContain("FROM enterprise_ai_model_configs configs");
    expect(calls[5]?.values).toEqual([
      expectedTenantUuid,
      "google",
      "gemini-3.5-flash",
      "text"
    ]);
    expect(calls[6]?.text).toContain("FROM enterprise_ai_provider_credentials credentials");
    expect(calls[6]?.values).toEqual([expectedTenantUuid, "google", "text"]);
    expect(calls[7]?.text).toContain("FROM enterprise_ai_budget_ledger");
    expect(calls[8]?.text).toContain("INSERT INTO enterprise_ai_generation_jobs");
    expect(calls[8]?.values?.slice(0, 4)).toEqual([
      expectedTenantUuid,
      expectedUserUuid,
      "google",
      "gemini-3.5-flash"
    ]);
    expect(calls[9]?.text).toContain("INSERT INTO enterprise_ai_budget_ledger");
    expect(calls[10]?.text).toContain("UPDATE enterprise_ai_provider_credentials");
    expect(calls[11]?.text).toContain("INSERT INTO enterprise_outbox_events");
    expect(calls[11]?.text).toContain("ai.generation.queued");
    expect(calls[12]?.text).toContain("FROM enterprise_ai_generation_jobs jobs");
    expect(calls[12]?.values).toEqual([expectedTenantUuid, "job_worker_ai_generation_001"]);
    expect(calls[13]?.text).toContain("UPDATE enterprise_api_idempotency_keys");
    expect(calls[14]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("replays completed Worker AI job idempotency keys without creating another job", async () => {
    const sessionProof = createWorkerSessionProof();
    const body = {
      input: {
        topic: "Fractions"
      },
      modality: "text",
      modelId: "gemini-3.5-flash"
    };
    const requestHash = operationalRecordPayloadDigest({
      body,
      operationKey: "enterprise.ai.jobs.submit",
      requestMethod: "POST",
      requestPath: "/api/enterprise/ai/jobs"
    });
    const fakeClient = fakePostgresClient({
      aiJobSubmissionIdempotencyInsertRows: [],
      aiJobSubmissionIdempotencySelectRows: [
        {
          id: "idem_worker_ai_job_replay",
          locked_until: new Date("2026-06-25T09:15:00.000Z"),
          request_hash: requestHash,
          response_body: {
            result: {
              job: {
                createdAt: "2026-06-25T09:00:00.000Z",
                id: "job_worker_ai_generation_replay",
                input: body.input,
                metadata: {
                  modality: "text",
                  providerMode: "queue"
                },
                modality: "text",
                modelId: "gemini-3.5-flash",
                providerKey: "google",
                status: "queued",
                tenantId: "tenant_northview",
                updatedAt: "2026-06-25T09:00:00.000Z"
              },
              submitted: false
            },
            success: true
          },
          response_status: 202,
          status: "completed"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
        body: JSON.stringify(body),
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "ai-job-unit-0004",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiJobSubmissionPreviewEnv(),
      context()
    );
    const responseBody = await response.json();
    const sql = fakeClient.calls.map((call) => call.text).join("\n");

    expect(response.status).toBe(202);
    expect(response.headers.get("X-Digentra-Idempotency-Replayed")).toBe("true");
    expect(responseBody).toEqual({
      result: {
        job: expect.objectContaining({
          id: "job_worker_ai_generation_replay",
          status: "queued"
        }),
        submitted: false
      },
      success: true
    });
    expect(sql).toContain("FROM enterprise_api_idempotency_keys");
    expect(sql).not.toContain("INSERT INTO enterprise_ai_generation_jobs");
    expect(sql).not.toContain("INSERT INTO enterprise_outbox_events");
    expect(fakeClient.calls.at(-1)).toEqual({ text: "COMMIT", values: undefined });
  });

  it("rolls back Worker AI job submission failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiJobSubmissionReadbackRows: [
        aiGenerationJobRow({
          completedAt: null,
          id: "job_worker_ai_generation_rollback",
          output: null,
          status: "queued"
        })
      ],
      failAiJobSubmissionOutboxInsert: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
        body: JSON.stringify({
          input: {
            topic: "Fractions"
          },
          modality: "text",
          modelId: "gemini-3.5-flash"
        }),
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "ai-job-unit-0005",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiJobSubmissionPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_job_submission_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker session revoke disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/sessions/session_security_target/revoke", {
        headers: {
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_session_revoke_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker session revoke path ids before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/sessions/bad,secret/revoke", {
        headers: {
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      sessionRevokePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("revokes enterprise sessions through Hyperdrive with active-session authority and sealed audit", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const revokedAt = "2026-06-25T09:45:00.000Z";
    const fakeClient = fakePostgresClient({
      latestAuditHashRows: [
        {
          hash: "previous_worker_audit_hash"
        }
      ],
      sessionRevokeSelectRows: [
        workerEnterpriseSessionRow({
          id: "session_security_target",
          ipAddress: null
        })
      ],
      sessionRevokeUpdateRows: [
        workerEnterpriseSessionRow({
          id: "session_security_target",
          ipAddress: null,
          revokedAt,
          status: "revoked"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({
      createPostgresClient,
      now: () => new Date(revokedAt)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/sessions/session_security_target/revoke", {
        headers: {
          "User-Agent": "unit-session-revoke",
          "X-Digentra-Request-Id": "req_session_revoke_001",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      sessionRevokePreviewEnv(),
      context()
    );
    const body = await response.json() as {
      session: {
        deviceName: string;
        id: string;
        revokedAt: string;
        status: string;
        tenantId: string;
        userId: string;
      };
      success: boolean;
    };
    const calls = fakeClient.calls;
    const sql = calls.map((call) => call.text);
    const updateCall = calls.find((call) =>
      call.text.includes("UPDATE enterprise_sessions sessions")
    );
    const auditCall = calls.find((call) =>
      call.text.includes("INSERT INTO enterprise_audit_log")
    );

    expect(response.status).toBe(200);
    expect(body).toEqual({
      session: expect.objectContaining({
        deviceName: "Managed MacBook",
        id: "session_security_target",
        ipAddress: "",
        revokedAt,
        status: "revoked",
        tenantId: "tenant_northview",
        userId: "user_teacher"
      }),
      success: true
    });
    expect(body).not.toHaveProperty("snapshot");
    expect(JSON.stringify(body)).not.toContain("token_hash");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(calls[4]?.text).toContain("FROM enterprise_sessions sessions");
    expect(calls[4]?.text).toContain("sessions.external_key = $2");
    expect(calls[4]?.text).toContain("FOR UPDATE");
    expect(calls[4]?.values).toEqual([expectedTenantUuid, "session_security_target"]);
    expect(updateCall?.values).toEqual([
      expectedTenantUuid,
      "session_security_target",
      revokedAt,
      {
        revokedByExternalKey: "user_admin",
        revokedByName: "Northview Admin",
        revokedVia: "cloudflare-worker"
      },
      "tenant_northview"
    ]);
    expect(sql.some((entry) => entry.includes("SELECT hash") && entry.includes("FOR UPDATE"))).toBe(true);
    expect(auditCall?.values?.slice(1, 13)).toEqual([
      expectedTenantUuid,
      expect.stringMatching(/^worker_audit_session_revoked_[a-f0-9]{32}$/),
      legacyIdToUuid("enterprise_user", "user_admin"),
      "req_session_revoke_001",
      "session.revoked",
      "session",
      "session_security_target",
      null,
      "unit-session-revoke",
      {
        deviceName: "Managed MacBook",
        userId: "user_teacher"
      },
      "previous_worker_audit_hash",
      expect.stringMatching(/^[a-f0-9]{64}$/)
    ]);
    expect(sql.at(-1)).toBe("COMMIT");
    expect(sql).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rejects non-active Worker session revoke requests without mutating or auditing", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      sessionRevokeSelectRows: [
        workerEnterpriseSessionRow({
          id: "session_security_target",
          revokedAt: "2026-06-25T08:45:00.000Z",
          status: "revoked"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/sessions/session_security_target/revoke", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      sessionRevokePreviewEnv(),
      context()
    );
    const body = await response.json();
    const sql = fakeClient.calls.map((call) => call.text).join("\n");

    expect(response.status).toBe(409);
    expect(body).toEqual({
      error: "session_not_revocable",
      success: false
    });
    expect(sql).not.toContain("UPDATE enterprise_sessions sessions");
    expect(sql).not.toContain("INSERT INTO enterprise_audit_log");
    expect(fakeClient.calls.at(-1)).toEqual({ text: "ROLLBACK", values: undefined });
  });

  it("rolls back Worker session revoke when audit sealing fails", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failSessionRevokeAuditInsert: true,
      latestAuditHashRows: [
        {
          hash: "previous_worker_audit_hash"
        }
      ],
      sessionRevokeSelectRows: [
        workerEnterpriseSessionRow({
          id: "session_security_target"
        })
      ],
      sessionRevokeUpdateRows: [
        workerEnterpriseSessionRow({
          id: "session_security_target",
          revokedAt: "2026-06-25T09:45:00.000Z",
          status: "revoked"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T09:45:00.000Z")
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/sessions/session_security_target/revoke", {
        headers: {
          "X-Digentra-Request-Id": "req_session_revoke_audit_failure",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      sessionRevokePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "session_revoke_unavailable",
      requestId: "req_session_revoke_audit_failure",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker session policy exception approval disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/sessions/session_security_target/policy-exception-approvals", {
        body: JSON.stringify({
          reviewerNote: "Allow monitored recovery."
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_session_policy_exception_approval_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker session policy exception approval bodies before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/sessions/session_security_target/policy-exception-approvals", {
        body: JSON.stringify({
          reviewerNote: "Allow monitored recovery.",
          secret: "should_not_cross_boundary"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      sessionPolicyExceptionApprovalPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("creates Worker session policy exception approvals through Hyperdrive with operational evidence and sealed audit", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const now = "2026-06-25T10:00:00.000Z";
    const fakeClient = fakePostgresClient({
      latestAuditHashRows: [
        {
          hash: "previous_policy_exception_audit_hash"
        }
      ],
      sessionPolicyExceptionApprovalDuplicateRows: [],
      sessionPolicyExceptionApprovalSessionRows: [
        workerEnterpriseSessionRow({
          deviceTrustLevel: "untrusted",
          id: "session_security_target",
          ipAddress: "203.0.113.88",
          roles: ["teacher"]
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({
      createPostgresClient,
      now: () => new Date(now)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/sessions/session_security_target/policy-exception-approvals", {
        body: JSON.stringify({
          reviewerNote: "Allow temporary monitored recovery."
        }),
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "unit-policy-exception",
          "X-Digentra-Request-Id": "req_session_policy_exception_001",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      sessionPolicyExceptionApprovalPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      result: {
        approval: {
          id: string;
          requestedById: string;
          riskLevel: string;
          sessionId: string;
          status: string;
          tenantId: string;
        };
      };
      success: boolean;
    };
    const calls = fakeClient.calls;
    const sql = calls.map((call) => call.text);
    const operationalInserts = calls.filter((call) =>
      call.text.includes("INSERT INTO enterprise_operational_records")
    );
    const auditInserts = calls.filter((call) =>
      call.text.includes("INSERT INTO enterprise_audit_log")
    );
    const approvalInsert = operationalInserts.find((call) => call.values?.[3] === "session_policy_exception_approval");
    const taskInsert = operationalInserts.find((call) => call.values?.[3] === "review_task");
    const notificationInsert = operationalInserts.find((call) => call.values?.[3] === "admin_notification");
    const approvalPayload = approvalInsert?.values?.[15] as Record<string, unknown>;

    expect(response.status).toBe(201);
    expect(body).toEqual({
      result: {
        approval: expect.objectContaining({
          id: expect.stringMatching(/^session_policy_exception_[a-f0-9]{32}$/),
          requestedById: "user_admin",
          riskLevel: "medium",
          sessionId: "session_security_target",
          status: "pending",
          tenantId: "tenant_northview"
        })
      },
      success: true
    });
    expect(body).not.toHaveProperty("snapshot");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(JSON.stringify(body)).not.toContain("token_hash");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["owner"],
      "security.manage"
    ]);
    expect(sql.some((entry) => entry.includes("FROM enterprise_sessions sessions") && entry.includes("FOR UPDATE"))).toBe(true);
    expect(sql.some((entry) => entry.includes("record_type = 'session_policy_exception_approval'") && entry.includes("FOR UPDATE"))).toBe(true);
    expect(operationalInserts).toHaveLength(3);
    expect(approvalPayload).toMatchObject({
      deviceName: "Managed MacBook",
      exceptionTtlHours: 8,
      ipAddress: "203.0.113.88",
      mobileRecoveryRequired: true,
      privilegedSession: true,
      reasonCodes: ["untrusted_device"],
      requestedById: "user_admin",
      reviewerNote: "Allow temporary monitored recovery.",
      riskLevel: "medium",
      riskScore: 65,
      sessionId: "session_security_target",
      status: "pending",
      tenantId: "tenant_northview",
      userId: "user_teacher"
    });
    expect(approvalInsert?.values?.[1]).toBe(expectedTenantUuid);
    expect(approvalInsert?.values?.[2]).toBe(approvalPayload.id);
    expect(approvalInsert?.values?.[4]).toBe("pending");
    expect(approvalInsert?.values?.[6]).toBe("medium");
    expect(approvalInsert?.values?.[11]).toBe(approvalPayload.reviewDueAt);
    expect(approvalInsert?.values?.[14]).toBe(now);
    expect(approvalInsert?.values?.[16]).toBe(operationalRecordPayloadDigest(approvalPayload));
    expect(approvalInsert?.values?.[17]).toBe("canonical-json-sha256-v1");
    expect(taskInsert?.values?.[4]).toBe("open");
    expect(taskInsert?.values?.[8]).toBeNull();
    expect(taskInsert?.values?.[9]).toBe(approvalPayload.id);
    expect(notificationInsert?.values?.[4]).toBe("unread");
    expect(notificationInsert?.values?.[6]).toBe("warning");
    expect(auditInserts.map((call) => call.values?.[5])).toEqual([
      "review.task.created",
      "session.policy_exception.requested"
    ]);
    expect(auditInserts[0]?.values?.[8]).toBeNull();
    expect(auditInserts[0]?.values?.[9]).toBe("unit-policy-exception");
    expect(auditInserts[1]?.values?.[11]).toBe("previous_policy_exception_audit_hash");
    expect(auditInserts[1]?.values?.[12]).toEqual(expect.stringMatching(/^[a-f0-9]{64}$/));
    expect(sql.at(-1)).toBe("COMMIT");
    expect(sql).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rejects duplicate active Worker session policy exception approvals without mutating or auditing", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      sessionPolicyExceptionApprovalDuplicateRows: [
        {
          external_key: "session_policy_exception_existing",
          payload: {
            id: "session_policy_exception_existing",
            sessionId: "session_security_target",
            status: "pending"
          }
        }
      ],
      sessionPolicyExceptionApprovalSessionRows: [
        workerEnterpriseSessionRow({
          deviceTrustLevel: "untrusted",
          id: "session_security_target",
          ipAddress: "203.0.113.88"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/sessions/session_security_target/policy-exception-approvals", {
        body: JSON.stringify({}),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      sessionPolicyExceptionApprovalPreviewEnv(),
      context()
    );
    const body = await response.json();
    const sql = fakeClient.calls.map((call) => call.text).join("\n");

    expect(response.status).toBe(409);
    expect(body).toEqual({
      error: "session_policy_exception_approval_exists",
      success: false
    });
    expect(sql).not.toContain("INSERT INTO enterprise_operational_records");
    expect(sql).not.toContain("INSERT INTO enterprise_audit_log");
    expect(fakeClient.calls.at(-1)).toEqual({ text: "ROLLBACK", values: undefined });
  });

  it("rolls back Worker session policy exception approvals when operational persistence fails", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failSessionPolicyExceptionApprovalOperationalInsert: true,
      sessionPolicyExceptionApprovalDuplicateRows: [],
      sessionPolicyExceptionApprovalSessionRows: [
        workerEnterpriseSessionRow({
          deviceTrustLevel: "untrusted",
          id: "session_security_target",
          ipAddress: "203.0.113.88"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T10:00:00.000Z")
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/sessions/session_security_target/policy-exception-approvals", {
        body: JSON.stringify({}),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Request-Id": "req_session_policy_exception_persist_failure",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      sessionPolicyExceptionApprovalPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "session_policy_exception_approval_unavailable",
      requestId: "req_session_policy_exception_persist_failure",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker session policy exception status reviews disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/session-policy-exceptions/session_policy_exception_review/status", {
        body: JSON.stringify({
          status: "approved"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_session_policy_exception_status_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker session policy exception status bodies before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/session-policy-exceptions/session_policy_exception_review/status", {
        body: JSON.stringify({
          secret: "should_not_cross_boundary",
          status: "approved"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      sessionPolicyExceptionStatusPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("reviews Worker session policy exception statuses through Hyperdrive with operational evidence and sealed audit", async () => {
    const approvalId = "session_policy_exception_review";
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const now = "2026-06-25T14:00:00.000Z";
    const existingApproval = {
      createdAt: "2026-06-25T10:00:00.000Z",
      deviceName: "Managed MacBook",
      exceptionTtlHours: 8,
      id: approvalId,
      ipAddress: "203.0.113.88",
      mobileRecoveryRequired: true,
      privilegedSession: true,
      reasonCodes: ["untrusted_device"],
      recommendedAction: "Require owner approval before privileged access continues.",
      requestedById: "user_teacher",
      requestedByName: "Ava Teacher",
      reviewDueAt: "2026-06-25T18:00:00.000Z",
      reviewerNote: "Initial request note.",
      riskLevel: "medium",
      riskScore: 65,
      sessionId: "session_security_target",
      status: "pending",
      tenantId: "tenant_northview",
      userId: "user_teacher",
      userName: "Ava Teacher"
    };
    const fakeClient = fakePostgresClient({
      latestAuditHashRows: [
        {
          hash: "previous_policy_exception_status_audit_hash"
        }
      ],
      sessionPolicyExceptionStatusApprovalRows: [
        snapshotSessionPolicyExceptionApprovalOperationalRow({
          externalKey: approvalId,
          payload: existingApproval,
          status: "pending"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({
      createPostgresClient,
      now: () => new Date(now)
    });
    const response = await worker.fetch(
      new Request(`https://api.digentra.example/api/enterprise/session-policy-exceptions/${approvalId}/status`, {
        body: JSON.stringify({
          reviewerNote: "Approved for monitored recovery.",
          status: "approved"
        }),
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "unit-policy-exception-status",
          "X-Digentra-Request-Id": "req_session_policy_exception_status_001",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      sessionPolicyExceptionStatusPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      result: {
        approval: {
          exceptionExpiresAt?: string;
          id: string;
          reviewedById?: string;
          reviewerNote?: string;
          status: string;
        };
      };
      success: boolean;
    };
    const calls = fakeClient.calls;
    const sql = calls.map((call) => call.text);
    const operationalWrites = calls.filter((call) =>
      call.text.includes("INSERT INTO enterprise_operational_records")
    );
    const auditInserts = calls.filter((call) =>
      call.text.includes("INSERT INTO enterprise_audit_log")
    );
    const approvalWrite = operationalWrites.find((call) => call.values?.[3] === "session_policy_exception_approval");
    const taskWrite = operationalWrites.find((call) => call.values?.[3] === "review_task");
    const notificationWrite = operationalWrites.find((call) => call.values?.[3] === "admin_notification");
    const approvalPayload = approvalWrite?.values?.[15] as Record<string, unknown>;
    const taskPayload = taskWrite?.values?.[15] as Record<string, unknown>;
    const notificationPayload = notificationWrite?.values?.[15] as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual({
      result: {
        approval: expect.objectContaining({
          exceptionExpiresAt: "2026-06-25T22:00:00.000Z",
          id: approvalId,
          reviewedById: "user_admin",
          reviewerNote: "Approved for monitored recovery.",
          status: "approved"
        })
      },
      success: true
    });
    expect(body).not.toHaveProperty("snapshot");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(JSON.stringify(body)).not.toContain("token_hash");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["owner"],
      "security.manage"
    ]);
    expect(sql.some((entry) => entry.includes("record_type = 'session_policy_exception_approval'") && entry.includes("records.external_key = $2") && entry.includes("FOR UPDATE"))).toBe(true);
    expect(operationalWrites).toHaveLength(3);
    expect(approvalPayload).toMatchObject({
      exceptionExpiresAt: "2026-06-25T22:00:00.000Z",
      id: approvalId,
      mobileRecoveryRequired: true,
      privilegedSession: true,
      reviewedAt: now,
      reviewedById: "user_admin",
      reviewedByName: "Northview Admin",
      reviewerNote: "Approved for monitored recovery.",
      sessionId: "session_security_target",
      status: "approved",
      tenantId: "tenant_northview"
    });
    expect(approvalWrite?.values?.[1]).toBe(expectedTenantUuid);
    expect(approvalWrite?.values?.[2]).toBe(approvalId);
    expect(approvalWrite?.values?.[4]).toBe("approved");
    expect(approvalWrite?.values?.[11]).toBe(existingApproval.reviewDueAt);
    expect(approvalWrite?.values?.[13]).toBe(now);
    expect(approvalWrite?.values?.[14]).toBe(existingApproval.createdAt);
    expect(approvalWrite?.values?.[16]).toBe(operationalRecordPayloadDigest(approvalPayload));
    expect(taskPayload).toMatchObject({
      approvalId,
      completedAt: now,
      completedById: "user_admin",
      completedByName: "Northview Admin",
      id: `task_${approvalId}`,
      status: "completed"
    });
    expect(taskWrite?.values?.[4]).toBe("completed");
    expect(taskWrite?.values?.[13]).toBe(now);
    expect(notificationPayload).toMatchObject({
      entityId: `task_${approvalId}`,
      entityType: "review_task",
      id: `notification_${approvalId}`,
      readAt: now,
      resolvedAt: now,
      status: "resolved"
    });
    expect(notificationWrite?.values?.[4]).toBe("resolved");
    expect(auditInserts.map((call) => call.values?.[5])).toEqual([
      "review.task.completed",
      "session.policy_exception.reviewed"
    ]);
    expect(auditInserts[0]?.values?.[8]).toBeNull();
    expect(auditInserts[0]?.values?.[9]).toBe("unit-policy-exception-status");
    expect(auditInserts[1]?.values?.[11]).toBe("previous_policy_exception_status_audit_hash");
    expect(sql.at(-1)).toBe("COMMIT");
    expect(sql).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rejects already reviewed Worker session policy exceptions without mutating or auditing", async () => {
    const approvalId = "session_policy_exception_reviewed";
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      sessionPolicyExceptionStatusApprovalRows: [
        snapshotSessionPolicyExceptionApprovalOperationalRow({
          externalKey: approvalId,
          payload: {
            createdAt: "2026-06-25T10:00:00.000Z",
            deviceName: "Managed MacBook",
            exceptionExpiresAt: "2026-06-25T18:00:00.000Z",
            exceptionTtlHours: 8,
            id: approvalId,
            ipAddress: "203.0.113.88",
            mobileRecoveryRequired: true,
            privilegedSession: true,
            reasonCodes: ["untrusted_device"],
            recommendedAction: "Require owner approval before privileged access continues.",
            requestedById: "user_teacher",
            requestedByName: "Ava Teacher",
            reviewDueAt: "2026-06-25T18:00:00.000Z",
            reviewedAt: "2026-06-25T11:00:00.000Z",
            reviewedById: "user_admin",
            reviewedByName: "Northview Admin",
            riskLevel: "medium",
            riskScore: 65,
            sessionId: "session_security_target",
            status: "approved",
            tenantId: "tenant_northview",
            userId: "user_teacher",
            userName: "Ava Teacher"
          },
          status: "approved"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request(`https://api.digentra.example/api/enterprise/session-policy-exceptions/${approvalId}/status`, {
        body: JSON.stringify({
          status: "rejected"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      sessionPolicyExceptionStatusPreviewEnv(),
      context()
    );
    const body = await response.json();
    const sql = fakeClient.calls.map((call) => call.text).join("\n");

    expect(response.status).toBe(409);
    expect(body).toEqual({
      error: "session_policy_exception_approval_already_reviewed",
      success: false
    });
    expect(sql).not.toContain("INSERT INTO enterprise_operational_records");
    expect(sql).not.toContain("INSERT INTO enterprise_audit_log");
    expect(fakeClient.calls.at(-1)).toEqual({ text: "ROLLBACK", values: undefined });
  });

  it("rolls back Worker session policy exception status reviews when operational persistence fails", async () => {
    const approvalId = "session_policy_exception_review";
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failSessionPolicyExceptionStatusOperationalUpdate: true,
      sessionPolicyExceptionStatusApprovalRows: [
        snapshotSessionPolicyExceptionApprovalOperationalRow({
          externalKey: approvalId,
          payload: {
            createdAt: "2026-06-25T10:00:00.000Z",
            deviceName: "Managed MacBook",
            exceptionTtlHours: 8,
            id: approvalId,
            ipAddress: "203.0.113.88",
            mobileRecoveryRequired: true,
            privilegedSession: true,
            reasonCodes: ["untrusted_device"],
            recommendedAction: "Require owner approval before privileged access continues.",
            requestedById: "user_teacher",
            requestedByName: "Ava Teacher",
            reviewDueAt: "2026-06-25T18:00:00.000Z",
            riskLevel: "medium",
            riskScore: 65,
            sessionId: "session_security_target",
            status: "pending",
            tenantId: "tenant_northview",
            userId: "user_teacher",
            userName: "Ava Teacher"
          },
          status: "pending"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T14:00:00.000Z")
    });
    const response = await worker.fetch(
      new Request(`https://api.digentra.example/api/enterprise/session-policy-exceptions/${approvalId}/status`, {
        body: JSON.stringify({
          status: "approved"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Request-Id": "req_session_policy_exception_status_persist_failure",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      sessionPolicyExceptionStatusPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "session_policy_exception_status_unavailable",
      requestId: "req_session_policy_exception_status_persist_failure",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker approval submissions disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/approvals", {
        body: JSON.stringify({
          resource: generatedResourceFixture(),
          resourceType: "worksheet",
          subject: "english_language_arts",
          title: "Central Idea Worksheet Review"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_approval_submission_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker approval submission bodies before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/approvals", {
        body: JSON.stringify({
          resource: generatedResourceFixture(),
          resourceType: "worksheet",
          secret: "should_not_cross_boundary",
          subject: "english_language_arts",
          title: "Central Idea Worksheet Review"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      approvalSubmissionPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("creates Worker approval submissions through Hyperdrive with policy decision and sealed audit", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof({
      userId: "teacher_northview_001"
    });
    const now = "2026-06-25T14:45:00.000Z";
    const fakeClient = fakePostgresClient({
      latestAuditHashRows: [
        {
          hash: "previous_approval_submission_audit_hash"
        }
      ],
      sessionRows: [
        sessionAuthorityRow({
          organizationUnitId: "org_school_northview_elementary",
          organizationUnitName: "Northview Elementary",
          proof: sessionProof,
          roles: ["teacher"]
        })
      ]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({
      createPostgresClient,
      now: () => new Date(now)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/approvals", {
        body: JSON.stringify({
          resource: generatedResourceFixture(),
          resourceType: "worksheet",
          riskFlags: ["District curriculum review"],
          subject: "english_language_arts",
          title: "Central Idea Worksheet Review"
        }),
        headers: {
          "CF-Connecting-IP": "203.0.113.55",
          "Content-Type": "application/json",
          "User-Agent": "unit-approval-submission",
          "X-Digentra-Request-Id": "req_approval_submission_001",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      approvalSubmissionPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      result: {
        approval: {
          id: string;
          requesterId: string;
          status: string;
          tenantId: string;
        };
      };
      success: boolean;
    };
    const calls = fakeClient.calls;
    const sql = calls.map((call) => call.text);
    const policyInsert = calls.find((call) =>
      call.text.includes("INSERT INTO enterprise_policy_decisions")
    );
    const operationalWrites = calls.filter((call) =>
      call.text.includes("INSERT INTO enterprise_operational_records")
    );
    const auditInserts = calls.filter((call) =>
      call.text.includes("INSERT INTO enterprise_audit_log")
    );
    const approvalWrite = operationalWrites.find((call) => call.values?.[3] === "approval_request");
    const taskWrite = operationalWrites.find((call) => call.values?.[3] === "review_task");
    const notificationWrite = operationalWrites.find((call) => call.values?.[3] === "admin_notification");
    const approvalPayload = approvalWrite?.values?.[15] as Record<string, unknown>;
    const taskPayload = taskWrite?.values?.[15] as Record<string, unknown>;
    const notificationPayload = notificationWrite?.values?.[15] as Record<string, unknown>;
    const approvalId = String(approvalPayload.id);

    expect(response.status).toBe(201);
    expect(body).toEqual({
      result: {
        approval: expect.objectContaining({
          id: expect.stringMatching(/^approval_\d+_[a-f0-9-]{8}$/),
          requesterId: "teacher_northview_001",
          status: "pending",
          tenantId: "tenant_northview"
        })
      },
      success: true
    });
    expect(body).not.toHaveProperty("snapshot");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(JSON.stringify(body)).not.toContain("token_hash");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["teacher"],
      "approval.submit"
    ]);
    expect(policyInsert?.values?.[1]).toBe(expectedTenantUuid);
    expect(policyInsert?.values?.[4]).toBe("teacher_northview_001");
    expect(policyInsert?.values?.[5]).toBe("resource.share");
    expect(policyInsert?.values?.[6]).toBe("require_approval");
    expect(policyInsert?.values?.[7]).toBe("warning");
    expect(policyInsert?.values?.[8]).toEqual([
      "Tenant policy requires curriculum approval before school-wide sharing."
    ]);
    expect(policyInsert?.values?.[9]).toMatchObject({
      allowed: false,
      entityId: "resource_ela_central_idea",
      entityType: "resource",
      requiresApproval: true
    });
    expect(operationalWrites).toHaveLength(3);
    expect(approvalPayload).toMatchObject({
      id: approvalId,
      organizationUnitId: "org_school_northview_elementary",
      organizationUnitName: "Northview Elementary",
      requestType: "resource",
      requesterId: "teacher_northview_001",
      requesterName: "Northview Admin",
      resourceType: "worksheet",
      riskFlags: ["District curriculum review"],
      status: "pending",
      subject: "english_language_arts",
      submittedAt: now,
      tenantId: "tenant_northview",
      title: "Central Idea Worksheet Review"
    });
    expect(approvalWrite?.values?.[1]).toBe(expectedTenantUuid);
    expect(approvalWrite?.values?.[2]).toBe(approvalId);
    expect(approvalWrite?.values?.[4]).toBe("pending");
    expect(approvalWrite?.values?.[14]).toBe(now);
    expect(approvalWrite?.values?.[16]).toBe(operationalRecordPayloadDigest(approvalPayload));
    expect(taskPayload).toMatchObject({
      approvalId,
      approvalRequestType: "resource",
      assignedRole: "curriculum_lead",
      dueAt: "2026-06-27T14:45:00.000Z",
      id: `task_review_${approvalId}`,
      notificationId: `notification_review_${approvalId}`,
      organizationUnitId: "org_school_northview_elementary",
      organizationUnitName: "Northview Elementary",
      priority: "normal",
      slaHours: 48,
      status: "open",
      taskType: "resource_approval",
      title: "Review Central Idea Worksheet Review"
    });
    expect(taskWrite?.values?.[4]).toBe("open");
    expect(taskWrite?.values?.[11]).toBe("2026-06-27T14:45:00.000Z");
    expect(notificationPayload).toMatchObject({
      category: "review_queue",
      entityId: `task_review_${approvalId}`,
      entityType: "review_task",
      id: `notification_review_${approvalId}`,
      message: "Central Idea Worksheet Review is waiting for resource review.",
      severity: "info",
      status: "unread",
      title: "Curriculum review queued"
    });
    expect(notificationWrite?.values?.[4]).toBe("unread");
    expect(auditInserts.map((call) => call.values?.[5])).toEqual([
      "policy.decision.recorded",
      "review.task.created",
      "approval.submitted"
    ]);
    expect(auditInserts[0]?.values?.[8]).toBe("203.0.113.55");
    expect(auditInserts[0]?.values?.[9]).toBe("unit-approval-submission");
    expect(auditInserts[0]?.values?.[11]).toBe("previous_approval_submission_audit_hash");
    expect(auditInserts[2]?.values?.[11]).toBe("previous_approval_submission_audit_hash");
    expect(sql.at(-1)).toBe("COMMIT");
    expect(sql).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rejects template version Worker approval submissions without template authority fields", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/approvals", {
        body: JSON.stringify({
          requestType: "template_version",
          resource: generatedResourceFixture(),
          resourceType: "worksheet",
          subject: "english_language_arts",
          title: "Central Idea Template Review"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      approvalSubmissionPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rolls back Worker approval submissions when operational persistence fails", async () => {
    const sessionProof = createWorkerSessionProof({
      userId: "teacher_northview_001"
    });
    const fakeClient = fakePostgresClient({
      failApprovalSubmissionOperationalInsert: true,
      sessionRows: [
        sessionAuthorityRow({
          organizationUnitId: "org_school_northview_elementary",
          organizationUnitName: "Northview Elementary",
          proof: sessionProof,
          roles: ["teacher"]
        })
      ]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T14:45:00.000Z")
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/approvals", {
        body: JSON.stringify({
          resource: generatedResourceFixture(),
          resourceType: "worksheet",
          subject: "english_language_arts",
          title: "Central Idea Worksheet Review"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Request-Id": "req_approval_submission_persist_failure",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      approvalSubmissionPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "approval_submission_unavailable",
      requestId: "req_approval_submission_persist_failure",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker implementation checklist updates disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/implementation-checklist/checklist_identity_sso", {
        body: JSON.stringify({
          status: "blocked"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_implementation_checklist_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker implementation checklist bodies before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/implementation-checklist/checklist_identity_sso", {
        body: JSON.stringify({
          blockerNote: "Waiting on IdP metadata.",
          secret: "should_not_cross_boundary",
          status: "blocked"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      implementationChecklistWritePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker implementation checklist path ids before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/implementation-checklist/bad,secret", {
        body: JSON.stringify({
          status: "completed"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      implementationChecklistWritePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("updates Worker implementation checklist items through Hyperdrive with sealed audit", async () => {
    const itemId = "checklist_identity_sso";
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const now = "2026-06-25T16:40:00.000Z";
    const fakeClient = fakePostgresClient({
      implementationChecklistStatusRows: [
        snapshotImplementationChecklistOperationalRow({
          externalKey: itemId,
          payload: {
            category: "identity_security",
            description: "Complete SSO, SCIM, and session authority checks before launch.",
            dueAt: "2026-06-30T00:00:00.000Z",
            id: itemId,
            ownerRole: "school_admin",
            required: true,
            status: "in_progress",
            tenantId: "tenant_northview",
            title: "Identity launch gate",
            updatedAt: "2026-06-24T10:00:00.000Z"
          },
          status: "in_progress"
        })
      ],
      latestAuditHashRows: [
        {
          hash: "previous_implementation_checklist_audit_hash"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["school_admin"] })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({
      createPostgresClient,
      now: () => new Date(now)
    });
    const response = await worker.fetch(
      new Request(`https://api.digentra.example/api/enterprise/implementation-checklist/${itemId}`, {
        body: JSON.stringify({
          blockerNote: "  Waiting on district IdP metadata. ",
          status: "blocked"
        }),
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "unit-implementation-checklist",
          "X-Digentra-Request-Id": "req_implementation_checklist_001",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      implementationChecklistWritePreviewEnv(),
      context()
    );
    const body = await response.json() as {
      result: {
        item: Record<string, unknown>;
      };
      success: boolean;
    };
    const calls = fakeClient.calls;
    const sql = calls.map((call) => call.text);
    const itemWrite = calls.find((call) =>
      call.text.includes("INSERT INTO enterprise_operational_records") &&
      call.values?.[3] === "implementation_checklist_item"
    );
    const itemPayload = itemWrite?.values?.[15] as Record<string, unknown>;
    const auditCall = calls.find((call) =>
      call.text.includes("INSERT INTO enterprise_audit_log")
    );

    expect(response.status).toBe(200);
    expect(body).toEqual({
      result: {
        item: expect.objectContaining({
          blockerNote: "Waiting on district IdP metadata.",
          id: itemId,
          status: "blocked",
          tenantId: "tenant_northview",
          updatedAt: now
        })
      },
      success: true
    });
    expect(body).not.toHaveProperty("snapshot");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "implementation.manage"
    ]);
    expect(calls[4]?.text).toContain("record_type = 'implementation_checklist_item'");
    expect(calls[4]?.text).toContain("FOR UPDATE");
    expect(calls[4]?.values).toEqual([expectedTenantUuid, itemId]);
    expect(itemPayload).toMatchObject({
      blockerNote: "Waiting on district IdP metadata.",
      category: "identity_security",
      id: itemId,
      required: true,
      status: "blocked",
      tenantId: "tenant_northview",
      updatedAt: now
    });
    expect(itemWrite?.values?.[4]).toBe("blocked");
    expect(itemWrite?.values?.[11]).toBe("2026-06-30T00:00:00.000Z");
    expect(itemWrite?.values?.[14]).toBe(now);
    expect(itemWrite?.values?.[16]).toBe(operationalRecordPayloadDigest(itemPayload));
    expect(auditCall?.values?.slice(1, 13)).toEqual([
      expectedTenantUuid,
      expect.stringMatching(/^worker_audit_implementation_step_updated_[a-f0-9]{32}$/),
      legacyIdToUuid("enterprise_user", "user_admin"),
      "req_implementation_checklist_001",
      "implementation.step.updated",
      "implementation_step",
      itemId,
      null,
      "unit-implementation-checklist",
      {
        blockerNote: "Waiting on district IdP metadata.",
        category: "identity_security",
        required: true,
        status: "blocked"
      },
      "previous_implementation_checklist_audit_hash",
      expect.stringMatching(/^[a-f0-9]{64}$/)
    ]);
    expect(sql.at(-1)).toBe("COMMIT");
    expect(sql).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker implementation checklist updates when operational persistence fails", async () => {
    const itemId = "checklist_identity_sso";
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failImplementationChecklistOperationalUpdate: true,
      implementationChecklistStatusRows: [
        snapshotImplementationChecklistOperationalRow({
          externalKey: itemId,
          status: "in_progress"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["school_admin"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T16:45:00.000Z")
    });
    const response = await worker.fetch(
      new Request(`https://api.digentra.example/api/enterprise/implementation-checklist/${itemId}`, {
        body: JSON.stringify({
          blockerNote: "Escalated to IdP owner.",
          status: "blocked"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Request-Id": "req_implementation_checklist_failure",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      implementationChecklistWritePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "implementation_checklist_unavailable",
      requestId: "req_implementation_checklist_failure",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker data subject request status updates disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/data-governance/subject-requests/dsr_export_open", {
        body: JSON.stringify({
          status: "fulfilled"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_data_subject_request_status_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker data subject request status bodies before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/data-governance/subject-requests/dsr_export_open", {
        body: JSON.stringify({
          secret: "should_not_cross_boundary",
          status: "fulfilled"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      dataSubjectRequestStatusPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker data subject request path ids before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/data-governance/subject-requests/bad,secret", {
        body: JSON.stringify({
          status: "fulfilled"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      dataSubjectRequestStatusPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("updates Worker data subject request statuses through Hyperdrive with sealed audit", async () => {
    const requestId = "dsr_export_open";
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const now = "2026-06-25T17:05:00.000Z";
    const fakeClient = fakePostgresClient({
      dataSubjectRequestStatusRows: [
        snapshotDataSubjectRequestOperationalRow({
          externalKey: requestId,
          payload: {
            createdAt: "2026-06-22T10:00:00.000Z",
            id: requestId,
            reason: "Parent requested a records export.",
            requestType: "export",
            requesterName: "Parent Guardian",
            status: "in_review",
            studentId: "student_001",
            studentName: "Jordan Lee",
            tenantId: "tenant_northview",
            updatedAt: "2026-06-24T10:00:00.000Z"
          },
          status: "in_review"
        })
      ],
      latestAuditHashRows: [
        {
          hash: "previous_data_subject_request_audit_hash"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["school_admin"] })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({
      createPostgresClient,
      now: () => new Date(now)
    });
    const response = await worker.fetch(
      new Request(`https://api.digentra.example/api/enterprise/data-governance/subject-requests/${requestId}`, {
        body: JSON.stringify({
          status: "fulfilled"
        }),
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "unit-data-subject-request",
          "X-Digentra-Request-Id": "req_data_subject_request_001",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      dataSubjectRequestStatusPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      result: {
        request: Record<string, unknown>;
      };
      success: boolean;
    };
    const calls = fakeClient.calls;
    const sql = calls.map((call) => call.text);
    const requestWrite = calls.find((call) =>
      call.text.includes("INSERT INTO enterprise_operational_records") &&
      call.values?.[3] === "data_subject_request"
    );
    const requestPayload = requestWrite?.values?.[15] as Record<string, unknown>;
    const auditCall = calls.find((call) =>
      call.text.includes("INSERT INTO enterprise_audit_log")
    );

    expect(response.status).toBe(200);
    expect(body).toEqual({
      result: {
        request: expect.objectContaining({
          id: requestId,
          resolvedAt: now,
          resolvedByName: "Northview Admin",
          status: "fulfilled",
          tenantId: "tenant_northview",
          updatedAt: now
        })
      },
      success: true
    });
    expect(body).not.toHaveProperty("snapshot");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "data.manage"
    ]);
    expect(calls[4]?.text).toContain("record_type = 'data_subject_request'");
    expect(calls[4]?.text).toContain("FOR UPDATE");
    expect(calls[4]?.values).toEqual([expectedTenantUuid, requestId]);
    expect(requestPayload).toMatchObject({
      id: requestId,
      requestType: "export",
      resolvedAt: now,
      resolvedByName: "Northview Admin",
      status: "fulfilled",
      studentId: "student_001",
      tenantId: "tenant_northview",
      updatedAt: now
    });
    expect(requestWrite?.values?.[4]).toBe("fulfilled");
    expect(requestWrite?.values?.[9]).toBe("student_001");
    expect(requestWrite?.values?.[14]).toBe(now);
    expect(requestWrite?.values?.[16]).toBe(operationalRecordPayloadDigest(requestPayload));
    expect(auditCall?.values?.slice(1, 13)).toEqual([
      expectedTenantUuid,
      expect.stringMatching(/^worker_audit_data_subject_request_updated_[a-f0-9]{32}$/),
      legacyIdToUuid("enterprise_user", "user_admin"),
      "req_data_subject_request_001",
      "data.subject_request.updated",
      "data_subject_request",
      requestId,
      null,
      "unit-data-subject-request",
      {
        resolvedAt: now,
        status: "fulfilled"
      },
      "previous_data_subject_request_audit_hash",
      expect.stringMatching(/^[a-f0-9]{64}$/)
    ]);
    expect(sql.at(-1)).toBe("COMMIT");
    expect(sql).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker data subject request status updates when operational persistence fails", async () => {
    const requestId = "dsr_export_open";
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      dataSubjectRequestStatusRows: [
        snapshotDataSubjectRequestOperationalRow({
          externalKey: requestId,
          payload: {
            createdAt: "2026-06-22T10:00:00.000Z",
            id: requestId,
            requestType: "export",
            requesterName: "Parent Guardian",
            status: "in_review",
            studentId: "student_001",
            studentName: "Jordan Lee",
            tenantId: "tenant_northview",
            updatedAt: "2026-06-24T10:00:00.000Z"
          },
          status: "in_review"
        })
      ],
      failDataSubjectRequestStatusOperationalUpdate: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["school_admin"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T17:10:00.000Z")
    });
    const response = await worker.fetch(
      new Request(`https://api.digentra.example/api/enterprise/data-governance/subject-requests/${requestId}`, {
        body: JSON.stringify({
          status: "rejected"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Request-Id": "req_data_subject_request_failure",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      dataSubjectRequestStatusPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "data_subject_request_status_unavailable",
      requestId: "req_data_subject_request_failure",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker policy violation status updates disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/compliance/violations/policy_violation_resource_ela/status", {
        body: JSON.stringify({
          resolutionNote: "Reviewed by security owner.",
          status: "resolved"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_policy_violation_status_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker policy violation status bodies before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/compliance/violations/policy_violation_resource_ela/status", {
        body: JSON.stringify({
          status: "resolved"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      policyViolationStatusPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker policy violation path ids before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/compliance/violations/bad,secret/status", {
        body: JSON.stringify({
          status: "acknowledged"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      policyViolationStatusPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("updates Worker policy violation statuses through Hyperdrive with sealed audit", async () => {
    const violationId = "policy_violation_resource_ela";
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const now = "2026-06-25T17:20:00.000Z";
    const fakeClient = fakePostgresClient({
      latestAuditHashRows: [
        {
          hash: "previous_policy_violation_audit_hash"
        }
      ],
      policyViolationStatusRows: [
        snapshotPolicyViolationOperationalRow({
          externalKey: violationId,
          payload: {
            action: "resource.generate",
            actorId: "teacher_northview_001",
            actorName: "Ava Teacher",
            createdAt: "2026-06-21T10:00:45.000Z",
            decisionId: "policy_decision_resource_ela",
            entityId: "resource_ela_central_idea",
            entityType: "resource",
            id: violationId,
            reasons: ["Generated resource requires curriculum lead review."],
            severity: "warning",
            status: "open",
            tenantId: "tenant_northview"
          }
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["school_admin"] })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({
      createPostgresClient,
      now: () => new Date(now)
    });
    const response = await worker.fetch(
      new Request(`https://api.digentra.example/api/enterprise/compliance/violations/${violationId}/status`, {
        body: JSON.stringify({
          resolutionNote: "  Security owner attached reviewer approval evidence. ",
          status: "resolved"
        }),
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "unit-policy-violation",
          "X-Digentra-Request-Id": "req_policy_violation_status_001",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      policyViolationStatusPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      result: {
        violation: Record<string, unknown>;
      };
      success: boolean;
    };
    const calls = fakeClient.calls;
    const sql = calls.map((call) => call.text);
    const violationWrite = calls.find((call) =>
      call.text.includes("INSERT INTO enterprise_operational_records") &&
      call.values?.[3] === "policy_violation"
    );
    const violationPayload = violationWrite?.values?.[15] as Record<string, unknown>;
    const auditCall = calls.find((call) =>
      call.text.includes("INSERT INTO enterprise_audit_log")
    );

    expect(response.status).toBe(200);
    expect(body).toEqual({
      result: {
        violation: expect.objectContaining({
          id: violationId,
          resolutionNote: "Security owner attached reviewer approval evidence.",
          resolvedAt: now,
          resolvedBy: "Northview Admin",
          status: "resolved",
          tenantId: "tenant_northview"
        })
      },
      success: true
    });
    expect(body).not.toHaveProperty("snapshot");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(calls[4]?.text).toContain("record_type = 'policy_violation'");
    expect(calls[4]?.text).toContain("FOR UPDATE");
    expect(calls[4]?.values).toEqual([expectedTenantUuid, violationId]);
    expect(violationPayload).toMatchObject({
      action: "resource.generate",
      entityId: "resource_ela_central_idea",
      entityType: "resource",
      id: violationId,
      resolutionNote: "Security owner attached reviewer approval evidence.",
      resolvedAt: now,
      resolvedBy: "Northview Admin",
      severity: "warning",
      status: "resolved",
      tenantId: "tenant_northview"
    });
    expect(violationWrite?.values?.[4]).toBe("resolved");
    expect(violationWrite?.values?.[6]).toBe("warning");
    expect(violationWrite?.values?.[8]).toBe("resource");
    expect(violationWrite?.values?.[9]).toBe("resource_ela_central_idea");
    expect(violationWrite?.values?.[14]).toBe(now);
    expect(violationWrite?.values?.[16]).toBe(operationalRecordPayloadDigest(violationPayload));
    expect(auditCall?.values?.slice(1, 13)).toEqual([
      expectedTenantUuid,
      expect.stringMatching(/^worker_audit_policy_violation_resolved_[a-f0-9]{32}$/),
      legacyIdToUuid("enterprise_user", "user_admin"),
      "req_policy_violation_status_001",
      "policy.violation.resolved",
      "policy_violation",
      violationId,
      null,
      "unit-policy-violation",
      {
        action: "resource.generate",
        resolutionNote: "Security owner attached reviewer approval evidence.",
        severity: "warning",
        status: "resolved"
      },
      "previous_policy_violation_audit_hash",
      expect.stringMatching(/^[a-f0-9]{64}$/)
    ]);
    expect(sql.at(-1)).toBe("COMMIT");
    expect(sql).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker policy violation status updates when operational persistence fails", async () => {
    const violationId = "policy_violation_resource_ela";
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failPolicyViolationStatusOperationalUpdate: true,
      policyViolationStatusRows: [
        snapshotPolicyViolationOperationalRow({
          externalKey: violationId
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["school_admin"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T17:25:00.000Z")
    });
    const response = await worker.fetch(
      new Request(`https://api.digentra.example/api/enterprise/compliance/violations/${violationId}/status`, {
        body: JSON.stringify({
          status: "acknowledged"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Request-Id": "req_policy_violation_status_failure",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      policyViolationStatusPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "policy_violation_status_unavailable",
      requestId: "req_policy_violation_status_failure",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker roster import issue status updates disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/roster/import-issues/roster_issue_open", {
        body: JSON.stringify({
          status: "resolved"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_roster_import_issue_status_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker roster import issue status bodies before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/roster/import-issues/roster_issue_open", {
        body: JSON.stringify({
          resolutionNote: "Fixed duplicate row.",
          secret: "should_not_cross_boundary",
          status: "resolved"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      rosterImportIssueStatusPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker roster import issue path ids before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/roster/import-issues/bad,secret", {
        body: JSON.stringify({
          status: "ignored"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      rosterImportIssueStatusPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("updates Worker roster import issue statuses through Hyperdrive with sealed audit", async () => {
    const issueId = "roster_issue_open";
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const now = "2026-06-25T16:20:00.000Z";
    const fakeClient = fakePostgresClient({
      latestAuditHashRows: [
        {
          hash: "previous_roster_issue_audit_hash"
        }
      ],
      rosterImportIssueStatusRows: [
        snapshotRosterImportIssueOperationalRow({
          externalKey: issueId,
          payload: {
            createdAt: "2026-06-24T10:00:00.000Z",
            id: issueId,
            importRunId: "roster_import_run_apply_completed",
            issue: snapshotRosterImportIssuePayload({
              level: "warning",
              message: "Teacher already exists and will be skipped.",
              rowIndex: 4,
              rowType: "teacher"
            }),
            status: "open",
            tenantId: "tenant_northview",
            updatedAt: "2026-06-24T10:00:00.000Z"
          },
          status: "open"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["school_admin"] })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({
      createPostgresClient,
      now: () => new Date(now)
    });
    const response = await worker.fetch(
      new Request(`https://api.digentra.example/api/enterprise/roster/import-issues/${issueId}`, {
        body: JSON.stringify({
          resolutionNote: "  Fixed source CSV. ",
          status: "resolved"
        }),
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "unit-roster-issue",
          "X-Digentra-Request-Id": "req_roster_issue_status_001",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      rosterImportIssueStatusPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      result: {
        issue: Record<string, unknown>;
      };
      success: boolean;
    };
    const calls = fakeClient.calls;
    const sql = calls.map((call) => call.text);
    const issueWrite = calls.find((call) =>
      call.text.includes("INSERT INTO enterprise_operational_records") &&
      call.values?.[3] === "roster_import_issue"
    );
    const issuePayload = issueWrite?.values?.[15] as Record<string, unknown>;
    const auditCall = calls.find((call) =>
      call.text.includes("INSERT INTO enterprise_audit_log")
    );

    expect(response.status).toBe(200);
    expect(body).toEqual({
      result: {
        issue: expect.objectContaining({
          id: issueId,
          resolutionNote: "Fixed source CSV.",
          resolvedAt: now,
          resolvedByName: "Northview Admin",
          status: "resolved",
          tenantId: "tenant_northview",
          updatedAt: now
        })
      },
      success: true
    });
    expect(body).not.toHaveProperty("snapshot");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "roster.manage"
    ]);
    expect(calls[4]?.text).toContain("record_type = 'roster_import_issue'");
    expect(calls[4]?.text).toContain("FOR UPDATE");
    expect(calls[4]?.values).toEqual([expectedTenantUuid, issueId]);
    expect(issuePayload).toMatchObject({
      id: issueId,
      resolutionNote: "Fixed source CSV.",
      resolvedAt: now,
      resolvedByName: "Northview Admin",
      status: "resolved",
      tenantId: "tenant_northview",
      updatedAt: now
    });
    expect(issueWrite?.values?.[4]).toBe("resolved");
    expect(issueWrite?.values?.[14]).toBe(now);
    expect(issueWrite?.values?.[16]).toBe(operationalRecordPayloadDigest(issuePayload));
    expect(auditCall?.values?.slice(1, 13)).toEqual([
      expectedTenantUuid,
      expect.stringMatching(/^worker_audit_roster_import_issue_updated_[a-f0-9]{32}$/),
      legacyIdToUuid("enterprise_user", "user_admin"),
      "req_roster_issue_status_001",
      "roster.import_issue.updated",
      "roster_import",
      issueId,
      null,
      "unit-roster-issue",
      {
        resolutionNote: "Fixed source CSV.",
        status: "resolved"
      },
      "previous_roster_issue_audit_hash",
      expect.stringMatching(/^[a-f0-9]{64}$/)
    ]);
    expect(sql.at(-1)).toBe("COMMIT");
    expect(sql).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker roster import issue status updates when operational persistence fails", async () => {
    const issueId = "roster_issue_open";
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failRosterImportIssueStatusOperationalUpdate: true,
      rosterImportIssueStatusRows: [
        snapshotRosterImportIssueOperationalRow({
          externalKey: issueId,
          payload: {
            createdAt: "2026-06-24T10:00:00.000Z",
            id: issueId,
            importRunId: "roster_import_run_apply_completed",
            issue: snapshotRosterImportIssuePayload(),
            status: "open",
            tenantId: "tenant_northview",
            updatedAt: "2026-06-24T10:00:00.000Z"
          },
          status: "open"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["school_admin"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T16:25:00.000Z")
    });
    const response = await worker.fetch(
      new Request(`https://api.digentra.example/api/enterprise/roster/import-issues/${issueId}`, {
        body: JSON.stringify({
          resolutionNote: "Escalated to SIS owner.",
          status: "ignored"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Request-Id": "req_roster_issue_status_failure",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      rosterImportIssueStatusPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "roster_import_issue_status_unavailable",
      requestId: "req_roster_issue_status_failure",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker admin notification status updates disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/admin-notifications/notification_security_001", {
        body: JSON.stringify({
          status: "read"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_admin_notification_status_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker admin notification status bodies before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/admin-notifications/notification_security_001", {
        body: JSON.stringify({
          secret: "should_not_cross_boundary",
          status: "resolved"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      adminNotificationStatusPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker admin notification path ids before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/admin-notifications/bad,secret", {
        body: JSON.stringify({
          status: "read"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      adminNotificationStatusPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("updates Worker admin notification statuses through Hyperdrive with sealed audit", async () => {
    const notificationId = "notification_security_001";
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const now = "2026-06-25T16:00:00.000Z";
    const fakeClient = fakePostgresClient({
      adminNotificationStatusRows: [
        snapshotAdminNotificationOperationalRow({
          externalKey: notificationId,
          payload: {
            category: "security",
            createdAt: "2026-06-25T10:00:00.000Z",
            entityId: "session_security_target",
            entityType: "session",
            id: notificationId,
            message: "A privileged session requires operator review.",
            severity: "critical",
            status: "unread",
            tenantId: "tenant_northview",
            title: "Privileged session review"
          },
          status: "unread"
        })
      ],
      latestAuditHashRows: [
        {
          hash: "previous_admin_notification_audit_hash"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["school_admin"] })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({
      createPostgresClient,
      now: () => new Date(now)
    });
    const response = await worker.fetch(
      new Request(`https://api.digentra.example/api/enterprise/admin-notifications/${notificationId}`, {
        body: JSON.stringify({
          status: "read"
        }),
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "unit-admin-notification",
          "X-Digentra-Request-Id": "req_admin_notification_status_001",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      adminNotificationStatusPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      result: {
        notification: Record<string, unknown>;
      };
      success: boolean;
    };
    const calls = fakeClient.calls;
    const sql = calls.map((call) => call.text);
    const notificationWrite = calls.find((call) =>
      call.text.includes("INSERT INTO enterprise_operational_records") &&
      call.values?.[3] === "admin_notification"
    );
    const notificationPayload = notificationWrite?.values?.[15] as Record<string, unknown>;
    const auditCall = calls.find((call) =>
      call.text.includes("INSERT INTO enterprise_audit_log")
    );

    expect(response.status).toBe(200);
    expect(body).toEqual({
      result: {
        notification: expect.objectContaining({
          id: notificationId,
          readAt: now,
          status: "read",
          tenantId: "tenant_northview"
        })
      },
      success: true
    });
    expect(body).not.toHaveProperty("snapshot");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "roster.manage"
    ]);
    expect(calls[4]?.text).toContain("record_type = 'admin_notification'");
    expect(calls[4]?.text).toContain("FOR UPDATE");
    expect(calls[4]?.values).toEqual([expectedTenantUuid, notificationId]);
    expect(notificationPayload).toMatchObject({
      id: notificationId,
      readAt: now,
      status: "read",
      tenantId: "tenant_northview"
    });
    expect(notificationWrite?.values?.[4]).toBe("read");
    expect(notificationWrite?.values?.[14]).toBe(now);
    expect(notificationWrite?.values?.[16]).toBe(operationalRecordPayloadDigest(notificationPayload));
    expect(auditCall?.values?.slice(1, 13)).toEqual([
      expectedTenantUuid,
      expect.stringMatching(/^worker_audit_admin_notification_updated_[a-f0-9]{32}$/),
      legacyIdToUuid("enterprise_user", "user_admin"),
      "req_admin_notification_status_001",
      "admin.notification.updated",
      "notification",
      notificationId,
      null,
      "unit-admin-notification",
      {
        category: "security",
        severity: "critical",
        status: "read"
      },
      "previous_admin_notification_audit_hash",
      expect.stringMatching(/^[a-f0-9]{64}$/)
    ]);
    expect(sql.at(-1)).toBe("COMMIT");
    expect(sql).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker admin notification status updates when operational persistence fails", async () => {
    const notificationId = "notification_security_001";
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      adminNotificationStatusRows: [
        snapshotAdminNotificationOperationalRow({
          externalKey: notificationId,
          status: "unread"
        })
      ],
      failAdminNotificationStatusOperationalUpdate: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["school_admin"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T16:05:00.000Z")
    });
    const response = await worker.fetch(
      new Request(`https://api.digentra.example/api/enterprise/admin-notifications/${notificationId}`, {
        body: JSON.stringify({
          status: "resolved"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Request-Id": "req_admin_notification_status_failure",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PATCH"
      }),
      adminNotificationStatusPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "admin_notification_status_unavailable",
      requestId: "req_admin_notification_status_failure",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker approval status reviews disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/approvals/approval_review_worker/status", {
        body: JSON.stringify({
          status: "approved"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_approval_status_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker approval status bodies before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/approvals/approval_review_worker/status", {
        body: JSON.stringify({
          secret: "should_not_cross_boundary",
          status: "approved"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      approvalStatusPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("reviews Worker approval statuses through Hyperdrive with completed review task and sealed audit", async () => {
    const approvalId = "approval_review_worker";
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const now = "2026-06-25T15:00:00.000Z";
    const existingApproval = {
      id: approvalId,
      organizationUnitId: "org_school_northview_elementary",
      organizationUnitName: "Northview Elementary",
      requestType: "resource",
      requesterId: "teacher_northview_001",
      requesterName: "Ava Teacher",
      resource: {
        governance: {
          status: "cleared"
        },
        id: "resource_ela_central_idea",
        title: "Central Idea Practice"
      },
      resourceType: "worksheet",
      riskFlags: ["copyright"],
      status: "pending",
      subject: "english_language_arts",
      submittedAt: "2026-06-25T10:00:00.000Z",
      tenantId: "tenant_northview",
      title: "Central Idea Worksheet Review"
    };
    const taskId = `task_${approvalId}`;
    const notificationId = `notification_${approvalId}`;
    const fakeClient = fakePostgresClient({
      approvalStatusApprovalRows: [
        snapshotApprovalOperationalRow({
          externalKey: approvalId,
          payload: existingApproval,
          status: "pending"
        })
      ],
      approvalStatusReviewTaskRows: [
        snapshotReviewTaskOperationalRow({
          externalKey: taskId,
          payload: {
            approvalId,
            approvalRequestType: "resource",
            assignedRole: "reviewer",
            assignedToName: "Northview Reviewer",
            assignedToUserId: "user_reviewer",
            createdAt: "2026-06-25T10:01:00.000Z",
            dueAt: "2026-06-25T18:00:00.000Z",
            id: taskId,
            notificationId,
            organizationUnitId: "org_school_northview_elementary",
            organizationUnitName: "Northview Elementary",
            priority: "normal",
            slaHours: 8,
            status: "in_progress",
            taskType: "resource_approval",
            tenantId: "tenant_northview",
            title: "Review Central Idea Worksheet"
          },
          status: "in_progress"
        })
      ],
      latestAuditHashRows: [
        {
          hash: "previous_approval_status_audit_hash"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["reviewer"] })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({
      createPostgresClient,
      now: () => new Date(now)
    });
    const response = await worker.fetch(
      new Request(`https://api.digentra.example/api/enterprise/approvals/${approvalId}/status`, {
        body: JSON.stringify({
          status: "approved"
        }),
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "unit-approval-status",
          "X-Digentra-Request-Id": "req_approval_status_001",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      approvalStatusPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      result: {
        approval: {
          id: string;
          status: string;
          tenantId: string;
        };
      };
      success: boolean;
    };
    const calls = fakeClient.calls;
    const sql = calls.map((call) => call.text);
    const operationalWrites = calls.filter((call) =>
      call.text.includes("INSERT INTO enterprise_operational_records")
    );
    const auditInserts = calls.filter((call) =>
      call.text.includes("INSERT INTO enterprise_audit_log")
    );
    const approvalWrite = operationalWrites.find((call) => call.values?.[3] === "approval_request");
    const taskWrite = operationalWrites.find((call) => call.values?.[3] === "review_task");
    const notificationWrite = operationalWrites.find((call) => call.values?.[3] === "admin_notification");
    const approvalPayload = approvalWrite?.values?.[15] as Record<string, unknown>;
    const taskPayload = taskWrite?.values?.[15] as Record<string, unknown>;
    const notificationPayload = notificationWrite?.values?.[15] as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual({
      result: {
        approval: expect.objectContaining({
          id: approvalId,
          status: "approved",
          tenantId: "tenant_northview"
        })
      },
      success: true
    });
    expect(body).not.toHaveProperty("snapshot");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(JSON.stringify(body)).not.toContain("token_hash");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["reviewer"],
      "approval.review"
    ]);
    expect(sql.some((entry) => entry.includes("record_type = 'approval_request'") && entry.includes("records.external_key = $2") && entry.includes("FOR UPDATE"))).toBe(true);
    expect(sql.some((entry) => entry.includes("record_type = 'review_task'") && entry.includes("payload->>'approvalId' = $2") && entry.includes("FOR UPDATE"))).toBe(true);
    expect(operationalWrites).toHaveLength(3);
    expect(approvalPayload).toMatchObject({
      id: approvalId,
      requestType: "resource",
      status: "approved",
      tenantId: "tenant_northview"
    });
    expect(approvalWrite?.values?.[1]).toBe(expectedTenantUuid);
    expect(approvalWrite?.values?.[2]).toBe(approvalId);
    expect(approvalWrite?.values?.[4]).toBe("approved");
    expect(approvalWrite?.values?.[14]).toBe(existingApproval.submittedAt);
    expect(approvalWrite?.values?.[16]).toBe(operationalRecordPayloadDigest(approvalPayload));
    expect(taskPayload).toMatchObject({
      approvalId,
      completedAt: now,
      completedById: "user_admin",
      completedByName: "Northview Admin",
      id: taskId,
      status: "completed"
    });
    expect(taskWrite?.values?.[4]).toBe("completed");
    expect(taskWrite?.values?.[13]).toBe(now);
    expect(notificationPayload).toMatchObject({
      entityId: taskId,
      entityType: "review_task",
      id: notificationId,
      readAt: now,
      resolvedAt: now,
      status: "resolved"
    });
    expect(notificationWrite?.values?.[4]).toBe("resolved");
    expect(auditInserts.map((call) => call.values?.[5])).toEqual([
      "review.task.completed",
      "approval.status.updated"
    ]);
    expect(auditInserts[0]?.values?.[8]).toBeNull();
    expect(auditInserts[0]?.values?.[9]).toBe("unit-approval-status");
    expect(auditInserts[1]?.values?.[11]).toBe("previous_approval_status_audit_hash");
    expect(sql.at(-1)).toBe("COMMIT");
    expect(sql).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rejects blocked resource Worker approval status approvals without mutating or auditing", async () => {
    const approvalId = "approval_blocked_resource";
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      approvalStatusApprovalRows: [
        snapshotApprovalOperationalRow({
          externalKey: approvalId,
          payload: {
            id: approvalId,
            requestType: "resource",
            requesterName: "Ava Teacher",
            resource: {
              governance: {
                status: "blocked"
              },
              id: "resource_blocked",
              title: "Unsafe Resource"
            },
            resourceType: "worksheet",
            riskFlags: ["ai_safety"],
            status: "pending",
            subject: "science",
            submittedAt: "2026-06-25T10:00:00.000Z",
            tenantId: "tenant_northview",
            title: "Blocked Resource Review"
          },
          status: "pending"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["reviewer"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request(`https://api.digentra.example/api/enterprise/approvals/${approvalId}/status`, {
        body: JSON.stringify({
          status: "approved"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      approvalStatusPreviewEnv(),
      context()
    );
    const body = await response.json();
    const sql = fakeClient.calls.map((call) => call.text).join("\n");

    expect(response.status).toBe(409);
    expect(body).toEqual({
      error: "approval_resource_governance_blocked",
      success: false
    });
    expect(sql).not.toContain("INSERT INTO enterprise_operational_records");
    expect(sql).not.toContain("INSERT INTO enterprise_audit_log");
    expect(fakeClient.calls.at(-1)).toEqual({ text: "ROLLBACK", values: undefined });
  });

  it("publishes Worker template version approvals in the same PostgreSQL transaction", async () => {
    const approvalId = "approval_template_worker";
    const templateId = "template_worker_ela";
    const templateVersionId = "template_worker_ela_v2";
    const sessionProof = createWorkerSessionProof();
    const now = "2026-06-25T15:30:00.000Z";
    const fakeClient = fakePostgresClient({
      approvalStatusApprovalRows: [
        snapshotApprovalOperationalRow({
          externalKey: approvalId,
          payload: {
            id: approvalId,
            requestType: "template_version",
            requesterName: "Ava Teacher",
            resourceType: "worksheet",
            riskFlags: [],
            status: "pending",
            subject: "english_language_arts",
            submittedAt: "2026-06-25T10:00:00.000Z",
            templateId,
            templateTitle: "Central Idea Template",
            templateVersion: 2,
            templateVersionId,
            tenantId: "tenant_northview",
            title: "Central Idea Template Version Review"
          },
          status: "pending"
        })
      ],
      approvalStatusReviewTaskRows: [
        snapshotReviewTaskOperationalRow({
          externalKey: `task_${approvalId}`,
          payload: {
            approvalId,
            approvalRequestType: "template_version",
            assignedRole: "curriculum_lead",
            createdAt: "2026-06-25T10:01:00.000Z",
            dueAt: "2026-06-25T18:00:00.000Z",
            id: `task_${approvalId}`,
            notificationId: `notification_${approvalId}`,
            priority: "high",
            slaHours: 8,
            sourceTemplateId: templateId,
            sourceTemplateVersion: 2,
            sourceTemplateVersionId: templateVersionId,
            status: "open",
            taskType: "template_version_approval",
            tenantId: "tenant_northview",
            title: "Review Central Idea Template v2"
          },
          status: "open"
        })
      ],
      approvalStatusTemplateRows: [
        {
          current_version: 2,
          external_key: templateId,
          governance: {
            governanceStatus: "needs_review",
            tags: ["ela"]
          },
          lifecycle_status: "needs_review",
          name: "Central Idea Template",
          template: {
            currentVersionApprovalId: approvalId,
            currentVersionApprovalStatus: "pending",
            currentVersionId: templateVersionId,
            gradeBand: "Grade 4",
            id: templateId,
            resourceType: "worksheet",
            subject: "english_language_arts",
            version: 2
          },
          visibility: "school"
        }
      ],
      latestAuditHashRows: [
        {
          hash: "previous_template_approval_status_hash"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["curriculum_lead"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date(now)
    });
    const response = await worker.fetch(
      new Request(`https://api.digentra.example/api/enterprise/approvals/${approvalId}/status`, {
        body: JSON.stringify({
          status: "approved"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Request-Id": "req_template_approval_status_001",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      approvalStatusPreviewEnv(),
      context()
    );
    const body = await response.json();
    const templateUpdate = fakeClient.calls.find((call) =>
      call.text.includes("UPDATE enterprise_resource_templates templates")
    );
    const updatedGovernance = templateUpdate?.values?.[3] as Record<string, unknown>;
    const updatedTemplate = templateUpdate?.values?.[4] as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      result: {
        approval: {
          id: approvalId,
          status: "approved"
        }
      },
      success: true
    });
    expect(templateUpdate?.values?.slice(1, 3)).toEqual([
      templateId,
      "published"
    ]);
    expect(updatedGovernance).toMatchObject({
      governanceStatus: "school_safe"
    });
    expect(updatedTemplate).toMatchObject({
      approved: true,
      approvedVersion: 2,
      approvedVersionId: templateVersionId,
      currentVersionApprovalId: approvalId,
      currentVersionApprovalStatus: "approved",
      governanceNote: "Template version approved through curriculum review.",
      governanceStatus: "school_safe",
      lifecycleStatus: "published"
    });
    expect(fakeClient.calls.map((call) => call.text)).toContain("COMMIT");
  });

  it("rolls back Worker approval status reviews when operational persistence fails", async () => {
    const approvalId = "approval_review_worker";
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      approvalStatusApprovalRows: [
        snapshotApprovalOperationalRow({
          externalKey: approvalId,
          payload: {
            id: approvalId,
            requestType: "resource",
            requesterName: "Ava Teacher",
            resourceType: "worksheet",
            riskFlags: [],
            status: "pending",
            subject: "english_language_arts",
            submittedAt: "2026-06-25T10:00:00.000Z",
            tenantId: "tenant_northview",
            title: "Central Idea Worksheet Review"
          },
          status: "pending"
        })
      ],
      failApprovalStatusOperationalUpdate: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["reviewer"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T15:00:00.000Z")
    });
    const response = await worker.fetch(
      new Request(`https://api.digentra.example/api/enterprise/approvals/${approvalId}/status`, {
        body: JSON.stringify({
          status: "approved"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Request-Id": "req_approval_status_persist_failure",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      approvalStatusPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "approval_status_unavailable",
      requestId: "req_approval_status_persist_failure",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker FAL webhook processing disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/webhooks/fal", {
        body: JSON.stringify({
          requestId: "fal_req_worker_001",
          status: "completed"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Ai-Signature": `sha256=${"a".repeat(64)}`,
          "X-Digentra-Ai-Timestamp": new Date().toISOString(),
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_fal_webhook_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects malformed Worker FAL webhook signed headers before opening PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/webhooks/fal", {
        body: JSON.stringify({
          requestId: "fal_req_worker_001",
          status: "completed"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Ai-Signature": `sha256=${"a".repeat(64)}`,
          "X-Digentra-Ai-Timestamp": "not-a-timestamp",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiFalWebhookPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_ai_provider_webhook_timestamp_header",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects invalid Worker FAL webhook signatures before opening PostgreSQL", async () => {
    const timestamp = new Date().toISOString();
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/webhooks/fal", {
        body: JSON.stringify({
          requestId: "fal_req_worker_001",
          status: "completed"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Ai-Signature": `sha256=${"b".repeat(64)}`,
          "X-Digentra-Ai-Timestamp": timestamp,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiFalWebhookPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body).toEqual({
      error: "ai_provider_webhook_signature_invalid",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("processes signed Worker FAL webhooks through Hyperdrive with sanitized persistence and outbox events", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const timestamp = new Date().toISOString();
    const payload = {
      apiKey: "sk-should-never-persist",
      costCents: 42.125,
      data: {
        authorization: "Bearer provider-token-should-never-persist",
        images: [
          {
            byteSize: 4096,
            checksum: "b".repeat(64),
            contentType: "image/png",
            height: 768,
            url: "https://token:secret@cdn.example.test/output.png?token=provider-secret#fragment",
            width: 1024
          }
        ],
        seed: 42
      },
      eventId: "evt_fal_webhook_001",
      eventType: "fal.queue.result",
      latencyMs: 1234,
      prompt: "Raw prompt should stay out of webhook persistence",
      requestId: "fal_req_worker_001",
      status: "completed"
    };
    const signature = falWebhookSignatureFixture({ payload, timestamp });
    const safeWebhookPayload = {
      costCents: 42.125,
      data: {
        images: [
          {
            byteSize: 4096,
            checksum: "b".repeat(64),
            contentType: "image/png",
            height: 768,
            url: "https://cdn.example.test/output.png",
            width: 1024
          }
        ],
        seed: 42
      },
      eventId: "evt_fal_webhook_001",
      eventType: "fal.queue.result",
      latencyMs: 1234,
      redacted: true,
      requestId: "fal_req_worker_001",
      status: "completed"
    };
    const fakeClient = fakePostgresClient({
      aiFalWebhookEventInsertRows: [
        aiWebhookEventRow({
          headers: {
            redacted: true,
            "x-digentra-ai-timestamp": timestamp,
            "x-fal-event-id": "evt_fal_webhook_001",
            "x-fal-request-id": "fal_req_worker_001"
          },
          payload: safeWebhookPayload
        })
      ],
      aiFalWebhookEventStatusRows: [
        aiWebhookEventRow({
          headers: {
            redacted: true,
            "x-digentra-ai-timestamp": timestamp,
            "x-fal-event-id": "evt_fal_webhook_001",
            "x-fal-request-id": "fal_req_worker_001"
          },
          payload: safeWebhookPayload,
          processedAt: "2026-06-25T09:31:00.000Z",
          status: "processed"
        })
      ],
      aiFalWebhookJobReadbackRows: [
        aiGenerationJobRow({
          completedAt: "2026-06-25T09:31:00.000Z",
          costCents: 42.125,
          externalRequestId: "fal_req_worker_001",
          id: "job_fal_webhook_001",
          latencyMs: 1234,
          metadata: {
            modality: "image",
            providerWebhook: safeWebhookPayload,
            webhookEventId: "webhook_event_fal_001"
          },
          modelId: "fal-ai/flux-pro",
          output: {
            images: [
              {
                url: "https://cdn.example.test/output.png"
              }
            ],
            seed: 42
          },
          providerKey: "fal",
          status: "succeeded"
        })
      ],
      aiFalWebhookJobRows: [
        aiGenerationJobRow({
          completedAt: null,
          costCents: null,
          externalRequestId: "fal_req_worker_001",
          id: "job_fal_webhook_001",
          latencyMs: null,
          metadata: {
            modality: "image",
            providerMode: "external_webhook"
          },
          modelId: "fal-ai/flux-pro",
          output: null,
          providerKey: "fal",
          status: "running"
        })
      ],
      aiFalWebhookMediaAssetRows: [
        aiMediaAssetRow({
          byteSize: 4096,
          checksum: "b".repeat(64),
          generationJobId: "job_fal_webhook_001",
          id: "media_asset_fal_webhook_001",
          metadata: {
            byteSize: 4096,
            checksum: "b".repeat(64),
            contentType: "image/png",
            externalRequestId: "fal_req_worker_001",
            height: 768,
            sourceUrl: "https://cdn.example.test/output.png",
            url: "https://cdn.example.test/output.png",
            width: 1024
          },
          storageKey: "ai/fal/fal_req_worker_001/1-output.png"
        })
      ],
      aiFalWebhookOutboxRows: [
        aiOutboxEventRow({
          aggregateId: "job_fal_webhook_001",
          aggregateType: "ai_generation_job",
          eventType: "ai.generation.succeeded",
          id: "outbox_event_fal_job_001",
          payload: {
            externalRequestId: "fal_req_worker_001",
            jobId: "job_fal_webhook_001",
            providerKey: "fal",
            status: "succeeded",
            webhookEventId: "webhook_event_fal_001"
          }
        }),
        aiOutboxEventRow({
          aggregateId: "media_asset_fal_webhook_001",
          aggregateType: "media_asset",
          eventType: "ai.media_asset.available",
          id: "outbox_event_fal_asset_001",
          payload: {
            assetId: "media_asset_fal_webhook_001",
            contentType: "image/png",
            generationJobId: "job_fal_webhook_001",
            storageKey: "ai/fal/fal_req_worker_001/1-output.png"
          }
        })
      ]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/webhooks/fal", {
        body: JSON.stringify(payload),
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "fal-webhook/unit-test",
          "X-Digentra-Ai-Signature": signature,
          "X-Digentra-Ai-Timestamp": timestamp,
          "X-Digentra-Tenant-Id": "tenant_northview",
          "X-Fal-Event-Id": "evt_fal_webhook_001",
          "X-Fal-Request-Id": "fal_req_worker_001"
        },
        method: "POST"
      }),
      aiFalWebhookPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      result: {
        job: { id: string; providerKey: string; status: string };
        mediaAssets: { id: string; storageKey: string }[];
        outboxEvents: { eventType: string; id: string }[];
        webhookEvent: { id: string; status: string };
      };
      success: boolean;
    };
    const calls = fakeClient.calls;
    const persistedValues = JSON.stringify(calls.map((call) => call.values ?? []));
    const eventInsertCall = calls.find((call) =>
      call.text.includes("INSERT INTO enterprise_webhook_events")
    );
    const jobUpdateCall = calls.find((call) =>
      call.text.includes("UPDATE enterprise_ai_generation_jobs")
    );
    const mediaInsertCall = calls.find((call) =>
      call.text.includes("INSERT INTO enterprise_media_assets")
    );

    expect(response.status).toBe(202);
    expect(body).toEqual({
      result: {
        job: expect.objectContaining({
          id: "job_fal_webhook_001",
          providerKey: "fal",
          status: "succeeded"
        }),
        mediaAssets: [
          expect.objectContaining({
            id: "media_asset_fal_webhook_001",
            storageKey: "ai/fal/fal_req_worker_001/1-output.png"
          })
        ],
        outboxEvents: [
          expect.objectContaining({
            eventType: "ai.generation.succeeded",
            id: "outbox_event_fal_job_001"
          }),
          expect.objectContaining({
            eventType: "ai.media_asset.available",
            id: "outbox_event_fal_asset_001"
          })
        ],
        webhookEvent: expect.objectContaining({
          id: "webhook_event_fal_001",
          status: "processed"
        })
      },
      success: true
    });
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(eventInsertCall?.values?.slice(0, 6)).toEqual([
      expectedTenantUuid,
      "fal.queue.result",
      "evt_fal_webhook_001",
      {
        "content-type": "application/json",
        redacted: true,
        "user-agent": "fal-webhook/unit-test",
        "x-digentra-ai-timestamp": timestamp,
        "x-fal-event-id": "evt_fal_webhook_001",
        "x-fal-request-id": "fal_req_worker_001"
      },
      safeWebhookPayload,
      "tenant_northview"
    ]);
    expect(jobUpdateCall?.values?.slice(0, 8)).toEqual([
      "job_fal_webhook_001",
      "succeeded",
      {
        images: [
          {
            byteSize: 4096,
            checksum: "b".repeat(64),
            contentType: "image/png",
            height: 768,
            url: "https://cdn.example.test/output.png",
            width: 1024
          }
        ],
        seed: 42
      },
      null,
      42.125,
      1234,
      expect.objectContaining({
        providerWebhook: safeWebhookPayload,
        webhookEventId: "webhook_event_fal_001"
      }),
      expectedTenantUuid
    ]);
    expect(mediaInsertCall?.values?.slice(0, 9)).toEqual([
      expectedTenantUuid,
      "job_fal_webhook_001",
      "r2",
      expect.stringMatching(/^ai\/fal\/fal_req_worker_001\/1-[a-f0-9]{16}\.png$/),
      "image/png",
      4096,
      "b".repeat(64),
      {
        byteSize: 4096,
        checksum: "b".repeat(64),
        contentType: "image/png",
        externalRequestId: "fal_req_worker_001",
        height: 768,
        sourceUrl: "https://cdn.example.test/output.png",
        url: "https://cdn.example.test/output.png",
        width: 1024
      },
      "tenant_northview"
    ]);
    expect(calls.at(-1)).toEqual({ text: "COMMIT", values: undefined });
    expect(calls.map((call) => call.text)).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
    expect(persistedValues).not.toContain("sk-should-never-persist");
    expect(persistedValues).not.toContain("provider-token-should-never-persist");
    expect(persistedValues).not.toContain("Raw prompt should stay out");
    expect(persistedValues).not.toContain("token:secret");
    expect(persistedValues).not.toContain("provider-secret");
    expect(persistedValues).not.toContain(signature);
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(JSON.stringify(body)).not.toContain("sk-should-never-persist");
  });

  it("replays processed Worker FAL webhook events without mutating job, media, or outbox rows", async () => {
    const timestamp = new Date().toISOString();
    const payload = {
      eventId: "evt_fal_webhook_replay_001",
      requestId: "fal_req_worker_replay_001",
      status: "completed"
    };
    const signature = falWebhookSignatureFixture({ payload, timestamp });
    const fakeClient = fakePostgresClient({
      aiFalWebhookEventInsertRows: [],
      aiFalWebhookEventReplayRows: [
        aiWebhookEventRow({
          externalEventId: "evt_fal_webhook_replay_001",
          id: "webhook_event_fal_replay_001",
          payload: {
            eventId: "evt_fal_webhook_replay_001",
            redacted: true,
            requestId: "fal_req_worker_replay_001",
            status: "completed"
          },
          processedAt: "2026-06-25T09:31:00.000Z",
          status: "processed"
        })
      ],
      aiFalWebhookJobRows: [
        aiGenerationJobRow({
          externalRequestId: "fal_req_worker_replay_001",
          id: "job_fal_webhook_replay_001",
          metadata: {
            modality: "image",
            providerWebhook: {
              redacted: true
            }
          },
          modelId: "fal-ai/flux-pro",
          output: {
            images: []
          },
          providerKey: "fal",
          status: "succeeded"
        })
      ]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/webhooks/fal", {
        body: JSON.stringify(payload),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Ai-Signature": signature,
          "X-Digentra-Ai-Timestamp": timestamp,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiFalWebhookPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      result: {
        job: { id: string; status: string };
        mediaAssets: unknown[];
        outboxEvents: unknown[];
        webhookEvent: { id: string; status: string };
      };
      success: boolean;
    };
    const sql = fakeClient.calls.map((call) => call.text).join("\n");

    expect(response.status).toBe(202);
    expect(body).toEqual({
      result: {
        job: expect.objectContaining({
          id: "job_fal_webhook_replay_001",
          status: "succeeded"
        }),
        mediaAssets: [],
        outboxEvents: [],
        webhookEvent: expect.objectContaining({
          id: "webhook_event_fal_replay_001",
          status: "processed"
        })
      },
      success: true
    });
    expect(sql).toContain("INSERT INTO enterprise_webhook_events");
    expect(sql).toContain("FROM enterprise_webhook_events events");
    expect(sql).toContain("jobs.external_request_id = $2");
    expect(sql).not.toContain("UPDATE enterprise_ai_generation_jobs");
    expect(sql).not.toContain("INSERT INTO enterprise_media_assets");
    expect(sql).not.toContain("INSERT INTO enterprise_outbox_events");
    expect(fakeClient.calls.at(-1)).toEqual({ text: "COMMIT", values: undefined });
  });

  it("rolls back Worker FAL webhook processing failures without leaking the Hyperdrive connection string", async () => {
    const timestamp = new Date().toISOString();
    const payload = {
      data: {
        images: [
          {
            url: "https://cdn.example.test/output.png"
          }
        ]
      },
      eventId: "evt_fal_webhook_rollback_001",
      requestId: "fal_req_worker_rollback_001",
      status: "completed"
    };
    const signature = falWebhookSignatureFixture({ payload, timestamp });
    const fakeClient = fakePostgresClient({
      aiFalWebhookEventInsertRows: [
        aiWebhookEventRow({
          externalEventId: "evt_fal_webhook_rollback_001",
          id: "webhook_event_fal_rollback_001",
          payload: {
            eventId: "evt_fal_webhook_rollback_001",
            redacted: true,
            requestId: "fal_req_worker_rollback_001",
            status: "completed"
          }
        })
      ],
      aiFalWebhookJobReadbackRows: [
        aiGenerationJobRow({
          externalRequestId: "fal_req_worker_rollback_001",
          id: "job_fal_webhook_rollback_001",
          modelId: "fal-ai/flux-pro",
          output: {
            images: [
              {
                url: "https://cdn.example.test/output.png"
              }
            ]
          },
          providerKey: "fal",
          status: "succeeded"
        })
      ],
      aiFalWebhookJobRows: [
        aiGenerationJobRow({
          completedAt: null,
          externalRequestId: "fal_req_worker_rollback_001",
          id: "job_fal_webhook_rollback_001",
          modelId: "fal-ai/flux-pro",
          output: null,
          providerKey: "fal",
          status: "running"
        })
      ],
      aiFalWebhookMediaAssetRows: [
        aiMediaAssetRow({
          generationJobId: "job_fal_webhook_rollback_001",
          id: "media_asset_fal_rollback_001"
        })
      ],
      failAiFalWebhookOutboxInsert: true
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/webhooks/fal", {
        body: JSON.stringify(payload),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Ai-Signature": signature,
          "X-Digentra-Ai-Timestamp": timestamp,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiFalWebhookPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_fal_webhook_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI jobs through Hyperdrive with tenant RLS context and generation permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiJobRows: [
        aiGenerationJobRow({
          id: "job_ai_generation_001",
          output: {
            resourceId: "resource_fraction_intervention",
            title: "Fractions intervention worksheet"
          }
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs?limit=1", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      jobs: {
        costCents?: number;
        id: string;
        input: Record<string, unknown>;
        latencyMs?: number;
        metadata: Record<string, unknown>;
        modality: string;
        modelId: string;
        output?: unknown;
        providerKey: string;
        requestedByUserId?: string;
        status: string;
        tenantId: string;
      }[];
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      jobs: [
        expect.objectContaining({
          completedAt: "2026-06-25T09:04:00.000Z",
          costCents: 12.5,
          createdAt: "2026-06-25T09:00:00.000Z",
          externalRequestId: "fal_req_001",
          id: "job_ai_generation_001",
          input: {
            gradeLevel: "Grade 5",
            resourceType: "worksheet",
            subject: "Mathematics"
          },
          latencyMs: 2400,
          metadata: {
            modality: "text",
            requestClass: "interactive"
          },
          modality: "text",
          modelId: "gemini-3.5-flash",
          output: {
            resourceId: "resource_fraction_intervention",
            title: "Fractions intervention worksheet"
          },
          promptHash: "prompt_hash_001",
          providerKey: "google",
          requestedByUserId: "user_teacher",
          status: "succeeded",
          tenantId: "tenant_northview",
          updatedAt: "2026-06-25T09:05:00.000Z"
        })
      ],
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(JSON.stringify(body)).not.toContain("credential");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "resource.generate"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_ai_generation_jobs jobs");
    expect(fakeClient.calls[4]?.text).toContain("ORDER BY jobs.created_at DESC, jobs.id DESC");
    expect(fakeClient.calls[4]?.text).not.toContain("jobs.created_at >= now()");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, 1]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI job detail through Hyperdrive with tenant RLS context and generation permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiJobDetailRows: [
        aiGenerationJobRow({
          id: "job_ai_generation_001",
          output: {
            resourceId: "resource_fraction_intervention",
            title: "Fractions intervention worksheet"
          }
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs/job_ai_generation_001", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      job: {
        id: string;
        metadata: Record<string, unknown>;
        modelId: string;
        providerKey: string;
        status: string;
        tenantId: string;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      job: expect.objectContaining({
        completedAt: "2026-06-25T09:04:00.000Z",
        costCents: 12.5,
        createdAt: "2026-06-25T09:00:00.000Z",
        id: "job_ai_generation_001",
        metadata: {
          modality: "text",
          requestClass: "interactive"
        },
        modelId: "gemini-3.5-flash",
        output: {
          resourceId: "resource_fraction_intervention",
          title: "Fractions intervention worksheet"
        },
        providerKey: "google",
        requestedByUserId: "user_teacher",
        status: "succeeded",
        tenantId: "tenant_northview",
        updatedAt: "2026-06-25T09:05:00.000Z"
      }),
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(JSON.stringify(body)).not.toContain("credential");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "resource.generate"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_ai_generation_jobs jobs");
    expect(fakeClient.calls[4]?.text).toContain("AND jobs.id::text = $2");
    expect(fakeClient.calls[4]?.text).not.toContain("ORDER BY jobs.created_at DESC");
    expect(fakeClient.calls[4]?.values).toEqual([
      expectedTenantUuid,
      "job_ai_generation_001"
    ]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI media assets through Hyperdrive with tenant RLS context and generation permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetRows: [
        aiMediaAssetRow({
          id: "media_asset_001",
          metadata: {
            modality: "image",
            providerKey: "fal",
            source: "provider_result"
          }
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets?limit=1", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      mediaAssets: {
        contentType: string;
        id: string;
        metadata: Record<string, unknown>;
        status: string;
        storageKey: string;
        storageProvider: string;
        tenantId: string;
      }[];
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      mediaAssets: [
        expect.objectContaining({
          byteSize: 2048,
          checksum: "a".repeat(64),
          contentType: "image/png",
          createdAt: "2026-06-25T09:06:00.000Z",
          createdByUserId: "user_teacher",
          generationJobId: "job_ai_generation_001",
          id: "media_asset_001",
          metadata: {
            modality: "image",
            providerKey: "fal",
            source: "provider_result"
          },
          status: "available",
          storageKey: "tenant_northview/ai/job_ai_generation_001/image.png",
          storageProvider: "r2",
          tenantId: "tenant_northview"
        })
      ],
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(JSON.stringify(body)).not.toContain("credential");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "resource.generate"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_media_assets assets");
    expect(fakeClient.calls[4]?.text).toContain("ORDER BY assets.created_at DESC, assets.id DESC");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, 1]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("issues AI media asset signed access through Hyperdrive with tenant RLS context and generation permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetRows: [
        aiMediaAssetRow({
          id: "media_asset_001",
          storageProvider: "r2"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({
      createPostgresClient,
      now: () => new Date("2026-06-25T09:10:00.000Z")
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/access?expiresInSeconds=120", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv({
        ENTERPRISE_MEDIA_STORAGE_ACCESS_KEY_ID: "R2_ACCESS_KEY",
        ENTERPRISE_MEDIA_STORAGE_BUCKET: "digentra-media",
        ENTERPRISE_MEDIA_STORAGE_ENDPOINT: "https://media-storage.example",
        ENTERPRISE_MEDIA_STORAGE_REGION: "us-east-1",
        ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY: "super-secret-r2-key"
      }),
      context()
    );
    const body = await response.json() as {
      access: {
        expiresAt: string;
        method: string;
        storageKey: string;
        storageProvider: string;
        url: string;
      };
      success: boolean;
    };
    const accessUrl = new URL(body.access.url);

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.access).toMatchObject({
      expiresAt: "2026-06-25T09:12:00.000Z",
      method: "GET",
      storageKey: "tenant_northview/ai/job_ai_generation_001/image.png",
      storageProvider: "r2"
    });
    expect(accessUrl.origin).toBe("https://media-storage.example");
    expect(accessUrl.pathname).toBe(
      "/digentra-media/tenant_northview/ai/job_ai_generation_001/image.png"
    );
    expect(accessUrl.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256");
    expect(accessUrl.searchParams.get("X-Amz-Expires")).toBe("120");
    expect(accessUrl.searchParams.get("X-Amz-Credential")).toBe(
      "R2_ACCESS_KEY/20260625/us-east-1/s3/aws4_request"
    );
    expect(accessUrl.searchParams.get("X-Amz-Signature")).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(body)).not.toContain("super-secret-r2-key");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "resource.generate"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_media_assets assets");
    expect(fakeClient.calls[4]?.text).toContain("AND assets.id::text = $2");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, "media_asset_001"]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("quarantines AI media assets through Hyperdrive with tenant RLS, security permission, and transactional outbox", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetLifecycleMutationRows: [
        aiMediaAssetRow({
          id: "media_asset_001",
          metadata: {
            lifecycle: {
              action: "quarantine",
              actorExternalKey: "user_admin",
              reason: "Safety review hold.",
              updatedAt: "2026-06-25T09:20:00.000Z"
            },
            modality: "image",
            providerKey: "fal",
            source: "provider_result"
          },
          status: "quarantined"
        })
      ],
      aiMediaAssetRows: [
        aiMediaAssetRow({
          id: "media_asset_001"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({
      createPostgresClient,
      now: () => new Date("2026-06-25T09:20:00.000Z")
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/quarantine", {
        body: JSON.stringify({ reason: "Safety review hold." }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      mediaAsset: {
        id: string;
        metadata: Record<string, unknown>;
        status: string;
        tenantId: string;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      mediaAsset: expect.objectContaining({
        id: "media_asset_001",
        metadata: expect.objectContaining({
          lifecycle: {
            action: "quarantine",
            actorExternalKey: "user_admin",
            reason: "Safety review hold.",
            updatedAt: "2026-06-25T09:20:00.000Z"
          }
        }),
        status: "quarantined",
        tenantId: "tenant_northview"
      }),
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_media_assets assets");
    expect(fakeClient.calls[4]?.text).toContain("AND assets.id::text = $2");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, "media_asset_001"]);
    expect(fakeClient.calls[5]?.text).toContain("UPDATE enterprise_media_assets assets");
    expect(fakeClient.calls[5]?.text).toContain("SET status = 'quarantined'");
    expect(fakeClient.calls[5]?.values).toEqual([
      expectedTenantUuid,
      "media_asset_001",
      {
        lifecycle: {
          action: "quarantine",
          actorExternalKey: "user_admin",
          reason: "Safety review hold.",
          updatedAt: "2026-06-25T09:20:00.000Z"
        }
      }
    ]);
    expect(fakeClient.calls[6]?.text).toContain("INSERT INTO enterprise_outbox_events");
    expect(fakeClient.calls[6]?.values).toEqual([
      expectedTenantUuid,
      "media_asset_001",
      "ai.media_asset.quarantined",
      {
        assetId: "media_asset_001",
        reason: "Safety review hold.",
        storageKey: "tenant_northview/ai/job_ai_generation_001/image.png",
        updatedAt: "2026-06-25T09:20:00.000Z"
      }
    ]);
    expect(fakeClient.calls[7]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("deletes AI media assets through Hyperdrive with tenant RLS, security permission, and transactional outbox", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetLifecycleMutationRows: [
        aiMediaAssetRow({
          deletedAt: "2026-06-25T09:21:00.000Z",
          id: "media_asset_001",
          metadata: {
            lifecycle: {
              action: "delete",
              actorExternalKey: "user_admin",
              reason: "Retention deletion.",
              updatedAt: "2026-06-25T09:21:00.000Z"
            },
            modality: "image",
            providerKey: "fal",
            source: "provider_result"
          },
          status: "deleted"
        })
      ],
      aiMediaAssetRows: [
        aiMediaAssetRow({
          id: "media_asset_001"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T09:21:00.000Z")
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001", {
        body: JSON.stringify({ reason: "Retention deletion." }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "DELETE"
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      mediaAsset: {
        deletedAt: string;
        id: string;
        status: string;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(body.mediaAsset).toEqual(expect.objectContaining({
      deletedAt: "2026-06-25T09:21:00.000Z",
      id: "media_asset_001",
      status: "deleted"
    }));
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[5]?.text).toContain("UPDATE enterprise_media_assets assets");
    expect(fakeClient.calls[5]?.text).toContain("SET status = 'deleted'");
    expect(fakeClient.calls[6]?.text).toContain("INSERT INTO enterprise_outbox_events");
    expect(fakeClient.calls[6]?.values).toEqual([
      expectedTenantUuid,
      "media_asset_001",
      "ai.media_asset.deleted",
      {
        assetId: "media_asset_001",
        reason: "Retention deletion.",
        storageKey: "tenant_northview/ai/job_ai_generation_001/image.png",
        updatedAt: "2026-06-25T09:21:00.000Z"
      }
    ]);
    expect(fakeClient.calls[7]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI safety evaluations through Hyperdrive with tenant RLS context and approval review permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiSafetyEvaluationRows: [
        {
          completed_at: new Date("2026-06-25T11:00:00.000Z"),
          created_at: new Date("2026-06-25T10:59:00.000Z"),
          external_key: "eval_blocked",
          id: "job_blocked",
          input: {
            sourceTopic: "Fractions"
          },
          output: {
            flags: [
              {
                code: "ai_safety.high_risk",
                message: "The generated resource requires human review before release.",
                severity: "critical"
              }
            ],
            gradeLevel: "Grade 5",
            promptPolicyVersion: "digentra-resource-policy-2026-06",
            resourceId: "resource_blocked",
            resourceTitle: "Fractions intervention",
            resourceType: "worksheet",
            riskLevel: "high",
            status: "blocked",
            subject: "Mathematics",
            teacherReviewRequired: true
          },
          prompt_hash: "fingerprint_blocked",
          provider_key: "openai",
          requester_external_key: "user_reviewer",
          requester_name: "Curriculum Reviewer",
          requested_by_user_id: "uuid_user_reviewer"
        },
        {
          completed_at: new Date("2026-06-25T10:30:00.000Z"),
          created_at: new Date("2026-06-25T10:29:00.000Z"),
          external_key: "eval_review",
          id: "job_review",
          input: {
            sourceTopic: "Textbook excerpt"
          },
          output: {
            flags: [
              {
                code: "copyright.permission_review",
                message: "Confirm permission before classroom distribution.",
                severity: "warning"
              }
            ],
            gradeLevel: "Grade 6",
            inputFingerprint: "fingerprint_review",
            promptPolicyVersion: "digentra-resource-policy-2026-06",
            resourceId: "resource_review",
            resourceTitle: "Source text practice",
            resourceType: "quiz",
            riskLevel: "medium",
            status: "needs_review",
            subject: "English / Language Arts",
            teacherReviewRequired: true
          },
          prompt_hash: "unused_review_hash",
          provider_key: "google",
          requester_external_key: "user_teacher",
          requester_name: "Teacher Lead",
          requested_by_user_id: "uuid_user_teacher"
        },
        {
          completed_at: new Date("2026-06-25T10:00:00.000Z"),
          created_at: new Date("2026-06-25T09:59:00.000Z"),
          external_key: "eval_cleared",
          id: "job_cleared",
          input: {
            sourceTopic: "The water cycle"
          },
          output: {
            flags: [],
            gradeLevel: "Grade 4",
            inputFingerprint: "fingerprint_cleared",
            promptPolicyVersion: "digentra-resource-policy-2026-06",
            resourceId: "resource_cleared",
            resourceTitle: "The Water Cycle",
            resourceType: "worksheet",
            riskLevel: "low",
            sourceTopic: "The water cycle",
            status: "cleared",
            subject: "Science",
            teacherReviewRequired: false
          },
          prompt_hash: "unused_cleared_hash",
          provider_key: "fal",
          requester_external_key: null,
          requester_name: null,
          requested_by_user_id: null
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai-safety/evaluations", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiSafetyEvaluationsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      success: boolean;
      summary: {
        blocked: number;
        cleared: number;
        evaluations: {
          flags: { code: string; message: string; severity: string }[];
          generatedById?: string;
          id: string;
          inputFingerprint: string;
          modelProvider: string;
          sourceTopic: string;
          status: string;
          tenantId: string;
        }[];
        highRisk: number;
        needsReview: number;
        tenantId: string;
        total: number;
      };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.summary).toMatchObject({
      blocked: 1,
      cleared: 1,
      highRisk: 1,
      needsReview: 1,
      tenantId: "tenant_northview",
      total: 3
    });
    expect(body.summary.evaluations.map((evaluation) => evaluation.id)).toEqual([
      "eval_blocked",
      "eval_review",
      "eval_cleared"
    ]);
    expect(body.summary.evaluations.every((evaluation) => evaluation.tenantId === "tenant_northview"))
      .toBe(true);
    expect(body.summary.evaluations[0]).toMatchObject({
      flags: [
        {
          code: "ai_safety.high_risk",
          message: "The generated resource requires human review before release.",
          severity: "critical"
        }
      ],
      generatedById: "user_reviewer",
      inputFingerprint: "fingerprint_blocked",
      modelProvider: "openai",
      sourceTopic: "Fractions",
      status: "blocked"
    });
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "approval.review"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_ai_generation_jobs");
    expect(fakeClient.calls[4]?.text).toContain("metadata ? 'aiSafetyEvaluationId'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads legal privacy through Hyperdrive with tenant RLS context and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      legalPrivacyRows: [
        {
          external_key: "legal_dpa",
          payload: {
            acceptedAt: "2026-06-01T10:00:00.000Z",
            category: "dpa",
            evidence: ["DPA acceptance evidence archived."],
            expiresAt: "2000-01-01T00:00:00.000Z",
            id: "legal_dpa",
            ownerRole: "legal_ops",
            status: "accepted",
            title: "District DPA",
            version: "2026.1"
          },
          status: "accepted",
          title: "District DPA",
          updated_at: new Date("2026-06-24T00:00:00.000Z")
        },
        {
          external_key: "legal_privacy_notice",
          payload: {
            acceptedAt: "2036-06-25T08:00:00.000Z",
            category: "privacy_notice",
            evidence: ["Privacy notice acceptance archived."],
            id: "legal_privacy_notice",
            ownerRole: "legal_ops",
            status: "accepted",
            title: "Privacy Notice",
            version: "2026.1"
          },
          status: "accepted",
          title: "Privacy Notice",
          updated_at: new Date("2026-06-25T08:00:00.000Z")
        },
        {
          external_key: "legal_subprocessor",
          payload: {
            category: "subprocessor_list",
            evidence: ["Subprocessor review is in progress."],
            id: "legal_subprocessor",
            ownerRole: "privacy_ops",
            status: "pending",
            title: "Subprocessor List",
            version: "2026.1"
          },
          status: "pending",
          title: "Subprocessor List",
          updated_at: new Date("2026-06-25T07:00:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/legal-privacy", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      legalPrivacyPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      success: boolean;
      summary: {
        accepted: number;
        documents: { action?: string; id: string; status: string; tenantId: string }[];
        documentsTotal: number;
        expired: number;
        latestAcceptedAt?: string;
        needsReview: number;
        pending: number;
        recommendedActions: string[];
        status: string;
        tenantId: string;
      };
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.summary).toMatchObject({
      accepted: 1,
      documentsTotal: 3,
      expired: 1,
      latestAcceptedAt: "2036-06-25T08:00:00.000Z",
      needsReview: 0,
      pending: 1,
      status: "blocked",
      tenantId: "tenant_northview"
    });
    expect(body.summary.documents.map((document) => document.id)).toEqual([
      "legal_dpa",
      "legal_subprocessor",
      "legal_privacy_notice"
    ]);
    expect(body.summary.documents.every((document) => document.tenantId === "tenant_northview"))
      .toBe(true);
    expect(body.summary.documents[0]?.action).toBe(
      "Renew or re-accept this legal document before expansion."
    );
    expect(body.summary.recommendedActions).toEqual([
      "Renew expired legal/privacy documents.",
      "Accept required legal document(s): dpa, subprocessor_list, data_processing_terms, security_addendum.",
      "Complete pending legal/privacy reviews."
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "enterprise.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = 'legal_document'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads procurement readiness through Hyperdrive with tenant RLS context and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const legalRows = [
      "dpa",
      "privacy_notice",
      "subprocessor_list",
      "data_processing_terms",
      "security_addendum"
    ].map((category) =>
      operationalRow({
        externalKey: `legal_${category}`,
        payload: {
          acceptedAt: "2026-06-01T10:00:00.000Z",
          category,
          evidence: [`${category} accepted.`],
          id: `legal_${category}`,
          ownerRole: "owner",
          status: "accepted",
          title: category,
          version: "2026.1"
        },
        recordType: "legal_document",
        status: "accepted",
        title: category
      })
    );
    const accessibilityRows = [
      "wcag_ui",
      "keyboard_navigation",
      "screen_reader",
      "pdf_accessibility",
      "print_accessibility"
    ].map((category) =>
      operationalRow({
        externalKey: `accessibility_${category}`,
        payload: {
          category,
          evidence: [`${category} evidence ready.`],
          id: `accessibility_${category}`,
          ownerRole: "school_admin",
          reviewedAt: "2026-06-20T10:00:00.000Z",
          standard: "WCAG 2.2 AA",
          status: "ready",
          title: category
        },
        recordType: "accessibility_artifact",
        status: "ready",
        title: category
      })
    );
    const fakeClient = fakePostgresClient({
      launchOperationsPolicyRows: [
        {
          settings: {
            launchOperationsPolicy: {
              autoEscalateOverdueHours: 24,
              dueSoonHours: 48,
              requireOwnerForUrgent: true
            }
          }
        }
      ],
      launchWorkOrderOrganizationUnitRows: [],
      launchWorkOrderRows: [],
      procurementAuditRows: [],
      procurementIdentityCountRows: [
        {
          active_sessions: 3,
          active_students: 120,
          active_teachers: 12,
          completed_access_reviews: 1,
          deprovisioned_teachers: 0,
          revoked_sessions: 2
        }
      ],
      procurementOperationalRows: [
        operationalRow({
          externalKey: "svc_api",
          payload: {
            category: "core_api",
            checkedAt: "2026-06-25T09:00:00.000Z",
            evidence: ["API uptime verified."],
            id: "svc_api",
            latencyMs: 95,
            name: "Classroom API",
            ownerRole: "owner",
            status: "operational",
            uptimePercent: 99.99
          },
          recordType: "service_health_check",
          status: "operational",
          title: "Classroom API"
        }),
        operationalRow({
          externalKey: "backup_001",
          payload: {
            checksum: "sha256:backup",
            completedAt: "2026-06-24T08:00:00.000Z",
            encrypted: true,
            evidence: ["Backup completed."],
            id: "backup_001",
            recordCount: 100,
            retentionUntil: "2036-06-24T08:00:00.000Z",
            rpoMinutes: 60,
            scope: "tenant_state",
            startedAt: "2026-06-24T07:55:00.000Z",
            status: "completed",
            storageRegion: "nyc3"
          },
          recordType: "continuity_backup",
          status: "completed"
        }),
        operationalRow({
          externalKey: "restore_001",
          payload: {
            backupRunId: "backup_001",
            evidence: ["Restore drill passed."],
            id: "restore_001",
            recoveredRecords: 100,
            rtoMinutes: 30,
            status: "passed",
            testedAt: "2026-06-24T09:00:00.000Z",
            validationSummary: "Restore validation passed."
          },
          recordType: "restore_drill",
          status: "passed"
        }),
        operationalRow({
          externalKey: "support_001",
          payload: {
            category: "technical",
            channel: "admin_portal",
            createdAt: "2026-06-20T09:00:00.000Z",
            description: "Resolved onboarding question.",
            evidence: ["Support case resolved."],
            firstRespondedAt: "2026-06-20T09:10:00.000Z",
            firstResponseDueAt: "2026-06-20T10:00:00.000Z",
            id: "support_001",
            priority: "p3",
            requesterName: "Aylin Demir",
            requesterRole: "school_admin",
            resolutionDueAt: "2026-06-21T09:00:00.000Z",
            resolvedAt: "2026-06-20T11:00:00.000Z",
            status: "resolved",
            title: "Onboarding question"
          },
          recordType: "support_case",
          status: "resolved",
          title: "Onboarding question"
        }),
        operationalRow({
          externalKey: "claim_mapping_staff",
          payload: {
            id: "claim_mapping_staff",
            status: "enabled"
          },
          recordType: "sso_claim_mapping",
          status: "enabled"
        }),
        operationalRow({
          externalKey: "idp_sync_run_001",
          payload: {
            createdAt: "2026-06-24T10:00:00.000Z",
            id: "idp_sync_run_001",
            status: "completed"
          },
          recordType: "idp_directory_sync_run",
          status: "completed"
        }),
        operationalRow({
          externalKey: "policy_ai",
          payload: {
            status: "enabled"
          },
          recordType: "compliance_policy",
          status: "enabled"
        }),
        operationalRow({
          externalKey: "report_procurement",
          payload: {
            completedAt: "2026-06-24T12:00:00.000Z",
            createdAt: "2026-06-24T12:00:00.000Z",
            reportType: "procurement_readiness",
            status: "completed"
          },
          recordType: "report_export",
          status: "completed"
        }),
        ...legalRows,
        ...accessibilityRows
      ],
      procurementTenantProfileRows: [procurementTenantProfileRow()],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/procurement-readiness", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      procurementReadinessPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      packet: {
        auditIntegrity: { valid: boolean };
        evidenceItems: { id: string; status: string }[];
        legalPrivacy: { status: string };
        score: number;
        serviceHealth: { status: string };
        status: string;
        tenantId: string;
        tenantName: string;
        trustEvidenceScore: number;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.packet).toMatchObject({
      auditIntegrity: { valid: true },
      legalPrivacy: { status: "ready" },
      score: 100,
      serviceHealth: { status: "operational" },
      status: "ready",
      tenantId: "tenant_northview",
      tenantName: "Northview Learning Group",
      trustEvidenceScore: 100
    });
    expect(body.packet.evidenceItems.map((item) => item.id)).toEqual([
      "procurement_trust_evidence",
      "procurement_legal_privacy",
      "procurement_accessibility",
      "procurement_support_sla",
      "procurement_service_health",
      "procurement_continuity",
      "procurement_identity",
      "procurement_data_controls",
      "procurement_audit_integrity"
    ]);
    expect(body.packet.evidenceItems.every((item) => item.status === "ready")).toBe(true);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([expectedTenantUuid, ["owner"], "enterprise.read"]);
    expect(fakeClient.calls[4]?.text).toContain("SELECT external_key, name, settings");
    expect(fakeClient.calls[5]?.text).toContain("FROM enterprise_users users");
    expect(fakeClient.calls[6]?.text).toContain("record_type = ANY($2::text[])");
    expect(fakeClient.calls[6]?.values).toEqual([
      expectedTenantUuid,
      expect.arrayContaining(["service_health_check", "legal_document", "accessibility_artifact"])
    ]);
    expect(fakeClient.calls[7]?.text).toContain("FROM enterprise_organization_units unit");
    expect(fakeClient.calls[8]?.text).toContain("SELECT settings");
    expect(fakeClient.calls[9]?.text).toContain("record_type = 'launch_work_order'");
    expect(fakeClient.calls[10]?.text).toContain("FROM enterprise_audit_log audit");
    expect(fakeClient.calls[11]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads trust evidence through Hyperdrive with tenant RLS, report-export permission, and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const legalRows = [
      "dpa",
      "privacy_notice",
      "subprocessor_list",
      "data_processing_terms",
      "security_addendum"
    ].map((category) =>
      operationalRow({
        externalKey: `legal_${category}`,
        payload: {
          acceptedAt: "2026-06-01T10:00:00.000Z",
          category,
          evidence: [`${category} accepted.`],
          id: `legal_${category}`,
          ownerRole: "owner",
          status: "accepted",
          title: category,
          version: "2026.1"
        },
        recordType: "legal_document",
        status: "accepted",
        title: category
      })
    );
    const accessibilityRows = [
      "wcag_ui",
      "keyboard_navigation",
      "screen_reader",
      "pdf_accessibility",
      "print_accessibility"
    ].map((category) =>
      operationalRow({
        externalKey: `accessibility_${category}`,
        payload: {
          category,
          evidence: [`${category} evidence ready.`],
          id: `accessibility_${category}`,
          ownerRole: "school_admin",
          reviewedAt: "2026-06-20T10:00:00.000Z",
          standard: "WCAG 2.2 AA",
          status: "ready",
          title: category
        },
        recordType: "accessibility_artifact",
        status: "ready",
        title: category
      })
    );
    const fakeClient = fakePostgresClient({
      launchOperationsPolicyRows: [
        {
          settings: {
            launchOperationsPolicy: {
              autoEscalateOverdueHours: 24,
              dueSoonHours: 48,
              requireOwnerForUrgent: true
            }
          }
        }
      ],
      launchWorkOrderOrganizationUnitRows: [],
      launchWorkOrderRows: [],
      procurementAuditRows: [],
      procurementIdentityCountRows: [
        {
          active_sessions: 3,
          active_students: 120,
          active_teachers: 12,
          completed_access_reviews: 1,
          deprovisioned_teachers: 0,
          revoked_sessions: 2
        }
      ],
      procurementOperationalRows: [
        operationalRow({
          externalKey: "svc_api",
          payload: {
            category: "core_api",
            checkedAt: "2026-06-25T09:00:00.000Z",
            evidence: ["API uptime verified."],
            id: "svc_api",
            latencyMs: 95,
            name: "Classroom API",
            ownerRole: "owner",
            status: "operational",
            uptimePercent: 99.99
          },
          recordType: "service_health_check",
          status: "operational",
          title: "Classroom API"
        }),
        operationalRow({
          externalKey: "backup_001",
          payload: {
            checksum: "sha256:backup",
            completedAt: "2026-06-24T08:00:00.000Z",
            encrypted: true,
            evidence: ["Backup completed."],
            id: "backup_001",
            recordCount: 100,
            retentionUntil: "2036-06-24T08:00:00.000Z",
            rpoMinutes: 60,
            scope: "tenant_state",
            startedAt: "2026-06-24T07:55:00.000Z",
            status: "completed",
            storageRegion: "nyc3"
          },
          recordType: "continuity_backup",
          status: "completed"
        }),
        operationalRow({
          externalKey: "restore_001",
          payload: {
            backupRunId: "backup_001",
            evidence: ["Restore drill passed."],
            id: "restore_001",
            recoveredRecords: 100,
            rtoMinutes: 30,
            status: "passed",
            testedAt: "2026-06-24T09:00:00.000Z",
            validationSummary: "Restore validation passed."
          },
          recordType: "restore_drill",
          status: "passed"
        }),
        operationalRow({
          externalKey: "support_001",
          payload: {
            category: "technical",
            channel: "admin_portal",
            createdAt: "2026-06-20T09:00:00.000Z",
            description: "Resolved onboarding question.",
            evidence: ["Support case resolved."],
            firstRespondedAt: "2026-06-20T09:10:00.000Z",
            firstResponseDueAt: "2026-06-20T10:00:00.000Z",
            id: "support_001",
            priority: "p3",
            requesterName: "Aylin Demir",
            requesterRole: "school_admin",
            resolutionDueAt: "2026-06-21T09:00:00.000Z",
            resolvedAt: "2026-06-20T11:00:00.000Z",
            status: "resolved",
            title: "Onboarding question"
          },
          recordType: "support_case",
          status: "resolved",
          title: "Onboarding question"
        }),
        operationalRow({
          externalKey: "claim_mapping_staff",
          payload: {
            id: "claim_mapping_staff",
            status: "enabled"
          },
          recordType: "sso_claim_mapping",
          status: "enabled"
        }),
        operationalRow({
          externalKey: "idp_sync_run_001",
          payload: {
            createdAt: "2026-06-24T10:00:00.000Z",
            id: "idp_sync_run_001",
            status: "completed"
          },
          recordType: "idp_directory_sync_run",
          status: "completed"
        }),
        operationalRow({
          externalKey: "policy_ai",
          payload: {
            status: "enabled"
          },
          recordType: "compliance_policy",
          status: "enabled"
        }),
        operationalRow({
          externalKey: "report_trust",
          payload: {
            completedAt: "2026-06-24T12:00:00.000Z",
            createdAt: "2026-06-24T12:00:00.000Z",
            reportType: "trust_evidence",
            status: "completed"
          },
          recordType: "report_export",
          status: "completed"
        }),
        ...legalRows,
        ...accessibilityRows
      ],
      procurementTenantProfileRows: [procurementTenantProfileRow()],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/reports/trust-evidence", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      trustEvidencePreviewEnv(),
      context()
    );
    const body = await response.json() as {
      packet: {
        auditIntegrity: { valid: boolean };
        controls: { id: string; status: string }[];
        identitySummary: { enabledClaimMappings: number; enforcedForStaff: boolean };
        launchReadiness: { ready: boolean };
        score: number;
        status: string;
        tenantId: string;
        tenantName: string;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.packet).toMatchObject({
      auditIntegrity: { valid: true },
      identitySummary: {
        enabledClaimMappings: 1,
        enforcedForStaff: true
      },
      launchReadiness: { ready: true },
      score: 100,
      status: "ready",
      tenantId: "tenant_northview",
      tenantName: "Northview Learning Group"
    });
    expect(body.packet.controls.map((control) => control.id)).toEqual([
      "audit_integrity",
      "sso_claim_mapping",
      "idp_directory_sync",
      "roster_reconciliation",
      "access_review",
      "data_governance",
      "legal_privacy_readiness",
      "policy_remediation",
      "incident_response",
      "service_health",
      "continuity",
      "support_sla",
      "accessibility",
      "launch_operations"
    ]);
    expect(body.packet.controls.every((control) => control.status === "met")).toBe(true);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([expectedTenantUuid, ["owner"], "reports.export"]);
    expect(fakeClient.calls[4]?.text).toContain("SELECT external_key, name, settings");
    expect(fakeClient.calls[5]?.text).toContain("FROM enterprise_users users");
    expect(fakeClient.calls[6]?.text).toContain("record_type = ANY($2::text[])");
    expect(fakeClient.calls[7]?.text).toContain("FROM enterprise_organization_units unit");
    expect(fakeClient.calls[8]?.text).toContain("SELECT settings");
    expect(fakeClient.calls[9]?.text).toContain("record_type = 'launch_work_order'");
    expect(fakeClient.calls[10]?.text).toContain("FROM enterprise_audit_log audit");
    expect(fakeClient.calls[11]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads LMS sync queue through Hyperdrive with tenant RLS context and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      lmsSyncRows: [
        {
          external_key: "lms_run_failed",
          payload: {
            assignmentId: "assignment_002",
            assignmentTitle: "Fractions practice",
            attempt: 2,
            classroomId: "classroom_5a",
            classroomName: "Grade 5A",
            errorMessage: "Provider throttled the roster sync.",
            id: "lms_run_failed",
            integrationId: "lms_google",
            integrationName: "Google Classroom",
            maxAttempts: 3,
            nextRetryAt: "2036-06-25T09:30:00.000Z",
            queuedAt: "2036-06-25T09:00:00.000Z",
            status: "failed",
            triggeredById: "user_admin",
            triggeredByName: "Northview Admin"
          },
          status: "failed",
          title: "Fractions practice",
          updated_at: new Date("2036-06-25T09:00:00.000Z")
        },
        {
          external_key: "lms_run_synced",
          payload: {
            assignmentId: "assignment_001",
            assignmentTitle: "Reading reflection",
            attempt: 1,
            classroomId: "classroom_5a",
            classroomName: "Grade 5A",
            completedAt: "2036-06-25T10:00:00.000Z",
            externalUrl: "https://classroom.google.example/coursework/123",
            id: "lms_run_synced",
            integrationId: "lms_google",
            integrationName: "Google Classroom",
            maxAttempts: 3,
            queuedAt: "2036-06-25T08:30:00.000Z",
            startedAt: "2036-06-25T09:45:00.000Z",
            status: "synced"
          },
          status: "synced",
          title: "Reading reflection",
          updated_at: new Date("2036-06-25T10:00:00.000Z")
        },
        {
          external_key: "lms_run_queued",
          payload: {
            assignmentId: "assignment_003",
            assignmentTitle: "Science exit ticket",
            attempt: 1,
            classroomId: "classroom_6b",
            classroomName: "Grade 6B",
            id: "lms_run_queued",
            integrationId: "lms_google",
            integrationName: "Google Classroom",
            maxAttempts: 3,
            queuedAt: "2036-06-25T11:00:00.000Z",
            status: "queued"
          },
          status: "queued",
          title: "Science exit ticket",
          updated_at: new Date("2036-06-25T11:00:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/lms-sync-queue", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      lmsSyncQueuePreviewEnv(),
      context()
    );
    const body = await response.json() as {
      queue: {
        failed: number;
        queued: number;
        retryable: number;
        retrying: number;
        runs: { id: string; status: string; tenantId: string }[];
        synced: number;
        tenantId: string;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.queue).toMatchObject({
      failed: 1,
      queued: 1,
      retryable: 1,
      retrying: 0,
      synced: 1,
      tenantId: "tenant_northview"
    });
    expect(body.queue.runs.map((run) => run.id)).toEqual([
      "lms_run_queued",
      "lms_run_synced",
      "lms_run_failed"
    ]);
    expect(body.queue.runs.every((run) => run.tenantId === "tenant_northview")).toBe(true);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "assignment.lms_sync"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = 'lms_sync_run'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads launch work-order queue through Hyperdrive with org-scope visibility", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const now = Date.now();
    const isoFromNow = (hours: number) =>
      new Date(now + hours * 60 * 60 * 1000).toISOString();
    const basePayload = {
      category: "unit_activation",
      createdAt: isoFromNow(-4),
      description: "Coordinate district launch readiness.",
      priority: "normal",
      status: "open",
      tenantId: "tenant_northview",
      title: "Launch work order"
    };
    const fakeClient = fakePostgresClient({
      launchOperationsPolicyRows: [
        {
          settings: {
            launchOperationsPolicy: {
              dueSoonHours: 24,
              escalateOverdueHours: 48
            }
          }
        }
      ],
      launchWorkOrderOrganizationUnitRows: [
        {
          external_key: "district_northview",
          name: "Northview District",
          parent_external_key: null,
          status: "active",
          type: "district"
        },
        {
          external_key: "school_a",
          name: "Northview Elementary",
          parent_external_key: "district_northview",
          status: "active",
          type: "school"
        },
        {
          external_key: "school_archived",
          name: "Archived Campus",
          parent_external_key: "district_northview",
          status: "archived",
          type: "school"
        },
        {
          external_key: "school_other",
          name: "Other Campus",
          parent_external_key: null,
          status: "active",
          type: "school"
        }
      ],
      launchWorkOrderRows: [
        {
          external_key: "wo_blocked_breached",
          organization_unit_external_key: "district_northview",
          organization_unit_name: "Northview District",
          payload: {
            ...basePayload,
            category: "policy_remediation",
            dueAt: isoFromNow(-72),
            escalationLevel: 3,
            id: "wo_blocked_breached",
            organizationUnitId: "district_northview",
            organizationUnitName: "Northview District",
            priority: "high",
            status: "blocked",
            title: "Resolve launch blocker"
          },
          status: "blocked",
          title: "Resolve launch blocker",
          updated_at: new Date(isoFromNow(-2))
        },
        {
          external_key: "wo_open_due_soon",
          organization_unit_external_key: "school_a",
          organization_unit_name: "Northview Elementary",
          payload: {
            ...basePayload,
            dueAt: isoFromNow(2),
            id: "wo_open_due_soon",
            organizationUnitId: "school_a",
            organizationUnitName: "Northview Elementary",
            ownerName: "Northview Admin",
            ownerUserId: "user_admin",
            priority: "urgent",
            title: "Activate school launch"
          },
          status: "open",
          title: "Activate school launch",
          updated_at: new Date(isoFromNow(-1))
        },
        {
          external_key: "wo_assigned_outside_scope",
          organization_unit_external_key: "school_other",
          organization_unit_name: "Other Campus",
          payload: {
            ...basePayload,
            category: "capacity_plan",
            dueAt: isoFromNow(48),
            id: "wo_assigned_outside_scope",
            organizationUnitId: "school_other",
            organizationUnitName: "Other Campus",
            ownerName: "Northview Admin",
            ownerUserId: "user_admin",
            priority: "high",
            status: "in_progress",
            title: "Review outside scope capacity"
          },
          status: "in_progress",
          title: "Review outside scope capacity",
          updated_at: new Date(isoFromNow(-1))
        },
        {
          external_key: "wo_completed",
          organization_unit_external_key: "district_northview",
          organization_unit_name: "Northview District",
          payload: {
            ...basePayload,
            completedAt: isoFromNow(-1),
            dueAt: isoFromNow(-24),
            id: "wo_completed",
            organizationUnitId: "district_northview",
            organizationUnitName: "Northview District",
            status: "completed",
            title: "Complete launch evidence handoff"
          },
          status: "completed",
          title: "Complete launch evidence handoff",
          updated_at: new Date(isoFromNow(-1))
        },
        {
          external_key: "wo_hidden_archived_child",
          organization_unit_external_key: "school_archived",
          organization_unit_name: "Archived Campus",
          payload: {
            ...basePayload,
            dueAt: isoFromNow(2),
            id: "wo_hidden_archived_child",
            organizationUnitId: "school_archived",
            organizationUnitName: "Archived Campus",
            ownerUserId: "user_other",
            title: "Archived campus launch"
          },
          status: "open",
          title: "Archived campus launch",
          updated_at: new Date(isoFromNow(-1))
        },
        {
          external_key: "wo_hidden_other_school",
          organization_unit_external_key: "school_other",
          organization_unit_name: "Other Campus",
          payload: {
            ...basePayload,
            dueAt: isoFromNow(2),
            id: "wo_hidden_other_school",
            organizationUnitId: "school_other",
            organizationUnitName: "Other Campus",
            ownerUserId: "user_other",
            title: "Other campus launch"
          },
          status: "open",
          title: "Other campus launch",
          updated_at: new Date(isoFromNow(-1))
        }
      ],
      sessionRows: [
        sessionAuthorityRow({
          organizationUnitId: "district_northview",
          organizationUnitName: "Northview District",
          proof: sessionProof,
          roles: ["school_admin"]
        })
      ]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/launch-work-orders", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      launchWorkOrderQueuePreviewEnv(),
      context()
    );
    const body = await response.json() as {
      queue: {
        assignedToMe: number;
        blocked: number;
        breached: number;
        canManageAll: boolean;
        completed: number;
        dueSoon: number;
        inProgress: number;
        maxEscalationLevel: number;
        open: number;
        overdue: number;
        slaReviewRecommended: boolean;
        tenantId: string;
        total: number;
        unassigned: number;
        urgent: number;
        visibleOrganizationUnitId?: string;
        visibleOrganizationUnitName?: string;
        visibleScope: string;
        workOrders: { id: string; slaStatus?: string; tenantId: string }[];
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.queue).toMatchObject({
      assignedToMe: 2,
      blocked: 1,
      breached: 1,
      canManageAll: false,
      completed: 1,
      dueSoon: 1,
      inProgress: 1,
      maxEscalationLevel: 3,
      open: 1,
      overdue: 1,
      slaReviewRecommended: true,
      tenantId: "tenant_northview",
      total: 4,
      unassigned: 1,
      urgent: 1,
      visibleOrganizationUnitId: "district_northview",
      visibleOrganizationUnitName: "Northview District",
      visibleScope: "organization_unit"
    });
    expect(body.queue.workOrders.map((workOrder) => workOrder.id)).toEqual([
      "wo_blocked_breached",
      "wo_open_due_soon",
      "wo_assigned_outside_scope",
      "wo_completed"
    ]);
    expect(body.queue.workOrders.every((workOrder) => workOrder.tenantId === "tenant_northview"))
      .toBe(true);
    expect(body.queue.workOrders.map((workOrder) => workOrder.slaStatus)).toEqual([
      "breached",
      "due_soon",
      "on_track",
      "on_track"
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.text).toContain("user_organization_unit_external_key");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "implementation.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FROM enterprise_organization_units unit");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]?.text).toContain("FROM enterprise_tenants");
    expect(fakeClient.calls[5]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[6]?.text).toContain("record_type = 'launch_work_order'");
    expect(fakeClient.calls[6]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[7]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads incident queue through Hyperdrive with tenant RLS context and implementation permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const incidentBase = {
      description: "Incident responders are tracking a production-impacting classroom workflow.",
      impact: "Teachers may experience delayed classroom publication.",
      ownerName: "Incident Commander",
      ownerRole: "platform_ops",
      runbookSteps: [
        {
          dueAt: "2036-06-25T12:00:00.000Z",
          evidence: "PagerDuty incident and status page update linked.",
          id: "step_notify",
          ownerRole: "platform_ops",
          status: "completed",
          title: "Notify stakeholders"
        }
      ],
      tenantId: "tenant_northview",
      timeline: [
        {
          actorId: "user_admin",
          actorName: "Northview Admin",
          createdAt: "2026-06-25T09:00:00.000Z",
          id: "event_created",
          message: "Incident opened from service-health degradation.",
          type: "created"
        }
      ]
    };
    const fakeClient = fakePostgresClient({
      incidentRows: [
        {
          external_key: "incident_breached",
          payload: {
            ...incidentBase,
            category: "availability",
            createdAt: "2026-06-25T10:00:00.000Z",
            dueAt: "2026-06-25T10:30:00.000Z",
            id: "incident_breached",
            severity: "sev2",
            slaStatus: "breached",
            status: "triaging",
            title: "API degradation",
            updatedAt: "2026-06-25T10:05:00.000Z"
          },
          status: "triaging",
          title: "API degradation",
          updated_at: new Date("2026-06-25T10:05:00.000Z")
        },
        {
          external_key: "incident_due_soon",
          payload: {
            ...incidentBase,
            category: "security",
            createdAt: "2026-06-25T11:00:00.000Z",
            dueAt: "2036-06-25T12:00:00.000Z",
            id: "incident_due_soon",
            severity: "sev1",
            slaStatus: "due_soon",
            status: "open",
            title: "Suspicious sign-in escalation",
            updatedAt: "2026-06-25T11:05:00.000Z"
          },
          status: "open",
          title: "Suspicious sign-in escalation",
          updated_at: new Date("2026-06-25T11:05:00.000Z")
        },
        {
          external_key: "incident_resolved",
          payload: {
            ...incidentBase,
            category: "lms_sync",
            createdAt: "2026-06-25T09:00:00.000Z",
            dueAt: "2026-06-25T13:00:00.000Z",
            id: "incident_resolved",
            resolvedAt: "2026-06-25T09:45:00.000Z",
            severity: "sev1",
            slaStatus: "resolved",
            status: "resolved",
            title: "LMS sync delay",
            updatedAt: "2026-06-25T09:45:00.000Z"
          },
          status: "resolved",
          title: "LMS sync delay",
          updated_at: new Date("2026-06-25T09:45:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/incidents", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      incidentQueuePreviewEnv(),
      context()
    );
    const body = await response.json() as {
      queue: {
        active: number;
        breached: number;
        dueSoon: number;
        incidents: { id: string; slaStatus?: string; tenantId: string }[];
        mitigating: number;
        open: number;
        postmortemRequired: number;
        resolved: number;
        sev1: number;
        sev2: number;
        tenantId: string;
        total: number;
        triaging: number;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.queue).toMatchObject({
      active: 2,
      breached: 1,
      dueSoon: 1,
      mitigating: 0,
      open: 1,
      postmortemRequired: 0,
      resolved: 1,
      sev1: 1,
      sev2: 1,
      tenantId: "tenant_northview",
      total: 3,
      triaging: 1
    });
    expect(body.queue.incidents.map((incident) => incident.id)).toEqual([
      "incident_due_soon",
      "incident_breached",
      "incident_resolved"
    ]);
    expect(body.queue.incidents.every((incident) => incident.tenantId === "tenant_northview"))
      .toBe(true);
    expect(body.queue.incidents.map((incident) => incident.slaStatus)).toEqual([
      "due_soon",
      "breached",
      "resolved"
    ]);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "implementation.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = 'enterprise_incident'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads review task queue through Hyperdrive with tenant RLS context and approval review permission", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      reviewTaskRows: [
        {
          external_key: "task_overdue",
          payload: {
            approvalId: "approval_overdue",
            approvalRequestType: "resource",
            assignedRole: "curriculum_lead",
            createdAt: "2026-06-25T08:00:00.000Z",
            dueAt: "2026-06-25T09:00:00.000Z",
            escalationNote: "SLA is under pressure; assign a curriculum reviewer.",
            id: "task_overdue",
            notificationId: "notification_overdue",
            organizationUnitId: "org_school_northview",
            organizationUnitName: "Northview Elementary",
            priority: "urgent",
            slaHours: 48,
            status: "open",
            taskType: "resource_approval",
            tenantId: "tenant_northview",
            title: "Review overdue worksheet"
          },
          status: "open",
          title: "Review overdue worksheet",
          updated_at: new Date("2026-06-25T09:00:00.000Z")
        },
        {
          external_key: "task_in_progress",
          payload: {
            approvalId: "approval_progress",
            approvalRequestType: "template_version",
            assignedRole: "reviewer",
            assignedToName: "Curriculum Reviewer",
            assignedToUserId: "user_reviewer",
            createdAt: "2036-06-25T08:00:00.000Z",
            dueAt: "2036-06-26T08:00:00.000Z",
            id: "task_in_progress",
            priority: "high",
            slaHours: 24,
            sourceTemplateId: "template_math",
            sourceTemplateVersion: 3,
            sourceTemplateVersionId: "template_math_v3",
            status: "in_progress",
            taskType: "template_version_approval",
            tenantId: "tenant_northview",
            title: "Review template version"
          },
          status: "in_progress",
          title: "Review template version",
          updated_at: new Date("2036-06-25T08:10:00.000Z")
        },
        {
          external_key: "task_completed",
          payload: {
            approvalId: "approval_completed",
            approvalRequestType: "session_policy_exception",
            assignedRole: "owner",
            completedAt: "2026-06-25T08:30:00.000Z",
            completedById: "user_owner",
            completedByName: "Owner",
            createdAt: "2026-06-25T07:00:00.000Z",
            dueAt: "2026-06-25T11:00:00.000Z",
            id: "task_completed",
            priority: "urgent",
            slaHours: 4,
            status: "completed",
            taskType: "session_policy_exception_approval",
            tenantId: "tenant_northview",
            title: "Review session policy exception"
          },
          status: "completed",
          title: "Review session policy exception",
          updated_at: new Date("2026-06-25T08:30:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/review-tasks", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      reviewTaskQueuePreviewEnv(),
      context()
    );
    const body = await response.json() as {
      queue: {
        completed: number;
        inProgress: number;
        open: number;
        overdue: number;
        tasks: { id: string; status: string; tenantId: string }[];
        tenantId: string;
        urgent: number;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.queue).toMatchObject({
      completed: 1,
      inProgress: 1,
      open: 0,
      overdue: 1,
      tenantId: "tenant_northview",
      urgent: 1
    });
    expect(body.queue.tasks.map((task) => task.id)).toEqual([
      "task_overdue",
      "task_in_progress",
      "task_completed"
    ]);
    expect(body.queue.tasks.map((task) => task.status)).toEqual([
      "overdue",
      "in_progress",
      "completed"
    ]);
    expect(body.queue.tasks.every((task) => task.tenantId === "tenant_northview")).toBe(true);
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "approval.review"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = 'review_task'");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reads AI operations evidence through Hyperdrive with digest verification and PostgreSQL session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const passedPayload = {
      category: "ai_provider_failover",
      checks: {
        failed: [],
        passed: 4,
        total: 4
      },
      completedAt: "2026-06-25T10:00:00.000Z",
      evidence: ["AI provider failover evidence archived."],
      generatedAt: "2026-06-25T10:00:00.000Z",
      id: "ai_provider_failover_001",
      incidentUse: "Incident responders can verify bounded failover.",
      recommendations: ["Attach this PostgreSQL operational record."],
      releaseGate: "verify:enterprise-ai-eval-failover",
      severity: "info",
      sourceAction: "ai_operations_evidence_archive",
      sourceEntityId: "verify:enterprise-ai-eval-failover",
      sourceEntityType: "enterprise_readiness_report",
      sourceReport: {
        path: "work/enterprise-ai-eval-failover-report.json",
        sha256: "sha256:abc"
      },
      status: "passed",
      tenantId: "tenant_northview",
      title: "AI provider failover evidence"
    };
    const fakeClient = fakePostgresClient({
      aiOperationsEvidenceRows: [
        sealedAiOperationsEvidenceRow({
          externalKey: "ai_provider_failover_001",
          payload: passedPayload,
          recordType: "ai_provider_failover_evidence"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request(
        "https://api.digentra.example/api/enterprise/ai/operations-evidence?category=ai_provider_failover&status=passed&releaseGate=verify:enterprise-ai-eval-failover&limit=1&exportProfile=procurement",
        {
          headers: {
            "X-Digentra-Session-Token": sessionProof.token,
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      ),
      aiOperationsEvidencePreviewEnv(),
      context()
    );
    const body = await response.json() as {
      result: {
        evidence: { id: string; status: string; tenantId: string }[];
        exportBundle: {
          checklist: string[];
          filters: {
            category: string;
            exportProfile: string;
            limit: number;
            releaseGate: string;
            status: string;
          };
          includedRecordIds: string[];
          profile: string;
          summary: {
            byCategory: Record<string, number>;
            critical: number;
            failed: number;
            passed: number;
            total: number;
          };
        };
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.result.evidence.map((record) => ({
      id: record.id,
      status: record.status,
      tenantId: record.tenantId
    }))).toEqual([
      {
        id: "ai_provider_failover_001",
        status: "passed",
        tenantId: "tenant_northview"
      }
    ]);
    expect(body.result.exportBundle).toMatchObject({
      filters: {
        category: "ai_provider_failover",
        exportProfile: "procurement",
        limit: 1,
        releaseGate: "verify:enterprise-ai-eval-failover",
        status: "passed"
      },
      includedRecordIds: ["ai_provider_failover_001"],
      profile: "procurement",
      summary: {
        byCategory: {
          ai_evaluation_regression: 0,
          ai_provider_failover: 1,
          ai_provider_observability: 0
        },
        critical: 0,
        failed: 0,
        passed: 1,
        total: 1
      }
    });
    expect(body.result.exportBundle.checklist).toContain(
      "Procurement packet can cite the included passed evidence records."
    );
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = ANY($2::text[])");
    expect(fakeClient.calls[4]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[4]?.values).toEqual([
      expectedTenantUuid,
      ["ai_provider_failover_evidence"],
      "passed",
      "verify:enterprise-ai-eval-failover",
      1
    ]);
    expect(fakeClient.calls[5]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rejects service-health when the session lacks enterprise.read permission", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      permissionAllowed: false,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["student"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          Authorization: `Bearer ${sessionProof.token}`,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      serviceHealthPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_permission_denied",
      success: false
    });
    expect(response.status).toBe(403);
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.some((call) => call.text.includes("service_health_check"))).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rejects service-health when the token hash is not authoritative in PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient();
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      serviceHealthPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_invalid",
      success: false
    });
    expect(response.status).toBe(401);
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.some((call) => call.text.includes("service_health_check"))).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rejects service-health when the session proof has no issued token id", async () => {
    const sessionProof = createWorkerSessionProof();
    const { tokenId: _tokenId, ...payloadWithoutTokenId } = sessionProof.payload;
    const token = `dst1.${base64UrlJson(payloadWithoutTokenId)}.${"a".repeat(43)}`;
    const staleProof = {
      ...sessionProof,
      hash: `sha256:${createHash("sha256").update(token.trim(), "utf8").digest("hex")}`,
      payload: payloadWithoutTokenId as WorkerSessionProofFixture["payload"],
      token
    };
    const fakeClient = fakePostgresClient({
      sessionRows: [sessionAuthorityRow({ proof: staleProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Session-Token": staleProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      serviceHealthPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "enterprise_session_invalid",
      success: false
    });
    expect(response.status).toBe(401);
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.some((call) => call.text.includes("service_health_check"))).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back service-health transactions without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failServiceHealthSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/service-health", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      serviceHealthPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "service_health_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back support SLA transactions without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failSupportSlaSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/support-sla", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      supportSlaPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "support_sla_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back accessibility transactions without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAccessibilitySelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/accessibility", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      accessibilityPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "accessibility_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back analytics reads when the payload digest is not authoritative", async () => {
    const sessionProof = createWorkerSessionProof();
    const analyticsPayload = {
      activeStudents: 360,
      activeTeachers: 18,
      approvalQueueCount: 7,
      averageGenerationSeconds: 11.5,
      byResourceType: [
        { count: 90, resourceType: "worksheet" }
      ],
      pdfExportsThisMonth: 42,
      resourcesGeneratedThisMonth: 144
    };
    const fakeClient = fakePostgresClient({
      analyticsRows: [
        sealedAnalyticsRow({
          payload: analyticsPayload,
          tamperDigest: true
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/analytics", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      analyticsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "analytics_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back analytics SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAnalyticsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/analytics", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      analyticsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "analytics_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps the Worker progress analytics route disabled until the read-model flag is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/progress-analytics", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_progress_analytics_read_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before Worker progress analytics can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/progress-analytics", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      progressAnalyticsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("fails closed when Worker progress analytics tenant Hyperdrive cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/progress-analytics", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      progressAnalyticsPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("builds Worker progress analytics from PostgreSQL with DB-backed session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      progressAnalyticsAssignmentRows: [
        {
          classroom_external_key: "classroom_001",
          created_at: new Date("2026-06-22T10:00:00.000Z"),
          delivery_status: "delivered",
          due_at: new Date("2026-06-24T00:00:00.000Z"),
          external_key: "assignment_001",
          organization_unit_external_key: "school_north",
          resource_content: {
            sections: [{ body: "Explain the water cycle.", heading: "Prompt" }]
          },
          resource_created_at: new Date("2026-06-22T10:00:00.000Z"),
          resource_external_key: "resource_assignment_001",
          resource_governance: {},
          resource_grade_level: "Grade 4",
          resource_input: {
            resourceType: "worksheet",
            subject: "science",
            topic: "Water cycle"
          },
          resource_subject: "science",
          resource_title: "Water cycle worksheet",
          resource_type: "worksheet",
          settings: {
            classroomId: "classroom_001",
            deliveryReadiness: {
              blockers: [],
              recommendedActions: [],
              status: "delivered",
              warnings: []
            },
            lms: {
              status: "failed"
            },
            standardIds: ["std_sci_4_earth_01"],
            studentCompletionRate: 0.4,
            studentVisible: true
          },
          status: "assigned",
          title: "Water cycle worksheet"
        }
      ],
      progressAnalyticsClassroomRows: [
        {
          classroom_external_key: "classroom_001",
          grade_level: "Grade 4",
          name: "4A Science",
          student_count: 2,
          subject_focus: ["science"],
          teacher_external_key: "user_teacher",
          teacher_name: "Ada Teacher"
        }
      ],
      progressAnalyticsStandardRows: [
        sealedCurriculumStandardRow({
          externalKey: "std_sci_4_earth_01",
          payload: {
            code: "SCI.4.EARTH.1",
            description: "Explain earth systems and cycles.",
            gradeBand: "Grade 4",
            id: "std_sci_4_earth_01",
            subject: "science",
            tenantId: "tenant_northview"
          }
        })
      ],
      progressAnalyticsStudentRows: [
        {
          classroom_external_key: "classroom_001",
          classroom_grade_level: "Grade 4",
          grade_level: "Grade 4",
          student_external_key: "student_001",
          student_name: "Student One"
        },
        {
          classroom_external_key: "classroom_001",
          classroom_grade_level: "Grade 4",
          grade_level: "Grade 4",
          student_external_key: "student_002",
          student_name: "Student Two"
        }
      ],
      progressAnalyticsSubmissionRows: [
        {
          assignment_external_key: "assignment_001",
          assignment_settings: {
            classroomId: "classroom_001"
          },
          feedback: {
            maxScore: 4,
            rubricScores: [
              {
                maxScore: 4,
                score: 3,
                standardIds: ["std_sci_4_earth_01"]
              }
            ],
            score: 3
          },
          response: {
            responseText: "Evaporation, condensation, precipitation."
          },
          reviewed_at: new Date("2026-06-24T12:00:00.000Z"),
          reviewed_by_external_key: "user_teacher",
          reviewed_by_name: "Ada Teacher",
          status: "reviewed",
          student_external_key: "student_001",
          student_name: "Student One",
          submitted_at: new Date("2026-06-24T10:00:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T09:00:00.000Z")
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/progress-analytics", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      progressAnalyticsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      progress: {
        averageCompletionRate: number;
        classroomsAtRisk: number;
        deliveredAssignments: number;
        generatedAt: string;
        overdueAssignments: number;
        riskLevel: string;
        standardSummaries: { averageScore: number; standardId: string }[];
        studentSummaries: { riskLevel: string; studentId: string }[];
        studentsAtRisk: number;
        tenantId: string;
        visibleAssignments: number;
      };
      success: boolean;
    };
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      progress: {
        averageCompletionRate: 0.4,
        classroomsAtRisk: 1,
        deliveredAssignments: 1,
        generatedAt: "2026-06-25T09:00:00.000Z",
        overdueAssignments: 1,
        riskLevel: "high",
        standardSummaries: [
          {
            averageScore: 0.75,
            standardId: "std_sci_4_earth_01"
          }
        ],
        studentsAtRisk: 2,
        tenantId: "tenant_northview",
        visibleAssignments: 1
      },
      success: true
    });
    expect(body.progress.studentSummaries.map((student) => student.studentId)).toEqual([
      "student_002",
      "student_001"
    ]);
    expect(body.progress.studentSummaries.map((student) => student.riskLevel)).toEqual([
      "high",
      "medium"
    ]);
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "analytics.read"
    ]);
    expect(sql.some((entry) => entry.includes("FROM enterprise_classrooms classrooms"))).toBe(true);
    expect(sql.some((entry) => entry.includes("FROM enterprise_users students"))).toBe(true);
    expect(sql.some((entry) => entry.includes("FROM enterprise_assignments assignments"))).toBe(true);
    expect(sql.some((entry) => entry.includes("FROM enterprise_student_submissions submissions"))).toBe(true);
    expect(sql.some((entry) => entry.includes("record_type = 'curriculum_standard'"))).toBe(true);
    expect(sql).toContain("COMMIT");
    expect(sql).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker progress analytics SQL failures without leaking Hyperdrive secrets", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failProgressAnalyticsAssignmentsSelect: true,
      progressAnalyticsClassroomRows: [
        {
          classroom_external_key: "classroom_001",
          grade_level: "Grade 4",
          name: "4A Science",
          student_count: 1,
          subject_focus: ["science"],
          teacher_external_key: "user_teacher",
          teacher_name: "Ada Teacher"
        }
      ],
      progressAnalyticsStudentRows: [],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/progress-analytics", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      progressAnalyticsPreviewEnv(),
      context()
    );
    const body = await response.json();
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "progress_analytics_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(sql).toContain("ROLLBACK");
    expect(sql).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker progress analytics when curriculum standard digest is not authoritative", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      progressAnalyticsAssignmentRows: [],
      progressAnalyticsClassroomRows: [],
      progressAnalyticsStandardRows: [
        sealedCurriculumStandardRow({
          externalKey: "std_tampered",
          payload: {
            code: "SCI.4.BAD",
            description: "Tampered standard.",
            gradeBand: "Grade 4",
            id: "std_tampered",
            subject: "science",
            tenantId: "tenant_northview"
          },
          tamperDigest: true
        })
      ],
      progressAnalyticsStudentRows: [],
      progressAnalyticsSubmissionRows: [],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/progress-analytics", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      progressAnalyticsPreviewEnv(),
      context()
    );
    const body = await response.json();
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "progress_analytics_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(sql).toContain("ROLLBACK");
    expect(sql).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker curriculum coverage production-disabled until cutover", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/curriculum/coverage", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_curriculum_coverage_read_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before Worker curriculum coverage can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/curriculum/coverage", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      curriculumCoveragePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("fails closed when Worker curriculum coverage tenant Hyperdrive cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/curriculum/coverage", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      curriculumCoveragePreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("builds Worker curriculum coverage from PostgreSQL with DB-backed session authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      curriculumCoverageAssignmentRows: [
        {
          external_key: "assignment_001",
          settings: {
            standardIds: ["std_sci_4_earth_01", "std_sci_4_vocab_02"]
          }
        }
      ],
      curriculumCoverageStandardRows: [
        sealedCurriculumStandardRow({
          externalKey: "std_sci_4_earth_01",
          payload: {
            code: "SCI.4.EARTH.1",
            description: "Explain earth systems and cycles.",
            gradeBand: "Grade 4",
            id: "std_sci_4_earth_01",
            subject: "science",
            tenantId: "tenant_northview"
          }
        }),
        sealedCurriculumStandardRow({
          externalKey: "std_sci_4_vocab_02",
          payload: {
            code: "SCI.4.VOCAB.2",
            description: "Use academic science vocabulary.",
            gradeBand: "Grade 4",
            id: "std_sci_4_vocab_02",
            subject: "science",
            tenantId: "tenant_northview"
          }
        }),
        sealedCurriculumStandardRow({
          externalKey: "std_ela_4_write_01",
          payload: {
            code: "ELA.4.W.1",
            description: "Write explanatory responses.",
            gradeBand: "Grade 4",
            id: "std_ela_4_write_01",
            subject: "english_language_arts",
            tenantId: "tenant_northview"
          }
        })
      ],
      curriculumCoverageSubmissionRows: [
        {
          assignment_external_key: "assignment_001",
          feedback: {
            rubricScores: [
              {
                maxScore: 4,
                score: 3,
                standardIds: ["std_sci_4_earth_01"]
              }
            ]
          }
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T09:00:00.000Z")
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/curriculum/coverage", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      curriculumCoveragePreviewEnv(),
      context()
    );
    const body = await response.json() as {
      coverage: {
        assessedStandards: number;
        coverageRate: number;
        coveredStandards: number;
        gapStandards: { id: string }[];
        generatedAt: string;
        masteryRate: number;
        needsEvidenceStandards: { id: string }[];
        standards: number;
        subjectSummaries: {
          assessedStandards: number;
          coverageRate: number;
          gapCount: number;
          masteryRate: number;
          standards: number;
          subject: string;
        }[];
        tenantId: string;
      };
      success: boolean;
    };
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      coverage: {
        assessedStandards: 1,
        coverageRate: 0.67,
        coveredStandards: 2,
        gapStandards: [
          {
            id: "std_ela_4_write_01"
          }
        ],
        generatedAt: "2026-06-25T09:00:00.000Z",
        masteryRate: 0.75,
        needsEvidenceStandards: [
          {
            id: "std_sci_4_vocab_02"
          }
        ],
        standards: 3,
        subjectSummaries: [
          {
            assessedStandards: 0,
            coveredStandards: 0,
            coverageRate: 0,
            gapCount: 1,
            masteryRate: 0,
            standards: 1,
            subject: "english_language_arts"
          },
          {
            assessedStandards: 1,
            coveredStandards: 2,
            coverageRate: 1,
            gapCount: 0,
            masteryRate: 0.75,
            standards: 2,
            subject: "science"
          }
        ],
        tenantId: "tenant_northview"
      },
      success: true
    });
    expect(body.coverage.gapStandards.map((standard) => standard.id)).toEqual([
      "std_ela_4_write_01"
    ]);
    expect(body.coverage.needsEvidenceStandards.map((standard) => standard.id)).toEqual([
      "std_sci_4_vocab_02"
    ]);
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "analytics.read"
    ]);
    expect(sql.some((entry) => entry.includes("SELECT assignments.external_key, assignments.settings"))).toBe(true);
    expect(sql.some((entry) => entry.includes("FROM enterprise_student_submissions submissions"))).toBe(true);
    expect(sql.some((entry) => entry.includes("record_type = 'curriculum_standard'"))).toBe(true);
    expect(sql).toContain("COMMIT");
    expect(sql).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker curriculum coverage SQL failures without leaking Hyperdrive secrets", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failCurriculumCoverageAssignmentsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/curriculum/coverage", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      curriculumCoveragePreviewEnv(),
      context()
    );
    const body = await response.json();
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "curriculum_coverage_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(sql).toContain("ROLLBACK");
    expect(sql).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker curriculum coverage when curriculum standard digest is not authoritative", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      curriculumCoverageAssignmentRows: [],
      curriculumCoverageStandardRows: [
        sealedCurriculumStandardRow({
          externalKey: "std_tampered",
          payload: {
            code: "SCI.4.BAD",
            description: "Tampered standard.",
            gradeBand: "Grade 4",
            id: "std_tampered",
            subject: "science",
            tenantId: "tenant_northview"
          },
          tamperDigest: true
        })
      ],
      curriculumCoverageSubmissionRows: [],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/curriculum/coverage", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      curriculumCoveragePreviewEnv(),
      context()
    );
    const body = await response.json();
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "curriculum_coverage_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(sql).toContain("ROLLBACK");
    expect(sql).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker curriculum coverage when assignment standards are malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      curriculumCoverageAssignmentRows: [
        {
          external_key: "assignment_bad",
          settings: {
            standardIds: ["std_sci_4_earth_01", 42]
          }
        }
      ],
      curriculumCoverageStandardRows: [
        sealedCurriculumStandardRow({
          externalKey: "std_sci_4_earth_01",
          payload: {
            code: "SCI.4.EARTH.1",
            description: "Explain earth systems and cycles.",
            gradeBand: "Grade 4",
            id: "std_sci_4_earth_01",
            subject: "science",
            tenantId: "tenant_northview"
          }
        })
      ],
      curriculumCoverageSubmissionRows: [],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/curriculum/coverage", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      curriculumCoveragePreviewEnv(),
      context()
    );
    const body = await response.json();
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "curriculum_coverage_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(sql).toContain("ROLLBACK");
    expect(sql).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker risk register production-disabled until cutover", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/risk-register", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_risk_register_read_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before Worker risk register can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/risk-register", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      riskRegisterPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("fails closed when Worker risk register tenant Hyperdrive cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/risk-register", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      riskRegisterPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("builds Worker risk register from PostgreSQL operational, tenant, and AI safety rows", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiSafetyEvaluationRows: [
        {
          completed_at: new Date("2026-06-25T11:00:00.000Z"),
          created_at: new Date("2026-06-25T10:59:00.000Z"),
          external_key: "eval_blocked",
          id: "job_blocked",
          input: {
            sourceTopic: "Fractions"
          },
          output: {
            flags: [
              {
                code: "ai_safety.high_risk",
                message: "The generated resource requires human review before release.",
                severity: "critical"
              }
            ],
            gradeLevel: "Grade 5",
            inputFingerprint: "fingerprint_blocked",
            promptPolicyVersion: "digentra-resource-policy-2026-06",
            resourceId: "resource_blocked",
            resourceTitle: "Fractions intervention",
            resourceType: "worksheet",
            riskLevel: "high",
            sourceTopic: "Fractions",
            status: "blocked",
            subject: "Mathematics",
            teacherReviewRequired: true
          },
          prompt_hash: "fingerprint_blocked",
          provider_key: "openai",
          requester_external_key: "user_reviewer",
          requester_name: "Curriculum Reviewer",
          requested_by_user_id: "uuid_user_reviewer"
        }
      ],
      launchOperationsPolicyRows: [
        {
          settings: {
            launchOperationsPolicy: {
              dueSoonHours: 24,
              escalateOverdueHours: 12
            }
          }
        }
      ],
      riskRegisterOperationalRows: [
        sealedUsageOperationalRow({
          externalKey: "service_core_api",
          payload: {
            checkedAt: "2026-06-25T08:00:00.000Z",
            evidence: ["Primary API health check failed."],
            id: "service_core_api",
            latencyMs: 2500,
            name: "Core API",
            ownerRole: "owner",
            status: "down",
            tenantId: "tenant_northview",
            uptimePercent: 97.5
          },
          recordType: "service_health_check",
          status: "down",
          title: "Core API"
        }),
        sealedUsageOperationalRow({
          externalKey: "backup_failed",
          payload: {
            completedAt: "2026-06-25T07:00:00.000Z",
            encrypted: true,
            failureReason: "Snapshot validation failed.",
            id: "backup_failed",
            recordCount: 1200,
            retentionUntil: "2026-09-25T07:00:00.000Z",
            rpoMinutes: 60,
            scope: "tenant_state",
            startedAt: "2026-06-25T06:55:00.000Z",
            status: "failed",
            storageRegion: "nyc3",
            tenantId: "tenant_northview"
          },
          recordType: "continuity_backup",
          status: "failed",
          title: "Failed tenant backup"
        }),
        sealedUsageOperationalRow({
          externalKey: "restore_failed",
          payload: {
            action: "Rerun restore validation.",
            backupRunId: "backup_failed",
            id: "restore_failed",
            recoveredRecords: 0,
            rtoMinutes: 120,
            scheduledAt: "2026-06-25T07:30:00.000Z",
            status: "failed",
            tenantId: "tenant_northview",
            testedAt: "2026-06-25T07:35:00.000Z",
            testedByName: "Ops Lead",
            validationSummary: "Restore validation failed."
          },
          recordType: "restore_drill",
          status: "failed",
          title: "Failed restore drill"
        }),
        sealedUsageOperationalRow({
          externalKey: "support_p1",
          payload: {
            category: "technical",
            createdAt: "2026-06-24T09:00:00.000Z",
            description: "Teachers cannot access assignments.",
            firstResponseDueAt: "2026-06-24T10:00:00.000Z",
            id: "support_p1",
            priority: "p1",
            requesterName: "Northview Admin",
            requesterRole: "school_admin",
            resolutionDueAt: "2026-06-24T12:00:00.000Z",
            slaStatus: "breached",
            status: "open",
            tenantId: "tenant_northview",
            title: "Assignment access outage"
          },
          recordType: "support_case",
          status: "open",
          title: "Assignment access outage"
        }),
        sealedUsageOperationalRow({
          externalKey: "accessibility_blocked",
          payload: {
            category: "wcag_ui",
            dueAt: "2026-06-26T12:00:00.000Z",
            id: "accessibility_blocked",
            ownerRole: "school_admin",
            standard: "WCAG 2.2 AA",
            status: "blocked",
            tenantId: "tenant_northview",
            title: "Keyboard navigation blocker"
          },
          recordType: "accessibility_artifact",
          status: "blocked",
          title: "Keyboard navigation blocker"
        }),
        sealedUsageOperationalRow({
          externalKey: "legal_expired",
          payload: {
            category: "dpa",
            evidence: ["DPA acceptance archived."],
            expiresAt: "2000-01-01T00:00:00.000Z",
            id: "legal_expired",
            ownerRole: "owner",
            status: "accepted",
            tenantId: "tenant_northview",
            title: "District DPA",
            version: "2026.1"
          },
          recordType: "legal_document",
          status: "accepted",
          title: "District DPA"
        }),
        sealedUsageOperationalRow({
          externalKey: "launch_blocked",
          payload: {
            category: "unit_activation",
            createdAt: "2026-06-24T09:00:00.000Z",
            description: "Roster handoff is blocked.",
            dueAt: "2026-06-25T09:00:00.000Z",
            escalationLevel: 2,
            id: "launch_blocked",
            organizationUnitId: "school_north",
            organizationUnitName: "Northview Elementary",
            priority: "urgent",
            slaStatus: "breached",
            status: "blocked",
            tenantId: "tenant_northview",
            title: "Northview activation",
            updatedAt: "2026-06-25T08:30:00.000Z"
          },
          recordType: "launch_work_order",
          status: "blocked",
          title: "Northview activation"
        }),
        sealedUsageOperationalRow({
          externalKey: "incident_sev1",
          payload: {
            category: "availability",
            createdAt: "2026-06-25T06:00:00.000Z",
            description: "Production API is unavailable.",
            dueAt: "2026-06-25T06:30:00.000Z",
            id: "incident_sev1",
            impact: "Teachers cannot generate or assign classroom resources.",
            ownerRole: "owner",
            runbookSteps: [
              {
                dueAt: "2026-06-25T06:15:00.000Z",
                id: "step_ack",
                ownerRole: "owner",
                status: "blocked",
                title: "Acknowledge incident"
              }
            ],
            severity: "sev1",
            slaStatus: "breached",
            status: "open",
            tenantId: "tenant_northview",
            timeline: [
              {
                actorId: "user_admin",
                actorName: "Admin Lead",
                createdAt: "2026-06-25T06:00:00.000Z",
                id: "timeline_created",
                message: "Incident created.",
                type: "created"
              }
            ],
            title: "Production API outage",
            updatedAt: "2026-06-25T06:10:00.000Z"
          },
          recordType: "enterprise_incident",
          status: "open",
          title: "Production API outage"
        }),
        sealedUsageOperationalRow({
          externalKey: "policy_open",
          payload: {
            action: "resource.generate",
            actorId: "user_teacher",
            actorName: "Teacher Lead",
            createdAt: "2026-06-25T10:00:00.000Z",
            decisionId: "decision_policy_open",
            entityId: "resource_unsafe",
            entityType: "resource",
            id: "policy_open",
            reasons: ["Blocked topic requires administrator review."],
            severity: "critical",
            status: "open",
            tenantId: "tenant_northview"
          },
          recordType: "policy_violation",
          severity: "critical",
          status: "open",
          title: "Open policy violation"
        }),
        sealedUsageOperationalRow({
          externalKey: "plan_limit_blocked",
          payload: {
            createdAt: "2026-06-25T10:15:00.000Z",
            currentValue: 501,
            id: "plan_limit_blocked",
            limitValue: 500,
            message: "Student roster import exceeded the plan limit.",
            metric: "students",
            organizationUnitId: "school_north",
            organizationUnitName: "Northview Elementary",
            status: "blocked",
            tenantId: "tenant_northview"
          },
          recordType: "plan_limit_event",
          status: "blocked",
          title: "Student limit exceeded"
        }),
        sealedUsageOperationalRow({
          externalKey: "data_request_open",
          payload: {
            createdAt: "2026-06-25T09:15:00.000Z",
            id: "data_request_open",
            requesterName: "Parent Guardian",
            requestType: "export",
            status: "open",
            tenantId: "tenant_northview"
          },
          recordType: "data_subject_request",
          status: "open",
          title: "Open data request"
        }),
        sealedUsageOperationalRow({
          externalKey: "tenant_health_at_risk",
          payload: {
            generatedAt: "2026-06-25T09:30:00.000Z",
            recommendedActions: ["Assign a customer success remediation owner."],
            score: 42,
            status: "at_risk",
            tenantId: "tenant_northview"
          },
          recordType: "tenant_health",
          status: "at_risk",
          title: "Tenant health at risk"
        })
      ],
      riskRegisterTenantProfileRows: [
        {
          billing_status: "past_due",
          external_key: "tenant_northview",
          name: "Northview District",
          settings: {
            billing: {
              billingEmail: "billing@northview.example",
              renewalAt: "2026-08-01T00:00:00.000Z"
            },
            securityPolicy: {
              allowedEmailDomains: [],
              dataRetentionDays: 0
            },
            sso: {
              enforcedForStaff: false,
              enforcedForStudents: false,
              provider: "google",
              status: "configured"
            }
          }
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T12:00:00.000Z")
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/risk-register", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      riskRegisterPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      register: {
        critical: number;
        generatedAt: string;
        items: { category: string; severity: string; status: string; tenantId?: string; title: string }[];
        open: number;
        tenantId: string;
        topRisks: { category: string; severity: string }[];
        total: number;
        warning: number;
      };
      success: boolean;
    };
    const sql = fakeClient.calls.map((call) => call.text);
    const categories = new Set(body.register.items.map((item) => item.category));

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.register.tenantId).toBe("tenant_northview");
    expect(body.register.generatedAt).toBe("2026-06-25T12:00:00.000Z");
    expect(body.register.total).toBeGreaterThanOrEqual(10);
    expect(body.register.critical).toBeGreaterThanOrEqual(6);
    expect(body.register.warning).toBeGreaterThanOrEqual(2);
    expect(body.register.open).toBeGreaterThanOrEqual(6);
    expect([...categories]).toEqual(
      expect.arrayContaining([
        "accessibility",
        "ai_safety",
        "billing",
        "capacity",
        "continuity",
        "customer_health",
        "data_governance",
        "incident_response",
        "launch",
        "legal_privacy",
        "policy",
        "security",
        "service_health",
        "support_sla"
      ])
    );
    expect(body.register.topRisks.every((risk) => risk.severity === "critical")).toBe(true);
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "analytics.read"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("SELECT external_key, name, billing_status, settings");
    expect(fakeClient.calls[5]?.text).toContain("SELECT settings");
    expect(fakeClient.calls[6]?.text).toContain("record_type = ANY($2::text[])");
    expect(fakeClient.calls[6]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[6]?.values).toEqual([
      expectedTenantUuid,
      [
        "accessibility_artifact",
        "continuity_backup",
        "data_subject_request",
        "enterprise_incident",
        "launch_work_order",
        "legal_document",
        "plan_limit_event",
        "policy_violation",
        "restore_drill",
        "service_health_check",
        "support_case",
        "tenant_health"
      ]
    ]);
    expect(fakeClient.calls[7]?.text).toContain("metadata ? 'aiSafetyEvaluationId'");
    expect(sql).toContain("COMMIT");
    expect(sql).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker risk register SQL failures without leaking Hyperdrive secrets", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failRiskRegisterOperationalSelect: true,
      launchOperationsPolicyRows: [{ settings: {} }],
      riskRegisterTenantProfileRows: [
        {
          billing_status: "active",
          external_key: "tenant_northview",
          name: "Northview District",
          settings: {
            securityPolicy: {
              allowedEmailDomains: ["northview.example"],
              dataRetentionDays: 365
            },
            sso: {
              enforcedForStaff: true,
              provider: "google",
              status: "connected"
            }
          }
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/risk-register", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      riskRegisterPreviewEnv(),
      context()
    );
    const body = await response.json();
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "risk_register_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(sql).toContain("ROLLBACK");
    expect(sql).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker risk register when operational payload digest is not authoritative", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      launchOperationsPolicyRows: [{ settings: {} }],
      riskRegisterOperationalRows: [
        sealedUsageOperationalRow({
          externalKey: "tenant_health_tampered",
          payload: {
            generatedAt: "2026-06-25T09:30:00.000Z",
            recommendedActions: ["Assign a remediation owner."],
            score: 40,
            status: "at_risk",
            tenantId: "tenant_northview"
          },
          recordType: "tenant_health",
          status: "at_risk",
          tamperDigest: true,
          title: "Tampered tenant health"
        })
      ],
      riskRegisterTenantProfileRows: [
        {
          billing_status: "active",
          external_key: "tenant_northview",
          name: "Northview District",
          settings: {
            securityPolicy: {
              allowedEmailDomains: ["northview.example"],
              dataRetentionDays: 365
            },
            sso: {
              enforcedForStaff: true,
              provider: "google",
              status: "connected"
            }
          }
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/risk-register", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      riskRegisterPreviewEnv(),
      context()
    );
    const body = await response.json();
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "risk_register_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(sql).toContain("ROLLBACK");
    expect(sql).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker implementation readiness production-disabled until cutover", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/implementation-readiness", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_implementation_readiness_read_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before Worker implementation readiness can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/implementation-readiness", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      implementationReadinessPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("fails closed when Worker implementation readiness tenant Hyperdrive cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/implementation-readiness", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      implementationReadinessPreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("reads Worker implementation readiness from the PostgreSQL launch readiness singleton", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const readinessPayload = {
      blockers: 1,
      checks: [
        {
          blocking: true,
          category: "tenant_setup",
          evidence: "Import pilot roster",
          id: "required_checklist",
          message: "1 required implementation step still needs completion.",
          status: "blocked",
          title: "Required rollout checklist"
        },
        {
          blocking: false,
          category: "lms",
          id: "lms_handoff",
          message: "No LMS integration is connected yet.",
          status: "warning",
          title: "LMS handoff"
        },
        {
          blocking: true,
          category: "identity_security",
          evidence: "google - connected; 1 mapping(s)",
          id: "identity_security",
          message: "Staff SSO is connected, enforced, and claim mappings are active.",
          status: "passed",
          title: "Staff identity security"
        }
      ],
      completedRequiredSteps: 7,
      generatedAt: "2026-06-25T12:00:00.000Z",
      ready: false,
      requiredSteps: 8,
      warnings: 1
    };
    const fakeClient = fakePostgresClient({
      implementationReadinessRows: [
        sealedUsageOperationalRow({
          externalKey: "launch_readiness",
          payload: readinessPayload,
          recordType: "launch_readiness",
          title: "Launch readiness"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/implementation-readiness", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      implementationReadinessPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      readiness: {
        blockers: number;
        checks: { category: string; id: string; status: string }[];
        completedRequiredSteps: number;
        generatedAt: string;
        ready: boolean;
        requiredSteps: number;
        warnings: number;
      };
      success: boolean;
    };
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(200);
    expect(body).toEqual({
      readiness: readinessPayload,
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "implementation.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("record_type = 'launch_readiness'");
    expect(fakeClient.calls[4]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid]);
    expect(sql).toContain("COMMIT");
    expect(sql).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker implementation readiness SQL failures without leaking Hyperdrive secrets", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failImplementationReadinessSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/implementation-readiness", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      implementationReadinessPreviewEnv(),
      context()
    );
    const body = await response.json();
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "implementation_readiness_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(sql).toContain("ROLLBACK");
    expect(sql).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker implementation readiness when the singleton digest or counters are invalid", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      implementationReadinessRows: [
        sealedUsageOperationalRow({
          externalKey: "launch_readiness",
          payload: {
            blockers: 0,
            checks: [
              {
                blocking: true,
                category: "tenant_setup",
                id: "required_checklist",
                message: "This counter lies about an active blocker.",
                status: "blocked",
                title: "Required rollout checklist"
              }
            ],
            completedRequiredSteps: 8,
            generatedAt: "2026-06-25T12:00:00.000Z",
            ready: true,
            requiredSteps: 8,
            warnings: 0
          },
          recordType: "launch_readiness",
          tamperDigest: true,
          title: "Launch readiness"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/implementation-readiness", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      implementationReadinessPreviewEnv(),
      context()
    );
    const body = await response.json();
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "implementation_readiness_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(sql).toContain("ROLLBACK");
    expect(sql).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker launch evidence production-disabled until cutover", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/implementation/launch-evidence", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_launch_evidence_read_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before Worker launch evidence can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/implementation/launch-evidence", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      launchEvidencePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("fails closed when Worker launch evidence tenant Hyperdrive cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/implementation/launch-evidence", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      launchEvidencePreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("reads Worker launch evidence from PostgreSQL readiness, audit, risk, and export evidence", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const readinessPayload = {
      blockers: 0,
      checks: [
        {
          blocking: true,
          category: "tenant_setup",
          evidence: "All required steps complete",
          id: "required_checklist",
          message: "Required implementation steps are complete.",
          status: "passed",
          title: "Required rollout checklist"
        }
      ],
      completedRequiredSteps: 8,
      generatedAt: "2026-06-25T12:00:00.000Z",
      ready: true,
      requiredSteps: 8,
      warnings: 0
    };
    const activationAudit = await sealedAuditRow({
      action: "tenant.launch.activated",
      createdAt: "2026-06-25T12:10:00.000Z",
      entityId: "tenant_northview",
      entityType: "tenant",
      externalKey: "audit_launch_activated",
      metadata: {
        warningsAcknowledged: true
      },
      previousHash: "GENESIS"
    });
    const signOffAudit = await sealedAuditRow({
      action: "tenant.launch.signed_off",
      actorExternalKey: "user_admin",
      actorName: "Ada Admin",
      createdAt: "2026-06-25T12:20:00.000Z",
      entityId: "tenant_northview",
      entityType: "tenant",
      externalKey: "audit_launch_signed_off",
      metadata: {
        criticalRisksAcknowledged: true,
        note: "Approved for launch.",
        warningsAcknowledged: true
      },
      previousHash: String(activationAudit.hash)
    });
    const reportExportPayload = {
      completedAt: "2026-06-25T12:30:00.000Z",
      createdAt: "2026-06-25T12:25:00.000Z",
      id: "report_launch_evidence",
      reportType: "launch_evidence",
      status: "completed",
      tenantId: "tenant_northview"
    };
    const fakeClient = fakePostgresClient({
      auditLogRows: [signOffAudit, activationAudit],
      implementationReadinessRows: [
        sealedUsageOperationalRow({
          externalKey: "launch_readiness",
          payload: readinessPayload,
          recordType: "launch_readiness",
          title: "Launch readiness"
        })
      ],
      launchEvidenceOperationalRows: [
        sealedUsageOperationalRow({
          externalKey: "report_launch_evidence",
          payload: reportExportPayload,
          recordType: "report_export",
          status: "completed",
          title: "Launch evidence export"
        })
      ],
      launchEvidenceTenantProfileRows: [
        {
          billing_status: "active",
          external_key: "tenant_northview",
          name: "Northview District",
          settings: {
            securityPolicy: {
              allowedEmailDomains: ["northview.example"],
              dataRetentionDays: 365
            },
            sso: {
              enforcedForStaff: true,
              enforcedForStudents: true,
              provider: "google",
              status: "connected"
            }
          },
          status: "active"
        }
      ],
      launchOperationsPolicyRows: [
        {
          settings: {
            launchOperationsPolicy: {
              dueSoonHours: 24,
              escalateOverdueHours: 48
            }
          }
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T12:40:00.000Z")
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/implementation/launch-evidence", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      launchEvidencePreviewEnv(),
      context()
    );
    const body = await response.json() as {
      packet: {
        activationStatus: string;
        auditIntegrity: { valid: boolean };
        exportSummary: { latestExportAt?: string; reportExports: number };
        launchReadiness: typeof readinessPayload;
        launchStatus: string;
        ownerSignOff: { signedOffByName?: string; status: string };
        tenantId: string;
      };
      success: boolean;
    };
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.packet).toMatchObject({
      activationStatus: "active",
      auditIntegrity: {
        valid: true
      },
      exportSummary: {
        latestExportAt: "2026-06-25T12:30:00.000Z",
        reportExports: 1
      },
      launchReadiness: readinessPayload,
      launchStatus: "signed_off",
      ownerSignOff: {
        signedOffByName: "Ada Admin",
        status: "signed_off"
      },
      tenantId: "tenant_northview"
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "implementation.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("SELECT external_key, name, status, billing_status, settings");
    expect(fakeClient.calls[5]?.text).toContain("SELECT settings");
    expect(fakeClient.calls[6]?.text).toContain("record_type = 'launch_readiness'");
    expect(fakeClient.calls[6]?.text).toContain("payload_sha256");
    expect(fakeClient.calls[7]?.text).toContain("record_type = ANY($2::text[])");
    expect(fakeClient.calls[7]?.values).toEqual([
      expectedTenantUuid,
      expect.arrayContaining(["report_export", "tenant_health"])
    ]);
    expect(fakeClient.calls[8]?.text).toContain("record_type = 'launch_work_order'");
    expect(fakeClient.calls[9]?.text).toContain("FROM enterprise_audit_log audit");
    expect(fakeClient.calls[10]?.text).toContain("FROM enterprise_ai_generation_jobs");
    expect(sql).toContain("COMMIT");
    expect(sql).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker launch evidence SQL failures without leaking Hyperdrive secrets", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failLaunchEvidenceOperationalSelect: true,
      launchEvidenceTenantProfileRows: [
        {
          billing_status: "active",
          external_key: "tenant_northview",
          name: "Northview District",
          settings: {
            securityPolicy: {
              allowedEmailDomains: ["northview.example"],
              dataRetentionDays: 365
            },
            sso: {
              enforcedForStaff: true,
              provider: "google",
              status: "connected"
            }
          },
          status: "active"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/implementation/launch-evidence", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      launchEvidencePreviewEnv(),
      context()
    );
    const body = await response.json();
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "launch_evidence_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(sql).toContain("ROLLBACK");
    expect(sql).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker district launch console production-disabled until cutover", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/district-launch-console", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_district_launch_console_read_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before Worker district launch console can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/district-launch-console", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      districtLaunchConsolePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("fails closed when Worker district launch console tenant Hyperdrive cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/district-launch-console", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      districtLaunchConsolePreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("reads Worker district launch console from PostgreSQL organization, usage, classroom, and assignment evidence", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const readinessPayload = {
      blockers: 0,
      checks: [
        {
          blocking: true,
          category: "tenant_setup",
          evidence: "All required steps complete",
          id: "required_checklist",
          message: "Required implementation steps are complete.",
          status: "passed",
          title: "Required rollout checklist"
        }
      ],
      completedRequiredSteps: 8,
      generatedAt: "2026-06-25T12:00:00.000Z",
      ready: true,
      requiredSteps: 8,
      warnings: 0
    };
    const planUsagePayload = {
      activeTeacherSeats: 3,
      billingStatus: "active",
      invitedTeacherSeats: 0,
      organizationUsage: [
        {
          organizationUnitId: "unit_district",
          organizationUnitName: "Northview District",
          studentLimit: 1000,
          studentsUsed: 300,
          teacherSeatLimit: 80,
          teacherSeatsUsed: 10
        },
        {
          organizationUnitId: "unit_school",
          organizationUnitName: "Northview High",
          studentLimit: 400,
          studentsUsed: 120,
          teacherSeatLimit: 30,
          teacherSeatsUsed: 3
        }
      ],
      plan: "district",
      studentLimit: 1000,
      studentsUsed: 300,
      teacherSeatLimit: 80,
      teacherSeatsUsed: 10,
      tenantId: "tenant_northview",
      updatedAt: "2026-06-25T12:00:00.000Z"
    };
    const fakeClient = fakePostgresClient({
      districtLaunchClassroomRows: [
        {
          external_key: "classroom_algebra",
          organization_unit_external_key: "unit_school",
          status: "active"
        }
      ],
      districtLaunchOrganizationUnitRows: [
        {
          external_key: "unit_district",
          name: "Northview District",
          parent_external_key: null,
          settings: {
            studentLimit: 1000,
            teacherSeatLimit: 80
          },
          status: "active",
          type: "district"
        },
        {
          external_key: "unit_school",
          name: "Northview High",
          parent_external_key: "unit_district",
          settings: {
            studentLimit: 400,
            teacherSeatLimit: 30
          },
          status: "active",
          type: "school"
        }
      ],
      implementationReadinessRows: [
        sealedUsageOperationalRow({
          externalKey: "launch_readiness",
          payload: readinessPayload,
          recordType: "launch_readiness",
          title: "Launch readiness"
        })
      ],
      launchEvidenceTenantProfileRows: [
        {
          billing_status: "active",
          external_key: "tenant_northview",
          name: "Northview District",
          settings: {
            securityPolicy: {
              allowedEmailDomains: ["northview.example"],
              dataRetentionDays: 365
            },
            sso: {
              enforcedForStaff: true,
              provider: "google",
              status: "connected"
            }
          },
          status: "active"
        }
      ],
      progressAnalyticsAssignmentRows: [
        {
          classroom_external_key: "classroom_algebra",
          created_at: new Date("2026-06-25T09:00:00.000Z"),
          delivery_status: "delivered",
          due_at: new Date("2026-07-01T09:00:00.000Z"),
          external_key: "assignment_launch",
          organization_unit_external_key: "unit_school",
          resource_content: null,
          resource_created_at: null,
          resource_external_key: null,
          resource_governance: null,
          resource_grade_level: null,
          resource_input: null,
          resource_subject: null,
          resource_title: null,
          resource_type: null,
          settings: {
            classroomId: "classroom_algebra",
            deliveryReadiness: {
              blockers: [],
              ready: true
            },
            studentCompletionRate: 0.75,
            studentVisible: true
          },
          status: "assigned",
          title: "Launch assignment"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })],
      usageReportPlanUsageRows: [
        sealedUsageOperationalRow({
          externalKey: "plan_usage_snapshot",
          payload: planUsagePayload,
          recordType: "plan_usage_snapshot",
          title: "Plan usage"
        })
      ]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T12:40:00.000Z")
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/district-launch-console", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      districtLaunchConsolePreviewEnv(),
      context()
    );
    const body = await response.json() as {
      console: {
        activeSchools: number;
        overallStatus: string;
        schoolUnits: number;
        tenantId: string;
        totalUnits: number;
        unitSummaries: {
          activeAssignments: number;
          deliveredAssignments: number;
          launchStatus: string;
          organizationUnitId: string;
          studentsUsed: number;
          teacherSeatsUsed: number;
        }[];
      };
      success: boolean;
    };
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(200);
    expect(body).toEqual({
      console: expect.objectContaining({
        activeSchools: 1,
        overallStatus: "launched",
        schoolUnits: 1,
        tenantId: "tenant_northview",
        totalUnits: 2,
        unitSummaries: expect.arrayContaining([
          expect.objectContaining({
            activeAssignments: 1,
            deliveredAssignments: 1,
            launchStatus: "launched",
            organizationUnitId: "unit_school",
            studentsUsed: 120,
            teacherSeatsUsed: 3
          })
        ])
      }),
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "implementation.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("SELECT external_key, name, status, billing_status, settings");
    expect(fakeClient.calls[5]?.text).toContain("record_type = 'launch_readiness'");
    expect(fakeClient.calls[6]?.text).toContain("record_type = 'plan_usage_snapshot'");
    expect(fakeClient.calls[7]?.text).toContain("unit.settings");
    expect(fakeClient.calls[8]?.text).toContain("FROM enterprise_classrooms classrooms");
    expect(fakeClient.calls[9]?.text).toContain("FROM enterprise_assignments assignments");
    expect(fakeClient.calls[10]?.text).toContain("record_type = 'review_task'");
    expect(fakeClient.calls[11]?.text).toContain("FROM enterprise_ai_generation_jobs");
    expect(sql).toContain("COMMIT");
    expect(sql).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker district launch console SQL failures without leaking Hyperdrive secrets", async () => {
    const sessionProof = createWorkerSessionProof();
    const readinessPayload = {
      blockers: 0,
      checks: [
        {
          blocking: true,
          category: "tenant_setup",
          id: "required_checklist",
          message: "Required implementation steps are complete.",
          status: "passed",
          title: "Required rollout checklist"
        }
      ],
      completedRequiredSteps: 8,
      generatedAt: "2026-06-25T12:00:00.000Z",
      ready: true,
      requiredSteps: 8,
      warnings: 0
    };
    const fakeClient = fakePostgresClient({
      failDistrictLaunchOrganizationUnitsSelect: true,
      implementationReadinessRows: [
        sealedUsageOperationalRow({
          externalKey: "launch_readiness",
          payload: readinessPayload,
          recordType: "launch_readiness",
          title: "Launch readiness"
        })
      ],
      launchEvidenceTenantProfileRows: [
        {
          billing_status: "active",
          external_key: "tenant_northview",
          name: "Northview District",
          settings: {
            securityPolicy: {
              allowedEmailDomains: ["northview.example"],
              dataRetentionDays: 365
            },
            sso: {
              enforcedForStaff: true,
              provider: "google",
              status: "connected"
            }
          },
          status: "active"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })],
      usageReportPlanUsageRows: [
        sealedUsageOperationalRow({
          externalKey: "plan_usage_snapshot",
          payload: {
            activeTeacherSeats: 1,
            billingStatus: "active",
            invitedTeacherSeats: 0,
            organizationUsage: [],
            plan: "district",
            studentLimit: 100,
            studentsUsed: 10,
            teacherSeatLimit: 10,
            teacherSeatsUsed: 1,
            tenantId: "tenant_northview",
            updatedAt: "2026-06-25T12:00:00.000Z"
          },
          recordType: "plan_usage_snapshot",
          title: "Plan usage"
        })
      ]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/district-launch-console", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      districtLaunchConsolePreviewEnv(),
      context()
    );
    const body = await response.json();
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "district_launch_console_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(sql).toContain("ROLLBACK");
    expect(sql).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker renewal evidence production-disabled until cutover", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/reports/renewal-evidence", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_renewal_evidence_read_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires a session proof before Worker renewal evidence can hit PostgreSQL", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/reports/renewal-evidence", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      renewalEvidencePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("fails closed when Worker renewal evidence tenant Hyperdrive cache is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/reports/renewal-evidence", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      renewalEvidencePreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("reads Worker renewal evidence from PostgreSQL usage, risk, audit, and customer-success evidence", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const periodStart = "2026-06-01T00:00:00.000Z";
    const periodEnd = "2026-06-25T00:00:00.000Z";
    const periodValues = [expectedTenantUuid, periodStart, periodEnd];
    const sessionProof = createWorkerSessionProof();
    const analyticsPayload = {
      activeStudents: 360,
      activeTeachers: 18,
      approvalQueueCount: 7,
      averageGenerationSeconds: 11.5,
      byResourceType: [
        { count: 90, resourceType: "worksheet" },
        { count: 54, resourceType: "quiz" }
      ],
      pdfExportsThisMonth: 42,
      resourcesGeneratedThisMonth: 144
    };
    const planUsagePayload = {
      activeTeacherSeats: 18,
      billingStatus: "active",
      invitedTeacherSeats: 2,
      organizationUsage: [
        {
          organizationUnitId: "org_northview_high",
          organizationUnitName: "Northview High",
          studentLimit: 1000,
          studentsUsed: 240,
          teacherSeatLimit: 40,
          teacherSeatsUsed: 12
        }
      ],
      plan: "district",
      studentLimit: 2500,
      studentsUsed: 360,
      teacherSeatLimit: 120,
      teacherSeatsUsed: 20,
      tenantId: "tenant_northview",
      updatedAt: "2026-06-25T09:00:00.000Z"
    };
    const readinessPayload = {
      blockers: 0,
      checks: [
        {
          blocking: true,
          category: "tenant_setup",
          evidence: "All required steps complete",
          id: "required_checklist",
          message: "Required implementation steps are complete.",
          status: "passed",
          title: "Required rollout checklist"
        }
      ],
      completedRequiredSteps: 8,
      generatedAt: "2026-06-25T12:00:00.000Z",
      ready: true,
      requiredSteps: 8,
      warnings: 0
    };
    const customerSuccessPayload = {
      goals: ["Renewal evidence ready"],
      lifecycleStage: "renewal",
      milestones: [
        {
          completedAt: "2026-06-24T12:00:00.000Z",
          dueAt: "2026-06-30T00:00:00.000Z",
          id: "success_renewal_packet",
          ownerRole: "school_admin",
          status: "completed",
          title: "Prepare renewal evidence packet",
          updatedAt: "2026-06-24T12:00:00.000Z"
        },
        {
          completedAt: "2026-06-24T13:00:00.000Z",
          dueAt: "2026-06-30T00:00:00.000Z",
          id: "success_access_review",
          ownerRole: "owner",
          status: "completed",
          title: "Complete access review",
          updatedAt: "2026-06-24T13:00:00.000Z"
        }
      ],
      ownerName: "Customer Success",
      tenantId: "tenant_northview",
      updatedAt: "2026-06-24T13:00:00.000Z"
    };
    const auditRow = sealedAuditRow({
      action: "report.export.completed",
      createdAt: "2026-06-24T12:00:00.000Z",
      entityId: "report_renewal_evidence",
      entityType: "report_export",
      externalKey: "audit_renewal_export",
      previousHash: "GENESIS"
    });
    const fakeClient = fakePostgresClient({
      analyticsRows: [
        sealedAnalyticsRow({
          payload: analyticsPayload
        })
      ],
      implementationReadinessRows: [
        sealedUsageOperationalRow({
          externalKey: "launch_readiness",
          payload: readinessPayload,
          recordType: "launch_readiness",
          title: "Launch readiness"
        })
      ],
      renewalEvidenceCustomerSuccessPlanRows: [
        sealedUsageOperationalRow({
          externalKey: "customer_success_plan",
          payload: customerSuccessPayload,
          recordType: "customer_success_plan",
          title: "Customer success plan"
        })
      ],
      renewalEvidenceOperationalRows: [],
      riskRegisterTenantProfileRows: [
        {
          billing_status: "active",
          external_key: "tenant_northview",
          name: "Northview District",
          settings: {
            billing: {
              billingEmail: "billing@northview.example",
              renewalAt: "2026-08-01T00:00:00.000Z"
            },
            securityPolicy: {
              allowedEmailDomains: ["northview.example"],
              dataRetentionDays: 365
            },
            sso: {
              enforcedForStaff: true,
              provider: "google",
              status: "connected"
            }
          }
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })],
      usageReportAuditActionActivityRows: [{ count: 1, label: "report.export.completed" }],
      usageReportAuditCountRows: [{ audit_events: 1 }],
      usageReportAuditRoleActivityRows: [{ count: 1, label: "owner" }],
      usageReportBlockedPlanEventsCountRows: [{ blocked_plan_events: 0 }],
      usageReportPlanUsageRows: [
        sealedUsageOperationalRow({
          externalKey: "plan_usage_snapshot",
          payload: planUsagePayload,
          recordType: "plan_usage_snapshot"
        })
      ],
      usageReportPolicyViolationCountRows: [{ open_policy_violations: 0 }],
      usageReportRecentAuditRows: [auditRow],
      auditLogRows: [auditRow]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T12:00:00.000Z")
    });
    const response = await worker.fetch(
      new Request(
        `https://api.digentra.example/api/enterprise/reports/renewal-evidence?periodStart=${encodeURIComponent(periodStart)}&periodEnd=${encodeURIComponent(periodEnd)}`,
        {
          headers: {
            "X-Digentra-Session-Token": sessionProof.token,
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      ),
      renewalEvidencePreviewEnv(),
      context()
    );
    const body = await response.json() as {
      packet: {
        auditIntegrity: { valid: boolean };
        customerSuccessPlan: { milestones: { id: string; status: string }[] };
        daysToRenewal: number;
        periodEnd: string;
        periodStart: string;
        readinessStatus: string;
        renewalAt: string;
        tenantHealth: { status: string };
        tenantId: string;
        usageSummary: { resourcesGenerated: number };
      };
      success: boolean;
    };
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(200);
    expect(body).toEqual({
      packet: expect.objectContaining({
        auditIntegrity: {
          checkedAt: expect.any(String),
          latestHash: auditRow.hash,
          sealedEntries: 1,
          totalEntries: 1,
          valid: true
        },
        customerSuccessPlan: expect.objectContaining({
          milestones: expect.arrayContaining([
            expect.objectContaining({
              id: "success_renewal_packet",
              status: "completed"
            })
          ])
        }),
        daysToRenewal: 37,
        periodEnd,
        periodStart,
        readinessStatus: "blocked",
        renewalAt: "2026-08-01T00:00:00.000Z",
        tenantHealth: expect.objectContaining({
          status: "critical"
        }),
        tenantId: "tenant_northview",
        usageSummary: expect.objectContaining({
          resourcesGenerated: 144
        })
      }),
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "reports.export"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("SELECT external_key, name, billing_status, settings");
    expect(fakeClient.calls[8]?.text).toContain("record_type = 'plan_usage_snapshot'");
    expect(fakeClient.calls[9]?.values).toEqual(periodValues);
    expect(fakeClient.calls[17]?.text).toContain("record_type = ANY($2::text[])");
    expect(fakeClient.calls[17]?.values).toEqual([
      expectedTenantUuid,
      expect.arrayContaining(["customer_success_plan", "report_export", "tenant_health"])
    ]);
    expect(fakeClient.calls[19]?.text).toContain("record_type = 'customer_success_plan'");
    expect(fakeClient.calls[20]?.text).toContain("FROM enterprise_audit_log audit");
    expect(sql).toContain("COMMIT");
    expect(sql).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker renewal evidence SQL failures without leaking Hyperdrive secrets", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failRenewalEvidenceOperationalSelect: true,
      implementationReadinessRows: [
        sealedUsageOperationalRow({
          externalKey: "launch_readiness",
          payload: {
            blockers: 0,
            checks: [],
            completedRequiredSteps: 1,
            generatedAt: "2026-06-25T12:00:00.000Z",
            ready: true,
            requiredSteps: 1,
            warnings: 0
          },
          recordType: "launch_readiness",
          title: "Launch readiness"
        })
      ],
      riskRegisterTenantProfileRows: [
        {
          billing_status: "active",
          external_key: "tenant_northview",
          name: "Northview District",
          settings: {
            billing: {
              billingEmail: "billing@northview.example",
              renewalAt: "2026-08-01T00:00:00.000Z"
            },
            securityPolicy: {
              allowedEmailDomains: ["northview.example"],
              dataRetentionDays: 365
            },
            sso: {
              enforcedForStaff: true,
              provider: "google",
              status: "connected"
            }
          }
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/reports/renewal-evidence", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      renewalEvidencePreviewEnv(),
      context()
    );
    const body = await response.json();
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "renewal_evidence_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(sql).toContain("ROLLBACK");
    expect(sql).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rejects invalid generated resource limits before opening PostgreSQL", async () => {
    const sessionProof = createWorkerSessionProof();
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/resources/generated?limit=1000", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      generatedResourcesPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "invalid_query_parameter",
      success: false
    });
    expect(response.status).toBe(400);
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rolls back generated resource cross-tenant rows without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      resourceRows: [
        generatedResourceRow({
          tenantExternalKey: "tenant_other"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/resources/generated", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      generatedResourcesPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "generated_resources_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back generated resource SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failGeneratedResourcesSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/resources/generated", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      generatedResourcesPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "generated_resources_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back usage report digest failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      analyticsRows: [
        sealedAnalyticsRow({
          payload: {
            activeStudents: 360,
            activeTeachers: 18,
            approvalQueueCount: 7,
            averageGenerationSeconds: 11.5,
            byResourceType: [{ count: 90, resourceType: "worksheet" }],
            pdfExportsThisMonth: 42,
            resourcesGeneratedThisMonth: 144
          }
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })],
      usageReportPlanUsageRows: [
        sealedUsageOperationalRow({
          externalKey: "plan_usage_snapshot",
          payload: {
            activeTeacherSeats: 18,
            billingStatus: "active",
            invitedTeacherSeats: 2,
            organizationUsage: [],
            plan: "district",
            studentLimit: 2500,
            studentsUsed: 360,
            teacherSeatLimit: 120,
            teacherSeatsUsed: 20,
            tenantId: "tenant_northview",
            updatedAt: "2026-06-25T09:00:00.000Z"
          },
          recordType: "plan_usage_snapshot",
          tamperDigest: true
        })
      ]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/reports/usage", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      usageReportPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "usage_report_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back usage report SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      analyticsRows: [
        sealedAnalyticsRow({
          payload: {
            activeStudents: 360,
            activeTeachers: 18,
            approvalQueueCount: 7,
            averageGenerationSeconds: 11.5,
            byResourceType: [{ count: 90, resourceType: "worksheet" }],
            pdfExportsThisMonth: 42,
            resourcesGeneratedThisMonth: 144
          }
        })
      ],
      failUsageReportPlanLimitSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })],
      usageReportPlanUsageRows: [
        sealedUsageOperationalRow({
          externalKey: "plan_usage_snapshot",
          payload: {
            activeTeacherSeats: 18,
            billingStatus: "active",
            invitedTeacherSeats: 2,
            organizationUsage: [],
            plan: "district",
            studentLimit: 2500,
            studentsUsed: 360,
            teacherSeatLimit: 120,
            teacherSeatsUsed: 20,
            tenantId: "tenant_northview",
            updatedAt: "2026-06-25T09:00:00.000Z"
          },
          recordType: "plan_usage_snapshot"
        })
      ]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/reports/usage", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      usageReportPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "usage_report_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI budget reads when approved model cost policy is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiBudgetCostPolicyRows: [
        {
          cost_policy: {
            tenantMonthlyBudgetCents: "not-a-number"
          }
        }
      ],
      aiBudgetUsageRows: [
        {
          reserved_cents: "100",
          used_cents: "200"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/budget", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiBudgetPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_budget_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI budget SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiBudgetUsageSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/budget", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiBudgetPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_budget_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI model configs when PostgreSQL row authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiModelConfigRows: [
        {
          capabilities: {},
          cost_policy: {},
          created_at: "2026-06-25T08:00:00.000Z",
          display_name: "Malformed tenant model",
          id: "model_config_malformed",
          modality: "text",
          model_id: "gemini-3.5-flash",
          provider_key: "google",
          safety_policy: {},
          status: "approved",
          tenant_external_key: "tenant_other",
          updated_at: "2026-06-25T09:00:00.000Z"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/model-configs", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiModelConfigsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_model_configs_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI model config SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiModelConfigsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/model-configs", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiModelConfigsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_model_configs_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker AI model config writes disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/model-configs", {
        body: JSON.stringify({
          displayName: "Gemini Classroom Text",
          modality: "text",
          modelId: "gemini-3.5-flash",
          providerKey: "google"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PUT"
      }),
      env,
      context()
    );
    const body = await response.json() as { error: string; success: boolean };

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_model_configs_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects secret-shaped Worker AI model config policy payloads before PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/model-configs", {
        body: JSON.stringify({
          capabilities: {
            nested: {
              apiKey: "sk-raw-secret-must-not-pass"
            }
          },
          displayName: "Gemini Classroom Text",
          modality: "text",
          modelId: "gemini-3.5-flash",
          providerKey: "google"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PUT"
      }),
      aiModelConfigsWritePreviewEnv(),
      context()
    );
    const body = await response.json() as { error: string; success: boolean };

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("upserts Worker AI model configs through Hyperdrive with security authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiModelConfigWriteReadbackRows: [
        aiModelConfigRow({
          capabilities: {
            classroom: true
          },
          costPolicy: {
            estimatedCostCents: 3
          },
          safetyPolicy: {
            minSafetyLevel: "standard"
          },
          status: "approved"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({ createPostgresClient });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/model-configs", {
        body: JSON.stringify({
          capabilities: {
            classroom: true
          },
          costPolicy: {
            estimatedCostCents: 3
          },
          displayName: "Gemini Classroom Text",
          modality: "text",
          modelId: "gemini-3.5-flash",
          providerKey: "google",
          safetyPolicy: {
            minSafetyLevel: "standard"
          },
          status: "approved"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PUT"
      }),
      aiModelConfigsWritePreviewEnv(),
      context()
    );
    const body = await response.json() as {
      modelConfig: Record<string, unknown>;
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body).toEqual({
      modelConfig: {
        capabilities: {
          classroom: true
        },
        costPolicy: {
          estimatedCostCents: 3
        },
        createdAt: "2026-06-25T08:00:00.000Z",
        displayName: "Gemini Classroom Text",
        id: "model_config_gemini_text_001",
        modality: "text",
        modelId: "gemini-3.5-flash",
        providerKey: "google",
        safetyPolicy: {
          minSafetyLevel: "standard"
        },
        status: "approved",
        tenantId: "tenant_northview",
        updatedAt: "2026-06-25T09:00:00.000Z"
      },
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("INSERT INTO enterprise_ai_providers");
    expect(fakeClient.calls[4]?.values).toEqual([
      "google",
      "Google Generative AI",
      "https://generativelanguage.googleapis.com",
      {
        secretEnv: "GOOGLE_GENERATIVE_AI_API_KEY"
      }
    ]);
    expect(fakeClient.calls[5]?.text).toContain("INSERT INTO enterprise_ai_model_configs");
    expect(fakeClient.calls[5]?.values).toEqual([
      expectedTenantUuid,
      "google",
      "gemini-3.5-flash",
      "Gemini Classroom Text",
      "text",
      "approved",
      {
        classroom: true
      },
      {
        minSafetyLevel: "standard"
      },
      {
        estimatedCostCents: 3
      }
    ]);
    expect(fakeClient.calls[6]?.text).toContain("FROM enterprise_ai_model_configs configs");
    expect(fakeClient.calls[6]?.values).toEqual([
      expectedTenantUuid,
      "google",
      "gemini-3.5-flash",
      "text"
    ]);
    expect(fakeClient.calls[7]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker AI model config write failures without leaking the Hyperdrive connection string", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiModelConfigWrite: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/model-configs", {
        body: JSON.stringify({
          displayName: "Gemini Classroom Text",
          modality: "text",
          modelId: "gemini-3.5-flash",
          providerKey: "google"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "PUT"
      }),
      aiModelConfigsWritePreviewEnv(),
      context()
    );
    const body = await response.json() as Record<string, unknown>;

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_model_configs_write_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps Worker AI model config policy rollbacks disabled by default in production config", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/model-configs/model_config_gemini_text_001/rollback", {
        body: JSON.stringify({
          rollbackReason: "Cost anomaly rollback.",
          status: "sandbox"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      env,
      context()
    );
    const body = await response.json() as { error: string; success: boolean };

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_ai_model_config_policy_rollback_write_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects secret-shaped Worker AI model config rollback policy payloads before PostgreSQL", async () => {
    const createPostgresClient = vi.fn();
    const worker = createApiWorkerApp({
      createPostgresClient: createPostgresClient as never
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/model-configs/model_config_gemini_text_001/rollback", {
        body: JSON.stringify({
          capabilities: {
            nested: {
              apiKey: "sk-prod-raw-secret"
            }
          },
          rollbackReason: "Cost anomaly rollback.",
          safetyPolicy: {
            evidence: {
              base64Content: "raw-policy-screenshot"
            }
          },
          status: "sandbox"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": createWorkerSessionProof().token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiModelConfigPolicyRollbackPreviewEnv(),
      context()
    );
    const body = await response.json() as { error: string; success: boolean };

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_request_body",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rolls back Worker AI model config policies through Hyperdrive with security authority", async () => {
    const expectedTenantUuid = legacyIdToUuid("enterprise_tenant", "tenant_northview");
    const sessionProof = createWorkerSessionProof();
    const rollbackAt = new Date("2026-06-25T12:00:00.000Z");
    const modelConfigId = "model_config_gemini_text_001";
    const currentRow = aiModelConfigRow({
      capabilities: {
        classroom: true,
        maxPromptTokens: 8000
      },
      costPolicy: {
        estimatedCostCents: 5,
        monthlyBudgetCents: 100000
      },
      safetyPolicy: {
        minSafetyLevel: "standard"
      },
      status: "approved"
    });
    const readbackRow = aiModelConfigRow({
      capabilities: {
        classroom: true,
        modelPolicyRollback: {
          previousStatus: "approved",
          rollbackReason: "Cost anomaly rollback."
        }
      },
      costPolicy: {
        estimatedCostCents: 100,
        modelPolicyRollback: {
          previousStatus: "approved",
          rollbackReason: "Cost anomaly rollback."
        }
      },
      safetyPolicy: {
        modelPolicyRollback: {
          previousStatus: "approved",
          rollbackReason: "Cost anomaly rollback."
        },
        minSafetyLevel: "standard"
      },
      status: "sandbox"
    });
    const fakeClient = fakePostgresClient({
      aiModelConfigPolicyRollbackCurrentRows: [currentRow],
      aiModelConfigPolicyRollbackReadbackRows: [readbackRow],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const createPostgresClient = vi.fn(() => fakeClient.client);
    const worker = createApiWorkerApp({
      createPostgresClient,
      now: () => rollbackAt
    });
    const response = await worker.fetch(
      new Request(`https://api.digentra.example/api/enterprise/ai/model-configs/${modelConfigId}/rollback`, {
        body: JSON.stringify({
          costPolicy: {
            estimatedCostCents: 100
          },
          rollbackReason: "Cost anomaly rollback.",
          rollbackTicket: "AI-123",
          status: "sandbox"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiModelConfigPolicyRollbackPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      result: Record<string, unknown>;
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(body.success).toBe(true);
    expect(body.result).toEqual({
      modelConfig: expect.objectContaining({
        costPolicy: expect.objectContaining({
          estimatedCostCents: 100,
          modelPolicyRollback: expect.objectContaining({
            rollbackReason: "Cost anomaly rollback."
          })
        }),
        id: modelConfigId,
        status: "sandbox",
        tenantId: "tenant_northview"
      }),
      rollback: {
        modelConfigId,
        previousStatus: "approved",
        rollbackAt: "2026-06-25T12:00:00.000Z",
        rollbackReason: "Cost anomaly rollback.",
        rollbackTicket: "AI-123",
        rolledBackByExternalKey: "user_admin",
        targetStatus: "sandbox"
      }
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(createPostgresClient).toHaveBeenCalledWith(
      "postgres://hyperdrive.internal/digentra_classroom"
    );
    expect(fakeClient.calls[0]).toEqual({ text: "BEGIN", values: undefined });
    expect(fakeClient.calls[1]).toEqual({
      text: "SELECT set_config('app.tenant_id', $1, true)",
      values: [expectedTenantUuid]
    });
    expect(fakeClient.calls[2]?.text).toContain("FROM enterprise_sessions");
    expect(fakeClient.calls[2]?.values).toEqual([expectedTenantUuid, sessionProof.hash]);
    expect(fakeClient.calls[3]?.text).toContain("record_type = 'role_permission'");
    expect(fakeClient.calls[3]?.values).toEqual([
      expectedTenantUuid,
      ["school_admin"],
      "security.manage"
    ]);
    expect(fakeClient.calls[4]?.text).toContain("FOR UPDATE");
    expect(fakeClient.calls[4]?.values).toEqual([expectedTenantUuid, modelConfigId]);
    expect(fakeClient.calls[5]?.text).toContain("UPDATE enterprise_ai_model_configs");
    expect(fakeClient.calls[5]?.values).toEqual([
      expectedTenantUuid,
      modelConfigId,
      "sandbox",
      expect.objectContaining({
        classroom: true,
        maxPromptTokens: 8000,
        modelPolicyRollback: expect.objectContaining({
          previousCapabilities: {
            classroom: true,
            maxPromptTokens: 8000
          },
          rollbackAt: "2026-06-25T12:00:00.000Z",
          rolledBackByExternalKey: "user_admin"
        })
      }),
      expect.objectContaining({
        minSafetyLevel: "standard",
        modelPolicyRollback: expect.objectContaining({
          previousSafetyPolicy: {
            minSafetyLevel: "standard"
          }
        })
      }),
      expect.objectContaining({
        estimatedCostCents: 100,
        modelPolicyRollback: expect.objectContaining({
          previousCostPolicy: {
            estimatedCostCents: 5,
            monthlyBudgetCents: 100000
          }
        })
      })
    ]);
    expect(fakeClient.calls[6]?.text).toContain("configs.id::text = $2");
    expect(fakeClient.calls[6]?.text).not.toContain("FOR UPDATE");
    expect(fakeClient.calls[6]?.values).toEqual([expectedTenantUuid, modelConfigId]);
    expect(fakeClient.calls[7]).toEqual({ text: "COMMIT", values: undefined });
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker AI model config policy rollback failures without leaking the Hyperdrive connection string", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiModelConfigPolicyRollbackCurrentRows: [aiModelConfigRow({ status: "approved" })],
      failAiModelConfigPolicyRollbackUpdate: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/model-configs/model_config_gemini_text_001/rollback", {
        body: JSON.stringify({
          rollbackReason: "Cost anomaly rollback.",
          status: "sandbox"
        }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiModelConfigPolicyRollbackPreviewEnv(),
      context()
    );
    const body = await response.json() as Record<string, unknown>;

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_model_config_policy_rollback_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.some((call) => call.text === "ROLLBACK")).toBe(true);
    expect(fakeClient.calls.some((call) => call.text === "COMMIT")).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI provider observability when PostgreSQL row authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiModelConfigRows: [],
      aiProviderObservabilityJobRows: [
        {
          completed_at: new Date("2026-06-25T11:00:00.000Z"),
          cost_cents: 1,
          created_at: new Date("2026-06-25T10:59:00.000Z"),
          error_message: null,
          external_gateway_request_id: null,
          external_request_id: null,
          id: "job_malformed",
          input: {},
          latency_ms: 100,
          metadata: {
            modality: "spaceship"
          },
          model_id: "gemini-3.5-flash",
          output: {},
          prompt_hash: null,
          provider_key: "google",
          requested_by_external_key: null,
          status: "succeeded",
          tenant_external_key: "tenant_northview",
          updated_at: new Date("2026-06-25T11:00:01.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-observability", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiProviderObservabilityPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_provider_observability_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI provider observability SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiProviderObservabilityJobsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-observability", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiProviderObservabilityPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_provider_observability_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI evaluation regression SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiSafetyEvaluationsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/evaluation-regressions", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiEvaluationRegressionsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_evaluation_regressions_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI policy decision SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiPolicyDecisionsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/policy-decisions", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiPolicyDecisionsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_policy_decisions_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI policy decisions when PostgreSQL row authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiPolicyDecisionRows: [
        {
          actor_external_key: "user_admin",
          actor_name: "Admin Lead",
          actor_user_id: "uuid_user_admin",
          action: "resource.generate",
          context: {
            allowed: false,
            entityType: "resource",
            requiresApproval: false,
            ruleIds: []
          },
          created_at: new Date("2026-06-25T12:00:00.000Z"),
          effect: "allow",
          external_key: "policy_decision_conflict",
          id: "uuid_policy_decision_conflict",
          reasons: ["Conflicting policy state should fail closed."]
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/policy-decisions", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiPolicyDecisionsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_policy_decisions_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI safety evaluations when PostgreSQL payload authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiSafetyEvaluationRows: [
        {
          completed_at: new Date("2026-06-25T11:00:00.000Z"),
          created_at: new Date("2026-06-25T10:59:00.000Z"),
          external_key: "eval_malformed",
          id: "job_malformed",
          input: {
            sourceTopic: "Fractions"
          },
          output: {
            flags: [],
            gradeLevel: "Grade 5",
            promptPolicyVersion: "digentra-resource-policy-2026-06",
            resourceTitle: "Malformed resource",
            resourceType: "worksheet",
            riskLevel: "high",
            status: "blocked",
            subject: "Mathematics",
            teacherReviewRequired: true
          },
          prompt_hash: "fingerprint_malformed",
          provider_key: "openai",
          requester_external_key: "user_reviewer",
          requester_name: "Curriculum Reviewer",
          requested_by_user_id: "uuid_user_reviewer"
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai-safety/evaluations", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiSafetyEvaluationsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_safety_evaluations_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI safety evaluations SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiSafetyEvaluationsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai-safety/evaluations", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiSafetyEvaluationsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_safety_evaluations_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back legal privacy transactions without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failLegalPrivacySelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/legal-privacy", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      legalPrivacyPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "legal_privacy_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back procurement readiness transactions without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failProcurementOperationalSelect: true,
      procurementIdentityCountRows: [
        {
          active_sessions: 1,
          active_students: 10,
          active_teachers: 2,
          completed_access_reviews: 1,
          deprovisioned_teachers: 0,
          revoked_sessions: 0
        }
      ],
      procurementTenantProfileRows: [procurementTenantProfileRow()],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/procurement-readiness", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      procurementReadinessPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "procurement_readiness_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back LMS sync queue transactions without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failLmsSyncQueueSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/lms-sync-queue", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      lmsSyncQueuePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "lms_sync_queue_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back incident queue reads when PostgreSQL payload tenant is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      incidentRows: [
        {
          external_key: "incident_malformed",
          payload: {
            category: "security",
            createdAt: "2026-06-25T10:00:00.000Z",
            description: "Malformed incident should not cross the Worker boundary.",
            dueAt: "2026-06-25T12:00:00.000Z",
            id: "incident_malformed",
            impact: "Tenant mismatch would leak incident context.",
            ownerRole: "platform_ops",
            runbookSteps: [],
            severity: "sev1",
            status: "open",
            tenantId: "tenant_other",
            timeline: [],
            title: "Malformed incident"
          },
          status: "open",
          title: "Malformed incident",
          updated_at: new Date("2026-06-25T10:00:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/incidents", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      incidentQueuePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "incident_queue_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back incident queue SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failIncidentQueueSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/incidents", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      incidentQueuePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "incident_queue_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back launch work-order reads when PostgreSQL payload tenant is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      launchOperationsPolicyRows: [
        {
          settings: {
            launchOperationsPolicy: {
              dueSoonHours: 24,
              escalateOverdueHours: 48
            }
          }
        }
      ],
      launchWorkOrderOrganizationUnitRows: [
        {
          external_key: "district_northview",
          name: "Northview District",
          parent_external_key: null,
          status: "active",
          type: "district"
        }
      ],
      launchWorkOrderRows: [
        {
          external_key: "wo_malformed",
          organization_unit_external_key: "district_northview",
          organization_unit_name: "Northview District",
          payload: {
            category: "unit_activation",
            createdAt: "2026-06-25T08:00:00.000Z",
            description: "Malformed work order should not cross the Worker boundary.",
            dueAt: "2036-06-25T10:00:00.000Z",
            id: "wo_malformed",
            organizationUnitId: "district_northview",
            organizationUnitName: "Northview District",
            priority: "urgent",
            status: "open",
            tenantId: "tenant_other",
            title: "Malformed launch work order"
          },
          status: "open",
          title: "Malformed launch work order",
          updated_at: new Date("2026-06-25T08:00:00.000Z")
        }
      ],
      sessionRows: [
        sessionAuthorityRow({
          organizationUnitId: "district_northview",
          organizationUnitName: "Northview District",
          proof: sessionProof
        })
      ]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/launch-work-orders", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      launchWorkOrderQueuePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "launch_work_order_queue_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back launch work-order SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failLaunchWorkOrderQueueSelect: true,
      launchOperationsPolicyRows: [
        {
          settings: {
            launchOperationsPolicy: {
              dueSoonHours: 24,
              escalateOverdueHours: 48
            }
          }
        }
      ],
      launchWorkOrderOrganizationUnitRows: [
        {
          external_key: "district_northview",
          name: "Northview District",
          parent_external_key: null,
          status: "active",
          type: "district"
        }
      ],
      sessionRows: [
        sessionAuthorityRow({
          organizationUnitId: "district_northview",
          organizationUnitName: "Northview District",
          proof: sessionProof
        })
      ]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/launch-work-orders", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      launchWorkOrderQueuePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "launch_work_order_queue_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back review task queue reads when PostgreSQL payload tenant is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      reviewTaskRows: [
        {
          external_key: "task_malformed",
          payload: {
            approvalId: "approval_malformed",
            approvalRequestType: "resource",
            assignedRole: "curriculum_lead",
            createdAt: "2026-06-25T08:00:00.000Z",
            dueAt: "2026-06-25T10:00:00.000Z",
            id: "task_malformed",
            priority: "urgent",
            slaHours: 48,
            status: "open",
            taskType: "resource_approval",
            tenantId: "tenant_other",
            title: "Malformed review task"
          },
          status: "open",
          title: "Malformed review task",
          updated_at: new Date("2026-06-25T08:00:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/review-tasks", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      reviewTaskQueuePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "review_task_queue_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back review task queue SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failReviewTaskQueueSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/review-tasks", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      reviewTaskQueuePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "review_task_queue_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI operations evidence reads when the payload digest is not authoritative", async () => {
    const sessionProof = createWorkerSessionProof();
    const payload = {
      category: "ai_provider_failover",
      checks: {
        failed: [],
        passed: 4,
        total: 4
      },
      completedAt: "2026-06-25T10:00:00.000Z",
      evidence: ["AI provider failover evidence archived."],
      generatedAt: "2026-06-25T10:00:00.000Z",
      id: "ai_provider_failover_001",
      incidentUse: "Incident responders can verify bounded failover.",
      recommendations: ["Attach this PostgreSQL operational record."],
      releaseGate: "verify:enterprise-ai-eval-failover",
      severity: "info",
      sourceAction: "ai_operations_evidence_archive",
      sourceEntityId: "verify:enterprise-ai-eval-failover",
      sourceEntityType: "enterprise_readiness_report",
      sourceReport: {
        path: "work/enterprise-ai-eval-failover-report.json",
        sha256: "sha256:abc"
      },
      status: "passed",
      tenantId: "tenant_northview",
      title: "AI provider failover evidence"
    };
    const fakeClient = fakePostgresClient({
      aiOperationsEvidenceRows: [
        sealedAiOperationsEvidenceRow({
          externalKey: "ai_provider_failover_001",
          payload,
          recordType: "ai_provider_failover_evidence",
          tamperDigest: true
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/operations-evidence", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiOperationsEvidencePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_operations_evidence_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI operations evidence SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiOperationsEvidenceSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request(
        "https://api.digentra.example/api/enterprise/ai/operations-evidence?category=ai_provider_failover",
        {
          headers: {
            "X-Digentra-Session-Token": sessionProof.token,
            "X-Digentra-Tenant-Id": "tenant_northview"
          }
        }
      ),
      aiOperationsEvidencePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_operations_evidence_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI outbox event SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiOutboxEventsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiOutboxEventsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_outbox_events_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI outbox event reads when payload carries secret-shaped fields", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiOutboxEventRows: [
        aiOutboxEventRow({
          id: "outbox_secret_payload",
          payload: {
            apiKey: "sk-should-never-leave-postgres",
            jobId: "job_ai_generation_secret",
            status: "succeeded"
          }
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/outbox-events", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiOutboxEventsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_outbox_events_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("sk-should-never-leave-postgres");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI jobs SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiJobsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_jobs_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("returns not_found for missing AI job detail without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiJobDetailRows: [],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs/job_missing", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body).toEqual({
      error: "not_found",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI job detail SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiJobDetailSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs/job_ai_generation_001", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_job_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI job detail when PostgreSQL returns a cross-tenant row", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiJobDetailRows: [
        aiGenerationJobRow({
          id: "job_cross_tenant",
          tenantId: "tenant_other"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs/job_cross_tenant", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_job_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("tenant_other");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI media asset SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiMediaAssetsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_media_assets_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI media asset signed access when PostgreSQL cannot find the asset", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetRows: [],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_missing/access", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );

    await expect(response.json()).resolves.toEqual({
      error: "ai_media_asset_not_found",
      success: false
    });
    expect(response.status).toBe(404);
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI media asset signed access SQL failures without leaking storage or database secrets", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiMediaAssetsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/access", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv({
        ENTERPRISE_MEDIA_STORAGE_ACCESS_KEY_ID: "R2_ACCESS_KEY",
        ENTERPRISE_MEDIA_STORAGE_BUCKET: "digentra-media",
        ENTERPRISE_MEDIA_STORAGE_ENDPOINT: "https://media-storage.example",
        ENTERPRISE_MEDIA_STORAGE_REGION: "us-east-1",
        ENTERPRISE_MEDIA_STORAGE_SECRET_ACCESS_KEY: "super-secret-r2-key"
      }),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_media_asset_access_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("super-secret-r2-key");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI media asset signed access when the asset is not available", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetRows: [
        aiMediaAssetRow({
          id: "media_asset_quarantined",
          status: "quarantined"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_quarantined/access", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body).toEqual({
      error: "ai_media_asset_not_available",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("tenant_northview/ai");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("commits the AI media asset access read and fails closed when storage signing is not configured", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetRows: [
        aiMediaAssetRow({
          id: "media_asset_storage_missing",
          storageProvider: "r2"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_storage_missing/access", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body).toEqual({
      error: "ai_media_asset_storage_not_configured",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("COMMIT");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI media asset lifecycle writes when a deleted asset is quarantined", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetRows: [
        aiMediaAssetRow({
          createdAt: "2026-06-25T08:59:00.000Z",
          deletedAt: "2026-06-25T09:00:00.000Z",
          id: "media_asset_deleted",
          status: "deleted"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_deleted/quarantine", {
        body: JSON.stringify({ reason: "Safety review hold." }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body).toEqual({
      error: "ai_media_asset_already_deleted",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("tenant_northview/ai");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.some((call) =>
      call.text.includes("UPDATE enterprise_media_assets assets")
    )).toBe(false);
    expect(fakeClient.calls.some((call) =>
      call.text.includes("INSERT INTO enterprise_outbox_events")
    )).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps AI media asset delete idempotent without creating duplicate outbox events", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetRows: [
        aiMediaAssetRow({
          createdAt: "2026-06-25T08:59:00.000Z",
          deletedAt: "2026-06-25T09:00:00.000Z",
          id: "media_asset_deleted",
          status: "deleted"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_deleted", {
        body: JSON.stringify({ reason: "Retry after timeout." }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "DELETE"
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json() as {
      mediaAsset: {
        deletedAt: string;
        id: string;
        status: string;
      };
      success: boolean;
    };

    expect(response.status).toBe(200);
    expect(body.mediaAsset).toEqual(expect.objectContaining({
      deletedAt: "2026-06-25T09:00:00.000Z",
      id: "media_asset_deleted",
      status: "deleted"
    }));
    expect(fakeClient.calls.map((call) => call.text)).toContain("COMMIT");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("ROLLBACK");
    expect(fakeClient.calls.some((call) =>
      call.text.includes("UPDATE enterprise_media_assets assets")
    )).toBe(false);
    expect(fakeClient.calls.some((call) =>
      call.text.includes("INSERT INTO enterprise_outbox_events")
    )).toBe(false);
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI media asset lifecycle writes when transactional outbox insert fails", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetLifecycleMutationRows: [
        aiMediaAssetRow({
          id: "media_asset_001",
          metadata: {
            lifecycle: {
              action: "quarantine",
              actorExternalKey: "user_admin",
              reason: "Safety review hold.",
              updatedAt: "2026-06-25T09:22:00.000Z"
            },
            modality: "image",
            providerKey: "fal",
            source: "provider_result"
          },
          status: "quarantined"
        })
      ],
      aiMediaAssetRows: [
        aiMediaAssetRow({
          id: "media_asset_001"
        })
      ],
      failAiMediaAssetLifecycleOutboxInsert: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T09:22:00.000Z")
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets/media_asset_001/quarantine", {
        body: JSON.stringify({ reason: "Safety review hold." }),
        headers: {
          "Content-Type": "application/json",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        },
        method: "POST"
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_media_asset_lifecycle_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(JSON.stringify(body)).not.toContain("Safety review hold.");
    expect(fakeClient.calls.some((call) =>
      call.text.includes("UPDATE enterprise_media_assets assets")
    )).toBe(true);
    expect(fakeClient.calls.some((call) =>
      call.text.includes("INSERT INTO enterprise_outbox_events")
    )).toBe(true);
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI media assets when PostgreSQL metadata carries secret-shaped fields", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetRows: [
        aiMediaAssetRow({
          id: "media_asset_secret_metadata",
          metadata: {
            apiKey: "sk-should-never-leave-media-assets",
            modality: "image",
            source: "provider_result"
          }
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_media_assets_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("sk-should-never-leave-media-assets");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI media assets when PostgreSQL returns a cross-tenant row", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiMediaAssetRows: [
        aiMediaAssetRow({
          id: "media_asset_cross_tenant",
          tenantId: "tenant_other"
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/media-assets", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiMediaAssetsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_media_assets_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("tenant_other");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI jobs when PostgreSQL payload carries secret-shaped fields", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiJobRows: [
        aiGenerationJobRow({
          id: "job_secret_input",
          input: {
            apiKey: "sk-should-never-leave-worker",
            subject: "Mathematics"
          }
        })
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/jobs", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiJobsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_jobs_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("sk-should-never-leave-worker");
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back audit-log integrity SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAuditLogIntegritySelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log/integrity", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      auditLogIntegrityPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "audit_log_integrity_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back audit-log SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAuditLogSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      auditLogPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "audit_log_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back audit-log rows whose tenant does not match the requested tenant", async () => {
    const sessionProof = createWorkerSessionProof();
    const crossTenantAudit = sealedAuditRow({
      action: "policy.updated",
      createdAt: "2026-06-25T09:00:00.000Z",
      entityId: "policy_ai",
      entityType: "enterprise_policy",
      externalKey: "audit_cross_tenant",
      previousHash: "GENESIS",
      tenantExternalKey: "tenant_southview"
    });
    const fakeClient = fakePostgresClient({
      auditLogRows: [crossTenantAudit],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      auditLogPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "audit_log_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("tenant_southview");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("reports invalid audit-log integrity when the PostgreSQL hash chain is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const validFirstAudit = sealedAuditRow({
      action: "tenant.created",
      createdAt: "2026-06-25T08:00:00.000Z",
      entityId: "tenant_northview",
      entityType: "enterprise_tenant",
      externalKey: "audit_001",
      previousHash: "GENESIS"
    });
    const malformedSecondAudit = sealedAuditRow({
      action: "policy.updated",
      createdAt: "2026-06-25T09:00:00.000Z",
      entityId: "policy_ai",
      entityType: "enterprise_policy",
      externalKey: "audit_002",
      hash: "tampered_hash",
      previousHash: String(validFirstAudit.hash)
    });
    const fakeClient = fakePostgresClient({
      auditLogIntegrityRows: [malformedSecondAudit, validFirstAudit],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["owner"] })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/audit-log/integrity", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      auditLogIntegrityPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      integrity: {
        firstInvalidEntryId: "audit_002",
        firstInvalidReason: "Audit entry hash does not match its payload.",
        latestHash: String(validFirstAudit.hash),
        sealedEntries: 1,
        totalEntries: 2,
        valid: false
      },
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI provider credential SQL failures without leaking the Hyperdrive connection string", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failAiProviderCredentialsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-credentials", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiProviderCredentialsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_provider_credentials_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back AI provider credentials when PostgreSQL row authority is malformed", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      aiProviderCredentialRows: [
        {
          allowed_modalities: ["text", "unsafe_inline_secret"],
          created_at: new Date("2026-06-25T09:00:00.000Z"),
          credential_type: "external_vault",
          disabled_at: null,
          display_name: "Malformed Credential",
          external_key: "openai-malformed",
          id: "uuid_credential_malformed",
          last_used_at: null,
          metadata: {},
          provider_key: "openai",
          rotated_at: null,
          rotated_from_credential_id: null,
          rotation_due_at: null,
          rotation_reason: null,
          secret_ref: "vault://openai/malformed",
          status: "active",
          tenant_external_key: "tenant_northview",
          updated_at: new Date("2026-06-25T10:15:00.000Z")
        }
      ],
      sessionRows: [sessionAuthorityRow({ proof: sessionProof })]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/ai/provider-credentials", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      aiProviderCredentialsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "ai_provider_credentials_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps the Worker template lineage route disabled until the read-model flag is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/templates/template_001/lineage", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_template_lineage_read_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects malformed template lineage ids before opening a Hyperdrive connection", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/templates/%2E%2E%2Fsecret/lineage", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      templateLineagePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("requires DB-backed session authority for Worker template lineage", async () => {
    const fakeClient = fakePostgresClient();
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/templates/template_001/lineage", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      templateLineagePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(body).toEqual({
      error: "enterprise_session_required",
      success: false
    });
    expect(fakeClient.connect).not.toHaveBeenCalled();
  });

  it("fails closed when Hyperdrive tenant-data caching is enabled for template lineage", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/templates/template_001/lineage", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      templateLineagePreviewEnv({
        DISABLE_HYPERDRIVE_QUERY_CACHE_FOR_TENANT_DATA: "false"
      }),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "tenant_data_hyperdrive_cache_must_be_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("builds Worker template lineage from PostgreSQL template, audit, and assignment rows", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      sessionRows: [
        sessionAuthorityRow({
          organizationUnitId: "school_north",
          proof: sessionProof,
          roles: ["teacher"]
        })
      ],
      templateLineageTemplateRows: [
        {
          created_at: new Date("2026-06-20T09:00:00.000Z"),
          current_version: 2,
          external_key: "template_001",
          governance: {
            governanceStatus: "school_safe",
            sourceApprovalId: "approval_001",
            tags: ["science"]
          },
          id: legacyIdToUuid("enterprise_template", "template_001"),
          lifecycle_status: "published",
          name: "Ecosystem Investigation",
          organization_unit_name: "Northview Elementary",
          organization_unit_parent_external_key: "district_north",
          owner_external_key: "user_admin",
          owner_name: "Northview Admin",
          owner_organization_unit_external_key: "school_north",
          template: {
            changeSummary: "Aligned for the spring inquiry unit.",
            currentVersionId: "template_001_v2",
            gradeBand: "Grade 5",
            id: "template_001",
            organizationUnitId: "school_north",
            resource: {
              createdAt: "2026-06-20T09:00:00.000Z",
              gradeLevel: "Grade 5",
              id: "resource_template_001",
              input: {
                resourceType: "worksheet",
                subject: "Science",
                topic: "Ecosystems"
              },
              resourceType: "worksheet",
              sections: [{ heading: "Explore", body: "Compare two habitats." }],
              subject: "Science",
              title: "Ecosystem Investigation"
            },
            resourceType: "worksheet",
            subject: "Science",
            tags: ["legacy-tag"],
            versionHistory: [
              {
                approved: true,
                changeSummary: "Initial publication.",
                createdAt: "2026-06-19T09:00:00.000Z",
                governanceStatus: "school_safe",
                gradeBand: "Grade 5",
                id: "template_001_v1",
                lifecycleStatus: "published",
                resourceType: "worksheet",
                subject: "Science",
                tags: ["science"],
                templateId: "template_001",
                tenantId: "tenant_northview",
                title: "Ecosystem Investigation",
                version: 1,
                visibility: "school"
              }
            ]
          },
          updated_at: new Date("2026-06-21T09:00:00.000Z"),
          visibility: "school"
        }
      ],
      templateLineageAuditRows: [
        {
          assignment_id: "assignment_001",
          created_at: new Date("2026-06-22T10:30:00.000Z"),
          entity_id: "template_001",
          metadata: {
            assignmentId: "assignment_001",
            templateVersion: 2,
            templateVersionId: "template_001_v2"
          },
          template_version: 2,
          template_version_id: "template_001_v2"
        }
      ],
      templateLineageAssignmentRows: [
        {
          classroom_external_key: "classroom_001",
          classroom_name: "5A Science",
          created_at: new Date("2026-06-22T10:00:00.000Z"),
          delivery_status: "delivered",
          due_at: new Date("2026-06-30T00:00:00.000Z"),
          external_key: "assignment_001",
          resource_content: {
            sections: [{ heading: "Explore", body: "Compare two habitats." }]
          },
          resource_created_at: new Date("2026-06-22T10:00:00.000Z"),
          resource_external_key: "resource_assignment_001",
          resource_governance: {},
          resource_grade_level: "Grade 5",
          resource_input: {
            resourceType: "worksheet",
            subject: "Science",
            topic: "Ecosystems"
          },
          resource_subject: "Science",
          resource_title: "Ecosystem Investigation",
          resource_type: "worksheet",
          settings: {
            classroomId: "classroom_001",
            legacyAssignment: {
              classroomId: "classroom_001",
              sourceTemplateId: "template_001",
              sourceTemplateVersion: 2,
              sourceTemplateVersionId: "template_001_v2",
              studentVisible: true
            },
            lms: {
              status: "synced"
            },
            studentVisible: true
          },
          status: "assigned",
          teacher_name: "Ms. Rivera",
          title: "Ecosystem Investigation"
        }
      ]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T09:00:00.000Z")
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/templates/template_001/lineage", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      templateLineagePreviewEnv(),
      context()
    );
    const body = await response.json();
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      lineage: {
        assignments: [
          {
            assignmentId: "assignment_001",
            classroomName: "5A Science",
            createdAt: "2026-06-22T10:30:00.000Z",
            deliveryStatus: "delivered",
            lmsSyncStatus: "synced",
            sourceTemplateVersion: 2,
            sourceTemplateVersionId: "template_001_v2",
            status: "assigned",
            studentVisible: true,
            teacherName: "Ms. Rivera"
          }
        ],
        generatedAt: "2026-06-25T09:00:00.000Z",
        latestAssignmentAt: "2026-06-22T10:30:00.000Z",
        rollbackAvailable: true,
        template: {
          createdById: "user_admin",
          createdByName: "Northview Admin",
          governanceStatus: "school_safe",
          id: "template_001",
          organizationUnitId: "school_north",
          tags: ["science"],
          title: "Ecosystem Investigation",
          version: 2,
          visibility: "school"
        },
        tenantId: "tenant_northview",
        totalAssignments: 1,
        versions: [
          {
            id: "template_001_v2",
            version: 2
          },
          {
            id: "template_001_v1",
            version: 1
          }
        ]
      },
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(sql).toContain("BEGIN");
    expect(sql).toContain("SELECT set_config('app.tenant_id', $1, true)");
    expect(sql.some((entry) => entry.includes("FROM enterprise_sessions sessions"))).toBe(true);
    expect(sql.some((entry) => entry.includes("record_type = 'role_permission'"))).toBe(true);
    expect(sql.some((entry) => entry.includes("FROM enterprise_resource_templates templates"))).toBe(true);
    expect(sql.some((entry) => entry.includes("template.assignment.created"))).toBe(true);
    expect(sql.some((entry) => entry.includes("FROM enterprise_assignments assignments"))).toBe(true);
    expect(sql).toContain("COMMIT");
    expect(sql).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker template lineage when the assignment read-model fails", async () => {
    const sessionProof = createWorkerSessionProof();
    const fakeClient = fakePostgresClient({
      failTemplateLineageAssignmentsSelect: true,
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["school_admin"] })],
      templateLineageTemplateRows: [
        {
          created_at: new Date("2026-06-20T09:00:00.000Z"),
          current_version: 1,
          external_key: "template_001",
          governance: {
            governanceStatus: "school_safe"
          },
          id: legacyIdToUuid("enterprise_template", "template_001"),
          lifecycle_status: "published",
          name: "Ecosystem Investigation",
          organization_unit_name: "Northview Elementary",
          organization_unit_parent_external_key: "district_north",
          owner_external_key: "user_admin",
          owner_name: "Northview Admin",
          owner_organization_unit_external_key: "school_north",
          template: {
            gradeBand: "Grade 5",
            id: "template_001",
            organizationUnitId: "school_north",
            resourceType: "worksheet",
            subject: "Science"
          },
          updated_at: new Date("2026-06-21T09:00:00.000Z"),
          visibility: "school"
        }
      ]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/templates/template_001/lineage", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      templateLineagePreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "template_lineage_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("keeps the Worker student assignments route disabled until the read-model flag is enabled", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/students/student_001/assignments", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      env,
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "worker_student_assignments_read_model_route_disabled",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("rejects malformed student assignment ids before opening a Hyperdrive connection", async () => {
    const createPostgresClient = vi.fn(() => fakePostgresClient().client);
    const worker = createApiWorkerApp({
      createPostgresClient
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/students/%2E%2E%2Fsecret/assignments", {
        headers: {
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      studentAssignmentsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      error: "invalid_path_parameter",
      success: false
    });
    expect(createPostgresClient).not.toHaveBeenCalled();
  });

  it("denies Worker student assignment reads when a student targets another student", async () => {
    const sessionProof = createWorkerSessionProof({
      userId: "student_other"
    });
    const fakeClient = fakePostgresClient({
      sessionRows: [sessionAuthorityRow({ proof: sessionProof, roles: ["student"] })],
      studentAssignmentStudentRows: [
        {
          classroom_external_key: "classroom_001",
          classroom_name: "5A Science",
          organization_unit_external_key: "school_north",
          status: "active",
          student_external_key: "student_001",
          student_name: "Student One",
          teacher_external_key: "user_teacher"
        }
      ]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/students/student_001/assignments", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      studentAssignmentsPreviewEnv(),
      context()
    );
    const body = await response.json();
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(403);
    expect(body).toEqual({
      error: "student_assignments_scope_denied",
      success: false
    });
    expect(sql).toContain("BEGIN");
    expect(sql.some((entry) => entry.includes("FROM enterprise_sessions sessions"))).toBe(true);
    expect(sql.some((entry) => entry.includes("FROM enterprise_users students"))).toBe(true);
    expect(sql.some((entry) => entry.includes("FROM enterprise_assignments assignments"))).toBe(false);
    expect(sql).toContain("ROLLBACK");
    expect(sql).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("builds Worker student assignments from PostgreSQL with DB-backed session and scope authority", async () => {
    const sessionProof = createWorkerSessionProof({
      userId: "user_teacher"
    });
    const fakeClient = fakePostgresClient({
      sessionRows: [
        sessionAuthorityRow({
          organizationUnitId: "school_north",
          proof: sessionProof,
          roles: ["teacher"]
        })
      ],
      studentAssignmentStudentRows: [
        {
          classroom_external_key: "classroom_001",
          classroom_name: "5A Science",
          organization_unit_external_key: "school_north",
          status: "active",
          student_external_key: "student_001",
          student_name: "Student One",
          teacher_external_key: "user_teacher"
        }
      ],
      studentAssignmentRows: [
        {
          created_at: new Date("2026-06-22T10:00:00.000Z"),
          delivery_status: "delivered",
          due_at: new Date("2026-06-30T00:00:00.000Z"),
          external_key: "assignment_001",
          organization_unit_external_key: "school_north",
          resource_content: {
            sections: [{ heading: "Practice", body: "Solve five fraction problems." }]
          },
          resource_created_at: new Date("2026-06-22T10:00:00.000Z"),
          resource_external_key: "resource_assignment_001",
          resource_governance: {
            status: "cleared"
          },
          resource_grade_level: "Grade 5",
          resource_input: {
            resourceType: "worksheet",
            subject: "Mathematics",
            topic: "Fractions"
          },
          resource_subject: "Mathematics",
          resource_title: "Fractions practice",
          resource_type: "worksheet",
          settings: {
            approvalId: "approval_001",
            approvalStatus: "approved",
            classroomId: "classroom_001",
            deliveryReadiness: {
              ready: true
            },
            lms: {
              externalUrl: "https://lms.example/classes/5a/assignments/assignment_001",
              integrationId: "canvas_northview",
              name: "Canvas",
              status: "synced",
              syncedAt: "2026-06-22T10:05:00.000Z"
            },
            policyDecisionId: "policy_student_assignment_001",
            standardIds: ["math.5.nf.a.1"],
            studentCompletionRate: 42,
            studentVisible: true
          },
          status: "assigned",
          title: "Fractions practice"
        }
      ]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/students/student_001/assignments", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      studentAssignmentsPreviewEnv(),
      context()
    );
    const body = await response.json();
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      assignments: [
        {
          approvalId: "approval_001",
          approvalStatus: "approved",
          classroomId: "classroom_001",
          deliveryStatus: "delivered",
          id: "assignment_001",
          lmsExternalUrl: "https://lms.example/classes/5a/assignments/assignment_001",
          lmsIntegrationId: "canvas_northview",
          lmsName: "Canvas",
          lmsSyncStatus: "synced",
          lmsSyncedAt: "2026-06-22T10:05:00.000Z",
          organizationUnitId: "school_north",
          policyDecisionId: "policy_student_assignment_001",
          resource: {
            id: "resource_assignment_001",
            title: "Fractions practice"
          },
          resourceType: "worksheet",
          standardIds: ["math.5.nf.a.1"],
          status: "assigned",
          studentCompletionRate: 42,
          studentVisible: true,
          tenantId: "tenant_northview",
          title: "Fractions practice"
        }
      ],
      success: true
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(sql).toContain("BEGIN");
    expect(sql).toContain("SELECT set_config('app.tenant_id', $1, true)");
    expect(sql.some((entry) => entry.includes("FROM enterprise_sessions sessions"))).toBe(true);
    expect(sql.some((entry) => entry.includes("record_type = 'role_permission'"))).toBe(true);
    expect(sql.some((entry) => entry.includes("FROM enterprise_users students"))).toBe(true);
    expect(sql.some((entry) => entry.includes("FROM enterprise_assignments assignments"))).toBe(true);
    expect(sql.some((entry) => entry.includes("assignments.settings->>'classroomId' = $2"))).toBe(true);
    expect(sql.some((entry) => entry.includes("SELECT hash") && entry.includes("FOR UPDATE"))).toBe(true);
    expect(sql.some((entry) => entry.includes("INSERT INTO enterprise_audit_log"))).toBe(true);
    expect(fakeClient.calls.some((call) => call.values?.includes("student.assignments.read"))).toBe(true);
    expect(sql).toContain("COMMIT");
    expect(sql).not.toContain("ROLLBACK");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker student assignments when the assignment read-model fails", async () => {
    const sessionProof = createWorkerSessionProof({
      userId: "user_teacher"
    });
    const fakeClient = fakePostgresClient({
      failStudentAssignmentsSelect: true,
      sessionRows: [
        sessionAuthorityRow({
          organizationUnitId: "school_north",
          proof: sessionProof,
          roles: ["teacher"]
        })
      ],
      studentAssignmentStudentRows: [
        {
          classroom_external_key: "classroom_001",
          classroom_name: "5A Science",
          organization_unit_external_key: "school_north",
          status: "active",
          student_external_key: "student_001",
          student_name: "Student One",
          teacher_external_key: "user_teacher"
        }
      ]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client)
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/students/student_001/assignments", {
        headers: {
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      studentAssignmentsPreviewEnv(),
      context()
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "student_assignments_unavailable",
      requestId: expect.any(String),
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(fakeClient.calls.map((call) => call.text)).toContain("ROLLBACK");
    expect(fakeClient.calls.map((call) => call.text)).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });

  it("rolls back Worker student assignments when read audit persistence fails", async () => {
    const sessionProof = createWorkerSessionProof({
      userId: "user_teacher"
    });
    const fakeClient = fakePostgresClient({
      failStudentAssignmentsAuditInsert: true,
      sessionRows: [
        sessionAuthorityRow({
          organizationUnitId: "school_north",
          proof: sessionProof,
          roles: ["teacher"]
        })
      ],
      studentAssignmentStudentRows: [
        {
          classroom_external_key: "classroom_001",
          classroom_name: "5A Science",
          organization_unit_external_key: "school_north",
          status: "active",
          student_external_key: "student_001",
          student_name: "Student One",
          teacher_external_key: "user_teacher"
        }
      ],
      studentAssignmentRows: [
        {
          created_at: new Date("2026-06-22T10:00:00.000Z"),
          delivery_status: "delivered",
          due_at: new Date("2026-06-30T00:00:00.000Z"),
          external_key: "assignment_001",
          organization_unit_external_key: "school_north",
          resource_content: {},
          resource_created_at: new Date("2026-06-22T10:00:00.000Z"),
          resource_external_key: "resource_assignment_001",
          resource_governance: {},
          resource_grade_level: "Grade 5",
          resource_input: {
            resourceType: "worksheet",
            subject: "Mathematics"
          },
          resource_subject: "Mathematics",
          resource_title: "Fractions practice",
          resource_type: "worksheet",
          settings: {
            classroomId: "classroom_001",
            studentVisible: true
          },
          status: "assigned",
          title: "Fractions practice"
        }
      ]
    });
    const worker = createApiWorkerApp({
      createPostgresClient: vi.fn(() => fakeClient.client),
      now: () => new Date("2026-06-25T09:00:00.000Z")
    });
    const response = await worker.fetch(
      new Request("https://api.digentra.example/api/enterprise/students/student_001/assignments", {
        headers: {
          "X-Digentra-Request-Id": "req_student_assignments_audit_failure",
          "X-Digentra-Session-Token": sessionProof.token,
          "X-Digentra-Tenant-Id": "tenant_northview"
        }
      }),
      studentAssignmentsPreviewEnv(),
      context()
    );
    const body = await response.json();
    const sql = fakeClient.calls.map((call) => call.text);

    expect(response.status).toBe(503);
    expect(body).toEqual({
      error: "student_assignments_unavailable",
      requestId: "req_student_assignments_audit_failure",
      success: false
    });
    expect(JSON.stringify(body)).not.toContain("postgres://");
    expect(sql.some((entry) => entry.includes("INSERT INTO enterprise_audit_log"))).toBe(true);
    expect(sql).toContain("ROLLBACK");
    expect(sql).not.toContain("COMMIT");
    expect(fakeClient.end).toHaveBeenCalledOnce();
  });
});
