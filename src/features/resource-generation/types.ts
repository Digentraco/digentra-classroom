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

export type ResourceGovernanceStatus = "cleared" | "needs_review" | "blocked";

export type ResourceGovernanceRiskLevel = "low" | "medium" | "high";

export interface ResourceGovernanceFlag {
  code: string;
  severity: "info" | "warning" | "critical";
  message: string;
}

export interface ResourceGovernanceMetadata {
  evaluationId: string;
  status: ResourceGovernanceStatus;
  riskLevel: ResourceGovernanceRiskLevel;
  checkedAt: string;
  modelProvider: "demo" | "openai" | "fal" | "google" | "fallback";
  teacherReviewRequired: boolean;
  flags: ResourceGovernanceFlag[];
  provenance: {
    promptPolicyVersion: string;
    source: "structured_prompt";
    inputFingerprint: string;
  };
  safetyNotice: string;
  copyrightNotice: string;
}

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
  type:
    | "multiple_choice"
    | "short_answer"
    | "fill_blank"
    | "true_false"
    | "matching";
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
  governance?: ResourceGovernanceMetadata;
  createdAt: string;
  input: ResourceInput;
}

export interface GenerateResourceResponse {
  success: boolean;
  resource?: GeneratedResource;
  error?: string;
}

export interface ResourceOption<T extends string = string> {
  label: string;
  value: T;
  description?: string;
  comingSoon?: boolean;
}
