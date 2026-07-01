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
  createClassroomSchema,
  createStudentSchema,
  createTeacherSeatSchema,
  emptyRouteBodySchema,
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
import { sanitizeEnterpriseSnapshotSecrets } from "../enterprise/enterpriseSnapshotScope";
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

const rosterSyncJobOperationKey = "enterprise.roster.sync-jobs.upsert";
const rosterSyncJobRoutePath = "/api/enterprise/roster/sync-jobs";
const rosterSyncJobRunOperationKey = "enterprise.roster.sync-jobs.run";
const rosterSyncJobRunRoutePath = "/api/enterprise/roster/sync-jobs/:id/run";

type RosterAuthIngress = Parameters<typeof getEnterpriseActorWithPermission>[1];

export function registerEnterpriseRosterRoutes(app: EnterpriseRouteRegistrar) {
  app.post("/api/enterprise/teacher-seats", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = createTeacherSeatSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(
        snapshot,
        request as unknown as RosterAuthIngress,
        "roster.manage"
      );
  
      response.status(201).json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await inviteTeacherSeat(parsed.data as CreateTeacherSeatInput, actor, snapshot)
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/classrooms", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = createClassroomSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(
        snapshot,
        request as unknown as RosterAuthIngress,
        "roster.manage"
      );
  
      response.status(201).json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await createClassroomGroup(parsed.data as CreateClassroomInput, actor, snapshot)
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/students", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = createStudentSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(
        snapshot,
        request as unknown as RosterAuthIngress,
        "roster.manage"
      );
  
      response.status(201).json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await createStudentAccount(parsed.data as CreateStudentInput, actor, snapshot)
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/roster/imports", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = runRosterImportSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(
        snapshot,
        request as unknown as RosterAuthIngress,
        "roster.manage"
      );
      const result = await runRosterImport(parsed.data as RunRosterImportInput, actor, snapshot);
  
      response.status(
        parsed.data.mode === "apply" &&
          result.importRun.status === "applied" &&
          !result.importRun.idempotentReplayOf
          ? 201
          : 200
      ).json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(result.snapshot),
        importRun: result.importRun
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/roster/sync-jobs", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = upsertRosterSyncJobSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(
        snapshot,
        request as unknown as RosterAuthIngress,
        "roster.manage"
      );
  
      await runIdempotentEnterpriseMutation({
        actor,
        buildResponseBody: async () => ({
          success: true,
          snapshot: sanitizeEnterpriseSnapshotSecrets(
            await upsertRosterSyncJob(parsed.data as UpsertRosterSyncJobInput, actor, snapshot)
          )
        }),
        failureLogMessage: "Enterprise roster sync job idempotency failure marker failed",
        operationKey: rosterSyncJobOperationKey,
        request,
        requestBody: parsed.data,
        requestPath: rosterSyncJobRoutePath,
        response,
        responseStatus: parsed.data.id ? 200 : 201
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/roster/sync-jobs/:id/run", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsedBody = emptyRouteBodySchema.safeParse(routeBodyObject(request.body));

    if (!parsedBody.success) {
      sendValidationError(response, parsedBody.error);
      return;
    }

    const parsed = runRosterSyncJobSchema.safeParse({
      jobId: routeParam(request.params.id)
    });
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(
        snapshot,
        request as unknown as RosterAuthIngress,
        "roster.manage"
      );
  
      await runIdempotentEnterpriseMutation({
        actor,
        buildResponseBody: async () => {
          const result = await runRosterSyncJob(parsed.data as RunRosterSyncJobInput, actor, snapshot);

          return {
            success: true,
            snapshot: sanitizeEnterpriseSnapshotSecrets(result.snapshot),
            syncRun: result.syncRun,
            importRun: result.importRun
          };
        },
        failureLogMessage: "Enterprise roster sync job idempotency failure marker failed",
        operationKey: rosterSyncJobRunOperationKey,
        request,
        requestBody: parsed.data,
        requestPath: rosterSyncJobRunRoutePath,
        response,
        responseStatus: 200
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/roster/import-issues/:id", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = updateRosterImportIssueSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(
        snapshot,
        request as unknown as RosterAuthIngress,
        "roster.manage"
      );
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await updateRosterImportIssueStatus(
            {
              id: routeParam(request.params.id),
              ...parsed.data
            } as UpdateRosterImportIssueInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/admin-notifications/:id", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = updateAdminNotificationSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(
        snapshot,
        request as unknown as RosterAuthIngress,
        "roster.manage"
      );
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await updateAdminNotificationStatus(
            {
              id: routeParam(request.params.id),
              ...parsed.data
            } as UpdateAdminNotificationInput,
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
