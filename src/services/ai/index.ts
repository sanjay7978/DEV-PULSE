import type { ExperienceLevel, InsightsSource, RecruiterInsights } from "@/types";
import { type AttemptLog, configuredProviders, runWithFallback } from "./fallback";
import { groundInsights, type GroundingReport } from "./grounding";
import { buildUserPrompt, SYSTEM_PROMPT } from "./prompt";
import { buildRuleBasedInsights, ruleBasedStrengths } from "./rules";
import { geminiResponseSchema, parseInsights } from "./schema";
import type { InsightsInput } from "./types";

export type { InsightsInput } from "./types";
export type { AttemptLog } from "./fallback";

export interface InsightsOutcome {
  source: InsightsSource;
  summary: string;
  experienceLevel: ExperienceLevel | "Unavailable";
  insights: RecruiterInsights;
  attempts: AttemptLog[];
  grounding?: GroundingReport;
}

/** Total time the AI step may take, so the route stays well inside the function limit. */
const DEFAULT_BUDGET_MS = 25_000;

function ruleBasedOutcome(input: InsightsInput, attempts: AttemptLog[]): InsightsOutcome {
  const { summary, ...insights } = buildRuleBasedInsights(input);
  return { source: "rules", summary, experienceLevel: "Unavailable", insights, attempts };
}

/** Gemini → OpenRouter → rule-based insights, grounded against the engine's evidence. */
export async function generateInsights(
  input: InsightsInput,
  { aiAllowed = true, budgetMs = DEFAULT_BUDGET_MS, providers = configuredProviders() } = {},
): Promise<InsightsOutcome> {
  const attempts: AttemptLog[] = [];
  if (!aiAllowed || providers.length === 0) return ruleBasedOutcome(input, attempts);

  const result = await runWithFallback({
    system: SYSTEM_PROMPT,
    user: buildUserPrompt(input),
    responseSchema: geminiResponseSchema,
    parse: parseInsights,
    providers,
    budgetMs,
    attempts,
  });
  if (!result) return ruleBasedOutcome(input, attempts);

  const parsed = result.value;
  const grounded = groundInsights(parsed, input.engine);
  // If grounding removed most strengths, top up with rule-based ones (which cite repos by construction).
  const strengths =
    grounded.insights.strengths.length >= 2
      ? grounded.insights.strengths
      : [...grounded.insights.strengths, ...ruleBasedStrengths(input)].slice(0, 5);

  return {
    source: result.provider,
    summary: grounded.summary || buildRuleBasedInsights(input).summary,
    experienceLevel: parsed.experienceLevel,
    insights: { ...grounded.insights, strengths },
    attempts,
    grounding: grounded.report,
  };
}
