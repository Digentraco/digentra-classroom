import {
  approvalSubmissionId,
  approvalSubmissionOptionalId,
  approvalSubmissionText,
  assertApprovalSubmissionKeys
} from "./approvalSubmissionPrimitives";
import { isRecord, nonEmptyString } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type TemplateVisibility = "private" | "school" | "district";

export type WorkerTemplatePublishInput = {
  approvalId: string;
  gradeBand: string;
  organizationUnitId?: string;
  title: string;
  visibility: TemplateVisibility;
};

export const templateVisibilities = new Set<TemplateVisibility>([
  "private",
  "school",
  "district"
]);

const templatePublishBodyKeys = new Set([
  "approvalId",
  "gradeBand",
  "organizationUnitId",
  "title",
  "visibility"
]);

function templatePublishInvalidRequest(): WorkerAuthorizationError {
  return new WorkerAuthorizationError(400, "invalid_request_body");
}

export async function templatePublishInputFromRequest(
  request: Request
): Promise<WorkerTemplatePublishInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw templatePublishInvalidRequest();
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw templatePublishInvalidRequest();
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw templatePublishInvalidRequest();
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw templatePublishInvalidRequest();
  }

  if (!isRecord(parsed)) {
    throw templatePublishInvalidRequest();
  }

  assertApprovalSubmissionKeys(parsed, templatePublishBodyKeys, templatePublishInvalidRequest);

  const visibility = nonEmptyString(parsed.visibility);

  if (!visibility || !templateVisibilities.has(visibility as TemplateVisibility)) {
    throw templatePublishInvalidRequest();
  }

  return {
    approvalId: approvalSubmissionId(parsed.approvalId, templatePublishInvalidRequest),
    gradeBand: approvalSubmissionText({
      maxLength: 120,
      value: parsed.gradeBand
    }, templatePublishInvalidRequest),
    ...(approvalSubmissionOptionalId(parsed.organizationUnitId, templatePublishInvalidRequest)
      ? {
          organizationUnitId: approvalSubmissionOptionalId(
            parsed.organizationUnitId,
            templatePublishInvalidRequest
          )
        }
      : {}),
    title: approvalSubmissionText({
      maxLength: 180,
      value: parsed.title
    }, templatePublishInvalidRequest),
    visibility: visibility as TemplateVisibility
  };
}
