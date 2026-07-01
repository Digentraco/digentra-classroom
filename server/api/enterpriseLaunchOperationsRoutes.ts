import { Express, Request, Response } from "express";
import {
  routeBodyObject,
  routeParam,
  sendRouteError,
  sendValidationError
} from "./enterpriseRouteUtils";
import {
  emptyRouteBodySchema,
  createEnterpriseIncidentSchema,
  reviewLaunchWorkOrderSlaSchema,
  runLaunchSlaMonitorSchema,
  updateCustomerSuccessMilestoneSchema,
  updateEnterpriseIncidentSchema,
  updateLaunchWorkOrderSchema
} from "./enterpriseApiSchemas";
import {
  createEnterpriseIncident,
  getEnterpriseIncidentQueueSummary,
  getEnterpriseSnapshot,
  getLaunchWorkOrderQueueSummary,
  reviewLaunchWorkOrderSla,
  reviewTenantHealth,
  runLaunchSlaMonitor,
  updateCustomerSuccessMilestone,
  updateEnterpriseIncident,
  updateLaunchWorkOrder
} from "../enterprise/enterpriseRepository";
import { getEnterpriseActorWithPermission } from "../enterprise/authorization";
import {
  sanitizeEnterpriseSnapshotReferences,
  sanitizeEnterpriseSnapshotSecrets
} from "../enterprise/enterpriseSnapshotScope";
import {
  CreateEnterpriseIncidentInput,
  ReviewLaunchWorkOrderSlaInput,
  RunLaunchSlaMonitorInput,
  UpdateCustomerSuccessMilestoneInput,
  UpdateEnterpriseIncidentInput,
  UpdateLaunchWorkOrderInput
} from "../../src/features/enterprise/types";

function sanitizeSnapshotResult<T>(result: T): T {
  return sanitizeEnterpriseSnapshotReferences(result);
}

export function registerEnterpriseLaunchOperationsRoutes(app: Express) {
  app.get("/api/enterprise/launch-work-orders", async (request: Request, response: Response) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.json({
        success: true,
        queue: await getLaunchWorkOrderQueueSummary(actor)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/launch-work-orders/sla-review", async (request: Request, response: Response) => {
    const parsed = reviewLaunchWorkOrderSlaSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.json({
        success: true,
        result: sanitizeSnapshotResult(
          await reviewLaunchWorkOrderSla(
            parsed.data as ReviewLaunchWorkOrderSlaInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/launch-work-orders/sla-monitor", async (request: Request, response: Response) => {
    const parsed = runLaunchSlaMonitorSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.json({
        success: true,
        result: sanitizeSnapshotResult(
          await runLaunchSlaMonitor(
            parsed.data as RunLaunchSlaMonitorInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/incidents", async (request: Request, response: Response) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.json({
        success: true,
        queue: await getEnterpriseIncidentQueueSummary()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/incidents", async (request: Request, response: Response) => {
    const parsed = createEnterpriseIncidentSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.status(201).json({
        success: true,
        result: sanitizeSnapshotResult(
          await createEnterpriseIncident(
            parsed.data as CreateEnterpriseIncidentInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/incidents/:incidentId", async (request: Request, response: Response) => {
    try {
      const parsed = updateEnterpriseIncidentSchema.safeParse({
        ...routeBodyObject(request.body),
        id: routeParam(request.params.incidentId)
      });

      if (!parsed.success) {
        sendValidationError(response, parsed.error);
        return;
      }

      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.json({
        success: true,
        result: sanitizeSnapshotResult(
          await updateEnterpriseIncident(
            parsed.data as UpdateEnterpriseIncidentInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.patch("/api/enterprise/launch-work-orders/:id", async (request: Request, response: Response) => {
    const parsed = updateLaunchWorkOrderSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await updateLaunchWorkOrder(
            {
              id: routeParam(request.params.id),
              ...parsed.data
            } as UpdateLaunchWorkOrderInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/customer-success/health-review", async (request: Request, response: Response) => {
    const parsedBody = emptyRouteBodySchema.safeParse(routeBodyObject(request.body));

    if (!parsedBody.success) {
      sendValidationError(response, parsedBody.error);
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(await reviewTenantHealth(actor, snapshot))
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/customer-success/milestones/:id", async (request: Request, response: Response) => {
    const parsed = updateCustomerSuccessMilestoneSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await updateCustomerSuccessMilestone(
            {
              id: routeParam(request.params.id),
              ...parsed.data
            } as UpdateCustomerSuccessMilestoneInput,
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
