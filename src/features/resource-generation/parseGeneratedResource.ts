import { createId } from "@/utils/id";
import { generatedResourceSchema } from "./generatedResourceSchema";
import { attachResourceGovernance } from "./resourceGovernance";
import type {
  GeneratedResource,
  ResourceGovernanceMetadata,
  ResourceInput
} from "./types";

function stripJsonFence(value: string): string {
  return value
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "");
}

export function parseGeneratedResource(
  raw: unknown,
  input: ResourceInput,
  options: {
    modelProvider?: ResourceGovernanceMetadata["modelProvider"];
  } = {}
): GeneratedResource {
  const value =
    typeof raw === "string" ? JSON.parse(stripJsonFence(raw)) : raw ?? {};

  const withMetadata = {
    id: createId(),
    createdAt: new Date().toISOString(),
    input,
    ...value
  };

  const parsed = generatedResourceSchema.parse(withMetadata);
  return attachResourceGovernance(parsed as GeneratedResource, {
    modelProvider: options.modelProvider ?? "google",
    evaluationId: parsed.governance?.evaluationId,
    checkedAt: parsed.governance?.checkedAt
  });
}
