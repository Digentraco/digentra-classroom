import type { Express, Request, Response } from "express";
import { z } from "zod";
import { sendRouteError } from "./enterpriseRouteUtils";
import { getEnterpriseActorWithPermission } from "../enterprise/authorization";
import { getEnterpriseSnapshot } from "../enterprise/enterpriseRepository";
import { submitEnterpriseAiGenerationJob } from "../ai/aiJobPipeline";
import type { SubmitEnterpriseAiJobInput } from "../../src/features/enterprise/enterpriseAiJobs";

const aiJobInputSchema = z.object({
  providerKey: z.enum(["openai", "fal"]).optional(),
  modelId: z.string().trim().min(1).max(240),
  modality: z.enum(["text", "image", "video", "audio", "multimodal", "embedding"]),
  input: z.record(z.string().trim().min(1).max(120), z.unknown()),
  metadata: z.record(z.string().trim().min(1).max(120), z.unknown()).optional(),
  priority: z.enum(["low", "normal"]).optional(),
  startTimeoutSeconds: z.number().int().min(1).max(600).optional(),
  webhookUrl: z.string().trim().url().optional()
});

export function registerEnterpriseAiRoutes(app: Express) {
  app.post("/api/enterprise/ai/jobs", async (request: Request, response: Response) => {
    const parsed = aiJobInputSchema.safeParse(request.body ?? {});

    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }

    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "resource.generate");
      const result = await submitEnterpriseAiGenerationJob(
        parsed.data as SubmitEnterpriseAiJobInput,
        actor
      );

      response.status(202).json({
        success: true,
        result
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
}
