import { z } from "zod";
import { ERROR_CODES } from "@/lib/errors";

/**
 * Wire contract for the API, shared by route handlers (which build responses)
 * and the client (which validates what it receives). Types are inferred from
 * these schemas so the two sides can't drift apart.
 */

export const githubUsernameSchema = z
  .string()
  .trim()
  .min(1, "GitHub username is required")
  .max(39, "GitHub usernames cannot exceed 39 characters")
  .regex(/^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i, "Invalid GitHub username")
  .refine((value) => !value.includes("--"), "Invalid GitHub username");

export const analyzeRequestSchema = z.object({ username: githubUsernameSchema }).strict();

const technologyListSchema = z.array(z.string());

export const technologyCategoriesSchema = z.object({
  frontend: technologyListSchema,
  backend: technologyListSchema,
  database: technologyListSchema,
  devops: technologyListSchema,
  ai: technologyListSchema,
  testing: technologyListSchema,
});

export const scoreBreakdownSchema = z.object({
  repositoryQuality: z.number(),
  projectComplexity: z.number(),
  skillDiversity: z.number(),
  activity: z.number(),
  engineeringPractices: z.number(),
});

export const experienceLevelSchema = z.enum(["Beginner", "Intermediate", "Advanced", "Expert"]);

export const insightsSourceSchema = z.enum(["gemini", "openrouter", "rules"]);

export const recruiterInsightsSchema = z.object({
  strengths: z.array(z.string()),
  limitedEvidence: z.array(z.string()),
  projectInsights: z.string(),
  recommendedRoles: z.array(z.string()),
  profileAssessment: z.string(),
});

export const analysisResultSchema = z.object({
  profile: z.object({
    name: z.string().nullable(),
    username: z.string(),
    avatarUrl: z.string().url(),
    bio: z.string().nullable(),
    followers: z.number(),
    following: z.number(),
    publicRepos: z.number(),
  }),
  repositories: z.array(
    z.object({
      name: z.string(),
      description: z.string().nullable(),
      language: z.string().nullable(),
      stars: z.number(),
      forks: z.number(),
      url: z.string().url(),
    }),
  ),
  technologies: z.array(z.string()),
  categories: technologyCategoriesSchema,
  summary: z.string(),
  experienceLevel: z.union([experienceLevelSchema, z.literal("Unavailable")]),
  /** Where the narrative insights came from. "rules" = deterministic, no LLM. */
  insightsSource: insightsSourceSchema,
  aiInsightsAvailable: z.boolean(),
  score: z.number().min(0).max(100),
  breakdown: scoreBreakdownSchema,
  insights: recruiterInsightsSchema,
});

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.enum(ERROR_CODES),
    message: z.string(),
    retryAfterSeconds: z.number().optional(),
    details: z.unknown().optional(),
  }),
});

export type AnalyzeRequest = z.infer<typeof analyzeRequestSchema>;
export type AnalysisResult = z.infer<typeof analysisResultSchema>;
export type RecruiterInsights = z.infer<typeof recruiterInsightsSchema>;
export type ExperienceLevel = z.infer<typeof experienceLevelSchema>;
export type InsightsSource = z.infer<typeof insightsSourceSchema>;
export type ApiErrorResponse = z.infer<typeof apiErrorSchema>;
