import { Express, Request, Response } from "express";
import { routeParam, sendRouteError, sendValidationError } from "./enterpriseRouteUtils";
import {
  approvalStatusSchema,
  createTemplateVersionSchema,
  publishTemplateSchema,
  rollbackTemplateVersionSchema,
  templateAssignmentSchema,
  updateTemplateGovernanceSchema,
  useTemplateSchema
} from "./enterpriseApiSchemas";
import {
  createAssignmentFromTemplate,
  createTemplateVersion,
  EnterpriseRepositoryError,
  getEnterpriseSnapshot,
  getTemplateLineageReport,
  publishTemplateFromApproval,
  rollbackTemplateVersion,
  setApprovalStatus,
  updateTemplateGovernance,
  useTemplateFromLibrary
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
  CreateTemplateVersionInput,
  PublishTemplateInput,
  RollbackTemplateVersionInput,
  TemplateAssignmentPipelineInput,
  UpdateTemplateGovernanceInput,
  UseTemplateInput
} from "../../src/features/enterprise/types";

function sanitizeSnapshotResult<T>(result: T): T {
  return sanitizeEnterpriseSnapshotReferences(result);
}

export function registerEnterpriseTemplateRoutes(app: Express) {
  app.post("/api/enterprise/templates", async (request: Request, response: Response) => {
    const parsed = publishTemplateSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "template.publish");
  
      response.status(201).json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await publishTemplateFromApproval(
            parsed.data as PublishTemplateInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/templates/:id/use", async (request: Request, response: Response) => {
    const parsed = useTemplateSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "resource.generate");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await useTemplateFromLibrary(
            {
              id: routeParam(request.params.id),
              ...parsed.data
            } as UseTemplateInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/templates/:id/lineage", async (request: Request, response: Response) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "enterprise.read");
  
      response.json({
        success: true,
        lineage: await getTemplateLineageReport(routeParam(request.params.id), actor)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/templates/:id/versions", async (request: Request, response: Response) => {
    const parsed = createTemplateVersionSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "template.publish");
  
      response.status(201).json({
        success: true,
        result: sanitizeSnapshotResult(
          await createTemplateVersion(
            {
              id: routeParam(request.params.id),
              ...parsed.data
            } as CreateTemplateVersionInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/templates/:id/rollback", async (request: Request, response: Response) => {
    const parsed = rollbackTemplateVersionSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "template.publish");
  
      response.json({
        success: true,
        result: sanitizeSnapshotResult(
          await rollbackTemplateVersion(
            {
              id: routeParam(request.params.id),
              ...parsed.data
            } as RollbackTemplateVersionInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/templates/:id/assign", async (request: Request, response: Response) => {
    const parsed = templateAssignmentSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "assignment.create");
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
          "Teachers can only assign templates to their own classroom groups."
        );
      }
  
      response.status(201).json({
        success: true,
        result: sanitizeSnapshotResult(
          await createAssignmentFromTemplate(
            {
              templateId: routeParam(request.params.id),
              ...parsed.data
            } as TemplateAssignmentPipelineInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/templates/:id/governance", async (request: Request, response: Response) => {
    const parsed = updateTemplateGovernanceSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "template.publish");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await updateTemplateGovernance(
            {
              id: routeParam(request.params.id),
              ...parsed.data
            } as UpdateTemplateGovernanceInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/approvals/:id/status", async (request: Request, response: Response) => {
    const parsed = approvalStatusSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "approval.review");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await setApprovalStatus(
            routeParam(request.params.id),
            parsed.data.status,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
}
