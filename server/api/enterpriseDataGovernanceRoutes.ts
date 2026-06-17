import { Express, Request, Response } from "express";
import { routeParam, sendRouteError } from "./enterpriseRouteUtils";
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
  CreateDataExportRequestInput,
  CreateDataSubjectRequestInput,
  HardenEnterpriseDataGovernanceInput,
  RunDataRetentionInput,
  UpdateDataSubjectRequestInput
} from "../../src/features/enterprise/types";

export function registerEnterpriseDataGovernanceRoutes(app: Express) {
  app.post("/api/enterprise/data-governance/exports", async (request: Request, response: Response) => {
    const parsed = createDataExportSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "data.manage");
  
      response.status(201).json({
        success: true,
        snapshot: await createDataExportRequest(
          parsed.data as CreateDataExportRequestInput,
          actor
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/data-governance/retention-runs", async (request: Request, response: Response) => {
    const parsed = runDataRetentionSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "data.manage");
  
      response.status(201).json({
        success: true,
        snapshot: await runDataRetention(parsed.data as RunDataRetentionInput, actor)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/data-governance/subject-requests", async (request: Request, response: Response) => {
    const parsed = createDataSubjectRequestSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "data.manage");
  
      response.status(201).json({
        success: true,
        snapshot: await createDataSubjectRequest(
          parsed.data as CreateDataSubjectRequestInput,
          actor
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/data-governance/subject-requests/:id", async (request: Request, response: Response) => {
    const parsed = updateDataSubjectRequestSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "data.manage");
  
      response.json({
        success: true,
        snapshot: await updateDataSubjectRequestStatus(
          {
            id: routeParam(request.params.id),
            status: parsed.data.status
          } as UpdateDataSubjectRequestInput,
          actor
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/security/data-governance-hardening", async (request: Request, response: Response) => {
    const parsed = hardenDataGovernanceReadinessSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "data.manage");
      const result = await hardenEnterpriseDataGovernanceReadiness(
        parsed.data as HardenEnterpriseDataGovernanceInput,
        actor
      );
  
      response.json({
        success: true,
        result
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
}
