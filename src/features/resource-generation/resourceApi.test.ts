import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultResourceInput } from "./options";
import type { GeneratedResource } from "./types";

const originalFetch = globalThis.fetch;
const originalApiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
const testApiBaseUrl = "http://127.0.0.1:8787";

const generatedResource: GeneratedResource = {
  id: "resource_remote_001",
  title: "Remote Water Cycle",
  gradeLevel: "Grade 5",
  subject: "Science",
  resourceType: "Worksheet",
  sections: [],
  createdAt: "2026-06-17T08:00:00.000Z",
  input: defaultResourceInput
};

describe("resource API", () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalApiBaseUrl === undefined) {
      delete process.env.EXPO_PUBLIC_API_BASE_URL;
    } else {
      process.env.EXPO_PUBLIC_API_BASE_URL = originalApiBaseUrl;
    }
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("posts generation requests with enterprise and idempotency headers", async () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = testApiBaseUrl;
    vi.spyOn(globalThis.crypto, "randomUUID").mockReturnValue(
      "00000000-0000-4000-8000-000000000001"
    );
    vi.resetModules();
    const requests: { body?: BodyInit | null; headers: Headers; method?: string; url: string }[] = [];

    globalThis.fetch = vi.fn(async (url, init) => {
      requests.push({
        body: init?.body,
        headers: new Headers(init?.headers),
        method: init?.method,
        url: String(url)
      });

      return Response.json({
        success: true,
        resource: generatedResource
      });
    }) as typeof globalThis.fetch;

    const { generateResource } = await import("./resourceApi");
    const resource = await generateResource(defaultResourceInput);

    expect(resource).toMatchObject(generatedResource);
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe("http://127.0.0.1:8787/api/generate-resource");
    expect(requests[0].method).toBe("POST");
    expect(requests[0].headers.get("content-type")).toBe("application/json");
    expect(requests[0].headers.get("idempotency-key")).toBe(
      "resource.generate.00000000-0000-4000-8000-000000000001"
    );
    expect(requests[0].headers.get("x-digentra-tenant-id")).toBe("tenant_northview");
    expect(JSON.parse(String(requests[0].body))).toEqual(defaultResourceInput);
  });

  it("fetches generated resource history from the enterprise API with tenant headers", async () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = testApiBaseUrl;
    vi.resetModules();
    const requests: { headers: Headers; url: string }[] = [];

    globalThis.fetch = vi.fn(async (url, init) => {
      requests.push({
        headers: new Headers(init?.headers),
        url: String(url)
      });

      return Response.json({
        success: true,
        resources: [generatedResource]
      });
    }) as typeof globalThis.fetch;

    const { fetchGeneratedResourceHistory } = await import("./resourceApi");
    const resources = await fetchGeneratedResourceHistory(2);

    expect(resources).toHaveLength(1);
    expect(resources[0]).toMatchObject(generatedResource);
    expect(resources[0].questions).toEqual([]);
    expect(resources[0].vocabulary).toEqual([]);
    expect(resources[0].answerKey).toEqual([]);
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe(
      "http://127.0.0.1:8787/api/enterprise/resources/generated?limit=2"
    );
    expect(requests[0].headers.get("x-digentra-tenant-id")).toBe("tenant_northview");
    expect(requests[0].headers.get("x-digentra-user-id")).toBe("user_001");
  });

  it("surfaces structured enterprise API errors while loading generated resource history", async () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = testApiBaseUrl;
    vi.resetModules();
    globalThis.fetch = vi.fn(async () =>
      Response.json(
        {
          success: false,
          errorInfo: {
            message: "Actor is missing resource.generate permission."
          }
        },
        { status: 403 }
      )
    ) as typeof globalThis.fetch;

    const { fetchGeneratedResourceHistory } = await import("./resourceApi");

    await expect(fetchGeneratedResourceHistory()).rejects.toThrow(
      "Actor is missing resource.generate permission."
    );
  });

  it("rejects malformed generated resource history before it reaches client state", async () => {
    process.env.EXPO_PUBLIC_API_BASE_URL = testApiBaseUrl;
    vi.resetModules();
    globalThis.fetch = vi.fn(async () =>
      Response.json({
        success: true,
        resources: [
          {
            ...generatedResource,
            input: {
              ...defaultResourceInput,
              apiKey: "sk-client-state-secret"
            }
          }
        ]
      })
    ) as typeof globalThis.fetch;

    const { fetchGeneratedResourceHistory } = await import("./resourceApi");

    await expect(fetchGeneratedResourceHistory()).rejects.toThrow(
      "The resource library returned malformed generated resource data."
    );
  });
});
