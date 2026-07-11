import { approvalSubmissionSafeTextPattern } from "./approvalSubmissionPrimitives";
import { isRecord, isoTimestamp, workerPathParamPattern } from "./requestPrimitives";
import {
  templateVisibilities,
  type TemplateVisibility
} from "./templatePublishPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type TemplateLifecycleStatus = "published" | "needs_review" | "archived";
export type TemplateGovernanceStatus = "school_safe" | "needs_review" | "blocked";

export type WorkerTemplateGovernanceInput = {
  governanceNote?: string;
  governanceStatus?: TemplateGovernanceStatus;
  lifecycleStatus?: TemplateLifecycleStatus;
  organizationUnitId?: string;
  reviewDueAt?: string;
  tags?: string[];
  visibility?: TemplateVisibility;
};

export const templateLifecycleStatuses = new Set<TemplateLifecycleStatus>([
  "published",
  "needs_review",
  "archived"
]);

export const templateGovernanceStatuses = new Set<TemplateGovernanceStatus>([
  "school_safe",
  "needs_review",
  "blocked"
]);

const templateGovernanceBodyKeys = new Set([
  "governanceNote",
  "governanceStatus",
  "lifecycleStatus",
  "organizationUnitId",
  "reviewDueAt",
  "tags",
  "visibility"
]);

function templateGovernanceInvalidRequest(): WorkerAuthorizationError {
  return new WorkerAuthorizationError(400, "invalid_request_body");
}

function optionalTemplateGovernanceText(value: unknown, maxLength: number): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (
    typeof value !== "string" ||
    value.trim().length > maxLength ||
    !approvalSubmissionSafeTextPattern.test(value)
  ) {
    throw templateGovernanceInvalidRequest();
  }

  return value.trim();
}

function optionalTemplateGovernanceIdentifier(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value !== "string" || !workerPathParamPattern.test(value.trim())) {
    throw templateGovernanceInvalidRequest();
  }

  return value.trim();
}

function optionalTemplateGovernanceTags(value: unknown): string[] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (!Array.isArray(value) || value.length > 12) {
    throw templateGovernanceInvalidRequest();
  }

  return value.map((tag) => {
    if (
      typeof tag !== "string" ||
      !tag.trim() ||
      tag.trim().length > 40 ||
      !approvalSubmissionSafeTextPattern.test(tag)
    ) {
      throw templateGovernanceInvalidRequest();
    }

    return tag.trim();
  });
}

function optionalTemplateGovernanceReviewDueAt(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  if (typeof value !== "string") {
    throw templateGovernanceInvalidRequest();
  }

  const parsed = isoTimestamp(value.trim());

  if (!parsed) {
    throw templateGovernanceInvalidRequest();
  }

  return parsed;
}

export async function templateGovernanceInputFromRequest(
  request: Request
): Promise<WorkerTemplateGovernanceInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 4096) {
    throw templateGovernanceInvalidRequest();
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw templateGovernanceInvalidRequest();
  }

  const rawBody = await request.text();

  if (rawBody.length > 4096) {
    throw templateGovernanceInvalidRequest();
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw templateGovernanceInvalidRequest();
  }

  if (!isRecord(parsed)) {
    throw templateGovernanceInvalidRequest();
  }

  const keys = Object.keys(parsed);

  if (keys.some((key) => !templateGovernanceBodyKeys.has(key))) {
    throw templateGovernanceInvalidRequest();
  }

  const input: WorkerTemplateGovernanceInput = {
    ...(templateGovernanceStatuses.has(parsed.governanceStatus as TemplateGovernanceStatus)
      ? { governanceStatus: parsed.governanceStatus as TemplateGovernanceStatus }
      : {}),
    ...(templateLifecycleStatuses.has(parsed.lifecycleStatus as TemplateLifecycleStatus)
      ? { lifecycleStatus: parsed.lifecycleStatus as TemplateLifecycleStatus }
      : {}),
    ...(templateVisibilities.has(parsed.visibility as TemplateVisibility)
      ? { visibility: parsed.visibility as TemplateVisibility }
      : {}),
    ...(optionalTemplateGovernanceIdentifier(parsed.organizationUnitId)
      ? { organizationUnitId: optionalTemplateGovernanceIdentifier(parsed.organizationUnitId) }
      : {}),
    ...(optionalTemplateGovernanceText(parsed.governanceNote, 500)
      ? { governanceNote: optionalTemplateGovernanceText(parsed.governanceNote, 500) }
      : {}),
    ...(optionalTemplateGovernanceReviewDueAt(parsed.reviewDueAt)
      ? { reviewDueAt: optionalTemplateGovernanceReviewDueAt(parsed.reviewDueAt) }
      : {}),
    ...(optionalTemplateGovernanceTags(parsed.tags)
      ? { tags: optionalTemplateGovernanceTags(parsed.tags) }
      : {})
  };

  if (
    (parsed.governanceStatus !== undefined && !input.governanceStatus) ||
    (parsed.lifecycleStatus !== undefined && !input.lifecycleStatus) ||
    (parsed.visibility !== undefined && !input.visibility)
  ) {
    throw templateGovernanceInvalidRequest();
  }

  const hasGovernanceChange =
    input.visibility !== undefined ||
    input.lifecycleStatus !== undefined ||
    input.governanceStatus !== undefined ||
    input.organizationUnitId !== undefined ||
    Boolean(input.governanceNote?.trim()) ||
    Boolean(input.tags?.length) ||
    input.reviewDueAt !== undefined;

  if (!hasGovernanceChange) {
    throw templateGovernanceInvalidRequest();
  }

  return input;
}
