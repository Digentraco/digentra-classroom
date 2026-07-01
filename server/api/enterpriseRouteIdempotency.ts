import type { Request, Response } from "express";
import type { EnterpriseActor } from "../enterprise/enterpriseActor";
import {
  claimEnterpriseIdempotencyKey,
  completeEnterpriseIdempotencyKey,
  enterpriseIdempotencyRequestHash,
  failEnterpriseIdempotencyKey,
  idempotencyKeyFromRequest
} from "../enterprise/enterpriseApiIdempotency";
import { shouldUsePostgresEnterpriseState } from "../enterprise/enterpriseRuntimeBackend";

async function markEnterpriseRouteIdempotencyFailure(input: {
  error: unknown;
  failureLogMessage: string;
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
        message: input.failureLogMessage,
        error: failureError instanceof Error
          ? { message: failureError.message, stack: failureError.stack }
          : { message: String(failureError) }
      })
    );
  }
}

export async function runIdempotentEnterpriseMutation(input: {
  actor: EnterpriseActor;
  buildResponseBody: () => Promise<Record<string, unknown>>;
  failureLogMessage: string;
  operationKey: string;
  request: Request;
  requestBody: unknown;
  requestMethod?: "POST";
  requestPath: string;
  response: Response;
  responseStatus: number;
}): Promise<void> {
  const requestMethod = input.requestMethod ?? "POST";
  const idempotencyKey = idempotencyKeyFromRequest(input.request);
  const requestHash = enterpriseIdempotencyRequestHash({
    body: input.requestBody,
    operationKey: input.operationKey,
    requestMethod,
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
      requestMethod,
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
    await markEnterpriseRouteIdempotencyFailure({
      error,
      failureLogMessage: input.failureLogMessage,
      recordId: idempotencyRecordId,
      tenantExternalKey: idempotencyTenantExternalKey
    });
    throw error;
  }
}
