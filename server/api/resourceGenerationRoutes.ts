import type { Express, Request, Response } from "express";
import { createDemoResource } from "../../src/features/resource-generation/demoGenerator";
import { parseGeneratedResource } from "../../src/features/resource-generation/parseGeneratedResource";
import type {
  GeneratedResource,
  ResourceGovernanceMetadata,
  ResourceInput
} from "../../src/features/resource-generation/types";
import { callModel, repairJsonWithModel } from "../ai/callModel";
import {
  runSynchronousEnterpriseAiGenerationJob,
  type RunSynchronousEnterpriseAiGenerationJobOptions
} from "../ai/aiJobPipeline";
import type { EnterpriseAiProviderRuntimeCredential } from "../ai/aiJobRepository";
import { tryParseJson } from "../ai/repairJson";
import { sendRouteError, sendValidationError } from "./enterpriseRouteUtils";
import { getEnterpriseActorWithPermission } from "../enterprise/authorization";
import type { EnterpriseActor } from "../enterprise/enterpriseActor";
import {
  enforceAiGenerationPolicyPreflight,
  getEnterpriseSnapshot,
  recordAiSafetyEvaluation
} from "../enterprise/enterpriseRepository";
import {
  isEnterpriseProductionRuntime,
  shouldUsePostgresEnterpriseState
} from "../enterprise/enterpriseRuntimeBackend";
import { EnterpriseRepositoryError } from "../enterprise/enterpriseErrors";
import { buildResourcePrompt } from "../prompts/resourcePrompt";
import { resourceInputSchema } from "../schemas/generatedResourceSchema";

export interface ResourceGenerationRouteOptions {
  useDemoGeneration: boolean;
}

type TextAiProviderKey = Extract<ResourceGovernanceMetadata["modelProvider"], "google" | "openai">;

function configuredTextProvider(): TextAiProviderKey {
  return process.env.AI_DEFAULT_TEXT_PROVIDER?.trim() === "openai" ? "openai" : "google";
}

function configuredTextModelId(providerKey: TextAiProviderKey): string {
  return providerKey === "google"
    ? process.env.GEMINI_TEXT_MODEL?.trim() || "gemini-3.5-flash"
    : process.env.OPENAI_MODEL?.trim() || "gpt-5.4";
}

function assertProductionGovernedAiRuntime(): void {
  if (!isEnterpriseProductionRuntime()) {
    return;
  }

  let usesPostgresAuthority = false;

  try {
    usesPostgresAuthority = shouldUsePostgresEnterpriseState();
  } catch {
    usesPostgresAuthority = false;
  }

  if (!usesPostgresAuthority) {
    throw new EnterpriseRepositoryError(
      503,
      "PostgreSQL-governed AI generation is required in enterprise production."
    );
  }
}

async function generateResourceForInput(
  input: ResourceInput,
  options: ResourceGenerationRouteOptions,
  runtimeCredential?: EnterpriseAiProviderRuntimeCredential
): Promise<GeneratedResource> {
  if (options.useDemoGeneration) {
    return createDemoResource(input);
  }

  const prompt = buildResourcePrompt(input);
  const raw = await callModel(prompt, {
    credentials: runtimeCredential?.credentials,
    providerKey: configuredTextProvider()
  });

  let modelPayload: unknown;

  try {
    modelPayload = tryParseJson(raw);
  } catch {
    const repaired = await repairJsonWithModel(raw, {
      credentials: runtimeCredential?.credentials,
      providerKey: configuredTextProvider()
    });
    modelPayload = tryParseJson(repaired);
  }

  return parseGeneratedResource(modelPayload, input, {
    modelProvider: configuredTextProvider()
  });
}

async function generateResourceWithEnterpriseLedger(
  input: ResourceInput,
  options: ResourceGenerationRouteOptions,
  actor: EnterpriseActor,
  aiJobOptions: RunSynchronousEnterpriseAiGenerationJobOptions = {}
): Promise<GeneratedResource> {
  if (!shouldUsePostgresEnterpriseState()) {
    return generateResourceForInput(input, options);
  }

  const textProvider = configuredTextProvider();
  const modelId = options.useDemoGeneration
    ? "demo-resource-generator"
    : configuredTextModelId(textProvider);
  const result = await runSynchronousEnterpriseAiGenerationJob(
    {
      providerKey: options.useDemoGeneration ? "openai" : textProvider,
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
    async (runtimeCredential) => {
      const resource = await generateResourceForInput(input, options, runtimeCredential);

      return {
        raw: {
          resourceId: resource.id,
          resourceType: resource.resourceType,
          title: resource.title
        },
        value: resource
      };
    },
    aiJobOptions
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
      assertProductionGovernedAiRuntime();
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "resource.generate");
      await enforceAiGenerationPolicyPreflight(input, actor, snapshot);
      const resource = await generateResourceWithEnterpriseLedger(input, options, actor);
      await recordAiSafetyEvaluation(resource, actor, snapshot);

      response.json({
        success: true,
        resource
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
}
