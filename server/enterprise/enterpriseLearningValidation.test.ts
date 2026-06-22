import { describe, expect, it } from "vitest";
import type { GeneratedResource } from "../../src/features/resource-generation/types";
import {
  validateCreateAssignmentInput,
  validateCreateStudentSubmissionInput,
  validateHardenEnterpriseLmsReadinessInput,
  validateLearningWorkflowActor,
  validateReadStudentAssignmentsInput,
  validateRetryLmsSyncRunInput,
  validateReviewStudentSubmissionInput,
  validateSyncAssignmentToLmsInput,
  validateUpdateAssignmentDeliveryInput,
  validateUpsertAssignmentRubricInput
} from "./enterpriseLearningValidation";

function generatedResource(overrides: Partial<GeneratedResource> = {}): GeneratedResource {
  return {
    answerKey: [],
    createdAt: "2026-06-21T00:00:00.000Z",
    gradeLevel: "6",
    id: "resource_unit",
    input: {
      colorMode: "color",
      detailLevel: "standard",
      difficulty: "medium",
      gradeLevel: "6",
      includeAnswerKey: true,
      questionCount: 5,
      resourceType: "worksheet",
      subject: "science",
      topic: "ecosystems",
      visualStyle: "clean"
    },
    questions: [],
    resourceType: "worksheet",
    sections: [
      {
        body: "Explain how energy moves through an ecosystem.",
        heading: "Investigation",
        items: ["Observe", "Explain"]
      }
    ],
    subject: "science",
    title: "Ecosystem Energy",
    vocabulary: [],
    ...overrides
  };
}

describe("enterprise learning validation", () => {
  it("validates learning workflow actors before domain work", () => {
    expect(
      validateLearningWorkflowActor({
        id: " teacher_unit ",
        roles: ["teacher"],
        tenantId: " tenant_unit "
      })
    ).toEqual({
      id: "teacher_unit",
      roles: ["teacher"],
      tenantId: "tenant_unit"
    });

    for (const [attempt, message] of [
      [
        () =>
          validateLearningWorkflowActor({
            id: "teacher/unit",
            roles: ["teacher"],
            tenantId: "tenant_unit"
          }),
        "Enterprise learning workflow actor is invalid"
      ],
      [
        () =>
          validateLearningWorkflowActor({
            id: "teacher_unit",
            roles: ["super_admin"],
            tenantId: "tenant_unit"
          }),
        "Enterprise learning workflow actor is invalid"
      ],
      [
        () =>
          validateLearningWorkflowActor({
            id: "teacher_unit",
            roles: ["teacher"],
            tenantId: "tenant_unit\nspoof"
          }),
        "Enterprise learning workflow actor is invalid"
      ]
    ] as const) {
      expect(attempt).toThrow(message);
    }
  });

  it("accepts canonical assignment creation, delivery, and rubric inputs", () => {
    expect(
      validateCreateAssignmentInput({
        approvalId: " approval_unit ",
        classroomId: " classroom_unit ",
        dueAt: "2026-06-30T00:00:00.000Z",
        resource: generatedResource({ id: " resource_unit " }),
        resourceType: "worksheet",
        title: " Ecosystem worksheet "
      })
    ).toMatchObject({
      approvalId: "approval_unit",
      classroomId: "classroom_unit",
      dueAt: "2026-06-30T00:00:00.000Z",
      resourceType: "worksheet",
      title: "Ecosystem worksheet"
    });

    expect(
      validateUpdateAssignmentDeliveryInput({
        action: "publish",
        assignmentId: " assignment_unit ",
        note: " Ready for LMS "
      })
    ).toEqual({
      action: "publish",
      assignmentId: "assignment_unit",
      note: "Ready for LMS"
    });

    expect(
      validateUpsertAssignmentRubricInput({
        assignmentId: " assignment_unit ",
        criteria: [
          {
            description: " Explain with evidence ",
            id: " criterion_unit ",
            label: " Evidence ",
            maxScore: 4,
            standardIds: [" standard_unit "]
          }
        ],
        standardIds: [" standard_unit "],
        title: " Ecosystem rubric "
      })
    ).toEqual({
      assignmentId: "assignment_unit",
      criteria: [
        {
          description: "Explain with evidence",
          id: "criterion_unit",
          label: "Evidence",
          maxScore: 4,
          standardIds: ["standard_unit"]
        }
      ],
      standardIds: ["standard_unit"],
      title: "Ecosystem rubric"
    });
  });

  it("rejects malformed assignment, delivery, and rubric inputs before learning work", () => {
    for (const [attempt, message] of [
      [
        () =>
          validateCreateAssignmentInput({
            classroomId: "classroom_unit",
            dueAt: "2026-06-30T00:00:00.000Z",
            resource: generatedResource(),
            resourceType: "worksheet",
            tenantId: "tenant_spoof",
            title: "Ecosystem worksheet"
          }),
        "Enterprise assignment creation input is invalid"
      ],
      [
        () =>
          validateCreateAssignmentInput({
            classroomId: "classroom/unit",
            dueAt: "2026-06-30T00:00:00.000Z",
            resource: generatedResource(),
            resourceType: "worksheet",
            title: "Ecosystem worksheet"
          }),
        "Enterprise assignment creation input is invalid"
      ],
      [
        () =>
          validateCreateAssignmentInput({
            classroomId: "classroom_unit",
            dueAt: "not-a-date",
            resource: generatedResource({ title: "" }),
            resourceType: "worksheet",
            title: "Ecosystem worksheet"
          }),
        "Enterprise assignment creation input is invalid"
      ],
      [
        () =>
          validateUpdateAssignmentDeliveryInput({
            action: "delete",
            assignmentId: "assignment_unit"
          }),
        "Enterprise assignment delivery input is invalid"
      ],
      [
        () =>
          validateUpdateAssignmentDeliveryInput({
            action: "publish",
            assignmentId: "assignment_unit",
            note: "Bad\u0000note"
          }),
        "Enterprise assignment delivery input is invalid"
      ],
      [
        () =>
          validateUpsertAssignmentRubricInput({
            assignmentId: "assignment_unit",
            criteria: [
              {
                description: "Explain",
                label: "Evidence",
                maxScore: 21
              }
            ],
            title: "Rubric"
          }),
        "Enterprise assignment rubric input is invalid"
      ]
    ] as const) {
      expect(attempt).toThrow(message);
    }
  });

  it("validates student read, submission, and review inputs", () => {
    expect(validateReadStudentAssignmentsInput({ studentId: " student_unit " })).toEqual({
      studentId: "student_unit"
    });

    expect(
      validateCreateStudentSubmissionInput({
        assignmentId: " assignment_unit ",
        responseText: " My ecosystem answer ",
        studentId: " student_unit "
      })
    ).toEqual({
      assignmentId: "assignment_unit",
      responseText: "My ecosystem answer",
      studentId: "student_unit"
    });

    expect(
      validateReviewStudentSubmissionInput({
        feedback: " Strong evidence ",
        maxScore: 10,
        returnToStudent: true,
        rubricScores: [
          {
            criterionId: " criterion_unit ",
            feedback: " Clear explanation ",
            score: 4
          }
        ],
        score: 8,
        submissionId: " submission_unit "
      })
    ).toEqual({
      feedback: "Strong evidence",
      maxScore: 10,
      returnToStudent: true,
      rubricScores: [
        {
          criterionId: "criterion_unit",
          feedback: "Clear explanation",
          score: 4
        }
      ],
      score: 8,
      submissionId: "submission_unit"
    });

    for (const [attempt, message] of [
      [
        () => validateReadStudentAssignmentsInput({ studentId: "student/unit" }),
        "Enterprise student assignments read input is invalid"
      ],
      [
        () =>
          validateCreateStudentSubmissionInput({
            assignmentId: "assignment_unit",
            responseText: "Bad\u0007response",
            studentId: "student_unit"
          }),
        "Enterprise student submission creation input is invalid"
      ],
      [
        () =>
          validateReviewStudentSubmissionInput({
            feedback: "Needs revision",
            maxScore: 10,
            score: 11,
            submissionId: "submission_unit"
          }),
        "Enterprise student submission review input is invalid"
      ],
      [
        () =>
          validateReviewStudentSubmissionInput({
            feedback: "Needs revision",
            maxScore: 10,
            rubricScores: Array.from({ length: 9 }, () => ({
              criterionId: "criterion_unit",
              score: 1
            })),
            score: 5,
            submissionId: "submission_unit"
          }),
        "Enterprise student submission review input is invalid"
      ]
    ] as const) {
      expect(attempt).toThrow(message);
    }
  });

  it("validates LMS sync, retry, and readiness hardening inputs", () => {
    expect(
      validateSyncAssignmentToLmsInput({
        assignmentId: " assignment_unit ",
        integrationId: " canvas_unit "
      })
    ).toEqual({
      assignmentId: "assignment_unit",
      integrationId: "canvas_unit"
    });

    expect(
      validateRetryLmsSyncRunInput({
        integrationId: " canvas_unit ",
        runId: " run_unit "
      })
    ).toEqual({
      integrationId: "canvas_unit",
      runId: "run_unit"
    });

    expect(
      validateHardenEnterpriseLmsReadinessInput({
        completeChecklist: true,
        integrationId: " canvas_unit ",
        note: " Evidence packet reviewed ",
        retryFailedRuns: true,
        syncDeliveredAssignments: true
      })
    ).toEqual({
      completeChecklist: true,
      integrationId: "canvas_unit",
      note: "Evidence packet reviewed",
      retryFailedRuns: true,
      syncDeliveredAssignments: true
    });

    for (const [attempt, message] of [
      [
        () =>
          validateSyncAssignmentToLmsInput({
            assignmentId: "assignment/unit",
            integrationId: "canvas_unit"
          }),
        "Enterprise LMS assignment sync input is invalid"
      ],
      [
        () =>
          validateRetryLmsSyncRunInput({
            integrationId: "canvas/unit",
            runId: "run_unit"
          }),
        "Enterprise LMS sync retry input is invalid"
      ],
      [
        () => validateHardenEnterpriseLmsReadinessInput({ integrationId: "canvas_unit" }),
        "Enterprise LMS readiness hardening input is invalid"
      ],
      [
        () =>
          validateHardenEnterpriseLmsReadinessInput({
            note: "Bad\u0000note",
            syncDeliveredAssignments: true
          }),
        "Enterprise LMS readiness hardening input is invalid"
      ]
    ] as const) {
      expect(attempt).toThrow(message);
    }
  });
});
