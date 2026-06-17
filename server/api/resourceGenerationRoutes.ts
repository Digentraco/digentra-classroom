import type { Express, Request, Response } from "express";
import { createDemoResource } from "../../src/features/resource-generation/demoGenerator";
import { parseGeneratedResource } from "../../src/features/resource-generation/parseGeneratedResource";
import type {
  GeneratedResource,
  ResourceInput
} from "../../src/features/resource-generation/types";
import { callModel, repairJsonWithModel } from "../ai/callModel";
import { tryParseJson } from "../ai/repairJson";
import { sendRouteError, sendValidationError } from "./enterpriseRouteUtils";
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

async function generateResourceForInput(
  input: ResourceInput,
  options: ResourceGenerationRouteOptions
): Promise<GeneratedResource> {
  if (options.useDemoGeneration) {
    return createDemoResource(input);
  }

  const prompt = buildResourcePrompt(input);
  const raw = await callModel(prompt);

  let modelPayload: unknown;

  try {
    modelPayload = tryParseJson(raw);
  } catch {
    const repaired = await repairJsonWithModel(raw);
    modelPayload = tryParseJson(repaired);
  }

  return parseGeneratedResource(modelPayload, input);
}

export function registerResourceGenerationRoutes(
  app: Express,
  options: ResourceGenerationRouteOptions
): void {
  app.post("/api/generate-resource", async (request: Request, response: Response) => {
    const parsedInput = resourceInputSchema.safeParse(request.body);

    if (!parsedInput.success) {
      sendValidationError(response, parsedInput.error);
      return;
    }

    const input = parsedInput.data as ResourceInput;

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "resource.generate");
      const resource = await generateResourceForInput(input, options);
      await recordAiSafetyEvaluation(resource, actor);

      response.json({
        success: true,
        resource
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
}
