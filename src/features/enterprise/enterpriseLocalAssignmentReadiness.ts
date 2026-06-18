import {
  Assignment,
  AssignmentDeliveryReadiness,
  EnterpriseSnapshot
} from "./types";

export function buildLocalAssignmentReadiness(
  snapshot: EnterpriseSnapshot,
  assignment: Assignment,
  currentTimeMs = Date.now()
): AssignmentDeliveryReadiness {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const recommendedActions: string[] = [];
  const classroom = snapshot.classrooms.find((item) => item.id === assignment.classroomId);
  const resourceReady = Boolean(assignment.resource);
  const approvalReady =
    !snapshot.securityPolicy.requireApprovalBeforeSharing ||
    assignment.approvalStatus === "approved";
  const lmsReady =
    assignment.lmsSyncStatus === "synced" ||
    snapshot.integrations.some((integration) => integration.status === "connected");
  const dueTime = new Date(assignment.dueAt).getTime();
  const dueDateReady = Number.isFinite(dueTime) && dueTime >= currentTimeMs;
  const deliveredAtMs = assignment.deliveredAt ? new Date(assignment.deliveredAt).getTime() : NaN;
  const studentDeliveryRequested = Boolean(
    assignment.studentVisible || assignment.deliveryStatus === "delivered"
  );
  const persistedStudentDelivery = Boolean(
    (assignment.studentVisible || assignment.deliveryStatus === "delivered") &&
      Number.isFinite(deliveredAtMs) &&
      deliveredAtMs < currentTimeMs
  );

  if (!classroom) {
    blockers.push("Classroom is missing.");
  }
  if (!resourceReady) {
    blockers.push("Attach a generated resource before delivery.");
    recommendedActions.push("Open the assignment draft and attach a classroom-ready resource.");
  }
  if (!approvalReady) {
    blockers.push("Approved curriculum review is required before students can see this assignment.");
    recommendedActions.push("Submit or approve the resource before publishing.");
  }
  if (!snapshot.securityPolicy.allowStudentSelfAccess) {
    blockers.push("Student self-access is disabled for this tenant.");
    recommendedActions.push("Enable student access in tenant security policy or deliver through LMS only.");
  }
  if (!persistedStudentDelivery && !dueDateReady) {
    blockers.push("Due date must be in the future before publishing.");
    recommendedActions.push("Set a future due date.");
  }
  if (!lmsReady) {
    warnings.push("LMS is not connected or synced.");
    recommendedActions.push("Connect or sync an LMS integration before classroom handoff.");
  }

  const studentVisible = Boolean(
    !blockers.length &&
      studentDeliveryRequested
  );
  const status =
    assignment.status === "closed" || assignment.deliveryStatus === "closed"
      ? "closed"
      : blockers.length
        ? assignment.deliveryStatus === "delivered"
          ? "blocked"
          : "not_ready"
        : studentVisible
          ? "delivered"
          : "ready";

  return {
    status,
    studentVisible,
    resourceReady,
    approvalReady,
    lmsReady,
    dueDateReady,
    blockers,
    warnings,
    recommendedActions: Array.from(new Set(recommendedActions)).slice(0, 5)
  };
}

export function localResourceTypeLabel(resourceType: Assignment["resourceType"]): string {
  return resourceType
    .split("_")
    .map((word) => `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`)
    .join(" ");
}

export function buildLocalAdoptionAssignmentResource(
  snapshot: EnterpriseSnapshot,
  assignment: Assignment,
  now: string
): NonNullable<Assignment["resource"]> {
  const classroom = snapshot.classrooms.find((item) => item.id === assignment.classroomId);
  const subject = classroom?.subjectFocus[0] ?? "general";
  const gradeLevel = classroom?.gradeLevel ?? "Adult / General";
  const resourceType = localResourceTypeLabel(assignment.resourceType);

  return {
    id: `${assignment.id}_adoption_resource`,
    title: assignment.title,
    subtitle: `${gradeLevel} ${resourceType}`,
    gradeLevel,
    subject,
    resourceType,
    teacherNote: "Teacher note: Review this launch handoff resource before classroom use.",
    studentInstructions: "Complete the activity and be ready to discuss your answers in class.",
    sections: [
      {
        heading: "Launch Activity",
        body: `This ${resourceType.toLowerCase()} was prepared for the enterprise adoption handoff.`
      }
    ],
    questions: [],
    vocabulary: [],
    answerKey: [],
    governance: {
      evaluationId: `${assignment.id}_adoption_eval`,
      status: "cleared",
      riskLevel: "low",
      checkedAt: now,
      modelProvider: "demo",
      teacherReviewRequired: false,
      flags: [],
      provenance: {
        promptPolicyVersion: "digentra-resource-policy-2026-06",
        source: "structured_prompt",
        inputFingerprint: `${assignment.id}_adoption`
      },
      safetyNotice: "Generated classroom material should be reviewed by a teacher before use.",
      copyrightNotice: "No copyrighted source text was reproduced for this adoption handoff."
    },
    createdAt: now,
    input: {
      resourceType: assignment.resourceType,
      subject,
      gradeLevel,
      difficulty: "easy",
      detailLevel: "standard",
      questionCount: 5,
      includeAnswerKey: true,
      visualStyle: "clean",
      colorMode: "black_white",
      topic: assignment.title
    }
  };
}
