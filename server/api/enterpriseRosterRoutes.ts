import { Express, Request, Response } from "express";
import { routeParam, sendRouteError } from "./enterpriseRouteUtils";
import {
  createClassroomSchema,
  createStudentSchema,
  createTeacherSeatSchema,
  runRosterImportSchema,
  runRosterSyncJobSchema,
  updateAdminNotificationSchema,
  updateRosterImportIssueSchema,
  upsertRosterSyncJobSchema
} from "./enterpriseApiSchemas";
import {
  createClassroomGroup,
  createStudentAccount,
  getEnterpriseSnapshot,
  inviteTeacherSeat,
  runRosterImport,
  runRosterSyncJob,
  updateAdminNotificationStatus,
  updateRosterImportIssueStatus,
  upsertRosterSyncJob
} from "../enterprise/enterpriseRepository";
import { getEnterpriseActorWithPermission } from "../enterprise/authorization";
import {
  CreateClassroomInput,
  CreateStudentInput,
  CreateTeacherSeatInput,
  RunRosterImportInput,
  RunRosterSyncJobInput,
  UpdateAdminNotificationInput,
  UpdateRosterImportIssueInput,
  UpsertRosterSyncJobInput
} from "../../src/features/enterprise/types";

export function registerEnterpriseRosterRoutes(app: Express) {
  app.post("/api/enterprise/teacher-seats", async (request: Request, response: Response) => {
    const parsed = createTeacherSeatSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "roster.manage");
  
      response.status(201).json({
        success: true,
        snapshot: await inviteTeacherSeat(parsed.data as CreateTeacherSeatInput, actor)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/classrooms", async (request: Request, response: Response) => {
    const parsed = createClassroomSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "roster.manage");
  
      response.status(201).json({
        success: true,
        snapshot: await createClassroomGroup(parsed.data as CreateClassroomInput, actor)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/students", async (request: Request, response: Response) => {
    const parsed = createStudentSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "roster.manage");
  
      response.status(201).json({
        success: true,
        snapshot: await createStudentAccount(parsed.data as CreateStudentInput, actor)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/roster/imports", async (request: Request, response: Response) => {
    const parsed = runRosterImportSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "roster.manage");
      const result = await runRosterImport(parsed.data as RunRosterImportInput, actor);
  
      response.status(
        parsed.data.mode === "apply" &&
          result.importRun.status === "applied" &&
          !result.importRun.idempotentReplayOf
          ? 201
          : 200
      ).json({
        success: true,
        snapshot: result.snapshot,
        importRun: result.importRun
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/roster/sync-jobs", async (request: Request, response: Response) => {
    const parsed = upsertRosterSyncJobSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "roster.manage");
  
      response.status(parsed.data.id ? 200 : 201).json({
        success: true,
        snapshot: await upsertRosterSyncJob(parsed.data as UpsertRosterSyncJobInput, actor)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/roster/sync-jobs/:id/run", async (request: Request, response: Response) => {
    const parsed = runRosterSyncJobSchema.safeParse({
      jobId: routeParam(request.params.id)
    });
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "roster.manage");
      const result = await runRosterSyncJob(parsed.data as RunRosterSyncJobInput, actor);
  
      response.json({
        success: true,
        snapshot: result.snapshot,
        syncRun: result.syncRun,
        importRun: result.importRun
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/roster/import-issues/:id", async (request: Request, response: Response) => {
    const parsed = updateRosterImportIssueSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "roster.manage");
  
      response.json({
        success: true,
        snapshot: await updateRosterImportIssueStatus(
          {
            id: routeParam(request.params.id),
            ...parsed.data
          } as UpdateRosterImportIssueInput,
          actor
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/admin-notifications/:id", async (request: Request, response: Response) => {
    const parsed = updateAdminNotificationSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "roster.manage");
  
      response.json({
        success: true,
        snapshot: await updateAdminNotificationStatus(
          {
            id: routeParam(request.params.id),
            ...parsed.data
          } as UpdateAdminNotificationInput,
          actor
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
}
