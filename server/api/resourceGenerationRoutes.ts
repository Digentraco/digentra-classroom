import type { Express, Request, Response } from "express";
import { createDemoResource } from "../../src/features/resource-generation/demoGenerator";
import { parseGeneratedResource } from "../../src/features/resource-generation/parseGeneratedResource";
import type {
  GeneratedResource,
  ResourceInput
} from "../../src/features/resource-generation/types";
import { callModel, repairJsonWithModel } from "../ai/callModel";
import { runSynchronousEnterpriseAiGenerationJob } from "../ai/aiJobPipeline";
import { tryParseJson } from "../ai/repairJson";
import { sendRouteError, sendValidationError } from "./enterpriseRouteUtils";
import { getEnterpriseActorWithPermission } from "../enterprise/authorization";
import type { EnterpriseActor } from "../enterprise/enterpriseActor";
import {
  enforceAiGenerationPolicyPreflight,
  getEnterpriseSnapshot,
  recordAiSafetyEvaluation
} from "../enterprise/enterpriseRepository";
import { shouldUsePostgresEnterpriseState } from "../enterprise/enterpriseRuntimeBackend";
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

async function generateResourceWithEnterpriseLedger(
  input: ResourceInput,
  options: ResourceGenerationRouteOptions,
  actor: EnterpriseActor
): Promise<GeneratedResource> {
  if (!shouldUsePostgresEnterpriseState()) {
    return generateResourceForInput(input, options);
  }

  const modelId = options.useDemoGeneration
    ? "demo-resource-generator"
    : process.env.OPENAI_MODEL?.trim() || "gpt-5.4";
  const result = await runSynchronousEnterpriseAiGenerationJob(
    {
      providerKey: "openai",
      modelId,
      modality: "text",
      input: {
        resourceInput: input
      },
      metadata: {
        demoGeneration: options.useDemoGeneration,
        workflow: "resource.generate"
      }
    },
    actor,
    async () => {
      const resource = await generateResourceForInput(input, options);

      return {
        raw: {
          resourceId: resource.id,
          resourceType: resource.resourceType,
          title: resource.title
        },
        value: resource
      };
    }
  );

  return result.value;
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
      await enforceAiGenerationPolicyPreflight(input, actor, snapshot);
      const resource = await generateResourceWithEnterpriseLedger(input, options, actor);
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
