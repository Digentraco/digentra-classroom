import { Express, Request, Response } from "express";
import { routeParam, sendRouteError, sendValidationError } from "./enterpriseRouteUtils";
import {
  claimEnterpriseIdempotencyKey,
  completeEnterpriseIdempotencyKey,
  enterpriseIdempotencyRequestHash,
  failEnterpriseIdempotencyKey,
  idempotencyKeyFromRequest
} from "../enterprise/enterpriseApiIdempotency";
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
import { shouldUsePostgresEnterpriseState } from "../enterprise/enterpriseRuntimeBackend";
import type { EnterpriseActor } from "../enterprise/enterpriseActor";

function sanitizeSnapshotResult<T>(result: T): T {
  return sanitizeEnterpriseSnapshotReferences(result);
}

const dataExportOperationKey = "enterprise.data-governance.exports.create";
const dataExportRoutePath = "/api/enterprise/data-governance/exports";
const dataRetentionOperationKey = "enterprise.data-governance.retention-runs.create";
const dataRetentionRoutePath = "/api/enterprise/data-governance/retention-runs";

async function markIdempotencyFailure(input: {
  error: unknown;
  recordId: string | undefined;
  tenantExternalKey: string | undefined;
}): Promise<void> {
  if (!input.recordId || !input.tenantExternalKey) {
    return;
  }

  try {
    await failEnterpriseIdempotencyKey({
      error: input.error,
      recordId: input.recordId,
      tenantExternalKey: input.tenantExternalKey
    });
  } catch (failureError) {
    if (process.env.NODE_ENV === "test" || process.env.VITEST) {
      return;
    }

    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: "error",
        message: "Enterprise data governance idempotency failure marker failed",
        error: failureError instanceof Error
          ? { message: failureError.message, stack: failureError.stack }
          : { message: String(failureError) }
      })
    );
  }
}

async function runIdempotentDataGovernanceMutation(input: {
  actor: EnterpriseActor;
  buildResponseBody: () => Promise<Record<string, unknown>>;
  operationKey: string;
  request: Request;
  requestBody: unknown;
  requestPath: string;
  response: Response;
  responseStatus: number;
}): Promise<void> {
  const idempotencyKey = idempotencyKeyFromRequest(input.request);
  const requestHash = enterpriseIdempotencyRequestHash({
    body: input.requestBody,
    operationKey: input.operationKey,
    requestMethod: "POST",
    requestPath: input.requestPath
  });

  if (!shouldUsePostgresEnterpriseState()) {
    input.response.status(input.responseStatus).json(await input.buildResponseBody());
    return;
  }

  let idempotencyRecordId: string | undefined;
  let idempotencyTenantExternalKey: string | undefined;

  try {
    idempotencyTenantExternalKey = input.actor.tenantId;
    const claim = await claimEnterpriseIdempotencyKey({
      actorExternalKey: input.actor.id,
      idempotencyKey,
      operationKey: input.operationKey,
      requestHash,
      requestMethod: "POST",
      requestPath: input.requestPath,
      tenantExternalKey: input.actor.tenantId
    });

    if (claim.status === "replayed") {
      input.response.setHeader("x-digentra-idempotency-replayed", "true");
      input.response.status(claim.responseStatus).json(claim.responseBody);
      return;
    }

    idempotencyRecordId = claim.recordId;
    const responseBody = await input.buildResponseBody();

    await completeEnterpriseIdempotencyKey({
      recordId: idempotencyRecordId,
      responseBody,
      responseStatus: input.responseStatus,
      tenantExternalKey: input.actor.tenantId
    });
    input.response.status(input.responseStatus).json(responseBody);
  } catch (error) {
    await markIdempotencyFailure({
      error,
      recordId: idempotencyRecordId,
      tenantExternalKey: idempotencyTenantExternalKey
    });
    throw error;
  }
}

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

      await runIdempotentDataGovernanceMutation({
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

      await runIdempotentDataGovernanceMutation({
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
