import { describe, expect, it, vi } from "vitest";
import { defaultResourceInput } from "./options";
import { mergeResourceHistory } from "./resourceStore";
import type { GeneratedResource } from "./types";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(),
    removeItem: vi.fn(),
    setItem: vi.fn()
  }
}));

function resource(
  id: string,
  createdAt: string,
  title = id
): GeneratedResource {
  return {
    id,
    title,
    gradeLevel: "Grade 5",
    subject: "Science",
    resourceType: "Worksheet",
    sections: [],
    createdAt,
    input: defaultResourceInput
  };
}

describe("resource store", () => {
  it("prefers remote generated resources and keeps local-only cached resources", () => {
    const remote = [
      resource("shared", "2026-06-17T08:00:00.000Z", "Remote title"),
      resource("remote_only", "2026-06-17T09:00:00.000Z")
    ];
    const local = [
      resource("shared", "2026-06-17T07:00:00.000Z", "Local title"),
      resource("local_only", "2026-06-17T10:00:00.000Z")
    ];

    const history = mergeResourceHistory(remote, local);

    expect(history.map((item) => item.id)).toEqual([
      "local_only",
      "remote_only",
      "shared"
    ]);
    expect(history.find((item) => item.id === "shared")?.title).toBe("Remote title");
  });
});
