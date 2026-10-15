import { getAiEnv } from "@/lib/env";
import type { ExperienceLevel, InsightsSource, RecruiterInsights } from "@/types";
import { createGeminiProvider } from "./gemini";
import { createOpenRouterProvider } from "./openrouter";
import { buildUserPrompt, SYSTEM_PROMPT } from "./prompt";
import { groundInsights, type GroundingReport } from "./grounding";
import { buildRuleBasedInsights, ruleBasedStrengths } from "./rules";
import { parseInsights } from "./schema";
import { type InsightsInput, type LlmProvider, ProviderError } from "./types";

export type { InsightsInput } from "./types";

export interface InsightsOutcome {
  source: InsightsSource;
  summary: string;
  experienceLevel: ExperienceLevel | "Unavailable";
  insights: RecruiterInsights;
  attempts: AttemptLog[];
  grounding?: GroundingReport;
}

interface AttemptLog {
  provider: LlmProvider["name"];
  ok: boolean;
  latencyMs: number;
  error?: string;
  inputTokens?: number;
  outputTokens?: number;
}

/** Total time the AI step may take, so the route stays well inside the function limit. */
const DEFAULT_BUDGET_MS = 25_000;
const MAX_ATTEMPT_MS = 20_000;
const MIN_ATTEMPT_MS = 3_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function configuredProviders(): LlmProvider[] {
  const env = getAiEnv();
  const providers: LlmProvider[] = [];
  if (env.GEMINI_API_KEY) providers.push(createGeminiProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL));
  if (env.OPENROUTER_API_KEY) providers.push(createOpenRouterProvider(env.OPENROUTER_API_KEY, env.OPENROUTER_MODEL));
  return providers;
}

function ruleBasedOutcome(input: InsightsInput, attempts: AttemptLog[]): InsightsOutcome {
  const { summary, ...insights } = buildRuleBasedInsights(input);
  return { source: "rules", summary, experienceLevel: "Unavailable", insights, attempts };
}

/**
 * Gemini → OpenRouter → rule-based. Each provider gets one retry, only for
 * transient failures (429, 5xx, timeout), with jittered backoff. Output that
 * fails schema validation moves straight on to the next provider.
 */
export async function generateInsights(
  input: InsightsInput,
  { aiAllowed = true, budgetMs = DEFAULT_BUDGET_MS, providers = configuredProviders() } = {},
): Promise<InsightsOutcome> {
  const attempts: AttemptLog[] = [];
  if (!aiAllowed || providers.length === 0) return ruleBasedOutcome(input, attempts);

  const deadline = Date.now() + budgetMs;
  const user = buildUserPrompt(input);

  for (const provider of providers) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining < MIN_ATTEMPT_MS) return ruleBasedOutcome(input, attempts);

      const started = Date.now();
      try {
        const response = await provider.generate({
          system: SYSTEM_PROMPT,
          user,
          signal: AbortSignal.timeout(Math.min(MAX_ATTEMPT_MS, remaining)),
        });
        const parsed = parseInsights(response.text);
        attempts.push({
          provider: provider.name,
          ok: true,
          latencyMs: Date.now() - started,
          inputTokens: response.usage.inputTokens,
          outputTokens: response.usage.outputTokens,
        });

        const grounded = groundInsights(parsed, input.engine);
        // If grounding removed most strengths, top up with rule-based ones (which cite repos by construction).
        const strengths =
          grounded.insights.strengths.length >= 2
            ? grounded.insights.strengths
            : [...grounded.insights.strengths, ...ruleBasedStrengths(input)].slice(0, 5);
        return {
          source: provider.name,
          summary: grounded.summary || buildRuleBasedInsights(input).summary,
          experienceLevel: parsed.experienceLevel,
          insights: { ...grounded.insights, strengths },
          attempts,
          grounding: grounded.report,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        attempts.push({ provider: provider.name, ok: false, latencyMs: Date.now() - started, error: message });

        const retryable = error instanceof ProviderError && error.retryable;
        if (!retryable || attempt === 1) break;
        await sleep(400 + Math.random() * 800);
      }
    }
  }

  return ruleBasedOutcome(input, attempts);
}
