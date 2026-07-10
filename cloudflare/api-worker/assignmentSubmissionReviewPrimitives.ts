import {
  assignmentSubmissionIdentifier,
  assignmentSubmissionPayloadError,
  assignmentSubmissionText
} from "./assignmentSubmissionPrimitives";
import { isRecord } from "./requestPrimitives";

export type WorkerAssignmentSubmissionReviewRubricScoreInput = {
  criterionId: string;
  feedback?: string;
  score: number;
};

export type WorkerAssignmentSubmissionReviewInput = {
  feedback: string;
  maxScore: number;
  returnToStudent?: boolean;
  rubricScores?: WorkerAssignmentSubmissionReviewRubricScoreInput[];
  score: number;
};

export function assignmentSubmissionReviewScore(value: unknown, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  return value;
}

export function optionalAssignmentSubmissionReviewBoolean(value: unknown): boolean | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (typeof value !== "boolean") {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  return value;
}

export function assignmentSubmissionReviewRubricScoreInput(
  value: unknown
): WorkerAssignmentSubmissionReviewRubricScoreInput {
  if (
    !isRecord(value) ||
    Object.keys(value).some((key) =>
      key !== "criterionId" &&
      key !== "feedback" &&
      key !== "score"
    )
  ) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  const feedback = value.feedback === undefined ||
    value.feedback === null ||
    (typeof value.feedback === "string" && !value.feedback.trim())
    ? undefined
    : assignmentSubmissionText(value.feedback, 300);

  return {
    criterionId: assignmentSubmissionIdentifier(value.criterionId),
    ...(feedback ? { feedback } : {}),
    score: assignmentSubmissionReviewScore(value.score, 0, 100)
  };
}

export async function assignmentSubmissionReviewInputFromRequest(
  request: Request
): Promise<WorkerAssignmentSubmissionReviewInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 8192) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 8192) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  if (
    !isRecord(parsed) ||
    Object.keys(parsed).some((key) =>
      key !== "feedback" &&
      key !== "maxScore" &&
      key !== "returnToStudent" &&
      key !== "rubricScores" &&
      key !== "score"
    )
  ) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  const score = assignmentSubmissionReviewScore(parsed.score, 0, 100);
  const maxScore = assignmentSubmissionReviewScore(parsed.maxScore, 1, 100);

  if (score > maxScore) {
    throw assignmentSubmissionPayloadError(400, "invalid_request_body");
  }

  if (parsed.rubricScores !== undefined) {
    if (!Array.isArray(parsed.rubricScores) || parsed.rubricScores.length > 8) {
      throw assignmentSubmissionPayloadError(400, "invalid_request_body");
    }
  }

  const rubricScores = Array.isArray(parsed.rubricScores)
    ? parsed.rubricScores.map(assignmentSubmissionReviewRubricScoreInput)
    : undefined;
  const returnToStudent = optionalAssignmentSubmissionReviewBoolean(parsed.returnToStudent);

  return {
    feedback: assignmentSubmissionText(parsed.feedback, 1200),
    maxScore,
    ...(returnToStudent !== undefined ? { returnToStudent } : {}),
    ...(rubricScores?.length ? { rubricScores } : {}),
    score
  };
}
