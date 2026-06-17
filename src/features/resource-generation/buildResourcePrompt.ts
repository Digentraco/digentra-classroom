import {
  labelForResourceType,
  labelForSubject
} from "./options";
import { ResourceInput } from "./types";

export function buildResourcePrompt(input: ResourceInput): string {
  const resourceType = labelForResourceType(input.resourceType);
  const subject = labelForSubject(input.subject);

  return `You are an expert educational content designer.

Create a printable classroom resource.

Subject: ${subject}
Grade Level: ${input.gradeLevel}
Difficulty: ${input.difficulty}
Detail Level: ${input.detailLevel}
Output Type: ${resourceType}
Topic: ${input.topic}
Number of Questions: ${input.questionCount}
Include Answer Key: ${input.includeAnswerKey ? "Yes" : "No"}
Visual Style: ${input.visualStyle}
Color Mode: ${input.colorMode}

Requirements:
- Use age-appropriate language for the selected grade level.
- Make the resource classroom-ready and printable.
- Use clear headings and simple instructions.
- Include a short reading passage when it helps the selected resource type.
- Include vocabulary terms when useful.
- Include exactly ${input.questionCount} questions for worksheets, quizzes, and exit tickets unless the resource type makes that inappropriate.
- Match the requested difficulty and detail level.
- Include an answer key only if requested.
- Avoid overly long paragraphs.
- Do not reproduce copyrighted source text.
- Do not invent citations, source passages, or unsupported facts.
- Keep tone classroom-friendly, respectful, and useful.
- Add a teacher review reminder in teacherNote.
- Make the output suitable for PDF printing on US Letter and A4.
- Return only valid JSON matching the requested schema. No markdown fences.

JSON schema:
{
  "title": "string",
  "subtitle": "string",
  "gradeLevel": "string",
  "subject": "string",
  "resourceType": "string",
  "teacherNote": "string",
  "studentInstructions": "string",
  "sections": [
    {
      "heading": "string",
      "body": "string",
      "items": ["string"]
    }
  ],
  "questions": [
    {
      "number": 1,
      "type": "multiple_choice | short_answer | fill_blank | true_false | matching",
      "question": "string",
      "options": ["string"],
      "answer": "string"
    }
  ],
  "vocabulary": [
    {
      "term": "string",
      "definition": "string"
    }
  ],
  "answerKey": [
    {
      "number": 1,
      "answer": "string",
      "explanation": "string"
    }
  ]
}`;
}

