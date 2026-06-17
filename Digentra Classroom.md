# Digentra Classroom

Source thread: Build classroom resource generator
Thread ID: 019ec147-39b7-7e72-8502-f0d4e78a8c08

## Product And Technical Build Brief

Build an MVP for a mobile-first teaching resource generator app by Digentra Inc.

The app helps teachers, students, homeschool parents, and eventually schools create high-quality printable learning resources such as worksheets, quizzes, flashcards, vocabulary sheets, infographic posters, exit tickets, and answer keys.

The product should not feel like a generic AI chatbot. It should feel like a professional education material creation tool. The core value is not only text generation, but beautiful, structured, classroom-ready, print-ready outputs.

For now, use a temporary product name:

**APP_NAME = "Digentra Classroom"**

The name will be changed later. Do not hard-code branding too deeply. Keep it configurable.

---

## 1. Core Product Vision

The app should allow a teacher to create classroom-ready resources in minutes.

The user should not need to write complex prompts. Instead, the app should guide the user through structured options:

- Subject
- Grade level
- Difficulty
- Detail level
- Output type
- Visual style
- Color mode
- Number of questions
- Include answer key or not
- Topic / custom instruction

After the user fills these options, the app should build a detailed internal prompt and generate a printable educational resource.

The app must eventually support:

- Teacher Mode
- Student Mode
- School / Enterprise Mode
- Creator Mode

But the MVP should focus on **Teacher Mode** only.

---

## 2. MVP Goal

The MVP should let a teacher:

1. Open the app.
2. Choose what they want to create.
3. Enter simple settings.
4. Write a topic or instruction.
5. Generate a structured educational resource.
6. Preview the generated content.
7. Export it as a clean printable PDF.
8. Save it to history.

The first MVP does not need full enterprise features, school dashboards, student accounts, payments, marketplace, or complex editing.

Focus on making the resource generation flow excellent.

---

## 3. Main User Persona

### Primary User: Teacher

The teacher needs fast, clean, printable teaching resources.

Example needs:

- "Create a Grade 4 worksheet about the water cycle."
- "Create a quiz about Ancient Egypt for Grade 5."
- "Create a vocabulary sheet for B1 English students."
- "Create a classroom infographic about photosynthesis."
- "Create an exit ticket for today's lesson."
- "Make this easier."
- "Add answer key."
- "Make it black and white."
- "Create a printable PDF."

The teacher should feel that the app saves time and produces a professional output.

---

## 4. Core MVP Features

### 4.1 Resource Creation Flow

Create a screen called **CreateResourceScreen**.

The screen should have these input fields:

#### Output Type

Selectable cards:

- Worksheet
- Quiz
- Flashcards
- Vocabulary Sheet
- Exit Ticket
- Infographic Poster

For MVP, fully implement:

- Worksheet
- Quiz
- Vocabulary Sheet
- Exit Ticket

Flashcards and Infographic Poster can be visually present but marked as "coming soon" or partially implemented.

#### Subject

Dropdown or selectable chips:

- Science
- Social Studies
- History
- Geography
- English / Language Arts
- ESL
- General

#### Grade Level

Dropdown:

- Kindergarten
- Grade 1
- Grade 2
- Grade 3
- Grade 4
- Grade 5
- Grade 6
- Grade 7
- Grade 8
- Grade 9
- Grade 10
- Grade 11
- Grade 12
- Adult / General

#### Difficulty

Segmented control:

- Easy
- Medium
- Hard

#### Detail Level

Segmented control:

- Short
- Standard
- Detailed

#### Number Of Questions

Only visible for worksheet / quiz / exit ticket:

- 5
- 10
- 15
- 20

Default: 10

#### Include Answer Key

Toggle:

- Yes
- No

Default: Yes

#### Visual Style

Dropdown or chips:

- Clean
- Kid-friendly
- Minimal
- Illustrated
- Low-ink

Default: Clean

#### Color Mode

Segmented control:

- Color
- Black & White
- Low-ink

Default: Black & White

#### Topic / Instruction

Large text area.

Placeholder examples:

- "Create a worksheet about the water cycle."
- "Create a quiz about Ancient Egypt and the Nile River."
- "Create vocabulary practice for present perfect tense."
- "Create an exit ticket about fractions."

---

## 5. Prompt Builder Layer

Do not send the user's raw text directly to the model.

Create a separate utility:

```ts
buildResourcePrompt(input: ResourceInput): string
```

This function should take structured user inputs and produce a detailed internal prompt.

The prompt should enforce:

- Correct grade level
- Appropriate vocabulary
- Classroom-friendly tone
- Printable layout structure
- Clear headings
- No hallucinated answer keys
- Concise but useful explanations
- No copyrighted text reproduction
- Teacher review reminder
- Output in strict JSON

The model should return JSON, not free-form markdown.

Example internal prompt structure:

```text
You are an expert educational content designer.

Create a printable classroom resource.

Subject: Science
Grade Level: Grade 4
Difficulty: Easy
Detail Level: Standard
Output Type: Worksheet
Topic: The water cycle
Number of Questions: 10
Include Answer Key: Yes
Visual Style: Clean
Color Mode: Black & White

Requirements:
- Use age-appropriate language.
- Make the resource classroom-ready.
- Use clear headings.
- Keep instructions simple.
- Include a short reading passage if useful.
- Include vocabulary terms if useful.
- Include questions matching the requested difficulty.
- Include answer key only if requested.
- Avoid overly long paragraphs.
- Do not use copyrighted source text.
- Make the output suitable for PDF printing.
- Return only valid JSON matching the requested schema.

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
}
```

---

## 6. Data Models

Use TypeScript interfaces.

```ts
export type ResourceType =
  | "worksheet"
  | "quiz"
  | "flashcards"
  | "vocabulary"
  | "exit_ticket"
  | "infographic";

export type Subject =
  | "science"
  | "social_studies"
  | "history"
  | "geography"
  | "english_language_arts"
  | "esl"
  | "general";

export type Difficulty = "easy" | "medium" | "hard";

export type DetailLevel = "short" | "standard" | "detailed";

export type VisualStyle =
  | "clean"
  | "kid_friendly"
  | "minimal"
  | "illustrated"
  | "low_ink";

export type ColorMode = "color" | "black_white" | "low_ink";

export interface ResourceInput {
  resourceType: ResourceType;
  subject: Subject;
  gradeLevel: string;
  difficulty: Difficulty;
  detailLevel: DetailLevel;
  questionCount: number;
  includeAnswerKey: boolean;
  visualStyle: VisualStyle;
  colorMode: ColorMode;
  topic: string;
}

export interface GeneratedQuestion {
  number: number;
  type: "multiple_choice" | "short_answer" | "fill_blank" | "true_false" | "matching";
  question: string;
  options?: string[];
  answer?: string;
}

export interface GeneratedSection {
  heading: string;
  body?: string;
  items?: string[];
}

export interface GeneratedVocabularyItem {
  term: string;
  definition: string;
}

export interface GeneratedAnswerKeyItem {
  number: number;
  answer: string;
  explanation?: string;
}

export interface GeneratedResource {
  id: string;
  title: string;
  subtitle?: string;
  gradeLevel: string;
  subject: string;
  resourceType: string;
  teacherNote?: string;
  studentInstructions?: string;
  sections: GeneratedSection[];
  questions?: GeneratedQuestion[];
  vocabulary?: GeneratedVocabularyItem[];
  answerKey?: GeneratedAnswerKeyItem[];
  createdAt: string;
  input: ResourceInput;
}
```

---

## 7. App Screens

### 7.1 Home Screen

Purpose: Quick access to create resources.

Elements:

- App logo / placeholder name
- Greeting
- Primary CTA: "Create Resource"
- Secondary CTA: "Recent Resources"
- Small cards:
  - Worksheet
  - Quiz
  - Vocabulary
  - Exit Ticket
- Recent generated resources list

### 7.2 Create Resource Screen

Purpose: Input form.

Elements:

- Output type cards
- Subject selector
- Grade level selector
- Difficulty selector
- Detail level selector
- Question count selector
- Include answer key toggle
- Visual style selector
- Color mode selector
- Topic text input
- Button: "Generate Resource"

Validation:

- Topic must not be empty.
- Grade level must be selected.
- Resource type must be selected.
- Subject must be selected.

### 7.3 Generating Screen

Purpose: Loading state.

Elements:

- Progress indicator
- Friendly copy:
  - "Building your classroom-ready resource..."
  - "Structuring questions..."
  - "Preparing printable layout..."

Use rotating status messages.

### 7.4 Resource Preview Screen

Purpose: Display generated result.

Elements:

- Title
- Subtitle
- Grade / subject / type chips
- Student instructions
- Sections
- Questions
- Vocabulary
- Answer key collapsed by default
- Buttons:
  - Export PDF
  - Save
  - Regenerate
  - Make Easier
  - Make Harder
  - Shorter
  - More Detailed

For MVP, the "Make Easier / Harder / Shorter / More Detailed" buttons can call generation again with adjusted parameters.

### 7.5 History Screen

Purpose: Show saved resources.

Elements:

- List of generated resources
- Search by title/topic
- Filter by resource type
- Tap item to open preview

Use local storage first. Backend persistence can come later.

### 7.6 Settings Screen

Purpose: Basic app configuration.

Elements:

- Default grade level
- Default subject
- Default color mode
- Default answer key setting
- App version
- Legal / privacy placeholder

---

## 8. PDF Export Requirements

The PDF output is one of the most important parts of the product.

Generated PDFs must be:

- Clean
- Printable
- Classroom-friendly
- Not ugly
- Not chatbot-like
- Not cluttered
- Properly spaced
- Readable on A4 and US Letter
- Good in black and white

For MVP, support:

- A4
- US Letter

Default: US Letter

PDF sections:

1. Header
   - Title
   - Subtitle
   - Grade / subject
2. Student instructions
3. Main content sections
4. Questions / activities
5. Vocabulary section if present
6. Answer key on separate page if included

Important:

- Answer key should start on a separate page.
- Low-ink mode should avoid dark backgrounds.
- Use simple borders and headings.
- Do not use tiny text.
- Keep body text readable.

---

## 9. PDF Design Styles

Create at least 3 PDF themes:

### 9.1 Clean

- White background
- Black text
- Light gray borders
- Simple headings
- Minimal decoration

### 9.2 Kid-Friendly

- Larger headings
- Softer section boxes
- Simple icon placeholders
- Still printer-friendly

### 9.3 Low-Ink

- No filled backgrounds
- Thin borders
- Black and white only
- Optimized for home/classroom printers

Do not overcomplicate the design. PDF quality matters more than excessive visuals.

---

## 10. AI API Integration

Do not expose API keys in the mobile app.

Use a backend endpoint:

```text
POST /api/generate-resource
```

Request body:

```json
{
  "resourceType": "worksheet",
  "subject": "science",
  "gradeLevel": "Grade 4",
  "difficulty": "easy",
  "detailLevel": "standard",
  "questionCount": 10,
  "includeAnswerKey": true,
  "visualStyle": "clean",
  "colorMode": "black_white",
  "topic": "The water cycle"
}
```

Response:

```json
{
  "success": true,
  "resource": {
    "id": "res_123",
    "title": "The Water Cycle",
    "subtitle": "A Grade 4 Science Worksheet",
    "gradeLevel": "Grade 4",
    "subject": "Science",
    "resourceType": "Worksheet",
    "teacherNote": "Review before classroom use.",
    "studentInstructions": "Read the passage and answer the questions.",
    "sections": [],
    "questions": [],
    "vocabulary": [],
    "answerKey": []
  }
}
```

Implement graceful error handling:

- API failure
- Invalid JSON from model
- Empty output
- Network error
- User timeout

If the model returns invalid JSON, attempt one repair pass.

---

## 11. Multimodal Future Feature

Do not implement fully in MVP unless easy.

Future feature:

Teacher can take a photo of:

- Notes
- Whiteboard
- Textbook excerpt they have permission to use
- Worksheet draft
- Student handout

Then the app creates:

- Quiz
- Worksheet
- Vocabulary sheet
- Summary
- Answer key

Important legal/safety copy:

"Use only your own materials, public domain content, or content you have permission to use."

This feature should be planned in the architecture but not required in first MVP.

---

## 12. Image Generation Future Feature

The app should eventually generate beautiful educational visuals, but MVP can use template-based visuals first.

Future visual outputs:

- Infographic poster
- Timeline
- Map activity
- Science diagram
- Coloring page
- Flashcard illustrations
- Classroom poster

The long-term differentiator is:

**Etsy-quality, print-ready educational visuals.**

But do not make the first MVP dependent on expensive image generation.

Initial approach:

- Use clean templates.
- Use simple icons/placeholders.
- Add custom image generation later as a premium feature.

---

## 13. Internal Creator Mode Future Feature

This product will also be used internally by Digentra Labs to produce digital products for Etsy, Teachers Pay Teachers, Payhip, and KDP.

Future internal feature:

```text
Generate Product Pack
```

Input:

- Topic
- Grade range
- Product type
- Marketplace target

Output:

- Poster
- Worksheet
- Quiz
- Vocabulary sheet
- Answer key
- Flashcards
- Etsy title
- Etsy description
- Etsy tags
- Folder structure
- File naming
- Printing guide

This does not need to be in MVP but the code architecture should not block it.

---

## 14. School / Enterprise Future Feature

Later versions should support:

- School accounts
- Admin dashboard
- Teacher seats
- Student accounts
- Classroom groups
- Assignments
- Usage analytics
- School branding
- Approval workflows
- Shared template library
- Safety filters
- SSO
- LMS integrations

Do not build this in MVP.

But keep naming and architecture flexible.

---

## 15. Technical Stack Recommendation

Use TypeScript throughout.

Preferred MVP stack:

### Mobile

- React Native with Expo
- TypeScript
- Expo Router or React Navigation
- Zustand or React Context for state
- AsyncStorage for local saved history in MVP

### Backend

Use one of:

- Next.js API routes
- Node.js / Express
- Serverless functions

Keep AI API keys only on backend.

### PDF Generation

For MVP, use one practical approach:

Option A:

- Generate HTML from structured resource JSON
- Convert HTML to PDF on backend

Option B:

- Generate PDF directly using a PDF library

The PDF engine should be template-driven.

Do not generate PDFs from screenshots.

### Storage

MVP:

- Store generated resources locally on device.
- Generated PDF can be created on demand.

Later:

- User accounts
- Cloud sync
- Database
- File storage

---

## 16. Suggested Project Structure

```txt
/src
  /app
    /screens
      HomeScreen.tsx
      CreateResourceScreen.tsx
      GeneratingScreen.tsx
      ResourcePreviewScreen.tsx
      HistoryScreen.tsx
      SettingsScreen.tsx
  /components
    ResourceTypeCard.tsx
    SelectChip.tsx
    FormSection.tsx
    GeneratedResourceView.tsx
    QuestionList.tsx
    AnswerKeyView.tsx
    LoadingMessages.tsx
  /features
    /resource-generation
      types.ts
      buildResourcePrompt.ts
      validateResourceInput.ts
      parseGeneratedResource.ts
      resourceApi.ts
  /pdf
    generatePdf.ts
    templates
      cleanTemplate.ts
      kidFriendlyTemplate.ts
      lowInkTemplate.ts
  /storage
    resourceHistoryStorage.ts
  /theme
    colors.ts
    typography.ts
    spacing.ts
  /utils
    id.ts
    date.ts
```

Backend:

```txt
/server
  /api
    generate-resource.ts
  /ai
    callModel.ts
    repairJson.ts
  /prompts
    resourcePrompt.ts
  /schemas
    generatedResourceSchema.ts
```

---

## 17. Quality Rules

The app must not produce messy chatbot output.

Generated resources must have:

- Clear title
- Clear instructions
- Structured sections
- Readable questions
- Answer key if requested
- No random markdown artifacts
- No broken JSON
- No tiny text in PDF
- No excessive decoration
- No unsafe claims
- No copyrighted text reproduction

All generated content should include an internal teacher review note.

Example:

"Teacher note: Please review the generated content and answer key before classroom use."

---

## 18. MVP Acceptance Criteria

The MVP is successful when:

1. User can create a worksheet from a topic.
2. User can create a quiz from a topic.
3. User can create a vocabulary sheet from a topic.
4. User can create an exit ticket from a topic.
5. User can preview generated content.
6. User can export a printable PDF.
7. Answer key appears on a separate page if enabled.
8. User can save generated resources locally.
9. User can reopen saved resources from history.
10. API key is not exposed in the mobile app.
11. Generated output is structured and clean.
12. The code is modular enough to add image generation later.

---

## 19. First Demo Scenario

Build the first demo around this exact flow:

User selects:

- Output Type: Worksheet
- Subject: Science
- Grade Level: Grade 4
- Difficulty: Easy
- Detail Level: Standard
- Question Count: 10
- Include Answer Key: Yes
- Visual Style: Clean
- Color Mode: Black & White
- Topic: "The water cycle"

Expected output:

- Title: "The Water Cycle"
- Subtitle: "Grade 4 Science Worksheet"
- Short reading passage
- Vocabulary terms:
  - evaporation
  - condensation
  - precipitation
  - collection
- 10 questions
- Answer key on separate page
- Printable PDF

Second demo:

- Output Type: Quiz
- Subject: History
- Grade Level: Grade 5
- Topic: "Ancient Egypt and the Nile River"

Third demo:

- Output Type: Vocabulary Sheet
- Subject: ESL
- Grade Level: Adult / General
- Topic: "Present perfect tense"

---

## 20. Design Direction

The app UI should feel:

- Clean
- Premium
- Fast
- Teacher-friendly
- Not childish
- Not corporate-heavy
- Not generic AI chatbot

Use simple cards, soft spacing, clear typography, and a calm color palette.

Avoid:

- Overly playful children's app style
- Heavy gradients
- Chatbot-first interface
- Overcrowded screens
- Neon AI aesthetic

The product should feel like a serious tool for teachers and schools.

---

## 21. Important Product Principle

The app is not just an AI text generator.

It is a structured educational resource creation system.

The main competitive advantage should be:

**Beautiful, printable, classroom-ready learning materials generated from simple teacher inputs.**

Build the MVP around this principle.
