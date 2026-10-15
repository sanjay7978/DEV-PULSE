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

export const experienceLevelSchema = z.enum(["Beginner", "Intermediate", "Advanced", "Expert"]);

export const insightsSourceSchema = z.enum(["gemini", "openrouter", "rules"]);

export const scoreCategoryIdSchema = z.enum([
  "repositoryQuality",
  "projectComplexity",
  "skillDiversity",
  "activity",
  "engineeringPractices",
]);

const evidenceSchema = z.object({ repo: z.string(), detail: z.string() });

export const categoryScoreSchema = z.object({
  id: scoreCategoryIdSchema,
  label: z.string(),
  score: z.number(),
  max: z.number(),
  signals: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      points: z.number(),
      maxPoints: z.number(),
      evidence: z.array(evidenceSchema),
    }),
  ),
});

export const repoClassificationSchema = z.enum(["original", "tutorial", "low-authorship", "fork", "empty"]);

export const citedStrengthSchema = z.object({
  text: z.string(),
  /** Repositories that support the claim; always names of the analyzed user's repos. */
  repos: z.array(z.string()),
});

export const recruiterInsightsSchema = z.object({
  strengths: z.array(citedStrengthSchema),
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
    url: z.string().url(),
    bio: z.string().nullable(),
    followers: z.number(),
    following: z.number(),
    publicRepos: z.number(),
  }),
  score: z.number().min(0).max(100),
  scoring: z.object({
    version: z.string(),
    categories: z.array(categoryScoreSchema),
  }),
  technologies: z.array(
    z.object({
      name: z.string(),
      category: z.enum(["frontend", "backend", "database", "devops", "ai", "testing", "language"]),
      strength: z.enum(["strong", "weak"]),
      repos: z.array(z.string()),
    }),
  ),
  techByCategory: technologyCategoriesSchema,
  languageShare: z.record(z.number()),
  skillCoverage: z.array(z.object({ category: z.string(), label: z.string(), value: z.number() })),
  repoStats: z.object({
    total: z.number(),
    original: z.number(),
    tutorial: z.number(),
    lowAuthorship: z.number(),
    forks: z.number(),
    empty: z.number(),
  }),
  /** Highest-evidence repositories, best first. */
  repositories: z.array(
    z.object({
      name: z.string(),
      url: z.string().url(),
      description: z.string().nullable(),
      language: z.string().nullable(),
      stars: z.number(),
      forks: z.number(),
      classification: repoClassificationSchema,
      weight: z.number(),
      reasons: z.array(z.string()),
      technologies: z.array(z.string()),
    }),
  ),
  summary: z.string(),
  experienceLevel: z.union([experienceLevelSchema, z.literal("Unavailable")]),
  /** Where the narrative insights came from. "rules" = deterministic, no LLM. */
  insightsSource: insightsSourceSchema,
  aiInsightsAvailable: z.boolean(),
  insights: recruiterInsightsSchema,
  meta: z.object({
    analyzedAt: z.string(),
    cached: z.boolean(),
    scoringVersion: z.string(),
  }),
});

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.enum(ERROR_CODES),
    message: z.string(),
    retryAfterSeconds: z.number().optional(),
    details: z.unknown().optional(),
  }),
});

export const interviewQuestionSchema = z.object({
  question: z.string(),
  /** strength: probes demonstrated work; gap: probes an area with limited public evidence. */
  focus: z.enum(["strength", "gap"]),
  /** The repository the question is about, if any; always one of the analyzed user's counted repos. */
  repo: z.string().nullable(),
  rationale: z.string(),
});

export const interviewQuestionSetSchema = z.object({
  questions: z.array(interviewQuestionSchema),
  source: insightsSourceSchema,
  generatedAt: z.string(),
  /** analyzedAt of the report the questions were generated from. */
  analyzedAt: z.string(),
});

export const interviewRequestSchema = z.object({ username: githubUsernameSchema }).strict();

export const historyEntrySchema = z.object({
  username: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().url(),
  score: z.number(),
  lastAnalyzedAt: z.string(),
});

/** Progress stages streamed by POST /api/analyze, in order. */
export const ANALYSIS_STAGES = ["fetching", "detecting", "scoring", "insights"] as const;
export const analysisStageSchema = z.enum(ANALYSIS_STAGES);

/** One line of the NDJSON stream returned by POST /api/analyze on a cache miss. */
export const analysisEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("stage"), stage: analysisStageSchema }),
  z.object({ type: z.literal("result"), result: analysisResultSchema }),
  z.object({ type: z.literal("error"), error: apiErrorSchema.shape.error }),
]);

export type InterviewQuestion = z.infer<typeof interviewQuestionSchema>;
export type InterviewQuestionSet = z.infer<typeof interviewQuestionSetSchema>;
export type HistoryEntry = z.infer<typeof historyEntrySchema>;
export type AnalysisStage = z.infer<typeof analysisStageSchema>;
export type AnalysisEvent = z.infer<typeof analysisEventSchema>;
export type AnalyzeRequest = z.infer<typeof analyzeRequestSchema>;
export type AnalysisResult = z.infer<typeof analysisResultSchema>;
export type RecruiterInsights = z.infer<typeof recruiterInsightsSchema>;
export type CitedStrength = z.infer<typeof citedStrengthSchema>;
export type CategoryScoreDto = z.infer<typeof categoryScoreSchema>;
export type ExperienceLevel = z.infer<typeof experienceLevelSchema>;
export type InsightsSource = z.infer<typeof insightsSourceSchema>;
export type ApiErrorResponse = z.infer<typeof apiErrorSchema>;
