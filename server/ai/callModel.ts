import OpenAI from "openai";
import {
  callGoogleGenerateContent,
  extractGoogleOutputText
} from "./providers/googleProvider";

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

function getClient(): OpenAI {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not configured.");
  }

  return new OpenAI({ apiKey });
}

function configuredTextProvider(): "google" | "openai" {
  return process.env.AI_DEFAULT_TEXT_PROVIDER?.trim() === "openai" ? "openai" : "google";
}

function geminiTextModel(): string {
  return process.env.GEMINI_TEXT_MODEL?.trim() || "gemini-3.5-flash";
}

async function callGeminiText(input: {
  prompt: string;
  systemPrompt: string;
}): Promise<string> {
  return extractGoogleOutputText(
    await callGoogleGenerateContent({
      modelId: geminiTextModel(),
      prompt: input.prompt,
      responseMimeType: "application/json",
      systemPrompt: input.systemPrompt
    })
  );
}

export async function callModel(prompt: string): Promise<string> {
  if (configuredTextProvider() === "google") {
    return callGeminiText({
      prompt,
      systemPrompt:
        "You create age-appropriate educational materials. Return only valid JSON."
    });
  }

  const client = getClient();
  const model = process.env.OPENAI_MODEL || "gpt-5.4";

  const response = await client.responses.create({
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
  } as any);

  const output = response.output_text;
  if (!output) {
    throw new Error("Model returned an empty response.");
  }

  return output;
}

export async function repairJsonWithModel(raw: string): Promise<string> {
  if (configuredTextProvider() === "google") {
    return callGeminiText({
      prompt: raw,
      systemPrompt:
        "Repair invalid JSON. Return only valid JSON matching the requested classroom resource shape."
    });
  }

  const client = getClient();
  const model = process.env.OPENAI_MODEL || "gpt-5.4";

  const response = await client.responses.create({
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
  } as any);

  if (!response.output_text) {
    throw new Error("JSON repair returned an empty response.");
  }

  return response.output_text;
}
