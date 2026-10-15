import type { z } from "zod";
import type { scoreBreakdownSchema, technologyCategoriesSchema } from "@/lib/schemas";

// Wire types (API request/response) are inferred from zod schemas in @/lib/schemas.
export type {
  AnalysisResult,
  AnalyzeRequest,
  ApiErrorResponse,
  ExperienceLevel,
  InsightsSource,
  RecruiterInsights,
} from "@/lib/schemas";

export interface Technology {
  name: string;
  category: "language" | "framework" | "library" | "tool" | "platform" | "other";
  evidence: string[];
}

export type TechnologyCategories = z.infer<typeof technologyCategoriesSchema>;

export interface TechnologyProfile {
  technologies: Technology[];
  languages: Record<string, number>;
  topics: string[];
  categories: TechnologyCategories;
}

export type ScoreBreakdown = z.infer<typeof scoreBreakdownSchema>;

export interface DeveloperScore {
  score: number;
  breakdown: ScoreBreakdown;
}
