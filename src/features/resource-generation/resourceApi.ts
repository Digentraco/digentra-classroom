import { API_BASE_URL } from "@/config/appConfig";
import {
  enterpriseFetch,
  enterpriseHeaders
} from "@/features/enterprise/enterpriseApiRuntime";
import { createDemoResource } from "./demoGenerator";
import { generatedResourceSchema } from "./generatedResourceSchema";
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

function payloadErrorMessage(
  payload: Record<string, unknown>,
  fallback: string
): string {
  if (typeof payload.error === "string") {
    return payload.error;
  }

  if (
    payload.errorInfo &&
    typeof payload.errorInfo === "object" &&
    "message" in payload.errorInfo &&
    typeof payload.errorInfo.message === "string"
  ) {
    return payload.errorInfo.message;
  }

  return fallback;
}

function parseGeneratedResourcePayload(
  value: unknown,
  message: string
): GeneratedResource {
  const result = generatedResourceSchema.safeParse(value);

  if (!result.success) {
    throw new ResourceGenerationError(message);
  }

  return result.data as GeneratedResource;
}

function parseGeneratedResourcePayloadList(
  value: unknown,
  message: string
): GeneratedResource[] {
  if (!Array.isArray(value)) {
    throw new ResourceGenerationError(message);
  }

  return value.map((resource) => parseGeneratedResourcePayload(resource, message));
}

function generationIdempotencyKey(): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

  return `resource.generate.${random}`;
}

export async function generateResource(
  input: ResourceInput
): Promise<GeneratedResource> {
  if (!API_BASE_URL) {
    return createDemoResource(input);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);

  try {
    const response = await enterpriseFetch(`${API_BASE_URL}/api/generate-resource`, {
      method: "POST",
      headers: {
        ...enterpriseHeaders(true),
        "Idempotency-Key": generationIdempotencyKey()
      },
      body: JSON.stringify(input),
      signal: controller.signal
    });

    const payload = await parseGenerationPayload(response);

    if (!response.ok) {
      throw new ResourceGenerationError(
        payloadErrorMessage(payload, `Generation failed with status ${response.status}.`)
      );
    }

    if (!payload?.success || !payload?.resource) {
      throw new ResourceGenerationError(
        payloadErrorMessage(payload, "The generator returned an empty result.")
      );
    }

    return parseGeneratedResourcePayload(
      payload.resource,
      "The generator returned malformed generated resource data."
    );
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

export async function fetchGeneratedResourceHistory(
  limit = 50
): Promise<GeneratedResource[]> {
  if (!API_BASE_URL) {
    return [];
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/resources/generated?limit=${encodeURIComponent(String(limit))}`,
    {
      headers: enterpriseHeaders()
    }
  );
  const payload = await parseGenerationPayload(response);

  if (!response.ok) {
    throw new ResourceGenerationError(
      payloadErrorMessage(payload, `Resource history failed with status ${response.status}.`)
    );
  }

  if (!payload.success || !Array.isArray(payload.resources)) {
    throw new ResourceGenerationError(
      payloadErrorMessage(payload, "The resource library returned an empty result.")
    );
  }

  return parseGeneratedResourcePayloadList(
    payload.resources,
    "The resource library returned malformed generated resource data."
  );
}
