import {
  ColorMode,
  DetailLevel,
  Difficulty,
  ResourceInput,
  ResourceOption,
  ResourceType,
  Subject,
  VisualStyle
} from "./types";

export const resourceTypeOptions: ResourceOption<ResourceType>[] = [
  {
    label: "Worksheet",
    value: "worksheet",
    description: "Practice pages with guided questions"
  },
  {
    label: "Quiz",
    value: "quiz",
    description: "Quick checks with answer keys"
  },
  {
    label: "Flashcards",
    value: "flashcards",
    description: "Card sets for review"
  },
  {
    label: "Vocabulary",
    value: "vocabulary",
    description: "Terms, definitions, and practice"
  },
  {
    label: "Exit Ticket",
    value: "exit_ticket",
    description: "Short end-of-lesson checks"
  },
  {
    label: "Infographic",
    value: "infographic",
    description: "Poster-style visual resources"
  }
];

export const subjectOptions: ResourceOption<Subject>[] = [
  { label: "Science", value: "science" },
  { label: "Social Studies", value: "social_studies" },
  { label: "History", value: "history" },
  { label: "Geography", value: "geography" },
  { label: "English / Language Arts", value: "english_language_arts" },
  { label: "ESL", value: "esl" },
  { label: "General", value: "general" }
];

export const gradeLevelOptions = [
  "Kindergarten",
  "Grade 1",
  "Grade 2",
  "Grade 3",
  "Grade 4",
  "Grade 5",
  "Grade 6",
  "Grade 7",
  "Grade 8",
  "Grade 9",
  "Grade 10",
  "Grade 11",
  "Grade 12",
  "Adult / General"
];

export const difficultyOptions: ResourceOption<Difficulty>[] = [
  { label: "Easy", value: "easy" },
  { label: "Medium", value: "medium" },
  { label: "Hard", value: "hard" }
];

export const detailLevelOptions: ResourceOption<DetailLevel>[] = [
  { label: "Short", value: "short" },
  { label: "Standard", value: "standard" },
  { label: "Detailed", value: "detailed" }
];

export const questionCountOptions = [5, 10, 15, 20];

export const visualStyleOptions: ResourceOption<VisualStyle>[] = [
  { label: "Clean", value: "clean" },
  { label: "Kid-friendly", value: "kid_friendly" },
  { label: "Minimal", value: "minimal" },
  { label: "Illustrated", value: "illustrated" },
  { label: "Low-ink", value: "low_ink" }
];

export const colorModeOptions: ResourceOption<ColorMode>[] = [
  { label: "Color", value: "color" },
  { label: "Black & White", value: "black_white" },
  { label: "Low-ink", value: "low_ink" }
];

export const defaultResourceInput: ResourceInput = {
  resourceType: "worksheet",
  subject: "science",
  gradeLevel: "Grade 4",
  difficulty: "easy",
  detailLevel: "standard",
  questionCount: 10,
  includeAnswerKey: true,
  visualStyle: "clean",
  colorMode: "black_white",
  topic: "The water cycle"
};

export function labelForOption<T extends string>(
  options: ResourceOption<T>[],
  value: T
): string {
  return options.find((option) => option.value === value)?.label ?? value;
}

export function labelForSubject(value: Subject): string {
  return labelForOption(subjectOptions, value);
}

export function labelForResourceType(value: ResourceType): string {
  return labelForOption(resourceTypeOptions, value);
}
