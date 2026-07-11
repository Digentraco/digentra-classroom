import type { WorkerAdoptionReadinessHardeningInput } from "./adoptionReadinessHardeningPrimitives";
import {
  approvalSubmissionResourceTypes,
  approvalSubmissionSubjects,
  type GeneratedResource
} from "./approvalSubmissionPrimitives";
import type {
  WorkerStudentAssignment,
  WorkerTemplateAssignmentClassroom
} from "./assignmentWriteModel";
import type { WorkerSessionAuthority } from "./sessionAuthority";

const adoptionAssignmentDueExtensionMs = 7 * 24 * 60 * 60 * 1000;

export function defaultWorkerAdoptionReadinessNote(input: {
  authority: WorkerSessionAuthority;
  requestBody: WorkerAdoptionReadinessHardeningInput;
}): string {
  return input.requestBody.note?.trim() ||
    `Adoption readiness hardened by ${input.authority.userName}; launch handoff, teacher enablement, classroom delivery, and LMS readiness were reconciled.`;
}

export function workerAdoptionReadinessMilestoneIds(
  input: WorkerAdoptionReadinessHardeningInput
): Set<string> {
  return new Set([
    "success_launch_gate",
    ...(input.completeTeacherEnablement === false ? [] : ["success_teacher_enablement"])
  ]);
}

export function workerAdoptionAssignmentDueAt(input: {
  assignment: Pick<WorkerStudentAssignment, "dueAt">;
  now: Date;
}): string {
  const dueAtMs = Date.parse(input.assignment.dueAt);
  const nowMs = input.now.getTime();

  if (Number.isFinite(dueAtMs) && dueAtMs >= nowMs) {
    return input.assignment.dueAt;
  }

  return new Date(nowMs + adoptionAssignmentDueExtensionMs).toISOString();
}

export function workerResourceTypeLabel(resourceType: string): string {
  return resourceType
    .split("_")
    .filter(Boolean)
    .map((word) => `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`)
    .join(" ") || "Worksheet";
}

export function workerAdoptionResourceType(assignment: WorkerStudentAssignment): string {
  const normalized = String(assignment.resourceType || "worksheet").toLowerCase();

  return approvalSubmissionResourceTypes.has(normalized) ? normalized : "worksheet";
}

export function workerAdoptionResourceSubject(
  classroom: WorkerTemplateAssignmentClassroom
): string {
  const normalized = (classroom.subjectFocus?.[0] ?? "general")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  return approvalSubmissionSubjects.has(normalized) ? normalized : "general";
}

export function buildWorkerAdoptionAssignmentResource(input: {
  assignment: WorkerStudentAssignment;
  classroom: WorkerTemplateAssignmentClassroom;
  now: string;
}): GeneratedResource {
  const resourceType = workerAdoptionResourceType(input.assignment);
  const subject = workerAdoptionResourceSubject(input.classroom);
  const gradeLevel = input.classroom.gradeLevel ?? "Adult / General";
  const resourceTypeLabel = workerResourceTypeLabel(resourceType);

  return {
    answerKey: [],
    createdAt: input.now,
    gradeLevel,
    governance: {
      checkedAt: input.now,
      copyrightNotice: "No copyrighted source text was reproduced for this adoption handoff.",
      evaluationId: `${input.assignment.id}_adoption_eval`,
      flags: [],
      modelProvider: "digentra-worker-adoption-hardening",
      provenance: {
        inputFingerprint: `${input.assignment.id}_adoption`,
        promptPolicyVersion: "digentra-resource-policy-2026-06",
        source: "structured_prompt"
      },
      riskLevel: "low",
      safetyNotice: "Generated classroom material should be reviewed by a teacher before use.",
      status: "cleared",
      teacherReviewRequired: false
    },
    id: `${input.assignment.id}_adoption_resource`,
    input: {
      colorMode: "black_white",
      detailLevel: "standard",
      difficulty: "easy",
      gradeLevel,
      includeAnswerKey: true,
      questionCount: 5,
      resourceType,
      subject,
      topic: input.assignment.title,
      visualStyle: "clean"
    },
    questions: [],
    resourceType: resourceTypeLabel,
    sections: [
      {
        body: `This ${resourceTypeLabel.toLowerCase()} was prepared for the enterprise adoption handoff.`,
        heading: "Launch Activity"
      }
    ],
    studentInstructions: "Complete the activity and be ready to discuss your answers in class.",
    subject,
    subtitle: `${gradeLevel} ${resourceTypeLabel}`,
    teacherNote: "Teacher note: Review this launch handoff resource before classroom use.",
    title: input.assignment.title,
    vocabulary: []
  };
}
