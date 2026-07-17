import type { EnterpriseActor } from "../enterprise/enterpriseActor";
import {
  claimEnterpriseIdempotencyKey,
  completeEnterpriseIdempotencyKey,
  enterpriseIdempotencyRequestHash,
  failEnterpriseIdempotencyKey,
  idempotencyKeyFromRequest,
  type EnterpriseIdempotencyHeaderRequest
} from "../enterprise/enterpriseApiIdempotency";
import { shouldUsePostgresEnterpriseState } from "../enterprise/enterpriseRuntimeBackend";

interface EnterpriseIdempotencyResponse {
  json(body: unknown): unknown;
  setHeader(name: string, value: string): unknown;
  status(statusCode: number): EnterpriseIdempotencyResponse;
}

async function markEnterpriseRouteIdempotencyFailure(input: {
  error: unknown;
  failureLogMessage: string;
  leaseGeneration: string | undefined;
  recordId: string | undefined;
  tenantExternalKey: string | undefined;
}): Promise<void> {
  if (!input.leaseGeneration || !input.recordId || !input.tenantExternalKey) {
    return;
  }

  try {
    await failEnterpriseIdempotencyKey({
      error: input.error,
      leaseGeneration: input.leaseGeneration,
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
  request: EnterpriseIdempotencyHeaderRequest;
  requestBody: unknown;
  requestMethod?: "POST";
  requestPath: string;
  response: EnterpriseIdempotencyResponse;
  responseStatus: number | ((responseBody: Record<string, unknown>) => number);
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
    const responseBody = await input.buildResponseBody();
    const responseStatus =
      typeof input.responseStatus === "function"
        ? input.responseStatus(responseBody)
        : input.responseStatus;

    input.response.status(responseStatus).json(responseBody);
    return;
  }

  let idempotencyRecordId: string | undefined;
  let idempotencyLeaseGeneration: string | undefined;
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
    idempotencyLeaseGeneration = claim.leaseGeneration;
    const responseBody = await input.buildResponseBody();
    const responseStatus =
      typeof input.responseStatus === "function"
        ? input.responseStatus(responseBody)
        : input.responseStatus;

    await completeEnterpriseIdempotencyKey({
      leaseGeneration: idempotencyLeaseGeneration,
      recordId: idempotencyRecordId,
      responseBody,
      responseStatus,
      tenantExternalKey: input.actor.tenantId
    });
    input.response.status(responseStatus).json(responseBody);
  } catch (error) {
    await markEnterpriseRouteIdempotencyFailure({
      error,
      failureLogMessage: input.failureLogMessage,
      leaseGeneration: idempotencyLeaseGeneration,
      recordId: idempotencyRecordId,
      tenantExternalKey: idempotencyTenantExternalKey
    });
    throw error;
  }
}
