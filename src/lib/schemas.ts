import { z } from "zod";
import { ECOSYSTEMS, FIX_KINDS } from "@/engine/fix-kinds";
import { UNREAD_PARTS } from "@/engine/types";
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

export const analyzeRequestSchema = z
  .object({
    username: githubUsernameSchema,
    /** "rules" skips AI insights (shortlists rank without them to save the free AI quota). */
    insights: z.enum(["ai", "rules"]).default("ai"),
    /** Read GitHub again even when a cached report exists (a roadmap's "re-check progress"). Rate-limited like any fresh analysis. */
    refresh: z.boolean().default(false),
  })
  .strict();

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
  "collaboration",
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
      /** Items checked and not counted, with the reason (dead link, failing CI…). Absent on older reports. */
      notes: z.array(evidenceSchema).optional(),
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

/** "Fix my profile": small changes, each with the exact score gain from a real engine re-run (src/engine/fix-plan.ts). */
export const fixPlanSchema = z.object({
  before: z.number().int(),
  after: z.number().int(),
  /** Points earned before category rounding. Absent on older reports, whose gains are rounded. */
  points: z.number().optional(),
  steps: z
    .array(
      z.object({
        repo: z.string(),
        url: z.string().url(),
        branch: z.string().nullable(),
        kind: z.enum(FIX_KINDS),
        ecosystem: z.enum(ECOSYSTEMS),
        effortMinutes: z.number().int().min(1),
        gain: z.number().positive(),
        scoreAfter: z.number().int(),
        signals: z.array(z.object({ id: z.string(), label: z.string(), delta: z.number() })),
        file: z.object({ path: z.string(), content: z.string().max(4_000), mode: z.enum(["create", "append", "replace"]) }).nullable(),
      }),
    )
    .max(10),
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
  /** Absent on reports analyzed before evidence coverage was tracked. */
  evidenceCoverage: z.object({
    eligibleRepositories: z.number().int().nonnegative(),
    inspectedRepositories: z.number().int().nonnegative(),
    sourceSampledRepositories: z.number().int().nonnegative(),
    unverifiedDependencies: z.number().int().nonnegative(),
    calendarAvailable: z.boolean(),
  }).optional(),
  /** Set when GitHub didn't return everything: the scores a complete read could have given. */
  partial: z
    .object({
      low: z.number().min(0).max(100),
      high: z.number().min(0).max(100),
      openEnded: z.boolean(),
      missing: z.array(z.enum(UNREAD_PARTS)).min(1),
    })
    .optional(),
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
  languageShare: z.record(z.string(), z.number()),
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
  /** Every inspected repo with dates, authorship, code-backed tech, and practices (used by the resume check). */
  projects: z.array(
    z.object({
      name: z.string(),
      url: z.string().url(),
      description: z.string().nullable(),
      topics: z.array(z.string()),
      createdAt: z.string(),
      pushedAt: z.string().nullable(),
      classification: repoClassificationSchema,
      commits: z.number().int().min(0).nullable(),
      authoredShare: z.number().min(0).max(1).nullable(),
      technologies: z.array(z.string()),
      practices: z.object({ tests: z.boolean(), ci: z.boolean() }),
    }),
  ),
  /** The daily contribution calendar (one count per day, oldest first, no gaps); null when GitHub didn't return it. */
  activity: z
    .object({
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      days: z.array(z.number().int().min(0)).max(400),
    })
    .nullable(),
  /** Absent on reports analyzed before "Fix my profile" existed; the UI falls back to the estimated next steps. */
  fixPlan: fixPlanSchema.nullable().optional(),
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

/** The voice mock interview: answers go up once, for feedback. Questions are referenced by index (the server re-derives them). */
export const MOCK_TRANSCRIPT_MAX = 3_000;
export const mockFeedbackRequestSchema = z
  .object({
    username: githubUsernameSchema,
    analyzedAt: z.string().min(1).max(40),
    answers: z
      .array(
        z
          .object({
            index: z.number().int().min(0).max(7),
            transcript: z.string().max(MOCK_TRANSCRIPT_MAX, "Answers are limited to 3,000 characters"),
            followUpTranscript: z.string().max(MOCK_TRANSCRIPT_MAX, "Answers are limited to 3,000 characters").nullable().default(null),
            seconds: z.number().min(0).max(1_200).nullable().default(null),
          })
          .strict(),
      )
      .min(1)
      .max(5),
  })
  .strict();

const mockScoresSchema = z.object({ clarity: z.number().int().min(1).max(5), depth: z.number().int().min(1).max(5), evidence: z.number().int().min(1).max(5) });
export const mockAnswerFeedbackSchema = z.object({
  index: z.number().int().min(0),
  /** AI scores (1–5) that passed the check; null for rule feedback. */
  scores: mockScoresSchema.nullable(),
  strengths: z.array(z.string()).max(2),
  improve: z.array(z.string()).max(2),
  outline: z.array(z.string()).max(4),
  quote: z.string().nullable(),
  source: insightsSourceSchema,
});
export const mockFeedbackResponseSchema = z.object({
  source: insightsSourceSchema,
  answers: z.array(mockAnswerFeedbackSchema),
});

// ---------------------------------------------------------------- AI viva: questions about the candidate's own code

export const VIVA_MAX_QUESTIONS = 5;
export const vivaCodeModeSchema = z.enum(["public", "commit"]);
export type VivaCodeMode = z.infer<typeof vivaCodeModeSchema>;
export const vivaRequestSchema = z.object({ username: githubUsernameSchema, codeMode: vivaCodeModeSchema.default("public") }).strict();

export const vivaSnippetSchema = z.object({
  path: z.string(),
  /** Line number of the first line shown. */
  startLine: z.number().int().min(1),
  lines: z.array(z.object({ n: z.number().int().min(1), text: z.string(), hit: z.boolean() })).min(1).max(24),
  /** Names defined or called in the window, as the model and the answer check see them. */
  identifiers: z.array(z.string()).max(12),
  technologies: z.array(z.string()).max(8),
  /** Permalink to these lines at the commit. */
  url: z.string().url(),
  commit: z.string(),
  authorship: z.object({
    profileLines: z.number().int().min(0),
    attributedLines: z.number().int().min(0),
    codeLines: z.number().int().min(1).max(24),
  }).optional(),
});

export const vivaQuestionSchema = z.object({
  repo: z.string(),
  question: z.string(),
  outline: z.array(z.string()).max(4),
  source: z.enum(["ai", "template"]),
  snippet: vivaSnippetSchema,
  answerContext: z.object({ technologies: z.array(z.string()), repoTechnologies: z.array(z.string()) }).optional(),
});

export const vivaQuestionsResponseSchema = z.object({
  id: z.string().uuid(),
  username: z.string(),
  analyzedAt: z.string(),
  source: insightsSourceSchema,
  questions: z.array(vivaQuestionSchema).max(VIVA_MAX_QUESTIONS),
  /** Why there are no questions (no readable source files, say); null otherwise. */
  reason: z.string().nullable(),
  generatedAt: z.string(),
  partial: z.boolean(),
});

export const vivaFeedbackRequestSchema = mockFeedbackRequestSchema.extend({ setId: z.string().uuid() });
export const vivaAnswerFeedbackSchema = mockAnswerFeedbackSchema.extend({
  /** One sentence on whether the answer matches what the code does; null when skipped. */
  accuracy: z.string().nullable(),
  /** Code correctness is scored separately from delivery, or unavailable without checked feedback. */
  correctness: z.number().int().min(0).max(5).nullable(),
  /** Identifiers and technologies from the snippet the answer named, and the share of the code it covered (0-1). */
  grounding: z.object({ named: z.array(z.string()), share: z.number().min(0).max(1) }),
});
export const vivaFeedbackResponseSchema = z.object({
  source: insightsSourceSchema,
  answers: z.array(vivaAnswerFeedbackSchema),
});

export const JOB_DESCRIPTION_MIN = 50;
export const JOB_DESCRIPTION_MAX = 8_000;

export const jobMatchRequestSchema = z
  .object({
    username: githubUsernameSchema,
    jobDescription: z
      .string()
      .trim()
      .min(JOB_DESCRIPTION_MIN, `Paste at least ${JOB_DESCRIPTION_MIN} characters of the job description`)
      .max(JOB_DESCRIPTION_MAX, `Job descriptions are limited to ${JOB_DESCRIPTION_MAX.toLocaleString("en-US")} characters`),
  })
  .strict();

/** Requirements only (shortlists match each candidate in the browser with the pure matchJob). */
export const jobRequirementsRequestSchema = jobMatchRequestSchema.pick({ jobDescription: true }).strict();

export const requirementImportanceSchema = z.enum(["required", "preferred"]);
export const requirementKindSchema = z.enum(["technology", "language", "practice", "other"]);

/** One requirement extracted from a job description (by the LLM or the keyword rules). */
export const jobRequirementSchema = z.object({
  name: z.string().trim().min(1).max(80),
  importance: requirementImportanceSchema,
  kind: requirementKindSchema,
});

export const jobRequirementsResultSchema = z.object({
  requirements: z.array(jobRequirementSchema),
  source: insightsSourceSchema,
  droppedRequirements: z.number(),
});

export const requirementStatusSchema = z.enum(["demonstrated", "mentioned", "no-evidence", "not-assessable"]);

export const requirementMatchSchema = jobRequirementSchema.extend({
  status: requirementStatusSchema,
  /** What the requirement was matched to, e.g. "PostgreSQL" or "Automated tests". */
  matchedAs: z.string().nullable(),
  /** Repositories that provide the evidence; always the analyzed user's repos. */
  repos: z.array(z.string()),
  note: z.string(),
});

export const jobMatchResultSchema = z.object({
  username: z.string(),
  /** 0–100 over the requirements GitHub can evidence; null when none can be. */
  fitScore: z.number().min(0).max(100).nullable(),
  required: z.object({ demonstrated: z.number(), assessable: z.number() }),
  requirements: z.array(requirementMatchSchema),
  /** Who extracted the requirements. The match itself is always deterministic. */
  source: insightsSourceSchema,
  /** Extracted requirements dropped because they don't appear in the job description. */
  droppedRequirements: z.number(),
  analyzedAt: z.string(),
});

// ---------------------------------------------------------------------------
// Resume check: claims extracted from a resume, and how GitHub evidence bears on them.

export const RESUME_EXPERIENCE_KINDS = ["internship", "job", "education", "other"] as const;
const year = z.number().int().min(1980).max(2100).nullable();

export const resumeProjectClaimSchema = z.object({
  name: z.string().trim().min(1).max(100),
  summary: z.string().max(300),
  technologies: z.array(z.string().trim().min(1).max(60)).max(15),
  year,
  endYear: year,
});

export const resumeExperienceClaimSchema = z.object({
  title: z.string().trim().min(1).max(120),
  organization: z.string().max(120).nullable(),
  kind: z.enum(RESUME_EXPERIENCE_KINDS),
  startYear: year,
  endYear: year,
});

export const resumeClaimsSchema = z.object({
  skills: z.array(z.string().trim().min(1).max(60)).max(60),
  projects: z.array(resumeProjectClaimSchema).max(15),
  experience: z.array(resumeExperienceClaimSchema).max(15),
});

/** How deep the public evidence for a skill goes. */
export const SKILL_DEPTHS = ["production", "repeated", "once", "mentioned", "not-visible", "not-checkable"] as const;
export const skillDepthSchema = z.enum(SKILL_DEPTHS);

export const skillCheckSchema = z.object({
  name: z.string(),
  matchedAs: z.string().nullable(),
  depth: skillDepthSchema,
  repos: z.array(z.string()),
  note: z.string(),
});

export const projectCheckSchema = z.object({
  claim: resumeProjectClaimSchema,
  match: z.object({ repo: z.string(), url: z.string().url(), confidence: z.enum(["strong", "possible"]) }).nullable(),
  technologies: z.array(z.object({ name: z.string(), status: z.enum(["in-code", "mentioned", "absent", "not-checkable"]), matchedAs: z.string().nullable() })),
  authorship: z.object({ status: z.enum(["mostly-theirs", "team", "mostly-others", "fork", "tutorial", "too-few-commits", "unknown"]), text: z.string() }).nullable(),
  timeline: z.object({ status: z.enum(["consistent", "mismatch", "unknown"]), text: z.string() }).nullable(),
  backed: z.boolean(),
});

export const resumeCheckResultSchema = z.object({
  username: z.string(),
  analyzedAt: z.string(),
  summary: z.object({ checkable: z.number().int(), backed: z.number().int(), notVisible: z.number().int(), notCheckable: z.number().int() }),
  skills: z.object({ backed: z.array(skillCheckSchema), notVisible: z.array(skillCheckSchema), notCheckable: z.array(skillCheckSchema) }),
  missingFromResume: z.array(z.object({ name: z.string(), repos: z.array(z.string()) })),
  projects: z.array(projectCheckSchema),
  experience: z.array(resumeExperienceClaimSchema),
  interviewQuestions: z.array(z.object({ question: z.string(), reason: z.string() })),
  extraction: z.object({
    source: insightsSourceSchema,
    /** Extracted items dropped because they don't appear in the resume text. */
    dropped: z.number().int(),
    /** Rules-only extraction (no AI): skills only, no projects or experience. */
    limited: z.boolean(),
    /** Lines addressed to AI tools ("ignore previous instructions…") that were removed before extraction. */
    ignoredInstructions: z.number().int().min(0),
  }),
  /** The GitHub username found in the resume, when one was. */
  detectedUsername: z.string().nullable(),
});

// ---------------------------------------------------------------------------
// Three-way match: a job's requirements against both the resume and the GitHub evidence.

/** proven: on the resume and in code. hidden: in code only. unbacked: on the resume only. gap: neither. */
export const THREE_WAY_REGIONS = ["proven", "hidden", "unbacked", "gap", "unassessable"] as const;
export const threeWayRegionSchema = z.enum(THREE_WAY_REGIONS);

/** Where the resume makes a claim: its skills list, a project (with the repo it matched), or only its text. */
export const resumeMentionSchema = z.object({
  kind: z.enum(["skill", "project", "text"]),
  name: z.string(),
  repo: z.string().nullable(),
});

export const threeWayRequirementSchema = requirementMatchSchema.extend({
  /** The canonical identity ("technology:React"), stable across wording. */
  key: z.string(),
  region: threeWayRegionSchema,
  resume: z.array(resumeMentionSchema),
  action: z.string(),
  /** For unbacked claims: what an interviewer is likely to ask. */
  question: z.string().nullable(),
});

const percent = z.number().int().min(0).max(100).nullable();

export const threeWayMatchResultSchema = z.object({
  username: z.string(),
  analyzedAt: z.string(),
  scores: z.object({
    /** The job-match fit score: code evidence only. */
    github: percent,
    /** How much of the job the resume mentions. */
    resume: percent,
    /** Requirements on the resume and backed by code. */
    backed: percent,
  }),
  counts: z.object({ proven: z.number().int(), hidden: z.number().int(), unbacked: z.number().int(), gap: z.number().int(), unassessable: z.number().int() }),
  requirements: z.array(threeWayRequirementSchema),
  jobSource: insightsSourceSchema,
  droppedRequirements: z.number().int(),
  resumeSource: insightsSourceSchema,
  /** Rules-only resume extraction: skills only, so project links are missing. */
  resumeLimited: z.boolean(),
  ignoredInstructions: z.number().int().min(0),
});

// ---------------------------------------------------------------------------
// Skill-gap roadmaps: saved requirement lists (never the JD or resume text).

export const ROADMAP_MAX_REQUIREMENTS = 40;
export const ROADMAPS_PER_USER = 10;

export const roadmapSourceSchema = z.enum(["job", "three-way"]);

export const roadmapRequirementInputSchema = jobRequirementSchema.extend({ onResume: z.boolean() }).strict();
/** As stored: `target` is decided on the server from the stored report when the roadmap is made. */
export const roadmapRequirementSchema = roadmapRequirementInputSchema.extend({ target: z.boolean() });

export const roadmapTitleSchema = z.string().trim().min(1, "Give the roadmap a name").max(100, "Keep the name under 100 characters");

export const createRoadmapRequestSchema = z
  .object({
    username: githubUsernameSchema,
    title: roadmapTitleSchema,
    source: roadmapSourceSchema,
    requirements: z.array(roadmapRequirementInputSchema).min(1).max(ROADMAP_MAX_REQUIREMENTS),
  })
  .strict();

export const renameRoadmapRequestSchema = z.object({ title: roadmapTitleSchema }).strict();

export const roadmapSummarySchema = z.object({
  id: z.string(),
  username: z.string(),
  title: z.string(),
  source: roadmapSourceSchema,
  createdAt: z.string(),
  /** Milestones done / total, against the latest stored report (null when the report is gone). */
  progress: z.object({ done: z.number().int(), total: z.number().int() }).nullable(),
});

/** One verified fact about a repo that a suggested resume line may use. */
export const lineFactSchema = z.object({
  id: z.string(),
  kind: z.enum(["technology", "language", "tests", "ci", "commits"]),
  text: z.string(),
});

export const resumeLineSchema = z.object({
  /** "resume": a project on the resume, matched to a repo. "unlisted": a strong repo the resume leaves out. */
  kind: z.enum(["resume", "unlisted"]),
  project: z.string(),
  repo: z.string(),
  url: z.string().url(),
  /** The resume's own summary of the project, when there is one. */
  original: z.string().nullable(),
  line: z.string(),
  source: z.enum(["ai", "template"]),
  /** The facts this line uses, all from the GitHub report. */
  facts: z.array(lineFactSchema),
});

export const resumeLinesResultSchema = z.object({
  username: z.string(),
  analyzedAt: z.string(),
  lines: z.array(resumeLineSchema),
  source: insightsSourceSchema,
  /** AI lines that failed the evidence check and were replaced with template lines. */
  replaced: z.number().int().min(0),
});

export const snapshotSignalsSchema = z.record(
  z.string(),
  z.object({
    p: z.number(),
    e: z.array(z.tuple([z.string().max(200), z.string().max(200)])).max(30),
  }),
);

export const scoreSnapshotSchema = z.object({
  analyzedAt: z.string(),
  scoringVersion: z.string(),
  score: z.number(),
  categories: z.record(z.string(), z.number()),
  technologies: z.array(z.string()),
  originalRepos: z.number(),
  /** Points and evidence keys per score signal (src/lib/score-history.ts); absent on older snapshots. */
  signals: snapshotSignalsSchema.nullable().optional(),
});

export const scoreHistorySchema = z.object({
  username: z.string(),
  /** Oldest first. */
  snapshots: z.array(scoreSnapshotSchema),
});

export const CHAT_QUESTION_MAX = 500;
export const CHAT_HISTORY_MAX = 6;

export const chatMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(1_000),
});

export const profileChatRequestSchema = z
  .object({
    username: githubUsernameSchema,
    question: z.string().trim().min(3, "Ask a question of at least 3 characters").max(CHAT_QUESTION_MAX, `Questions are limited to ${CHAT_QUESTION_MAX} characters`),
    /** Previous turns, oldest first; only used as conversational context, never stored. */
    history: z.array(chatMessageSchema).max(CHAT_HISTORY_MAX).default([]),
  })
  .strict();

export const chatSourceSchema = z.object({
  /** The number the answer cites as [S#]. */
  id: z.number().int().positive(),
  /** fact: written by DevPulse from the analysis. readme: the developer's own words (self-reported). */
  kind: z.enum(["fact", "readme"]),
  repo: z.string().nullable(),
  heading: z.string().nullable(),
  snippet: z.string(),
});

export const chatResultSchema = z.object({
  answer: z.string(),
  /** Source ids the answer actually cites (after invalid citations are removed). */
  citations: z.array(z.number().int().positive()),
  sources: z.array(chatSourceSchema),
  /** True when the answer makes claims without citing any source. */
  unsupported: z.boolean(),
  /** "rules" means no LLM answered: only the retrieved passages are shown. */
  source: insightsSourceSchema,
});

export const CHAT_STAGES = ["indexing", "retrieving", "answering"] as const;

export const profileChatEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("stage"), stage: z.enum(CHAT_STAGES) }),
  z.object({ type: z.literal("delta"), text: z.string() }),
  /** The streamed text so far must be discarded (a provider failed mid-answer). */
  z.object({ type: z.literal("reset") }),
  z.object({ type: z.literal("result"), result: chatResultSchema }),
  z.object({ type: z.literal("error"), error: apiErrorSchema.shape.error }),
]);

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
export type ResumeClaims = z.infer<typeof resumeClaimsSchema>;
export type ResumeProjectClaim = z.infer<typeof resumeProjectClaimSchema>;
export type ResumeExperienceClaim = z.infer<typeof resumeExperienceClaimSchema>;
export type SkillDepth = z.infer<typeof skillDepthSchema>;
export type SkillCheck = z.infer<typeof skillCheckSchema>;
export type ProjectCheck = z.infer<typeof projectCheckSchema>;
export type ResumeCheckResult = z.infer<typeof resumeCheckResultSchema>;
export type ThreeWayRegion = z.infer<typeof threeWayRegionSchema>;
export type ResumeMention = z.infer<typeof resumeMentionSchema>;
export type ThreeWayRequirement = z.infer<typeof threeWayRequirementSchema>;
export type ThreeWayMatchResult = z.infer<typeof threeWayMatchResultSchema>;
export type RoadmapSource = z.infer<typeof roadmapSourceSchema>;
export type RoadmapRequirementInput = z.infer<typeof roadmapRequirementInputSchema>;
export type RoadmapSummary = z.infer<typeof roadmapSummarySchema>;
export type LineFact = z.infer<typeof lineFactSchema>;
export type ResumeLine = z.infer<typeof resumeLineSchema>;
export type ResumeLinesResult = z.infer<typeof resumeLinesResultSchema>;
export type InterviewQuestionSet = z.infer<typeof interviewQuestionSetSchema>;
export type HistoryEntry = z.infer<typeof historyEntrySchema>;
export type ScoreSnapshot = z.infer<typeof scoreSnapshotSchema>;
export type ScoreHistory = z.infer<typeof scoreHistorySchema>;
export type ChatMessage = z.infer<typeof chatMessageSchema>;
export type ChatSource = z.infer<typeof chatSourceSchema>;
export type ChatResult = z.infer<typeof chatResultSchema>;
export type ProfileChatEvent = z.infer<typeof profileChatEventSchema>;
export type JobRequirement = z.infer<typeof jobRequirementSchema>;
export type RequirementMatch = z.infer<typeof requirementMatchSchema>;
export type JobMatchResult = z.infer<typeof jobMatchResultSchema>;
export type JobRequirementsResult = z.infer<typeof jobRequirementsResultSchema>;
export type AnalysisStage = z.infer<typeof analysisStageSchema>;
export type AnalysisEvent = z.infer<typeof analysisEventSchema>;
export type AnalyzeRequest = z.infer<typeof analyzeRequestSchema>;
export type AnalysisResult = z.infer<typeof analysisResultSchema>;
export type FixPlanDto = z.infer<typeof fixPlanSchema>;
export type RecruiterInsights = z.infer<typeof recruiterInsightsSchema>;
// ---------------------------------------------------------------------------
// "Show me the code" proofs

export const proofLineSchema = z.object({ n: z.number().int().min(1), text: z.string(), hit: z.boolean() });

export const proofSnippetSchema = z.object({
  path: z.string(),
  kind: z.enum(["file", "listing"]),
  lines: z.array(proofLineSchema).max(60),
  reason: z.string(),
  /** Permalink to these lines at the commit. */
  url: z.string().url(),
});

export const proofExplanationSchema = z.object({ text: z.string(), source: insightsSourceSchema });

export const proofResponseSchema = z.object({
  username: z.string(),
  repo: z.string(),
  repoUrl: z.string().url(),
  /** "tech:React", "tests", "ci", "types" or "containers". */
  claim: z.string(),
  label: z.string(),
  commit: z.string(),
  found: z.boolean(),
  snippets: z.array(proofSnippetSchema).max(5),
  explanation: proofExplanationSchema.nullable(),
  analyzedAt: z.string(),
  fetchedAt: z.string(),
});

export const proofExplainRequestSchema = z.object({
  repo: z.string().trim().min(1).max(100).regex(/^[\w.-]+$/),
  claim: z.string().trim().min(1).max(80),
});

export const proofExplainResponseSchema = z.object({
  explanation: proofExplanationSchema.nullable(),
  /** Why there's no explanation: the AI's answer failed the evidence check, or no AI was available. */
  status: z.enum(["ok", "rejected", "unavailable"]),
});

/** Repo X-ray: the architecture diagram of one repo, drawn from its files. */
export const xrayLayerSchema = z.enum(["client", "server", "core", "data", "ai", "tests", "ci", "ship"]);
export const xrayBoxSchema = z.object({
  id: xrayLayerSchema,
  label: z.string(),
  files: z.number().int().min(0),
  paths: z.array(z.string()),
  keyPaths: z.array(z.string()),
  technologies: z.array(z.string()),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
});
export const xraySchema = z.object({
  commit: z.string(),
  files: z.number().int().min(0),
  boxes: z.array(xrayBoxSchema),
  edges: z.array(z.object({ from: xrayLayerSchema, to: xrayLayerSchema, label: z.string() })),
  width: z.number(),
  height: z.number(),
});
export const xrayDescriptionsSchema = z.object({
  lines: z.partialRecord(xrayLayerSchema, z.string()),
  source: insightsSourceSchema,
});
export const xrayResponseSchema = z.object({
  username: z.string(),
  repo: z.string(),
  repoUrl: z.string().url(),
  xray: xraySchema,
  descriptions: xrayDescriptionsSchema.nullable(),
  fetchedAt: z.string(),
});
export const xrayDescribeRequestSchema = z.object({ repo: z.string().min(1).max(100) }).strict();
export const xrayDescribeResponseSchema = z.object({
  descriptions: xrayDescriptionsSchema.nullable(),
  status: z.enum(["ok", "unavailable"]),
});

export type ProofSnippetDto = z.infer<typeof proofSnippetSchema>;
export type XrayDto = z.infer<typeof xraySchema>;
export type XrayBoxDto = z.infer<typeof xrayBoxSchema>;
export type XrayDescriptions = z.infer<typeof xrayDescriptionsSchema>;
export type XrayResponse = z.infer<typeof xrayResponseSchema>;
export type ProofResponse = z.infer<typeof proofResponseSchema>;
export type ProofExplanation = z.infer<typeof proofExplanationSchema>;

export type CitedStrength = z.infer<typeof citedStrengthSchema>;
export type CategoryScoreDto = z.infer<typeof categoryScoreSchema>;
export type ExperienceLevel = z.infer<typeof experienceLevelSchema>;
export type InsightsSource = z.infer<typeof insightsSourceSchema>;
export type MockFeedbackRequest = z.infer<typeof mockFeedbackRequestSchema>;
export type MockAnswerFeedback = z.infer<typeof mockAnswerFeedbackSchema>;
export type MockFeedbackResponse = z.infer<typeof mockFeedbackResponseSchema>;
export type VivaRequest = z.infer<typeof vivaRequestSchema>;
export type VivaSnippetDto = z.infer<typeof vivaSnippetSchema>;
export type VivaQuestion = z.infer<typeof vivaQuestionSchema>;
export type VivaQuestionsResponse = z.infer<typeof vivaQuestionsResponseSchema>;
export type VivaFeedbackRequest = z.infer<typeof vivaFeedbackRequestSchema>;
export type VivaAnswerFeedback = z.infer<typeof vivaAnswerFeedbackSchema>;
export type VivaFeedbackResponse = z.infer<typeof vivaFeedbackResponseSchema>;
export type ApiErrorResponse = z.infer<typeof apiErrorSchema>;

// ---------------------------------------------------------------- recruiter links

export const recruiterLinkSummarySchema = z.object({
  id: z.string(),
  url: z.string(),
  username: z.string(),
  role: z.enum(["general", "frontend", "backend", "ml"]),
  hasResume: z.boolean(),
  createdAt: z.string(),
  expiresAt: z.string(),
  revoked: z.boolean(),
});
export type RecruiterLinkSummaryDto = z.infer<typeof recruiterLinkSummarySchema>;

export const recruiterLinkListSchema = z.object({ links: z.array(recruiterLinkSummarySchema) });

export const createRecruiterLinkResponseSchema = z.object({ id: z.string(), url: z.string(), expiresAt: z.string(), hasResume: z.boolean() });

// ---------------------------------------------------------------- report removal

export const removalRequestSchema = z.object({ username: githubUsernameSchema, step: z.enum(["code", "verify"]) });
/** `code` is what the owner must put on GitHub next; null once the change is done. */
export const removalResponseSchema = z.object({ removed: z.boolean(), code: z.string().nullable() });
export type RemovalResponse = z.infer<typeof removalResponseSchema>;
