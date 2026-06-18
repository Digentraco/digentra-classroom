import { enterpriseSnapshot } from "./mockEnterpriseData";
import {
  ApprovalStatus,
  EnterpriseProcurementReadinessPacket,
  EnterpriseSnapshot,
  EnterpriseTrustEvidencePacket,
  ActivateTenantLaunchInput,
  HardenEnterpriseLaunchApprovalInput,
  HardenEnterpriseLaunchApprovalResult,
  HardenEnterpriseLaunchReadinessInput,
  HardenEnterpriseLaunchReadinessResult,
  LaunchEvidencePacket,
  LaunchReadinessCheck,
  LaunchReadinessReport,
  SignOffTenantLaunchInput,
  ReviewTask,
  UpdateImplementationChecklistItemInput,
  UpdateTenantPlanInput
} from "./types";

export interface RunLocalLaunchReadinessHardeningInput {
  actorEmail?: string;
  buildProcurementReadiness: () => EnterpriseProcurementReadinessPacket;
  buildTrustEvidence: () => EnterpriseTrustEvidencePacket;
  getSnapshot: () => EnterpriseSnapshot;
  hardenAccessReviewReadiness: (input: { completionNote: string }) => Promise<unknown>;
  hardenAiSafetyReadiness: (input: { reviewNote: string }) => Promise<unknown>;
  hardenDataGovernanceReadiness: (input: { subjectRequestStatus: "fulfilled" }) => Promise<unknown>;
  hardenIdpDirectoryReadiness: (input: Record<string, never>) => Promise<unknown>;
  hardenPolicyReadiness: (input: { note: string }) => Promise<unknown>;
  hardenSsoReadiness: (input: Record<string, never>) => Promise<unknown>;
  input?: HardenEnterpriseLaunchReadinessInput;
  updateApprovalStatus: (
    approvalId: string,
    status: ApprovalStatus
  ) => Promise<EnterpriseSnapshot>;
  updateImplementationChecklistItem: (
    input: UpdateImplementationChecklistItemInput
  ) => Promise<EnterpriseSnapshot>;
  updateTenantPlan: (input: UpdateTenantPlanInput) => Promise<EnterpriseSnapshot>;
}

export interface RunLocalLaunchApprovalHardeningInput {
  activateTenantLaunch: (input: ActivateTenantLaunchInput) => Promise<EnterpriseSnapshot>;
  buildLaunchEvidence: () => LaunchEvidencePacket;
  buildProcurementReadiness: () => EnterpriseProcurementReadinessPacket;
  buildTrustEvidence: () => EnterpriseTrustEvidencePacket;
  getSnapshot: () => EnterpriseSnapshot;
  hardenLaunchReadiness: (
    input: HardenEnterpriseLaunchReadinessInput
  ) => Promise<HardenEnterpriseLaunchReadinessResult>;
  input?: HardenEnterpriseLaunchApprovalInput;
  signOffTenantLaunch: (input: SignOffTenantLaunchInput) => Promise<LaunchEvidencePacket>;
}

export function buildLocalLaunchReadiness(snapshot: EnterpriseSnapshot): LaunchReadinessReport {
  const requiredSteps = snapshot.implementationChecklist.filter((item) => item.required);
  const remainingRequiredSteps = requiredSteps.filter((item) => item.status !== "completed");
  const blockedRequiredSteps = requiredSteps.filter((item) => item.status === "blocked");
  const activeSchools = snapshot.organizationUnits.filter(
    (unit) => unit.type === "school" && unit.status === "active"
  );
  const activeTeachers = snapshot.teachers.filter((teacher) => teacher.status === "active");
  const activeStudents = snapshot.students.filter(isActiveStudentAccount);
  const enabledPolicies = snapshot.compliancePolicies.filter((policy) => policy.status === "enabled");
  const openCriticalViolations = snapshot.policyViolations.filter(
    (violation) => violation.status === "open" && violation.severity === "critical"
  );
  const openNonCriticalViolations = snapshot.policyViolations.filter(
    (violation) => violation.status === "open" && violation.severity !== "critical"
  );
  const connectedLms = snapshot.integrations.filter(
    (integration) => integration.status === "connected"
  );
  const aiEvaluations = [...snapshot.aiSafetyEvaluations].sort((a, b) => {
    const aTime = new Date(a.checkedAt).getTime();
    const bTime = new Date(b.checkedAt).getTime();
    return bTime - aTime;
  });
  const blockedAiEvaluations = aiEvaluations.filter(
    (evaluation) => evaluation.status === "blocked" || evaluation.riskLevel === "high"
  );
  const reviewNeededAiEvaluations = aiEvaluations.filter(
    (evaluation) => evaluation.status === "needs_review"
  );
  const enabledSsoClaimMappings = (snapshot.ssoClaimMappings ?? []).filter(
    (mapping) => mapping.status === "enabled"
  );
  const reviewTasks = normalizeLocalReviewTasks(
    snapshot.reviewTasks,
    snapshot.approvals,
    snapshot.tenant.id
  );
  const activeReviewTasks = reviewTasks.filter(
    (task) => task.status !== "completed" && task.status !== "blocked"
  );
  const overdueReviewTasks = activeReviewTasks.filter((task) => task.status === "overdue");
  const hasCapacity =
    snapshot.planUsage.teacherSeatsUsed <= snapshot.planUsage.teacherSeatLimit &&
    snapshot.planUsage.studentsUsed <= snapshot.planUsage.studentLimit &&
    !snapshot.planLimitEvents.some((event) => event.status === "blocked");

  const checks: LaunchReadinessCheck[] = [
    {
      id: "required_checklist",
      category: "tenant_setup",
      title: "Required rollout checklist",
      status: remainingRequiredSteps.length ? "blocked" : "passed",
      blocking: true,
      message: remainingRequiredSteps.length
        ? `${remainingRequiredSteps.length} required implementation step(s) still need completion.`
        : "All required implementation steps are complete.",
      evidence: remainingRequiredSteps.map((item) => item.title).slice(0, 4).join(", ") || undefined
    },
    {
      id: "blocked_steps",
      category: "tenant_setup",
      title: "No blocked required steps",
      status: blockedRequiredSteps.length ? "blocked" : "passed",
      blocking: true,
      message: blockedRequiredSteps.length
        ? `${blockedRequiredSteps.length} required step(s) are blocked.`
        : "No required implementation steps are blocked.",
      evidence: blockedRequiredSteps.map((item) => item.title).slice(0, 4).join(", ") || undefined
    },
    {
      id: "identity_security",
      category: "identity_security",
      title: "Staff identity security",
      status:
        snapshot.sso.status === "connected" &&
        snapshot.sso.enforcedForStaff &&
        enabledSsoClaimMappings.length
          ? "passed"
          : "blocked",
      blocking: true,
      message:
        snapshot.sso.status === "connected" &&
        snapshot.sso.enforcedForStaff &&
        enabledSsoClaimMappings.length
          ? "Staff SSO is connected, enforced, and claim mappings are active."
          : "Connect staff SSO, enforce it, and add at least one active claim mapping before enterprise launch.",
      evidence: `${snapshot.sso.provider} - ${snapshot.sso.status}; ${enabledSsoClaimMappings.length} mapping(s)`
    },
    {
      id: "organization_structure",
      category: "organization",
      title: "Active organization structure",
      status: activeSchools.length && snapshot.classrooms.length ? "passed" : "blocked",
      blocking: true,
      message:
        activeSchools.length && snapshot.classrooms.length
          ? `${activeSchools.length} active school unit(s) and ${snapshot.classrooms.length} classroom(s) are configured.`
          : "Add at least one active school unit and classroom before launch.",
      evidence: activeSchools.map((unit) => unit.name).slice(0, 3).join(", ") || undefined
    },
    {
      id: "roster_ready",
      category: "roster",
      title: "Roster and student access base",
      status: activeTeachers.length && activeStudents.length ? "passed" : "blocked",
      blocking: true,
      message:
        activeTeachers.length && activeStudents.length
          ? `${activeTeachers.length} active teacher(s) and ${activeStudents.length} active student account(s) are present.`
          : "Add at least one active teacher and one student account before launch.",
      evidence: `${activeStudents.length} active students, ${activeTeachers.length} active teachers`
    },
    {
      id: "billing_capacity",
      category: "capacity",
      title: "Billing and capacity limits",
      status:
        snapshot.tenant.billingStatus === "past_due" ||
        snapshot.tenant.billingStatus === "paused" ||
        !hasCapacity
          ? "blocked"
          : snapshot.tenant.billingStatus === "trialing"
            ? "warning"
            : "passed",
      blocking:
        snapshot.tenant.billingStatus === "past_due" ||
        snapshot.tenant.billingStatus === "paused" ||
        !hasCapacity,
      message: hasCapacity
        ? `Capacity is within limits; billing is ${snapshot.tenant.billingStatus}.`
        : "Resolve blocked capacity events or increase plan limits before launch.",
      evidence: `${snapshot.planUsage.teacherSeatsUsed}/${snapshot.planUsage.teacherSeatLimit} seats, ${snapshot.planUsage.studentsUsed}/${snapshot.planUsage.studentLimit} students`
    },
    {
      id: "data_governance",
      category: "data_governance",
      title: "Data governance defaults",
      status:
        snapshot.securityPolicy.dataRetentionDays > 0 &&
        snapshot.securityPolicy.allowedEmailDomains.length
          ? snapshot.dataSubjectRequests.some((request) => request.status === "open")
            ? "warning"
            : "passed"
          : "blocked",
      blocking:
        !snapshot.securityPolicy.dataRetentionDays ||
        !snapshot.securityPolicy.allowedEmailDomains.length,
      message:
        snapshot.securityPolicy.dataRetentionDays > 0 &&
        snapshot.securityPolicy.allowedEmailDomains.length
          ? "Retention and allowed-domain controls are configured."
          : "Configure retention days and allowed email domains before launch.",
      evidence: `${snapshot.securityPolicy.dataRetentionDays} retention days`
    },
    {
      id: "compliance_guardrails",
      category: "compliance",
      title: "Compliance guardrails",
      status: openCriticalViolations.length
        ? "blocked"
        : openNonCriticalViolations.length
          ? "warning"
          : enabledPolicies.length
            ? "passed"
            : "blocked",
      blocking: Boolean(openCriticalViolations.length || !enabledPolicies.length),
      message: openCriticalViolations.length
        ? `${openCriticalViolations.length} open critical policy violation(s) must be resolved.`
        : enabledPolicies.length
          ? `${enabledPolicies.length} enabled policy rule(s) are active.`
          : "Enable at least one compliance policy before launch.",
      evidence: `${openNonCriticalViolations.length} open warning/info violation(s)`
    },
    {
      id: "ai_safety_governance",
      category: "ai_governance",
      title: "AI safety governance",
      status: blockedAiEvaluations.length
        ? "blocked"
        : reviewNeededAiEvaluations.length
          ? "warning"
          : "passed",
      blocking: Boolean(blockedAiEvaluations.length),
      message: blockedAiEvaluations.length
        ? `${blockedAiEvaluations.length} blocked or high-risk AI safety evaluation(s) must be resolved before launch.`
        : reviewNeededAiEvaluations.length
          ? `${reviewNeededAiEvaluations.length} AI safety evaluation(s) still need curriculum review.`
          : "AI safety evaluations are clear for launch.",
      evidence:
        blockedAiEvaluations
          .map((evaluation) => evaluation.resourceTitle)
          .slice(0, 3)
          .join(", ") ||
        reviewNeededAiEvaluations
          .map((evaluation) => evaluation.resourceTitle)
          .slice(0, 3)
          .join(", ") ||
        `${aiEvaluations.length} evaluation(s) recorded`
    },
    {
      id: "review_queue_sla",
      category: "review_queue",
      title: "Review queue SLA",
      status: overdueReviewTasks.length
        ? "blocked"
        : activeReviewTasks.length
          ? "warning"
          : "passed",
      blocking: Boolean(overdueReviewTasks.length),
      message: overdueReviewTasks.length
        ? `${overdueReviewTasks.length} review task(s) are overdue and must be cleared before launch.`
        : activeReviewTasks.length
          ? `${activeReviewTasks.length} review task(s) are open but inside SLA.`
          : "No open curriculum review tasks are waiting.",
      evidence:
        overdueReviewTasks
          .map((task) => task.title)
          .slice(0, 3)
          .join(", ") ||
        activeReviewTasks
          .map((task) => task.title)
          .slice(0, 3)
          .join(", ") ||
        undefined
    },
    {
      id: "branding_export_policy",
      category: "branding",
      title: "School branding and PDF export policy",
      status:
        snapshot.branding.displayName &&
        snapshot.exportPolicy.defaultPaperSize &&
        snapshot.exportPolicy.defaultPdfTheme
          ? "passed"
          : "blocked",
      blocking: true,
      message:
        snapshot.branding.displayName &&
        snapshot.exportPolicy.defaultPaperSize &&
        snapshot.exportPolicy.defaultPdfTheme
          ? "Branding and default PDF export policy are configured."
          : "Set school branding, paper size, and PDF theme before launch.",
      evidence: `${snapshot.branding.displayName || "No display name"} - ${snapshot.exportPolicy.defaultPaperSize}`
    },
    {
      id: "lms_handoff",
      category: "lms",
      title: "LMS handoff",
      status: connectedLms.length ? "passed" : "warning",
      blocking: false,
      message: connectedLms.length
        ? `${connectedLms.length} LMS integration(s) are connected.`
        : "No LMS integration is connected yet; launch can proceed with manual assignment export.",
      evidence: connectedLms.map((integration) => integration.name).join(", ") || undefined
    }
  ];
  const blockers = checks.filter((check) => check.blocking && check.status === "blocked").length;

  return {
    ready: blockers === 0,
    generatedAt: new Date().toISOString(),
    blockers,
    warnings: checks.filter((check) => check.status === "warning").length,
    requiredSteps: requiredSteps.length,
    completedRequiredSteps: requiredSteps.length - remainingRequiredSteps.length,
    checks
  };
}


export function isBillableSeatStatus(status: EnterpriseSnapshot["teachers"][number]["status"]): boolean {
  return status === "active" || status === "invited";
}


export function isActiveStudentAccount(student: EnterpriseSnapshot["students"][number]): boolean {
  return student.status === "active";
}


export function recomputeApprovalQueue(snapshot: EnterpriseSnapshot): EnterpriseSnapshot {
  const staffSeatsByEmail = new Map<
    string,
    { status: "active" | "invited" | "suspended" | "deprovisioned"; organizationUnitId?: string }
  >();
  const organizationTeacherCounts = new Map<string, number>();
  const organizationStudentCounts = new Map<string, number>();
  const activeStudents = snapshot.students.filter(isActiveStudentAccount);

  const addStaffSeat = (
    email: string | undefined,
    status: "active" | "invited" | "suspended" | "deprovisioned",
    organizationUnitId?: string
  ) => {
    const normalizedEmail = email?.trim().toLowerCase();
    if (!normalizedEmail || !isBillableSeatStatus(status)) {
      return;
    }

    const existingSeat = staffSeatsByEmail.get(normalizedEmail);
    staffSeatsByEmail.set(normalizedEmail, {
      status: existingSeat?.status === "active" || status === "active" ? "active" : "invited",
      organizationUnitId: organizationUnitId || existingSeat?.organizationUnitId
    });
  };

  addStaffSeat(snapshot.user.email, "active");
  snapshot.teachers.forEach((teacher) =>
    addStaffSeat(teacher.email, teacher.status, teacher.organizationUnitId)
  );
  snapshot.invitations.forEach((invitation) => {
    if (invitation.status === "pending") {
      addStaffSeat(invitation.email, "invited", invitation.organizationUnitId);
    }
  });
  staffSeatsByEmail.forEach((seat) => {
    if (seat.organizationUnitId) {
      organizationTeacherCounts.set(
        seat.organizationUnitId,
        (organizationTeacherCounts.get(seat.organizationUnitId) ?? 0) + 1
      );
    }
  });
  activeStudents.forEach((student) => {
    if (student.organizationUnitId) {
      organizationStudentCounts.set(
        student.organizationUnitId,
        (organizationStudentCounts.get(student.organizationUnitId) ?? 0) + 1
      );
    }
  });

  const staffSeats = Array.from(staffSeatsByEmail.values());
  const activeTeacherSeats = staffSeats.filter((seat) => seat.status === "active").length;
  const invitedTeacherSeats = staffSeats.filter((seat) => seat.status === "invited").length;
  const implementationChecklist = snapshot.implementationChecklist ?? [];
  const completedImplementationSteps = implementationChecklist.filter(
    (item) => item.status === "completed"
  ).length;
  const requiredRemaining = implementationChecklist.filter(
    (item) => item.required && item.status !== "completed"
  ).length;
  const nextMilestone = implementationChecklist
    .filter((item) => item.required && item.status !== "completed")
    .sort((a, b) => {
      const aTime = a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
      const bTime = b.dueAt ? new Date(b.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
      return aTime - bTime;
    })[0]?.title;

  const nextSnapshot = {
    ...snapshot,
    implementationSummary: {
      total: implementationChecklist.length,
      completed: completedImplementationSteps,
      blocked: implementationChecklist.filter((item) => item.status === "blocked").length,
      requiredRemaining,
      percentComplete: implementationChecklist.length
        ? Math.round((completedImplementationSteps / implementationChecklist.length) * 100)
        : 0,
      nextMilestone
    },
    planUsage: {
      tenantId: snapshot.tenant.id,
      plan: snapshot.tenant.plan,
      billingStatus: snapshot.tenant.billingStatus,
      teacherSeatsUsed: activeTeacherSeats + invitedTeacherSeats,
      activeTeacherSeats,
      invitedTeacherSeats,
      teacherSeatLimit: snapshot.tenant.seatLimit,
      studentsUsed: activeStudents.length,
      studentLimit: snapshot.tenant.studentLimit,
      organizationUsage: snapshot.organizationUnits.map((unit) => ({
        organizationUnitId: unit.id,
        organizationUnitName: unit.name,
        teacherSeatsUsed: organizationTeacherCounts.get(unit.id) ?? 0,
        teacherSeatLimit: unit.teacherSeatLimit,
        studentsUsed: organizationStudentCounts.get(unit.id) ?? 0,
        studentLimit: unit.studentLimit
      })),
      updatedAt: new Date().toISOString()
    },
    analytics: {
      ...snapshot.analytics,
      activeTeachers: snapshot.teachers.filter((teacher) => teacher.status === "active").length,
      activeStudents: activeStudents.length,
      approvalQueueCount: snapshot.approvals.filter(
        (approval) => approval.status === "pending"
      ).length
    }
  };

  return {
    ...nextSnapshot,
    launchReadiness: buildLocalLaunchReadiness(nextSnapshot)
  };
}


function localReviewTaskSlaHours(approval: EnterpriseSnapshot["approvals"][number]) {
  if (approval.requestType === "session_policy_exception") {
    return 4;
  }

  return approval.requestType === "template_version" ? 24 : 48;
}

function localReviewTaskDueAt(approval: EnterpriseSnapshot["approvals"][number]) {
  const submittedAt = new Date(approval.submittedAt).getTime();
  const baseTime = Number.isFinite(submittedAt) ? submittedAt : Date.now();

  return new Date(baseTime + localReviewTaskSlaHours(approval) * 60 * 60 * 1000).toISOString();
}

function localReviewTaskStatusWithSla(
  task: ReviewTask,
  referenceTime = Date.now()
): ReviewTask["status"] {
  if (task.status === "completed" || task.status === "blocked") {
    return task.status;
  }

  const dueTime = new Date(task.dueAt).getTime();
  if (Number.isFinite(dueTime) && dueTime < referenceTime) {
    return "overdue";
  }

  return task.status === "overdue" ? "open" : task.status;
}

function localReviewTaskPriorityForApproval(
  approval: EnterpriseSnapshot["approvals"][number],
  dueAt: string,
  referenceTime = Date.now()
): ReviewTask["priority"] {
  const dueTime = new Date(dueAt).getTime();
  const remainingHours = Number.isFinite(dueTime)
    ? (dueTime - referenceTime) / (60 * 60 * 1000)
    : 999;

  if (
    remainingHours <= 0 ||
    approval.requestType === "template_version" ||
    approval.requestType === "session_policy_exception"
  ) {
    return "urgent";
  }

  if (remainingHours <= 12 || approval.riskFlags.length >= 2) {
    return "high";
  }

  return approval.riskFlags.length ? "normal" : "low";
}

function localReviewNotificationSeverity(priority: ReviewTask["priority"]) {
  if (priority === "urgent") {
    return "critical" as const;
  }

  return priority === "high" ? "warning" as const : "info" as const;
}

function buildLocalReviewTaskForApproval(
  approval: EnterpriseSnapshot["approvals"][number],
  tenantId = enterpriseSnapshot.tenant.id
): ReviewTask {
  const dueAt = localReviewTaskDueAt(approval);
  const priority = localReviewTaskPriorityForApproval(approval, dueAt);

  return {
    id: `local_task_review_${approval.id}`,
    tenantId: approval.tenantId ?? tenantId,
    approvalId: approval.id,
    approvalRequestType: approval.requestType ?? "resource",
    title:
      approval.requestType === "template_version"
        ? `Review ${approval.templateTitle ?? approval.title} v${approval.templateVersion ?? "?"}`
        : approval.requestType === "session_policy_exception"
          ? `Review session policy exception for ${approval.title}`
        : `Review ${approval.title}`,
    taskType:
      approval.requestType === "template_version"
        ? "template_version_approval"
        : approval.requestType === "session_policy_exception"
          ? "session_policy_exception_approval"
        : "resource_approval",
    status: "open",
    priority,
    assignedRole: approval.requestType === "session_policy_exception" ? "owner" : "curriculum_lead",
    organizationUnitId: approval.organizationUnitId,
    organizationUnitName: approval.organizationUnitName,
    dueAt,
    createdAt: approval.submittedAt,
    sourceTemplateId: approval.templateId,
    sourceTemplateVersion: approval.templateVersion,
    sourceTemplateVersionId: approval.templateVersionId,
    notificationId: `local_notification_review_${approval.id}`,
    slaHours: localReviewTaskSlaHours(approval),
    escalationNote:
      approval.requestType === "session_policy_exception"
        ? "Session policy exception requires owner review, mobile recovery, and expiry evidence."
        : priority === "urgent"
        ? "SLA is under pressure; assign a curriculum reviewer before the due time."
        : undefined
  };
}

function buildLocalReviewNotification(
  task: ReviewTask,
  approval: EnterpriseSnapshot["approvals"][number],
  tenantId = enterpriseSnapshot.tenant.id
) {
  return {
    id: task.notificationId ?? `local_notification_review_${approval.id}`,
    tenantId: task.tenantId ?? approval.tenantId ?? tenantId,
    category: approval.requestType === "session_policy_exception" ? "security" as const : "review_queue" as const,
    severity: localReviewNotificationSeverity(task.priority),
    status: "unread" as const,
    title:
      task.priority === "urgent"
        ? approval.requestType === "session_policy_exception"
          ? "Session policy exception needs owner review"
          : "Curriculum review SLA needs attention"
        : "Curriculum review queued",
    message: `${approval.title} is waiting for ${
      approval.requestType === "template_version"
        ? "template version"
        : approval.requestType === "session_policy_exception"
          ? "session policy exception"
          : "resource"
    } review.`,
    entityType: "review_task" as const,
    entityId: task.id,
    createdAt: task.createdAt
  };
}

export function createLocalReviewTaskArtifacts(
  approval: EnterpriseSnapshot["approvals"][number],
  tenantId = enterpriseSnapshot.tenant.id
) {
  const task = buildLocalReviewTaskForApproval(approval, tenantId);

  return {
    task,
    notification: buildLocalReviewNotification(task, approval, tenantId)
  };
}

export function normalizeLocalReviewTasks(
  tasks: ReviewTask[] | undefined,
  approvals: EnterpriseSnapshot["approvals"],
  tenantId: string
): ReviewTask[] {
  const approvalById = new Map(approvals.map((approval) => [approval.id, approval]));
  const referenceTime = Date.now();
  const seenApprovalIds = new Set<string>();
  const normalizedTasks = (tasks ?? enterpriseSnapshot.reviewTasks).map((task) => {
    const approval = approvalById.get(task.approvalId);
    const dueAt = task.dueAt || (approval ? localReviewTaskDueAt(approval) : new Date().toISOString());
    const nextStatus =
      approval && approval.status !== "pending" && task.status !== "completed" && task.status !== "blocked"
        ? "completed"
        : localReviewTaskStatusWithSla({ ...task, dueAt }, referenceTime);

    seenApprovalIds.add(task.approvalId);

    return {
      ...task,
      tenantId: task.tenantId ?? tenantId,
      approvalRequestType: task.approvalRequestType ?? approval?.requestType ?? "resource",
      taskType:
        task.taskType ??
        (approval?.requestType === "template_version"
          ? "template_version_approval"
          : approval?.requestType === "session_policy_exception"
            ? "session_policy_exception_approval"
            : "resource_approval"),
      status: nextStatus,
      priority: task.priority ?? (approval ? localReviewTaskPriorityForApproval(approval, dueAt) : "normal"),
      assignedRole:
        task.assignedRole ??
        (approval?.requestType === "session_policy_exception" ? "owner" : "curriculum_lead"),
      organizationUnitId: task.organizationUnitId ?? approval?.organizationUnitId,
      organizationUnitName: task.organizationUnitName ?? approval?.organizationUnitName,
      dueAt,
      createdAt: task.createdAt || approval?.submittedAt || new Date().toISOString(),
      completedAt:
        nextStatus === "completed" ? task.completedAt ?? new Date().toISOString() : task.completedAt,
      sourceTemplateId: task.sourceTemplateId ?? approval?.templateId,
      sourceTemplateVersion: task.sourceTemplateVersion ?? approval?.templateVersion,
      sourceTemplateVersionId: task.sourceTemplateVersionId ?? approval?.templateVersionId,
      slaHours: task.slaHours ?? (approval ? localReviewTaskSlaHours(approval) : 48)
    };
  });
  const backfilledTasks = approvals
    .filter((approval) => approval.status === "pending" && !seenApprovalIds.has(approval.id))
    .map((approval) => buildLocalReviewTaskForApproval(approval, tenantId));
  const statusRank: Record<ReviewTask["status"], number> = {
    overdue: 0,
    open: 1,
    in_progress: 2,
    blocked: 3,
    completed: 4
  };

  return [...backfilledTasks, ...normalizedTasks].sort((a, b) => {
    const rankDiff = statusRank[a.status] - statusRank[b.status];

    if (rankDiff !== 0) {
      return rankDiff;
    }

    return new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();
  });
}

export function defaultLocalLaunchReadinessNote(snapshot: EnterpriseSnapshot): string {
  return `Launch readiness hardened by ${snapshot.user.name}; required checklist, review queue, and billing readiness were verified.`;
}

export function selectLocalRequiredLaunchChecklistItems(
  snapshot: EnterpriseSnapshot
): EnterpriseSnapshot["implementationChecklist"] {
  return snapshot.implementationChecklist.filter(
    (item) => item.required && item.status !== "completed"
  );
}

export function selectLocalPendingLaunchApprovals(
  snapshot: EnterpriseSnapshot
): EnterpriseSnapshot["approvals"] {
  return snapshot.approvals.filter((approval) => approval.status === "pending");
}

export function selectLocalActiveReviewTaskIdsForPendingApprovals(
  snapshot: EnterpriseSnapshot
): string[] {
  const pendingApprovals = selectLocalPendingLaunchApprovals(snapshot);

  return normalizeLocalReviewTasks(snapshot.reviewTasks, snapshot.approvals, snapshot.tenant.id)
    .filter(
      (task) =>
        pendingApprovals.some((approval) => approval.id === task.approvalId) &&
        task.status !== "completed" &&
        task.status !== "blocked"
    )
    .map((task) => task.id);
}

export function buildLocalLaunchBillingActivationInput(input: {
  actorEmail?: string;
  request: HardenEnterpriseLaunchReadinessInput;
  snapshot: EnterpriseSnapshot;
}): UpdateTenantPlanInput | undefined {
  if (
    input.request.activateBilling === false ||
    input.snapshot.tenant.billingStatus === "active"
  ) {
    return undefined;
  }

  return {
    plan: input.snapshot.tenant.plan,
    billingStatus: "active",
    billingEmail:
      input.snapshot.tenant.billingEmail ?? input.actorEmail ?? "billing@northview.edu",
    seatLimit: input.snapshot.tenant.seatLimit,
    studentLimit: input.snapshot.tenant.studentLimit,
    renewalAt: input.snapshot.tenant.renewalAt
  };
}

export async function runLocalLaunchReadinessHardening({
  actorEmail,
  buildProcurementReadiness,
  buildTrustEvidence,
  getSnapshot,
  hardenAccessReviewReadiness,
  hardenAiSafetyReadiness,
  hardenDataGovernanceReadiness,
  hardenIdpDirectoryReadiness,
  hardenPolicyReadiness,
  hardenSsoReadiness,
  input = {},
  updateApprovalStatus,
  updateImplementationChecklistItem,
  updateTenantPlan
}: RunLocalLaunchReadinessHardeningInput): Promise<HardenEnterpriseLaunchReadinessResult> {
  const note = input.note?.trim() || defaultLocalLaunchReadinessNote(getSnapshot());

  await hardenSsoReadiness({});
  await hardenIdpDirectoryReadiness({});
  await hardenAccessReviewReadiness({ completionNote: note });
  await hardenDataGovernanceReadiness({ subjectRequestStatus: "fulfilled" });
  await hardenPolicyReadiness({ note });
  await hardenAiSafetyReadiness({ reviewNote: note });

  const completedChecklistItemIds: string[] = [];

  for (const item of selectLocalRequiredLaunchChecklistItems(getSnapshot())) {
    await updateImplementationChecklistItem({
      id: item.id,
      status: "completed"
    });
    completedChecklistItemIds.push(item.id);
  }

  const activeReviewTaskIds = selectLocalActiveReviewTaskIdsForPendingApprovals(getSnapshot());
  const approvedApprovalIds: string[] = [];

  for (const approval of selectLocalPendingLaunchApprovals(getSnapshot())) {
    await updateApprovalStatus(approval.id, "approved");
    approvedApprovalIds.push(approval.id);
  }

  let billingActivated = false;
  const billingInput = buildLocalLaunchBillingActivationInput({
    actorEmail,
    request: input,
    snapshot: getSnapshot()
  });

  if (billingInput) {
    await updateTenantPlan(billingInput);
    billingActivated = true;
  }

  const finalSnapshot = getSnapshot();

  return {
    snapshot: finalSnapshot,
    completedChecklistItemIds,
    approvedApprovalIds,
    completedReviewTaskIds: activeReviewTaskIds.filter((taskId) =>
      finalSnapshot.reviewTasks.some((task) => task.id === taskId && task.status === "completed")
    ),
    billingActivated,
    procurementReadiness: buildProcurementReadiness(),
    trustEvidence: buildTrustEvidence()
  };
}

export async function runLocalLaunchApprovalHardening({
  activateTenantLaunch,
  buildLaunchEvidence,
  buildProcurementReadiness,
  buildTrustEvidence,
  getSnapshot,
  hardenLaunchReadiness,
  input = {},
  signOffTenantLaunch
}: RunLocalLaunchApprovalHardeningInput): Promise<HardenEnterpriseLaunchApprovalResult> {
  const note = input.note?.trim() || defaultLocalLaunchReadinessNote(getSnapshot());
  const readinessResult = await hardenLaunchReadiness({
    note,
    activateBilling: input.activateBilling
  });
  let tenantActivated = false;

  if (getSnapshot().tenant.status !== "active") {
    await activateTenantLaunch({
      acknowledgeWarnings: input.acknowledgeWarnings ?? true
    });
    tenantActivated = true;
  }

  let launchEvidence = buildLaunchEvidence();
  let ownerSignedOff = false;

  if (launchEvidence.ownerSignOff.status !== "signed_off") {
    launchEvidence = await signOffTenantLaunch({
      acknowledgeWarnings: input.acknowledgeWarnings ?? true,
      acknowledgeCriticalRisks: input.acknowledgeCriticalRisks ?? true,
      note
    });
    ownerSignedOff = true;
  }

  return {
    snapshot: getSnapshot(),
    completedChecklistItemIds: readinessResult.completedChecklistItemIds,
    approvedApprovalIds: readinessResult.approvedApprovalIds,
    completedReviewTaskIds: readinessResult.completedReviewTaskIds,
    billingActivated: readinessResult.billingActivated,
    tenantActivated,
    ownerSignedOff,
    launchEvidence,
    procurementReadiness: buildProcurementReadiness(),
    trustEvidence: buildTrustEvidence()
  };
}
