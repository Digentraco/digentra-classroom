import OpenAI from "openai";
import {
  callGoogleGenerateContent,
  extractGoogleOutputText
} from "./providers/googleProvider";
import { withAiProviderResilience } from "./providers/providerResilience";

const generatedResourceJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "title",
    "subtitle",
    "gradeLevel",
    "subject",
    "resourceType",
    "teacherNote",
    "studentInstructions",
    "sections",
    "questions",
    "vocabulary",
    "answerKey"
  ],
  properties: {
    title: { type: "string" },
    subtitle: { type: "string" },
    gradeLevel: { type: "string" },
    subject: { type: "string" },
    resourceType: { type: "string" },
    teacherNote: { type: "string" },
    studentInstructions: { type: "string" },
    sections: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["heading", "body", "items"],
        properties: {
          heading: { type: "string" },
          body: { type: "string" },
          items: { type: "array", items: { type: "string" } }
        }
      }
    },
    questions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["number", "type", "question", "options", "answer"],
        properties: {
          number: { type: "number" },
          type: {
            type: "string",
            enum: [
              "multiple_choice",
              "short_answer",
              "fill_blank",
              "true_false",
              "matching"
            ]
          },
          question: { type: "string" },
          options: { type: "array", items: { type: "string" } },
          answer: { type: "string" }
        }
      }
    },
    vocabulary: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["term", "definition"],
        properties: {
          term: { type: "string" },
          definition: { type: "string" }
        }
      }
    },
    answerKey: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["number", "answer", "explanation"],
        properties: {
          number: { type: "number" },
          answer: { type: "string" },
          explanation: { type: "string" }
        }
      }
    }
  }
};

export interface ModelCallOptions {
  credentials?: string | (() => string | undefined);
  providerKey?: "google" | "openai";
}

function getClient(credentials?: string | (() => string | undefined)): OpenAI {
  const rawApiKey =
    typeof credentials === "function" ? credentials() : credentials ?? process.env.OPENAI_API_KEY;
  const apiKey = rawApiKey?.trim();
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not configured.");
  }

  return new OpenAI({ apiKey });
}

function configuredTextProvider(options: ModelCallOptions = {}): "google" | "openai" {
  if (options.providerKey) {
    return options.providerKey;
  }

  return process.env.AI_DEFAULT_TEXT_PROVIDER?.trim() === "openai" ? "openai" : "google";
}

function geminiTextModel(): string {
  return process.env.GEMINI_TEXT_MODEL?.trim() || "gemini-3.5-flash";
}

async function callGeminiText(input: {
  credentials?: string | (() => string | undefined);
  operation: "generate" | "repair";
  prompt: string;
  systemPrompt: string;
}): Promise<string> {
  return extractGoogleOutputText(
    await withAiProviderResilience({
      execute: (signal) =>
        callGoogleGenerateContent({
          credentials: input.credentials,
          modelId: geminiTextModel(),
          prompt: input.prompt,
          responseMimeType: "application/json",
          signal,
          systemPrompt: input.systemPrompt
        }),
      operation: input.operation,
      providerKey: "google"
    })
  );
}

export async function callModel(prompt: string, options: ModelCallOptions = {}): Promise<string> {
  if (configuredTextProvider(options) === "google") {
    return callGeminiText({
      credentials: options.credentials,
      operation: "generate",
      prompt,
      systemPrompt:
        "You create age-appropriate educational materials. Return only valid JSON."
    });
  }

  const client = getClient(options.credentials);
  const model = process.env.OPENAI_MODEL || "gpt-5.4";

  const response = await withAiProviderResilience({
    execute: (signal) =>
      client.responses.create({
        model,
        input: [
          {
            role: "system",
            content:
              "You create age-appropriate educational materials. Return only valid JSON."
          },
          {
            role: "user",
            content: prompt
          }
        ],
        text: {
          format: {
            type: "json_schema",
            name: "generated_classroom_resource",
            description: "A printable classroom resource generated from teacher inputs.",
            strict: true,
            schema: generatedResourceJsonSchema
          }
        }
      } as any, { signal } as any),
    operation: "generate",
    providerKey: "openai"
  });

  const output = response.output_text;
  if (!output) {
    throw new Error("Model returned an empty response.");
  }

  return output;
}

export async function repairJsonWithModel(
  raw: string,
  options: ModelCallOptions = {}
): Promise<string> {
  if (configuredTextProvider(options) === "google") {
    return callGeminiText({
      credentials: options.credentials,
      operation: "repair",
      prompt: raw,
      systemPrompt:
        "Repair invalid JSON. Return only valid JSON matching the requested classroom resource shape."
    });
  }

  const client = getClient(options.credentials);
  const model = process.env.OPENAI_MODEL || "gpt-5.4";

  const response = await withAiProviderResilience({
    execute: (signal) =>
      client.responses.create({
        model,
        input: [
          {
            role: "system",
            content:
              "Repair invalid JSON. Return only valid JSON matching the requested classroom resource shape."
          },
          {
            role: "user",
            content: raw
          }
        ],
        text: {
          format: {
            type: "json_object"
          }
        }
      } as any, { signal } as any),
    operation: "repair",
    providerKey: "openai"
  });

  if (!response.output_text) {
    throw new Error("JSON repair returned an empty response.");
  }

  return response.output_text;
}
