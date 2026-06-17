import {
  API_BASE_URL,
  ENTERPRISE_ACTOR_ID,
  ENTERPRISE_SESSION_ID,
  ENTERPRISE_TENANT_ID
} from "@/config/appConfig";
import { createDemoResource } from "./demoGenerator";
import { ResourceInput, GeneratedResource } from "./types";

export class ResourceGenerationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ResourceGenerationError";
  }
}

async function parseGenerationPayload(response: Response): Promise<Record<string, unknown>> {
  const body = await response.text();

  if (!body.trim()) {
    return {};
  }

  try {
    return JSON.parse(body) as Record<string, unknown>;
  } catch {
    const contentType = response.headers.get("content-type") ?? "";
    const htmlResponse =
      contentType.includes("text/html") || body.trimStart().startsWith("<!DOCTYPE");

    throw new ResourceGenerationError(
      htmlResponse
        ? "Generator API returned the web app instead of JSON. Check EXPO_PUBLIC_API_BASE_URL or run the backend on http://127.0.0.1:8787."
        : `Generator API returned invalid JSON with status ${response.status}.`
    );
  }
}

export async function generateResource(
  input: ResourceInput
): Promise<GeneratedResource> {
  if (!API_BASE_URL) {
    return createDemoResource(input);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-digentra-tenant-id": ENTERPRISE_TENANT_ID,
    "x-digentra-user-id": ENTERPRISE_ACTOR_ID,
    "x-digentra-request-id": `resource_${Date.now()}`
  };

  if (ENTERPRISE_SESSION_ID) {
    headers["x-digentra-session-id"] = ENTERPRISE_SESSION_ID;
  }

  try {
    const response = await fetch(`${API_BASE_URL}/api/generate-resource`, {
      method: "POST",
      headers,
      body: JSON.stringify(input),
      signal: controller.signal
    });

    const payload = await parseGenerationPayload(response);

    if (!response.ok) {
      throw new ResourceGenerationError(
        typeof payload.error === "string"
          ? payload.error
          : `Generation failed with status ${response.status}.`
      );
    }

    if (!payload?.success || !payload?.resource) {
      throw new ResourceGenerationError(
        typeof payload.error === "string"
          ? payload.error
          : "The generator returned an empty result."
      );
    }

    return payload.resource as GeneratedResource;
  } catch (error) {
    if (error instanceof ResourceGenerationError) {
      throw error;
    }

    if (error instanceof Error && error.name === "AbortError") {
      throw new ResourceGenerationError(
        "Generation timed out. Please try again with a shorter topic."
      );
    }

    throw new ResourceGenerationError(
      "Could not reach the resource generator. Check the backend server or API URL."
    );
  } finally {
    clearTimeout(timeout);
  }
}
