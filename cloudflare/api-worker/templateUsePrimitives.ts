import { isRecord } from "./requestPrimitives";
import { WorkerAuthorizationError } from "./workerErrors";

export type TemplateUseContext = "preview" | "resource_creation" | "assignment" | "export";

export type WorkerTemplateUseInput = {
  useContext: TemplateUseContext;
};

export const templateUseContexts: ReadonlySet<TemplateUseContext> = new Set<TemplateUseContext>([
  "preview",
  "resource_creation",
  "assignment",
  "export"
]);

export async function templateUseInputFromRequest(
  request: Request
): Promise<WorkerTemplateUseInput> {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength && Number(contentLength) > 1024) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";

  if (contentType && !contentType.includes("application/json")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const rawBody = await request.text();

  if (rawBody.length > 1024) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  let parsed: unknown;

  try {
    parsed = rawBody.trim() ? JSON.parse(rawBody) as unknown : {};
  } catch {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  if (!isRecord(parsed)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const keys = Object.keys(parsed);

  if (keys.some((key) => key !== "useContext")) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  const useContext = parsed.useContext ?? "preview";

  if (!templateUseContexts.has(useContext as TemplateUseContext)) {
    throw new WorkerAuthorizationError(400, "invalid_request_body");
  }

  return {
    useContext: useContext as TemplateUseContext
  };
}
