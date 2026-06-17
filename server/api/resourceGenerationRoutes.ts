import type { Express, Request, Response } from "express";
import { createDemoResource } from "../../src/features/resource-generation/demoGenerator";
import { parseGeneratedResource } from "../../src/features/resource-generation/parseGeneratedResource";
import type {
  GeneratedResource,
  ResourceInput
} from "../../src/features/resource-generation/types";
import { callModel, repairJsonWithModel } from "../ai/callModel";
import { tryParseJson } from "../ai/repairJson";
import { getEnterpriseActorWithPermission } from "../enterprise/authorization";
import {
  getEnterpriseSnapshot,
  recordAiSafetyEvaluation
} from "../enterprise/enterpriseRepository";
import { buildResourcePrompt } from "../prompts/resourcePrompt";
import { resourceInputSchema } from "../schemas/generatedResourceSchema";

export interface ResourceGenerationRouteOptions {
  useDemoGeneration: boolean;
}

async function recordResourceGovernanceIfEnterprise(
  request: Request,
  resource: GeneratedResource
): Promise<void> {
  try {
    const snapshot = await getEnterpriseSnapshot();
    const actor = getEnterpriseActorWithPermission(snapshot, request, "resource.generate");
    await recordAiSafetyEvaluation(resource, actor);
  } catch {
    // Governance logging is best-effort so generation never fails after content is ready.
  }
}

export function registerResourceGenerationRoutes(
  app: Express,
  options: ResourceGenerationRouteOptions
): void {
  app.post("/api/generate-resource", async (request: Request, response: Response) => {
    const parsedInput = resourceInputSchema.safeParse(request.body);

    if (!parsedInput.success) {
      response.status(400).json({
        success: false,
        error: parsedInput.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }

    const input = parsedInput.data as ResourceInput;

    if (options.useDemoGeneration) {
      const resource = createDemoResource(input);
      await recordResourceGovernanceIfEnterprise(request, resource);

      response.json({
        success: true,
        resource
      });
      return;
    }

    try {
      const prompt = buildResourcePrompt(input);
      const raw = await callModel(prompt);
      let modelPayload: unknown;

      try {
        modelPayload = tryParseJson(raw);
      } catch {
        const repaired = await repairJsonWithModel(raw);
        modelPayload = tryParseJson(repaired);
      }

      const resource = parseGeneratedResource(modelPayload, input);
      await recordResourceGovernanceIfEnterprise(request, resource);

      response.json({
        success: true,
        resource
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unable to generate a classroom resource.";

      response.status(500).json({
        success: false,
        error: message
      });
    }
  });
}
