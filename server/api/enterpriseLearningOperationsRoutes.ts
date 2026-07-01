import { runIdempotentEnterpriseMutation } from "./enterpriseRouteIdempotency";
import {
  type EnterpriseRouteRegistrar,
  type EnterpriseRouteRequest,
  type EnterpriseRouteResponder,
  routeBodyObject,
  routeParam,
  sendRouteError,
  sendValidationError
} from "./enterpriseRouteUtils";
import {
  activateTenantLaunchSchema,
  createApprovalSchema,
  createAssignmentSchema,
  createStudentSubmissionSchema,
  emptyRouteBodySchema,
  hardenAiSafetyReadinessSchema,
  hardenLmsReadinessSchema,
  reviewStudentSubmissionSchema,
  sessionPolicyExceptionApprovalSchema,
  sessionPolicyExceptionApprovalStatusSchema,
  syncAssignmentLmsSchema,
  updateAssignmentDeliverySchema,
  updateImplementationChecklistItemSchema,
  upsertAssignmentRubricSchema
} from "./enterpriseApiSchemas";
import {
  activateTenantLaunch,
  createAssignment,
  createSessionPolicyExceptionApproval,
  createStudentSubmission,
  EnterpriseRepositoryError,
  getAiSafetyEvaluationSummary,
  getEnterpriseAccessibilitySummary,
  getEnterpriseContinuitySummary,
  getEnterpriseLegalPrivacySummary,
  getEnterpriseProcurementReadinessPacket,
  getEnterpriseServiceHealthSummary,
  getEnterpriseSnapshot,
  getEnterpriseSupportSlaSummary,
  getLmsSyncQueueSummary,
  getReviewTaskQueueSummary,
  hardenEnterpriseAiSafetyReadiness,
  hardenEnterpriseLmsReadiness,
  retryLmsSyncRun,
  reviewStudentSubmission,
  revokeEnterpriseSession,
  submitApprovalRequest,
  syncAssignmentToLms,
  updateAssignmentDelivery,
  updateImplementationChecklistItem,
  updateSessionPolicyExceptionApproval,
  upsertAssignmentRubric
} from "../enterprise/enterpriseRepository";
import {
  AuthorizationError,
  getEnterpriseActorWithPermission
} from "../enterprise/authorization";
import {
  sanitizeEnterpriseSnapshotReferences,
  sanitizeEnterpriseSnapshotSecrets
} from "../enterprise/enterpriseSnapshotScope";
import {
  ActivateTenantLaunchInput,
  CreateApprovalRequestInput,
  CreateAssignmentInput,
  CreateStudentSubmissionInput,
  HardenEnterpriseAiSafetyInput,
  HardenEnterpriseLmsReadinessInput,
  ReviewStudentSubmissionInput,
  UpdateAssignmentDeliveryInput,
  UpdateImplementationChecklistItemInput,
  UpsertAssignmentRubricInput
} from "../../src/features/enterprise/types";

const assignmentDeliveryOperationKey = "enterprise.assignments.delivery.update";
const assignmentDeliveryRoutePath = "/api/enterprise/assignments/:id/delivery";
const assignmentLmsSyncOperationKey = "enterprise.assignments.lms-sync";
const assignmentLmsSyncRoutePath = "/api/enterprise/assignments/:id/lms-sync";
const lmsSyncRetryOperationKey = "enterprise.lms-sync-runs.retry";
const lmsSyncRetryRoutePath = "/api/enterprise/lms-sync-runs/:id/retry";
type LearningAuthIngress = Parameters<typeof getEnterpriseActorWithPermission>[1];

export function registerEnterpriseLearningOperationsRoutes(app: EnterpriseRouteRegistrar) {
  app.patch("/api/enterprise/implementation-checklist/:id", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = updateImplementationChecklistItemSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "implementation.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await updateImplementationChecklistItem(
            {
              id: routeParam(request.params.id),
              ...parsed.data
            } as UpdateImplementationChecklistItemInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/implementation/activate", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = activateTenantLaunchSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "implementation.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await activateTenantLaunch(
            actor,
            parsed.data as ActivateTenantLaunchInput,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/sessions/:id/revoke", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsedBody = emptyRouteBodySchema.safeParse(routeBodyObject(request.body));

    if (!parsedBody.success) {
      sendValidationError(response, parsedBody.error);
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "security.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await revokeEnterpriseSession(routeParam(request.params.id), actor, snapshot)
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.post("/api/enterprise/sessions/:id/policy-exception-approvals", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = sessionPolicyExceptionApprovalSchema.safeParse(request.body ?? {});

    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "security.manage");

      response.status(201).json({
        success: true,
        result: sanitizeEnterpriseSnapshotReferences(
          await createSessionPolicyExceptionApproval(
            {
              sessionId: routeParam(request.params.id),
              ...parsed.data
            },
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.post("/api/enterprise/session-policy-exceptions/:id/status", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = sessionPolicyExceptionApprovalStatusSchema.safeParse(request.body ?? {});

    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "security.manage");

      response.json({
        success: true,
        result: sanitizeEnterpriseSnapshotReferences(
          await updateSessionPolicyExceptionApproval(
            {
              id: routeParam(request.params.id),
              ...parsed.data
            },
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/assignments", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = createAssignmentSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "assignment.create");
      const classroom = snapshot.classrooms.find(
        (item) => item.id === parsed.data.classroomId
      );
  
      if (!classroom) {
        throw new EnterpriseRepositoryError(404, "Classroom group was not found.");
      }
  
      const isAdminActor = actor.roles.some((role) =>
        ["owner", "school_admin", "curriculum_lead"].includes(role)
      );
  
      if (!isAdminActor && classroom.teacherId !== actor.id) {
        throw new AuthorizationError(
          403,
          "Teachers can only assign to their own classroom groups."
        );
      }
  
      response.status(201).json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await createAssignment(parsed.data as CreateAssignmentInput, actor, snapshot)
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/lms-sync-queue", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "assignment.lms_sync");
  
      response.json({
        success: true,
        queue: await getLmsSyncQueueSummary()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/lms/readiness-hardening", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = hardenLmsReadinessSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "implementation.manage");
  
      response.json({
        success: true,
        result: sanitizeEnterpriseSnapshotReferences(
          await hardenEnterpriseLmsReadiness(
            parsed.data as HardenEnterpriseLmsReadinessInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/ai-safety/evaluations", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "approval.review");
  
      response.json({
        success: true,
        summary: await getAiSafetyEvaluationSummary()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/security/ai-safety-hardening", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = hardenAiSafetyReadinessSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "security.manage");
  
      response.json({
        success: true,
        result: sanitizeEnterpriseSnapshotReferences(
          await hardenEnterpriseAiSafetyReadiness(
            parsed.data as HardenEnterpriseAiSafetyInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/service-health", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "enterprise.read");
  
      response.json({
        success: true,
        summary: await getEnterpriseServiceHealthSummary()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/continuity", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "enterprise.read");
  
      response.json({
        success: true,
        summary: await getEnterpriseContinuitySummary()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/legal-privacy", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "enterprise.read");
  
      response.json({
        success: true,
        summary: await getEnterpriseLegalPrivacySummary()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/support-sla", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "enterprise.read");
  
      response.json({
        success: true,
        summary: await getEnterpriseSupportSlaSummary()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/accessibility", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "enterprise.read");
  
      response.json({
        success: true,
        summary: await getEnterpriseAccessibilitySummary()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/procurement-readiness", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "enterprise.read");
  
      response.json({
        success: true,
        packet: await getEnterpriseProcurementReadinessPacket()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/assignments/:id/lms-sync", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = syncAssignmentLmsSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const assignmentId = routeParam(request.params.id);
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "assignment.lms_sync");
      const assignment = snapshot.assignments.find((item) => item.id === assignmentId);
  
      if (!assignment) {
        throw new EnterpriseRepositoryError(404, "Assignment was not found.");
      }
  
      const classroom = snapshot.classrooms.find(
        (item) => item.id === assignment.classroomId
      );
      const isAdminActor = actor.roles.some((role) =>
        ["owner", "school_admin", "curriculum_lead"].includes(role)
      );
  
      if (!isAdminActor && classroom?.teacherId !== actor.id) {
        throw new AuthorizationError(
          403,
          "Teachers can only sync their own classroom assignments."
        );
      }
  
      await runIdempotentEnterpriseMutation({
        actor,
        buildResponseBody: async () => ({
          success: true,
          snapshot: sanitizeEnterpriseSnapshotSecrets(
            await syncAssignmentToLms(
              { assignmentId, integrationId: parsed.data.integrationId },
              actor,
              snapshot
            )
          )
        }),
        failureLogMessage: "Enterprise assignment LMS sync idempotency failure marker failed",
        operationKey: assignmentLmsSyncOperationKey,
        request,
        requestBody: {
          assignmentId,
          ...parsed.data
        },
        requestPath: assignmentLmsSyncRoutePath,
        response,
        responseStatus: 200
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/lms-sync-runs/:id/retry", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = syncAssignmentLmsSchema.partial().safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "assignment.lms_sync");
  
      const runId = routeParam(request.params.id);

      await runIdempotentEnterpriseMutation({
        actor,
        buildResponseBody: async () => ({
          success: true,
          snapshot: sanitizeEnterpriseSnapshotSecrets(
            await retryLmsSyncRun(
              {
                runId,
                integrationId: parsed.data.integrationId
              },
              actor,
              snapshot
            )
          )
        }),
        failureLogMessage: "Enterprise LMS sync retry idempotency failure marker failed",
        operationKey: lmsSyncRetryOperationKey,
        request,
        requestBody: {
          runId,
          ...parsed.data
        },
        requestPath: lmsSyncRetryRoutePath,
        response,
        responseStatus: 200
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/assignments/:id/delivery", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = updateAssignmentDeliverySchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const assignmentId = routeParam(request.params.id);
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "assignment.create");
      const assignment = snapshot.assignments.find((item) => item.id === assignmentId);
  
      if (!assignment) {
        throw new EnterpriseRepositoryError(404, "Assignment was not found.");
      }
  
      const classroom = snapshot.classrooms.find(
        (item) => item.id === assignment.classroomId
      );
      const isAdminActor = actor.roles.some((role) =>
        ["owner", "school_admin", "curriculum_lead"].includes(role)
      );
  
      if (!isAdminActor && classroom?.teacherId !== actor.id) {
        throw new AuthorizationError(
          403,
          "Teachers can only update delivery for their own classroom assignments."
        );
      }
  
      await runIdempotentEnterpriseMutation({
        actor,
        buildResponseBody: async () => ({
          success: true,
          snapshot: sanitizeEnterpriseSnapshotSecrets(
            await updateAssignmentDelivery(
              {
                assignmentId,
                ...parsed.data
              } as UpdateAssignmentDeliveryInput,
              actor,
              snapshot
            )
          )
        }),
        failureLogMessage: "Enterprise assignment delivery idempotency failure marker failed",
        operationKey: assignmentDeliveryOperationKey,
        request,
        requestBody: {
          assignmentId,
          ...parsed.data
        },
        requestPath: assignmentDeliveryRoutePath,
        response,
        responseStatus: 200
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.put("/api/enterprise/assignments/:id/rubric", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = upsertAssignmentRubricSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const assignmentId = routeParam(request.params.id);
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "assignment.review");
      const assignment = snapshot.assignments.find((item) => item.id === assignmentId);
  
      if (!assignment) {
        throw new EnterpriseRepositoryError(404, "Assignment was not found.");
      }
  
      const classroom = snapshot.classrooms.find(
        (item) => item.id === assignment.classroomId
      );
      const isAdminActor = actor.roles.some((role) =>
        ["owner", "school_admin", "curriculum_lead"].includes(role)
      );
  
      if (!isAdminActor && classroom?.teacherId !== actor.id) {
        throw new AuthorizationError(
          403,
          "Teachers can only update rubrics for their own classroom assignments."
        );
      }
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await upsertAssignmentRubric(
            {
              assignmentId,
              ...parsed.data
            } as UpsertAssignmentRubricInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/assignments/:id/submissions", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = createStudentSubmissionSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const assignmentId = routeParam(request.params.id);
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "student.access");
  
      if (actor.roles.includes("student") && actor.id !== parsed.data.studentId) {
        throw new AuthorizationError(403, "Students can only submit their own work.");
      }
  
      response.status(201).json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await createStudentSubmission(
            {
              assignmentId,
              ...parsed.data
            } as CreateStudentSubmissionInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/submissions/:id/review", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = reviewStudentSubmissionSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const submissionId = routeParam(request.params.id);
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "assignment.review");
      const submission = snapshot.studentSubmissions.find((item) => item.id === submissionId);
  
      if (!submission) {
        throw new EnterpriseRepositoryError(404, "Student submission was not found.");
      }
  
      const assignment = snapshot.assignments.find((item) => item.id === submission.assignmentId);
      const classroom = assignment
        ? snapshot.classrooms.find((item) => item.id === assignment.classroomId)
        : undefined;
      const isAdminActor = actor.roles.some((role) =>
        ["owner", "school_admin", "curriculum_lead"].includes(role)
      );
  
      if (!isAdminActor && classroom?.teacherId !== actor.id) {
        throw new AuthorizationError(
          403,
          "Teachers can only review submissions for their own classroom assignments."
        );
      }
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await reviewStudentSubmission(
            {
              submissionId,
              ...parsed.data
            } as ReviewStudentSubmissionInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/approvals", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = createApprovalSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "approval.submit");
  
      response.status(201).json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await submitApprovalRequest(
            parsed.data as CreateApprovalRequestInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/review-tasks", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as LearningAuthIngress, "approval.review");
  
      response.json({
        success: true,
        queue: await getReviewTaskQueueSummary()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
}
