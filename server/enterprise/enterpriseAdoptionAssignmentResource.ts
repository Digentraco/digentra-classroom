import type {
  Assignment,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import type { GeneratedResource } from "../../src/features/resource-generation/types";

export function resourceTypeLabel(resourceType: Assignment["resourceType"]): string {
  return resourceType
    .split("_")
    .map((word) => `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`)
    .join(" ");
}

export function buildAdoptionAssignmentResource(
  snapshot: EnterpriseSnapshot,
  assignment: Assignment,
  now: string
): GeneratedResource {
  const classroom = snapshot.classrooms.find((item) => item.id === assignment.classroomId);
  const subject = classroom?.subjectFocus[0] ?? "general";
  const gradeLevel = classroom?.gradeLevel ?? "Adult / General";
  const resourceType = resourceTypeLabel(assignment.resourceType);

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
