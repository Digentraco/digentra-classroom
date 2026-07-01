import { Express, Request, Response } from "express";
import { routeParam, sendRouteError, sendValidationError } from "./enterpriseRouteUtils";
import { runIdempotentEnterpriseMutation } from "./enterpriseRouteIdempotency";
import {
  createDataExportSchema,
  createDataSubjectRequestSchema,
  hardenDataGovernanceReadinessSchema,
  runDataRetentionSchema,
  updateDataSubjectRequestSchema
} from "./enterpriseApiSchemas";
import {
  createDataExportRequest,
  createDataSubjectRequest,
  getEnterpriseSnapshot,
  hardenEnterpriseDataGovernanceReadiness,
  runDataRetention,
  updateDataSubjectRequestStatus
} from "../enterprise/enterpriseRepository";
import { getEnterpriseActorWithPermission } from "../enterprise/authorization";
import {
  sanitizeEnterpriseSnapshotReferences,
  sanitizeEnterpriseSnapshotSecrets
} from "../enterprise/enterpriseSnapshotScope";
import {
  CreateDataExportRequestInput,
  CreateDataSubjectRequestInput,
  HardenEnterpriseDataGovernanceInput,
  RunDataRetentionInput,
  UpdateDataSubjectRequestInput
} from "../../src/features/enterprise/types";

function sanitizeSnapshotResult<T>(result: T): T {
  return sanitizeEnterpriseSnapshotReferences(result);
}

const dataExportOperationKey = "enterprise.data-governance.exports.create";
const dataExportRoutePath = "/api/enterprise/data-governance/exports";
const dataRetentionOperationKey = "enterprise.data-governance.retention-runs.create";
const dataRetentionRoutePath = "/api/enterprise/data-governance/retention-runs";

export function registerEnterpriseDataGovernanceRoutes(app: Express) {
  app.post("/api/enterprise/data-governance/exports", async (request: Request, response: Response) => {
    const parsed = createDataExportSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "data.manage");

      await runIdempotentEnterpriseMutation({
        actor,
        buildResponseBody: async () => ({
          success: true,
          snapshot: sanitizeEnterpriseSnapshotSecrets(
            await createDataExportRequest(
              parsed.data as CreateDataExportRequestInput,
              actor,
              snapshot
            )
          )
        }),
        failureLogMessage: "Enterprise data governance idempotency failure marker failed",
        operationKey: dataExportOperationKey,
        request,
        requestBody: parsed.data,
        requestPath: dataExportRoutePath,
        response,
        responseStatus: 201
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/data-governance/retention-runs", async (request: Request, response: Response) => {
    const parsed = runDataRetentionSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "data.manage");

      await runIdempotentEnterpriseMutation({
        actor,
        buildResponseBody: async () => ({
          success: true,
          snapshot: sanitizeEnterpriseSnapshotSecrets(
            await runDataRetention(
              parsed.data as RunDataRetentionInput,
              actor,
              snapshot
            )
          )
        }),
        failureLogMessage: "Enterprise data governance idempotency failure marker failed",
        operationKey: dataRetentionOperationKey,
        request,
        requestBody: parsed.data,
        requestPath: dataRetentionRoutePath,
        response,
        responseStatus: 201
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/data-governance/subject-requests", async (request: Request, response: Response) => {
    const parsed = createDataSubjectRequestSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "data.manage");
  
      response.status(201).json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await createDataSubjectRequest(
            parsed.data as CreateDataSubjectRequestInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/data-governance/subject-requests/:id", async (request: Request, response: Response) => {
    const parsed = updateDataSubjectRequestSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "data.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await updateDataSubjectRequestStatus(
            {
              id: routeParam(request.params.id),
              status: parsed.data.status
            } as UpdateDataSubjectRequestInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/security/data-governance-hardening", async (request: Request, response: Response) => {
    const parsed = hardenDataGovernanceReadinessSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "data.manage");
      const result = await hardenEnterpriseDataGovernanceReadiness(
        parsed.data as HardenEnterpriseDataGovernanceInput,
        actor,
        snapshot
      );
  
      response.json({
        success: true,
        result: sanitizeSnapshotResult(result)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
}
