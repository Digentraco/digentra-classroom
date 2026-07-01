import { API_BASE_URL } from "@/config/appConfig";
import {
  commitLocalEnterpriseAuditLog,
  commitLocalEnterpriseState,
  localEnterpriseState
} from "./enterpriseApiLocalState";
import {
  enterpriseFetch,
  enterpriseHeaders,
  enterpriseIdempotencyKey
} from "./enterpriseApiRuntime";
import {
  parseEnterpriseResponse,
  parseEnterpriseJsonPayload,
  parseEnterpriseSnapshotResponse
} from "./enterpriseApiResponse";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { runLocalAssignmentCreation } from "./enterpriseLocalAssignmentCreation";
import { runLocalAssignmentDeliveryUpdate } from "./enterpriseLocalAssignmentDelivery";
import { runLocalAssignmentLmsSync } from "./enterpriseLocalAssignmentLmsSync";
import { runLocalAssignmentRubricUpsert } from "./enterpriseLocalAssignmentRubric";
import { runLocalClassroomCreation } from "./enterpriseLocalClassroomCreation";
import { runLocalCurriculumStandardCreation } from "./enterpriseLocalCurriculumStandardCreation";
import { runLocalCurriculumStandardUpdate } from "./enterpriseLocalCurriculumStandardUpdate";
import { createLocalAuditLogEntry } from "./enterpriseLocalAuditLogEntry";
import { runLocalLmsSyncRetry } from "./enterpriseLocalLmsSyncRetry";
import { recomputeApprovalQueue } from "./enterpriseLocalLaunchReadiness";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import { runLocalStudentAssignmentRead } from "./enterpriseLocalStudentAssignments";
import { runLocalStudentCreation } from "./enterpriseLocalStudentCreation";
import { runLocalStudentSubmissionCreation } from "./enterpriseLocalStudentSubmissionCreation";
import { runLocalStudentSubmissionReview } from "./enterpriseLocalSubmissionReview";
import { runLocalTeacherSeatCreation } from "./enterpriseLocalTeacherSeatCreation";
import type { EnterpriseClassroomMutationWireResult } from "./enterpriseClassroomMutationResult";
import type { EnterpriseAssignmentCreationMutationWireResult } from "./enterpriseAssignmentCreationMutationResult";
import type { EnterpriseAssignmentDeliveryMutationWireResult } from "./enterpriseAssignmentDeliveryMutationResult";
import type { EnterpriseAssignmentLmsSyncMutationWireResult } from "./enterpriseAssignmentLmsSyncMutationResult";
import type { EnterpriseAssignmentRubricMutationWireResult } from "./enterpriseAssignmentRubricMutationResult";
import type { EnterpriseCurriculumStandardMutationWireResult } from "./enterpriseCurriculumStandardMutationResult";
import type { EnterpriseStudentSubmissionMutationWireResult } from "./enterpriseStudentSubmissionMutationResult";
import type { EnterpriseStudentMutationWireResult } from "./enterpriseStudentMutationResult";
import type { EnterpriseTeacherSeatMutationWireResult } from "./enterpriseTeacherSeatMutationResult";
import {
  buildCreateStudentSubmissionRequestBody,
  buildReviewStudentSubmissionRequestBody,
  buildUpdateAssignmentDeliveryRequestBody,
  buildUpdateCurriculumStandardRequestBody,
  buildUpsertAssignmentRubricRequestBody
} from "./enterpriseLearningRequest";
import {
  buildRetryLmsSyncRunRequestBody,
  buildSyncAssignmentToLmsRequestBody
} from "./enterpriseLmsSyncRequest";
import type {
  Assignment,
  ClassroomGroup,
  CreateAssignmentInput,
  CreateClassroomInput,
  CreateCurriculumStandardInput,
  CreateStudentInput,
  CreateStudentSubmissionInput,
  CreateTeacherSeatInput,
  EnterpriseSnapshot,
  RetryLmsSyncRunInput,
  ReviewStudentSubmissionInput,
  StudentAccount,
  SyncAssignmentToLmsInput,
  UpdateAssignmentDeliveryInput,
  UpdateCurriculumStandardInput,
  TeacherSeat,
  UpsertAssignmentRubricInput
} from "./types";

export async function fetchEnterpriseStudentAssignments(
  studentId: string
): Promise<Assignment[]> {
  if (!API_BASE_URL) {
    const result = runLocalStudentAssignmentRead({
      studentId,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseAuditLog(result.auditLog);

    return result.assignments;
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/students/${encodeURIComponent(studentId)}/assignments`,
    {
      headers: {
        ...enterpriseHeaders(true),
        "x-digentra-user-id": studentId
      }
    }
  );

  return parseEnterpriseResponse<Assignment[]>(response, "assignments");
}

export async function createEnterpriseAssignment(
  input: CreateAssignmentInput
): Promise<EnterpriseSnapshot | EnterpriseAssignmentCreationMutationWireResult> {
  if (!API_BASE_URL) {
    const result = runLocalAssignmentCreation({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/assignments`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  const payload = await parseEnterpriseJsonPayload(response);

  if (!response.ok || payload.success !== true) {
    throw new EnterpriseApiError(
      typeof payload.error === "string"
        ? payload.error
        : `Assignment creation failed with status ${response.status}.`
    );
  }

  if (payload.snapshot) {
    return withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot);
  }

  if (payload.result && typeof payload.result === "object" && "assignment" in payload.result) {
    return payload.result as EnterpriseAssignmentCreationMutationWireResult;
  }

  throw new EnterpriseApiError("Assignment creation response did not include a snapshot or result.");
}

export async function syncEnterpriseAssignmentToLms(
  input: SyncAssignmentToLmsInput
): Promise<EnterpriseSnapshot | EnterpriseAssignmentLmsSyncMutationWireResult> {
  if (!API_BASE_URL) {
    const result = runLocalAssignmentLmsSync({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/assignments/${input.assignmentId}/lms-sync`,
    {
      method: "POST",
      headers: {
        ...enterpriseHeaders(true),
        "Idempotency-Key": enterpriseIdempotencyKey("assignment-lms-sync")
      },
      body: JSON.stringify(buildSyncAssignmentToLmsRequestBody(input))
    }
  );

  const payload = await parseEnterpriseJsonPayload(response);

  if (!response.ok || payload.success !== true) {
    throw new EnterpriseApiError(
      typeof payload.error === "string"
        ? payload.error
        : `Assignment LMS sync failed with status ${response.status}.`
    );
  }

  if (payload.snapshot) {
    return withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot);
  }

  const result = payload.result;

  if (
    typeof result !== "object" ||
    result === null ||
    !("assignment" in result) ||
    !("lmsSyncRun" in result)
  ) {
    throw new EnterpriseApiError(
      `Assignment LMS sync failed with status ${response.status}.`
    );
  }

  return result as EnterpriseAssignmentLmsSyncMutationWireResult;
}

export async function retryEnterpriseLmsSyncRun(
  input: RetryLmsSyncRunInput
): Promise<EnterpriseSnapshot | EnterpriseAssignmentLmsSyncMutationWireResult> {
  if (!API_BASE_URL) {
    const result = runLocalLmsSyncRetry({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/lms-sync-runs/${encodeURIComponent(input.runId)}/retry`,
    {
      method: "POST",
      headers: {
        ...enterpriseHeaders(true),
        "Idempotency-Key": enterpriseIdempotencyKey("lms-sync-retry")
      },
      body: JSON.stringify(buildRetryLmsSyncRunRequestBody(input))
    }
  );

  const payload = await parseEnterpriseJsonPayload(response);

  if (!response.ok || payload.success !== true) {
    throw new EnterpriseApiError(
      typeof payload.error === "string"
        ? payload.error
        : `LMS sync retry failed with status ${response.status}.`
    );
  }

  if (payload.snapshot) {
    return withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot);
  }

  const result = payload.result;

  if (
    typeof result !== "object" ||
    result === null ||
    !("assignment" in result) ||
    !("lmsSyncRun" in result)
  ) {
    throw new EnterpriseApiError(`LMS sync retry failed with status ${response.status}.`);
  }

  return result as EnterpriseAssignmentLmsSyncMutationWireResult;
}

export async function updateEnterpriseAssignmentDelivery(
  input: UpdateAssignmentDeliveryInput
): Promise<EnterpriseSnapshot | EnterpriseAssignmentDeliveryMutationWireResult> {
  if (!API_BASE_URL) {
    const result = runLocalAssignmentDeliveryUpdate({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/assignments/${input.assignmentId}/delivery`,
    {
      method: "POST",
      headers: {
        ...enterpriseHeaders(true),
        "Idempotency-Key": enterpriseIdempotencyKey("assignment-delivery")
      },
      body: JSON.stringify(buildUpdateAssignmentDeliveryRequestBody(input))
    }
  );

  const payload = await parseEnterpriseJsonPayload(response);

  if (!response.ok || payload.success !== true) {
    throw new EnterpriseApiError(
      typeof payload.error === "string"
        ? payload.error
        : `Assignment delivery update failed with status ${response.status}.`
    );
  }

  if (payload.snapshot) {
    return withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot);
  }

  const result = payload.result;

  if (
    typeof result !== "object" ||
    result === null ||
    !("assignment" in result) ||
    !("blockers" in result) ||
    !("deliveryStatus" in result) ||
    !("studentVisible" in result) ||
    !("warnings" in result)
  ) {
    throw new EnterpriseApiError(
      `Assignment delivery update failed with status ${response.status}.`
    );
  }

  return result as EnterpriseAssignmentDeliveryMutationWireResult;
}

export async function upsertEnterpriseAssignmentRubric(
  input: UpsertAssignmentRubricInput
): Promise<EnterpriseSnapshot | EnterpriseAssignmentRubricMutationWireResult> {
  if (!API_BASE_URL) {
    const result = runLocalAssignmentRubricUpsert({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/assignments/${input.assignmentId}/rubric`,
    {
      method: "PUT",
      headers: enterpriseHeaders(true),
      body: JSON.stringify(buildUpsertAssignmentRubricRequestBody(input))
    }
  );

  const payload = await parseEnterpriseJsonPayload(response);

  if (!response.ok || payload.success !== true) {
    throw new EnterpriseApiError(
      typeof payload.error === "string"
        ? payload.error
        : `Assignment rubric update failed with status ${response.status}.`
    );
  }

  if (payload.snapshot) {
    return withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot);
  }

  const result = payload.result;

  if (
    typeof result !== "object" ||
    result === null ||
    !("assignmentId" in result) ||
    !("rubric" in result) ||
    !("standardIds" in result)
  ) {
    throw new EnterpriseApiError(
      `Assignment rubric update failed with status ${response.status}.`
    );
  }

  return result as EnterpriseAssignmentRubricMutationWireResult;
}

export async function createEnterpriseCurriculumStandard(
  input: CreateCurriculumStandardInput
): Promise<EnterpriseSnapshot | EnterpriseCurriculumStandardMutationWireResult> {
  if (!API_BASE_URL) {
    const result = runLocalCurriculumStandardCreation({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry,
      normalizeSnapshot: withEnterpriseSnapshotDefaults
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: localEnterpriseState.snapshot,
      standard: result.standard
    };
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/curriculum/standards`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  const payload = await response.clone().json().catch(() => undefined) as
    | {
        result?: EnterpriseCurriculumStandardMutationWireResult;
        snapshot?: EnterpriseSnapshot;
        success?: boolean;
      }
    | undefined;

  if (payload?.success === true && payload.snapshot) {
    return parseEnterpriseSnapshotResponse(response);
  }

  if (payload?.success !== true || !payload.result) {
    return parseEnterpriseSnapshotResponse(response);
  }

  return parseEnterpriseResponse<EnterpriseCurriculumStandardMutationWireResult>(
    response,
    "result"
  );
}

export async function updateEnterpriseCurriculumStandard(
  input: UpdateCurriculumStandardInput
): Promise<EnterpriseSnapshot | EnterpriseCurriculumStandardMutationWireResult> {
  if (!API_BASE_URL) {
    const result = runLocalCurriculumStandardUpdate({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry,
      normalizeSnapshot: withEnterpriseSnapshotDefaults
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: localEnterpriseState.snapshot,
      standard: result.standard
    };
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/curriculum/standards/${input.id}`,
    {
      method: "PATCH",
      headers: enterpriseHeaders(true),
      body: JSON.stringify(buildUpdateCurriculumStandardRequestBody(input))
    }
  );

  const payload = await response.clone().json().catch(() => undefined) as
    | {
        result?: EnterpriseCurriculumStandardMutationWireResult;
        snapshot?: EnterpriseSnapshot;
        success?: boolean;
      }
    | undefined;

  if (payload?.success === true && payload.snapshot) {
    return parseEnterpriseSnapshotResponse(response);
  }

  if (payload?.success !== true || !payload.result) {
    return parseEnterpriseSnapshotResponse(response);
  }

  return parseEnterpriseResponse<EnterpriseCurriculumStandardMutationWireResult>(
    response,
    "result"
  );
}

export async function createEnterpriseStudentSubmission(
  input: CreateStudentSubmissionInput
): Promise<EnterpriseSnapshot | EnterpriseStudentSubmissionMutationWireResult> {
  if (!API_BASE_URL) {
    const result = runLocalStudentSubmissionCreation({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/assignments/${input.assignmentId}/submissions`,
    {
      method: "POST",
      headers: enterpriseHeaders(true),
      body: JSON.stringify(buildCreateStudentSubmissionRequestBody(input))
    }
  );

  const payload = await parseEnterpriseJsonPayload(response);

  if (!response.ok || payload.success !== true) {
    throw new EnterpriseApiError(
      `Enterprise student submission failed with status ${response.status}.`,
      {
        code: typeof payload.error === "string" ? payload.error : undefined,
        status: response.status
      }
    );
  }

  if ("result" in payload) {
    return payload.result as EnterpriseStudentSubmissionMutationWireResult;
  }

  if ("snapshot" in payload) {
    return withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot);
  }

  throw new EnterpriseApiError("Enterprise student submission response was invalid.", {
    status: response.status
  });
}

export async function reviewEnterpriseStudentSubmission(
  input: ReviewStudentSubmissionInput
): Promise<EnterpriseSnapshot | EnterpriseStudentSubmissionMutationWireResult> {
  if (!API_BASE_URL) {
    const result = runLocalStudentSubmissionReview({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/submissions/${input.submissionId}/review`,
    {
      method: "POST",
      headers: enterpriseHeaders(true),
      body: JSON.stringify(buildReviewStudentSubmissionRequestBody(input))
    }
  );

  const payload = await parseEnterpriseJsonPayload(response);

  if (!response.ok || payload.success !== true) {
    throw new EnterpriseApiError(
      `Enterprise student submission review failed with status ${response.status}.`,
      {
        code: typeof payload.error === "string" ? payload.error : undefined,
        status: response.status
      }
    );
  }

  if ("result" in payload) {
    return payload.result as EnterpriseStudentSubmissionMutationWireResult;
  }

  if ("snapshot" in payload) {
    return withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot);
  }

  throw new EnterpriseApiError("Enterprise student submission review response was invalid.", {
    status: response.status
  });
}

export async function createEnterpriseTeacherSeat(
  input: CreateTeacherSeatInput
): Promise<EnterpriseSnapshot | EnterpriseTeacherSeatMutationWireResult> {
  if (!API_BASE_URL) {
    const result = runLocalTeacherSeatCreation({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry,
      recomputeSnapshot: recomputeApprovalQueue
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/teacher-seats`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });
  const payload = await parseEnterpriseJsonPayload(response);

  if (!response.ok || payload.success !== true) {
    throw new EnterpriseApiError(
      typeof payload.error === "string"
        ? payload.error
        : `Teacher seat creation failed with status ${response.status}.`
    );
  }

  if (payload.snapshot) {
    return withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot);
  }

  const result = payload.result;

  if (
    typeof result !== "object" ||
    result === null ||
    !("teacher" in result)
  ) {
    throw new EnterpriseApiError(
      `Teacher seat creation failed with status ${response.status}.`
    );
  }

  return {
    teacher: (result as { teacher: TeacherSeat }).teacher
  };
}

export async function createEnterpriseClassroom(
  input: CreateClassroomInput
): Promise<EnterpriseSnapshot | EnterpriseClassroomMutationWireResult> {
  if (!API_BASE_URL) {
    const result = runLocalClassroomCreation({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/classrooms`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  const payload = await parseEnterpriseJsonPayload(response);

  if (!response.ok || payload.success !== true) {
    throw new EnterpriseApiError(
      typeof payload.error === "string"
        ? payload.error
        : `Classroom creation failed with status ${response.status}.`
    );
  }

  if (payload.snapshot) {
    return withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot);
  }

  const result = payload.result;

  if (
    typeof result !== "object" ||
    result === null ||
    !("classroom" in result)
  ) {
    throw new EnterpriseApiError(
      `Classroom creation failed with status ${response.status}.`
    );
  }

  return {
    classroom: (result as { classroom: ClassroomGroup }).classroom
  };
}

export async function createEnterpriseStudent(
  input: CreateStudentInput
): Promise<EnterpriseSnapshot | EnterpriseStudentMutationWireResult> {
  if (!API_BASE_URL) {
    const result = runLocalStudentCreation({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry,
      recomputeSnapshot: recomputeApprovalQueue
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/students`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  const payload = await parseEnterpriseJsonPayload(response);

  if (!response.ok || payload.success !== true) {
    throw new EnterpriseApiError(
      typeof payload.error === "string"
        ? payload.error
        : `Student account creation failed with status ${response.status}.`
    );
  }

  if (payload.snapshot) {
    return withEnterpriseSnapshotDefaults(payload.snapshot as EnterpriseSnapshot);
  }

  const result = payload.result;

  if (
    typeof result !== "object" ||
    result === null ||
    !("student" in result)
  ) {
    throw new EnterpriseApiError(
      `Student account creation failed with status ${response.status}.`
    );
  }

  return {
    student: (result as { student: StudentAccount }).student
  };
}
